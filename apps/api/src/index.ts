import './env';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  Prisma, PrismaClient, Rarity, RollStatus, ItemStatus, ListingStatus,
  TradeStatus, TradeSide, TaskEvent, TaskKind, LedgerType, PaymentStatus, CosmeticType,
} from '@prisma/client';
import { prisma } from './prisma';
import { attributeReferral, requireAdmin, requireTelegram } from './auth';
import {
  addLedger, addXp, advanceTasks, ensureCurrentTasks, nextUtcDay,
  pickRarity, rarityOdds, unlockAchievements,
} from './game';
import { COSMETIC_CATALOG, ECONOMY, anonPacks, craftRecipes, getSpinLimit, reserveCode, classifyDigits, digitsOf } from './numbers';

const app = express();
app.set('trust proxy', 1);
const port = Number(process.env.API_PORT || 4000);
const WEB_ORIGIN = process.env.WEB_ORIGIN || 'http://localhost:5173';
const isAdminTelegramId = (id: bigint | string | number | null | undefined) =>
  (process.env.ADMIN_TELEGRAM_IDS || '').split(',').map(x => x.trim()).filter(Boolean).includes(String(id ?? ''));
const API_BUILD = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.OTEL_SERVICE_VERSION || process.env.SOURCE_VERSION || 'local';
const MARKET_FEE_PERCENT = 5;

if (process.env.NODE_ENV === 'production') {
  const miniAppUrl = process.env.MINI_APP_URL || '';
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  const origins = WEB_ORIGIN.split(',').map(value => value.trim()).filter(Boolean);
  if (!process.env.BOT_TOKEN || !miniAppUrl.startsWith('https://') || webhookSecret.length < 32 || webhookSecret.startsWith('replace-') || origins.some(value => !value.startsWith('https://'))) {
    throw new Error('Production config incomplete: set BOT_TOKEN, HTTPS MINI_APP_URL/WEB_ORIGIN and a unique TELEGRAM_WEBHOOK_SECRET (32+ chars).');
  }
}

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: WEB_ORIGIN.split(',').map(s => s.trim()), credentials: false }));
app.use(express.json({ limit: '1mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-AnonRoll-Service', 'anon-roll-api');
  res.setHeader('X-AnonRoll-Build', API_BUILD);
  res.setHeader('Access-Control-Expose-Headers', 'X-AnonRoll-Service, X-AnonRoll-Build');
  next();
});

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const bad = (message: string) => new HttpError(400, message);
const notFound = (message = 'Не найдено') => new HttpError(404, message);
const conflict = (message: string) => new HttpError(409, message);
const idemSchema = z.string().min(8).max(100);
const asyncRoute = (fn: (req: Request, res: Response) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res)).catch(next);
const auth = requireTelegram;
const me = (req: Request) => {
  if (!req.user) throw new HttpError(401, 'Требуется авторизация');
  return req.user;
};
const serializeUser = (u: any) => ({
  id: u.id, telegramId: String(u.telegramId), username: u.username,
  firstName: u.firstName, lastName: u.lastName, photoUrl: u.photoUrl,
  anonBalance: u.anonBalance, extraSpins: u.extraSpins, level: u.level, xp: u.xp,
  vipUntil: u.vipUntil, isVip: !!u.vipUntil && new Date(u.vipUntil) > new Date(),
  equippedFrame: u.equippedFrame, equippedTheme: u.equippedTheme, equippedEffect: u.equippedEffect, equippedNameStyle: u.equippedNameStyle, equippedBadge: u.equippedBadge,
  equippedCard: u.equippedCard, equippedNumberStyle: u.equippedNumberStyle, featuredItemId: u.featuredItemId, isCreator: isAdminTelegramId(u.telegramId),
  hideFromTop: !!u.hideFromTop, hideBalance: !!u.hideBalance, hideCollection: !!u.hideCollection, showCosmetics: u.showCosmetics !== false,
});
const rarityRank: Record<Rarity, number> = { COMMON: 1, UNCOMMON: 2, RARE: 3, EPIC: 4, LEGENDARY: 5, MYTHIC: 6 };
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const alive = { status: { not: ItemStatus.BURNED } } as const;

// Номер, который игрок поставил в профиль. Если предмет больше не его или сгорел — не показываем.
async function featuredMap(users: { id: string; featuredItemId?: string | null }[]) {
  const ids = users.map(u => u.featuredItemId).filter((x): x is string => !!x);
  const result = new Map<string, { id: string; code: string; rarity: Rarity }>();
  if (!ids.length) return result;
  const items = await prisma.collectible.findMany({ where: { id: { in: ids }, ...alive }, select: { id: true, code: true, rarity: true, ownerId: true } });
  const byId = new Map(items.map(i => [i.id, i]));
  for (const u of users) {
    const item = u.featuredItemId ? byId.get(u.featuredItemId) : undefined;
    if (item && item.ownerId === u.id) result.set(u.id, { id: item.id, code: item.code, rarity: item.rarity });
  }
  return result;
}

const rateBuckets = new Map<string, { start: number; count: number }>();
app.use('/api', (req, res, next) => {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now(); const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > 60_000) rateBuckets.set(key, { start: now, count: 1 });
  else if (++bucket.count > 180) return res.status(429).json({ error: 'Слишком много запросов. Попробуйте позже.' });
  if (rateBuckets.size > 10_000) {
    for (const [ip, entry] of rateBuckets) if (now - entry.start > 120_000) rateBuckets.delete(ip);
  }
  next();
});
let showcaseCatalogReady: Promise<void> | null = null;
async function ensureShowcaseCatalog() {
  if (!showcaseCatalogReady) {
    showcaseCatalogReady = Promise.all(COSMETIC_CATALOG.map(item => {
      const type = item.type as CosmeticType;
      const preview = `${type === CosmeticType.PROFILE_CARD ? 'card-' : 'num-'}${item.styleKey}`;
      return prisma.cosmetic.upsert({
        where: { sku: item.sku },
        create: {
          sku: item.sku, type, name: item.name, description: item.description,
          starsPrice: item.starsPrice, preview, active: true,
        },
        update: {
          type, name: item.name, description: item.description,
          starsPrice: item.starsPrice, preview, active: true,
        },
      });
    })).then(() => undefined).catch(error => {
      showcaseCatalogReady = null;
      throw error;
    });
  }
  await showcaseCatalogReady;
}

const healthPayload = () => ({
  ok: true,
  service: 'anon-roll-api',
  build: API_BUILD,
  features: { craft: { read: true, write: true }, profileFeatured: true, anonPacks: true },
});
const healthCheck = asyncRoute(async (_req, res) => {
  try {
    await ensureShowcaseCatalog();
    const [profileCards, numberStyles] = await Promise.all([
      prisma.cosmetic.count({ where: { active: true, type: CosmeticType.PROFILE_CARD, sku: { in: ECONOMY.cosmeticShowcase.profileCards } } }),
      prisma.cosmetic.count({ where: { active: true, type: CosmeticType.NUMBER_STYLE, sku: { in: ECONOMY.cosmeticShowcase.numberStyles } } }),
    ]);
    const expectedProfileCards = ECONOMY.cosmeticShowcase.profileCards.length;
    const expectedNumberStyles = ECONOMY.cosmeticShowcase.numberStyles.length;
    const ready = profileCards === expectedProfileCards && numberStyles === expectedNumberStyles;
    const payload = {
      ...healthPayload(),
      catalog: { profileCards, numberStyles, expectedProfileCards, expectedNumberStyles, ready },
    };
    if (!ready) {
      res.status(503).json(payload);
      return;
    }
    res.json(payload);
  } catch (error: any) {
    res.status(503).json({ ...healthPayload(), databaseReady: false, error: 'Не удалось подготовить каталог магазина: ' + String(error?.message || error).slice(0, 180) });
  }
});
app.get('/health', healthCheck);
// Public API health endpoint lets the Mini App verify the reverse proxy reaches the API.
app.get('/api/health', healthCheck);

// Register the craft catalogue near the top-level routes so API deployment checks can
// verify this endpoint independently from the rest of the player UI.
app.get('/api/craft', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const grouped = await prisma.collectible.groupBy({ by: ['rarity'], where: { ownerId: user.id, status: ItemStatus.IN_COLLECTION }, _count: { _all: true } });
  const counts: Record<string, number> = {};
  for (const g of grouped) counts[g.rarity] = g._count._all;
  res.json({ recipes: craftRecipes, counts });
}));

app.get('/api/bootstrap', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [dbUser, used, recentRolls, tasks] = await prisma.$transaction(async tx => {
    await ensureCurrentTasks(tx, user.id);
    await unlockAchievements(tx, user.id);
    return Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: user.id } }),
      tx.roll.count({ where: { userId: user.id, createdAt: { gte: dayStart }, paid: false } }),
      tx.roll.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 8 }),
      tx.userTask.findMany({
        where: { userId: user.id, task: { active: true }, OR: [{ claimedAt: null }, { task: { kind: { not: TaskKind.EVENT } } }] }, include: { task: true },
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'asc' }],
      }),
    ]);
  });
  const vipActive = !!dbUser.vipUntil && dbUser.vipUntil > now;
  const dailyTotal = getSpinLimit(dbUser, now);
  const dailyLeft = Math.max(0, dailyTotal - Math.min(used, dailyTotal));
  const featured = await featuredMap([dbUser]);
  res.json({
    user: { ...serializeUser(dbUser), featured: featured.get(dbUser.id) || null },
    isAdmin: user.isAdmin,
    daily: { total: dailyTotal, used: Math.min(used, dailyTotal), remaining: dailyLeft + dbUser.extraSpins,
      baseRemaining: dailyLeft, bonusSpins: dbUser.extraSpins, paidSpinCost: ECONOMY.paidSpin.anon, resetAt: nextUtcDay(now) },
    rarityOdds,
    recentRolls,
    pendingRoll: recentRolls.find(roll => roll.status === RollStatus.PENDING) || null,
    tasks: tasks.map(t => ({ ...t, rewardSpins: t.task.rewardSpins, task: t.task })),
  });
}));

app.get('/api/profile', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const [dbUser, items, [rolls, sold, bought], rareItem, achievements, rareFound, activityDays, mythicFound, rarityKinds] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.collectible.count({ where: { ownerId: user.id, ...alive } }),
    Promise.all([
      prisma.roll.count({ where: { userId: user.id } }),
      prisma.listing.count({ where: { sellerId: user.id, status: 'SOLD' } }),
      prisma.listing.count({ where: { buyerId: user.id, status: 'SOLD' } }),
    ]),
    prisma.collectible.findFirst({ where: { ownerId: user.id, ...alive }, orderBy: { rarity: 'desc' } }),
    prisma.userAchievement.findMany({ where: { userId: user.id }, include: { achievement: true }, orderBy: { unlockedAt: 'desc' } }),
    prisma.roll.count({ where: { userId: user.id, status: RollStatus.SAVED, rarity: { in: ['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'] } } }),
    prisma.activityDay.count({ where: { userId: user.id } }),
    prisma.roll.count({ where: { userId: user.id, status: RollStatus.SAVED, rarity: 'MYTHIC' } }),
    prisma.collectible.findMany({ where: { ownerId: user.id, ...alive }, distinct: ['rarity'], select: { rarity: true } }),
  ]);
  const isVip = !!dbUser.vipUntil && dbUser.vipUntil > new Date();
  const featured = await featuredMap([dbUser]);
  res.json({ user: { ...serializeUser(dbUser), featured: featured.get(dbUser.id) || null }, stats: { rolls, items, sold, bought }, vipStats: isVip ? { rareFound, mythicFound, activityDays, collectionRate: Math.round(rarityKinds.length / 6 * 100) } : null, rareItem, achievements });
}));

app.get('/api/referrals', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const [count, rows] = await Promise.all([
    prisma.referral.count({ where: { inviterId: user.id } }),
    prisma.referral.findMany({ where: { inviterId: user.id }, orderBy: { createdAt: 'desc' }, take: 30, include: { invitee: { select: { telegramId: true, firstName: true, username: true, equippedNameStyle: true, equippedBadge: true, createdAt: true } } } }),
  ]);
  const botUsername = (process.env.BOT_USERNAME || '').replace(/^@/, '');
  const link = botUsername ? `https://t.me/${botUsername}?start=ref_${user.telegramId}` : '';
  const miniAppLink = botUsername ? `https://t.me/${botUsername}?startapp=ref_${user.telegramId}` : '';
  res.json({ count, link, miniAppLink, rewardPerInvite: 100, inviteeBonus: 25, referrals: rows.map(r => ({ id: r.id, username: r.invitee.username, firstName: r.invitee.firstName, equippedNameStyle: r.invitee.equippedNameStyle, equippedBadge: r.invitee.equippedBadge, isCreator: isAdminTelegramId(r.invitee.telegramId), joinedAt: r.invitee.createdAt })) });
}));

app.get('/api/history', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const take = Math.min(Math.max(Number(req.query.take) || 50, 1), 100);
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
  if (cursor) {
    const ownedCursor = await prisma.roll.findFirst({ where: { id: cursor, userId: user.id }, select: { id: true } });
    if (!ownedCursor) throw bad('Некорректная позиция истории');
  }
  const rows = await prisma.roll.findMany({
    where: { userId: user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > take;
  const rolls = rows.slice(0, take);
  res.json({ rolls, hasMore, nextCursor: hasMore ? rolls[rolls.length - 1]?.id || null : null });
}));

app.post('/api/rolls', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const idempotencyKey = idemSchema.parse(req.header('idempotency-key'));
  const request = z.object({ paid: z.boolean().default(false) }).parse(req.body || {});
  const outcome = await prisma.$transaction(async tx => {
    // Serialize all economy operations for this player, including two concurrent taps.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const prior = await tx.roll.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey } } });
    if (prior) {
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { anonBalance: true } });
      return { roll: prior, replayed: true, paid: prior.paid, spentAnon: 0, anonBalance: current.anonBalance };
    }

    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const pending = await tx.roll.count({ where: { userId: user.id, status: RollStatus.PENDING } });
    if (pending > 0) throw conflict('Сначала сохраните или пропустите текущий результат');

    const spinUser = await tx.user.findUniqueOrThrow({
      where: { id: user.id }, select: { vipUntil: true, anonBalance: true, extraSpins: true },
    });
    const used = await tx.roll.count({ where: { userId: user.id, createdAt: { gte: dayStart }, paid: false } });
    const dailyLimit = getSpinLimit(spinUser, now);
    let paid = false;
    let spentAnon = 0;

    // Daily allowance first, then earned bonus spins, then an explicitly confirmed paid spin.
    if (used < dailyLimit) {
      paid = false;
    } else if (spinUser.extraSpins > 0) {
      const consumed = await tx.user.updateMany({
        where: { id: user.id, extraSpins: { gt: 0 } }, data: { extraSpins: { decrement: 1 } },
      });
      if (consumed.count !== 1) throw conflict('Бонусная прокрутка уже использована. Обновите состояние.');
    } else {
      if (!request.paid) throw bad(`Бесплатные прокрутки закончились. Следующая стоит ${ECONOMY.paidSpin.anon} ANON.`);
      if (spinUser.anonBalance < ECONOMY.paidSpin.anon) throw bad('Недостаточно ANON для платной прокрутки. Пополните баланс.');
      spentAnon = ECONOMY.paidSpin.anon;
      paid = true;
      await addLedger(tx, user.id, -spentAnon, LedgerType.PAID_ROLL,
        `paid-roll:${idempotencyKey}`, undefined, `Платная прокрутка за ${spentAnon} ANON`);
    }

    // Every generated code is reserved by the Roll row, including skipped results.
    const reserved = await reserveCode(tx, pickRarity());
    const roll = await tx.roll.create({
      data: { userId: user.id, idempotencyKey, code: reserved.code, rarity: reserved.rarity, paid },
    });
    await advanceTasks(tx, user.id, TaskEvent.SPIN);
    await unlockAchievements(tx, user.id);
    await tx.actionLog.create({
      data: { userId: user.id, action: 'ROLL_CREATED', metadata: { rollId: roll.id, rarity: roll.rarity, paid, spentAnon } },
    });
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { anonBalance: true } });
    return { roll, replayed: false, paid, spentAnon, anonBalance: current.anonBalance };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.status(201).json(outcome);
}));

app.post('/api/rolls/:id/decision', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const decision = z.object({ action: z.enum(['SAVE', 'SKIP']) }).parse(req.body).action;
  const result = await prisma.$transaction(async tx => {
    const roll = await tx.roll.findFirst({ where: { id: req.params.id, userId: user.id } });
    if (!roll) throw notFound('Выпадение не найдено');
    if (roll.status !== RollStatus.PENDING) throw conflict('Результат уже обработан');
    const changed = await tx.roll.updateMany({ where: { id: roll.id, userId: user.id, status: RollStatus.PENDING }, data: { status: decision === 'SAVE' ? RollStatus.SAVED : RollStatus.SKIPPED } });
    if (changed.count !== 1) throw conflict('Результат уже обработан');
    let item = null;
    if (decision === 'SAVE') {
      item = await tx.collectible.create({ data: {
        code: roll.code, rarity: roll.rarity, source: 'ROLL', ownerId: user.id, originRollId: roll.id,
      } });
      await advanceTasks(tx, user.id, TaskEvent.SAVED_ITEM);
      if (['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'].includes(roll.rarity)) await advanceTasks(tx, user.id, TaskEvent.RARE_ITEM);
      await addXp(tx, user.id, 5);
      await unlockAchievements(tx, user.id);
    }
    await tx.actionLog.create({ data: { userId: user.id, action: decision === 'SAVE' ? 'ROLL_SAVED' : 'ROLL_SKIPPED', metadata: { rollId: roll.id, itemId: item?.id } } });
    return { roll: { ...roll, status: decision === 'SAVE' ? RollStatus.SAVED : RollStatus.SKIPPED }, item };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json(result);
}));

app.get('/api/collection', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const rarity = typeof req.query.rarity === 'string' && req.query.rarity !== 'ALL' ? req.query.rarity as Rarity : undefined;
  if (rarity && !Object.values(Rarity).includes(rarity)) throw bad('Неизвестная редкость');
  const sort = String(req.query.sort || 'newest');
  const take = req.query.take === undefined ? undefined : Number(req.query.take);
  if (take !== undefined && (!Number.isSafeInteger(take) || take < 1 || take > 100)) throw bad('Некорректное количество предметов');
  const orderBy: any = sort === 'oldest' ? { acquiredAt: 'asc' } : sort === 'rarity' ? [{ rarity: 'desc' }, { acquiredAt: 'desc' }] : sort === 'code' ? { code: 'asc' } : { acquiredAt: 'desc' };
  const items = await prisma.collectible.findMany({
    where: { ownerId: user.id, status: { in: [ItemStatus.IN_COLLECTION, ItemStatus.LISTED, ItemStatus.TRADE_LOCKED] }, ...(rarity ? { rarity } : {}), ...(req.query.favorites === 'true' ? { isFavorite: true } : {}) },
    include: { listings: { where: { status: ListingStatus.OPEN }, take: 1 } }, orderBy, ...(take ? { take } : {}),
  });
  res.json({ items: items.map(item => ({ ...item, listing: item.listings[0] || null, listings: undefined })) });
}));

app.patch('/api/items/:id/favorite', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const favorite = z.object({ favorite: z.boolean() }).parse(req.body).favorite;
  const changed = await prisma.collectible.updateMany({ where: { id: req.params.id, ownerId: user.id, status: ItemStatus.IN_COLLECTION }, data: { isFavorite: favorite } });
  if (!changed.count) throw notFound('Предмет не найден или сейчас заблокирован');
  await prisma.actionLog.create({ data: { userId: user.id, action: favorite ? 'ITEM_FAVORITED' : 'ITEM_UNFAVORITED', metadata: { itemId: req.params.id } } });
  res.json({ ok: true, favorite });
}));

app.get('/api/market', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await prisma.$transaction(tx => advanceTasks(tx, user.id, TaskEvent.MARKET_VISIT));
  const rarity = typeof req.query.rarity === 'string' && req.query.rarity !== 'ALL' ? req.query.rarity as Rarity : undefined;
  if (rarity && !Object.values(Rarity).includes(rarity)) throw bad('Неизвестная редкость');
  const min = req.query.min ? Number(req.query.min) : undefined;
  const max = req.query.max ? Number(req.query.max) : undefined;
  if ((min !== undefined && (!Number.isSafeInteger(min) || min < 0)) || (max !== undefined && (!Number.isSafeInteger(max) || max < 0)) || (min !== undefined && max !== undefined && min > max)) throw bad('Некорректный диапазон цены');
  const listings = await prisma.listing.findMany({
    where: { status: ListingStatus.OPEN, sellerId: { not: user.id },
      ...(min !== undefined ? { price: { gte: min } } : {}),
      ...(max !== undefined ? { price: { lte: max } } : {}),
      ...(rarity ? { item: { rarity } } : {}),
    },
    include: { item: true, seller: { select: { id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedNameStyle: true, equippedBadge: true } } },
    orderBy: { createdAt: 'desc' }, take: 100,
  });
  const own = await prisma.listing.findMany({ where: { sellerId: user.id, status: ListingStatus.OPEN }, include: { item: true }, orderBy: { createdAt: 'desc' } });
  res.json({ listings: listings.map(l => ({ ...l, seller: { ...l.seller, telegramId: undefined, isCreator: isAdminTelegramId(l.seller.telegramId) } })), ownListings: own, feePercent: MARKET_FEE_PERCENT });
}));

app.post('/api/market/listings', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const data = z.object({ itemId: z.string().min(1), price: z.number().int().min(1).max(1_000_000_000) }).parse(req.body);
  const listing = await prisma.$transaction(async tx => {
    const locked = await tx.collectible.updateMany({
      where: { id: data.itemId, ownerId: user.id, status: ItemStatus.IN_COLLECTION },
      data: { status: ItemStatus.LISTED },
    });
    if (locked.count !== 1) throw conflict('Этот предмет уже выставлен или недоступен');
    const result = await tx.listing.create({ data: { itemId: data.itemId, sellerId: user.id, price: data.price } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'MARKET_LISTED', metadata: { listingId: result.id, price: result.price } } });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.status(201).json({ listing });
}));

app.delete('/api/market/listings/:id', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await prisma.$transaction(async tx => {
    const listing = await tx.listing.findFirst({ where: { id: req.params.id, sellerId: user.id, status: ListingStatus.OPEN } });
    if (!listing) throw notFound('Активное объявление не найдено');
    await tx.listing.update({ where: { id: listing.id }, data: { status: ListingStatus.CANCELLED } });
    await tx.collectible.updateMany({ where: { id: listing.itemId, ownerId: user.id, status: ItemStatus.LISTED }, data: { status: ItemStatus.IN_COLLECTION } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'MARKET_LISTING_CANCELLED', metadata: { listingId: listing.id } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true });
}));

app.post('/api/market/listings/:id/buy', auth, asyncRoute(async (req, res) => {
  const buyer = me(req);
  const suppliedIdempotencyKey = idemSchema.parse(req.header('idempotency-key'));
  const idempotencyKey = `market-buy:${req.params.id}:${suppliedIdempotencyKey}`;
  const result = await prisma.$transaction(async tx => {
    const prior = await tx.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId: buyer.id, idempotencyKey } } });
    if (prior) {
      const existing = await tx.listing.findUnique({ where: { id: req.params.id }, include: { item: true } });
      return { listing: existing, replayed: true };
    }
    const listing = await tx.listing.findUnique({ where: { id: req.params.id }, include: { item: true } });
    if (!listing || listing.status !== ListingStatus.OPEN) throw conflict('Объявление уже недоступно');
    if (listing.sellerId === buyer.id) throw bad('Нельзя купить собственный предмет');
    const debited = await tx.user.updateMany({ where: { id: buyer.id, anonBalance: { gte: listing.price } }, data: { anonBalance: { decrement: listing.price } } });
    if (debited.count !== 1) throw bad('Недостаточно ANON');
    const closed = await tx.listing.updateMany({ where: { id: listing.id, status: ListingStatus.OPEN }, data: { status: ListingStatus.SOLD, buyerId: buyer.id, soldAt: new Date(), feeAmount: Math.floor(listing.price * MARKET_FEE_PERCENT / 100) } });
    if (closed.count !== 1) throw conflict('Предмет уже куплен другим игроком');
    const fee = Math.floor(listing.price * MARKET_FEE_PERCENT / 100);
    const sellerNet = listing.price - fee;
    const moved = await tx.collectible.updateMany({ where: { id: listing.itemId, ownerId: listing.sellerId, status: ItemStatus.LISTED }, data: { ownerId: buyer.id, status: ItemStatus.IN_COLLECTION, isFavorite: false, source: 'MARKET', acquiredAt: new Date() } });
    if (moved.count !== 1) throw conflict('Предмет больше не принадлежит продавцу или недоступен');
    const buyerNow = await tx.user.findUniqueOrThrow({ where: { id: buyer.id }, select: { anonBalance: true } });
    await tx.ledgerEntry.create({ data: { userId: buyer.id, delta: -listing.price, balanceAfter: buyerNow.anonBalance, type: LedgerType.MARKET_BUY, referenceId: listing.id, idempotencyKey, note: `Покупка ${listing.item.code}` } });
    await tx.user.update({ where: { id: listing.sellerId }, data: { anonBalance: { increment: sellerNet } } });
    const sellerNow = await tx.user.findUniqueOrThrow({ where: { id: listing.sellerId }, select: { anonBalance: true } });
    await tx.ledgerEntry.create({ data: { userId: listing.sellerId, delta: sellerNet, balanceAfter: sellerNow.anonBalance, type: LedgerType.MARKET_SELL, referenceId: listing.id, idempotencyKey: `sale:${listing.id}`, note: `Продажа ${listing.item.code}` } });
    if (fee > 0) await tx.platformLedger.create({ data: { listingId: listing.id, delta: fee, reason: 'MARKET_FEE' } });
    await advanceTasks(tx, listing.sellerId, TaskEvent.SELL_ITEM);
    await unlockAchievements(tx, listing.sellerId);
    await unlockAchievements(tx, buyer.id);
    await tx.actionLog.createMany({ data: [
      { userId: buyer.id, action: 'MARKET_PURCHASED', metadata: { listingId: listing.id, price: listing.price, fee } },
      { userId: listing.sellerId, action: 'MARKET_ITEM_SOLD', metadata: { listingId: listing.id, price: listing.price, sellerNet, fee } },
    ] });
    return { listing: { ...listing, status: ListingStatus.SOLD, buyerId: buyer.id }, replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
  res.json(result);
}));

app.get('/api/tasks', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await prisma.$transaction(tx => ensureCurrentTasks(tx, user.id));
  const tasks = await prisma.userTask.findMany({ where: { userId: user.id, task: { active: true }, OR: [{ claimedAt: null }, { task: { kind: { not: TaskKind.EVENT } } }] }, include: { task: true }, orderBy: [{ task: { period: 'asc' } }, { completedAt: 'desc' }] });
  res.json({ tasks });
}));

app.post('/api/tasks/:id/claim', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const result = await prisma.$transaction(async tx => {
    const task = await tx.userTask.findFirst({ where: { id: req.params.id, userId: user.id, task: { active: true } }, include: { task: true } });
    if (!task) throw notFound('Задание не найдено');
    if (task.task.kind !== TaskKind.EVENT) throw bad('Это задание нужно проверить отдельной кнопкой');
    if (!task.completedAt) throw bad('Задание ещё не выполнено');
    if (task.claimedAt) throw conflict('Награда уже получена');
    const updated = await tx.userTask.updateMany({ where: { id: task.id, claimedAt: null, completedAt: { not: null }, task: { active: true, kind: TaskKind.EVENT } }, data: { claimedAt: new Date() } });
    if (!updated.count) throw conflict('Награда уже получена');
    if (task.task.rewardAnon > 0) await addLedger(tx, user.id, task.task.rewardAnon, LedgerType.QUEST, `task:${task.id}`, task.id, `Задание: ${task.task.title}`);
    if (task.task.rewardSpins > 0) await tx.user.update({ where: { id: user.id }, data: { extraSpins: { increment: task.task.rewardSpins } } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TASK_REWARD_CLAIMED', metadata: { taskId: task.id, anon: task.task.rewardAnon, spins: task.task.rewardSpins } } });
    return { anon: task.task.rewardAnon, spins: task.task.rewardSpins };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true, reward: result });
}));

app.post('/api/tasks/:id/verify', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const task = await prisma.userTask.findFirst({ where: { id: req.params.id, userId: user.id, task: { active: true } }, include: { task: true } });
  if (!task) throw notFound('Задание не найдено');
  if (task.task.kind === TaskKind.EVENT) throw bad('Это задание выполняется игровыми действиями');
  if (task.claimedAt) return res.json({ ok: true, alreadyClaimed: true, reward: { anon: task.task.rewardAnon, spins: task.task.rewardSpins } });

  if (task.task.kind === TaskKind.BOT_START) {
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { botStartedAt: true } });
    if (!dbUser.botStartedAt) throw bad('Сначала откройте бота и нажмите /start, затем вернитесь сюда');
  } else {
    const chatId = task.task.targetChatId?.trim() || publicChannelChatId(task.task.targetUrl || '');
    if (!chatId) throw bad('Для проверки канала укажите публичную ссылку или Telegram ID канала в админ-панели');
    const bot = await telegramBotCall('getMe', {});
    let botMember: any;
    try {
      botMember = await telegramBotCall('getChatMember', { chat_id: chatId, user_id: bot.id });
    } catch {
      throw new HttpError(503, 'Не удалось проверить права бота в канале. Добавьте бота в канал администратором и проверьте Telegram ID канала.');
    }
    if (!['administrator', 'creator'].includes(botMember.status)) {
      throw new HttpError(503, 'Бот должен быть администратором указанного канала. Добавьте бота администратором и повторите проверку.');
    }
    const telegramUserId = Number(user.telegramId);
    if (!Number.isSafeInteger(telegramUserId)) throw bad('Не удалось безопасно определить Telegram ID пользователя');
    const member = await telegramBotCall('getChatMember', { chat_id: chatId, user_id: telegramUserId });
    const isMember = ['creator', 'administrator', 'member'].includes(member.status) || (member.status === 'restricted' && member.is_member === true);
    if (!isMember) throw bad('Подписка не найдена. Подпишитесь на канал и нажмите «Проверить» ещё раз.');
  }

  const result = await prisma.$transaction(async tx => {
    const updated = await tx.userTask.updateMany({ where: { id: task.id, userId: user.id, claimedAt: null, completedAt: null, task: { active: true, kind: { not: TaskKind.EVENT } } }, data: { completedAt: new Date(), claimedAt: new Date() } });
    if (!updated.count) throw conflict('Награда за это задание уже получена');
    if (task.task.rewardAnon > 0) await addLedger(tx, user.id, task.task.rewardAnon, LedgerType.QUEST, `task:${task.id}`, task.id, `Задание: ${task.task.title}`);
    if (task.task.rewardSpins > 0) await tx.user.update({ where: { id: user.id }, data: { extraSpins: { increment: task.task.rewardSpins } } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'VERIFIED_TASK_REWARD', metadata: { taskId: task.id, kind: task.task.kind, anon: task.task.rewardAnon, spins: task.task.rewardSpins } } });
    return { anon: task.task.rewardAnon, spins: task.task.rewardSpins };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true, verified: true, reward: result });
}));

app.get('/api/achievements', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const [all, unlocked] = await Promise.all([
    prisma.achievement.findMany({ where: { active: true }, orderBy: { threshold: 'asc' } }),
    prisma.userAchievement.findMany({ where: { userId: user.id }, select: { achievementId: true, unlockedAt: true } }),
  ]);
  const map = new Map(unlocked.map(x => [x.achievementId, x.unlockedAt]));
  res.json({ achievements: all.map(a => ({ ...a, unlockedAt: map.get(a.id) || null, unlocked: map.has(a.id) })) });
}));

app.get('/api/leaderboard', auth, asyncRoute(async (req, res) => {
  const type = String(req.query.by || 'anon');
  let ids: string[] = [];
  const scoreMap = new Map<string, number>();
  if (type === 'rare') {
    const grouped = await prisma.collectible.groupBy({ by: ['ownerId'], where: { ...alive, rarity: { in: ['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'] } }, _count: { _all: true }, orderBy: { _count: { ownerId: 'desc' } }, take: 100 });
    ids = grouped.map(g => g.ownerId);
    grouped.forEach(g => scoreMap.set(g.ownerId, g._count._all));
  } else if (type === 'activity') {
    const since = new Date(Date.now() - 7 * 86400000);
    const grouped = await prisma.roll.groupBy({ by: ['userId'], where: { createdAt: { gte: since } }, _count: { _all: true }, orderBy: { _count: { userId: 'desc' } }, take: 100 });
    ids = grouped.map(g => g.userId);
    grouped.forEach(g => scoreMap.set(g.userId, g._count._all));
  } else {
    const users = await prisma.user.findMany({ orderBy: [{ anonBalance: 'desc' }, { createdAt: 'asc' }], take: 100, select: { id: true } });
    ids = users.map(u => u.id);
    users.forEach(u => scoreMap.set(u.id, 0));
  }
  if (!ids.length) return res.json({ players: [] });
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedFrame: true, equippedNameStyle: true, equippedBadge: true, equippedCard: true, equippedNumberStyle: true, featuredItemId: true, level: true, anonBalance: true, hideFromTop: true, hideBalance: true, hideCollection: true, showCosmetics: true, _count: { select: { items: { where: alive }, achievements: true } } } });
  const featuredByUser = await featuredMap(users);
  const rareCounts = await prisma.collectible.groupBy({ by: ['ownerId'], where: { ownerId: { in: ids }, ...alive, rarity: { in: ['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'] } }, _count: { _all: true } });
  const index = new Map(ids.map((id, i) => [id, i]));
  const rareMap = new Map(rareCounts.map(x => [x.ownerId, x._count._all]));
  const players = users.sort((a, b) => (index.get(a.id) ?? 999) - (index.get(b.id) ?? 999)).map((u, i) => {
    const { hideFromTop, hideBalance, hideCollection, showCosmetics, featuredItemId, telegramId, ...rest } = u;
    const base = { rank: i + 1, ...rest, isCreator: isAdminTelegramId(telegramId), featured: hideCollection && u.id !== req.user?.id ? null : (featuredByUser.get(u.id) || null), rareCount: rareMap.get(u.id) || 0, score: type === 'anon' ? (hideBalance ? 0 : u.anonBalance) : (scoreMap.get(u.id) || 0), scoreHidden: type === 'anon' && hideBalance, isMe: u.id === req.user?.id };
    if (!showCosmetics) Object.assign(base, { equippedFrame: null, equippedNameStyle: null, equippedBadge: null, equippedCard: null, equippedNumberStyle: null });
    // Скрытые игроки остаются в рейтинге анонимно: ник, аватар и профиль не раскрываются.
    if (hideFromTop && u.id !== req.user?.id) return { ...base, id: `hidden-${i}`, hidden: true, username: null, firstName: 'Скрытый игрок', photoUrl: null, equippedFrame: null, equippedNameStyle: null, equippedBadge: null, equippedNumberStyle: null, featured: null, isCreator: false, anonBalance: 0, _count: { items: 0, achievements: 0 } };
    return { ...base, hiddenFromOthers: hideFromTop };
  });
  res.json({ players, type });
}));

app.get('/api/users/search', auth, asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').replace(/^@/, '').trim();
  if (q.length < 2) throw bad('Введите минимум 2 символа');
  const users = await prisma.user.findMany({
    where: { OR: [ { username: { contains: q, mode: 'insensitive' } }, { firstName: { contains: q, mode: 'insensitive' } } ] },
    select: { id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedNameStyle: true, equippedBadge: true, level: true }, take: 20,
  });
  res.json({ users: users.map(({ telegramId, ...u }) => ({ ...u, isCreator: isAdminTelegramId(telegramId) })) });
}));

app.get('/api/users/:id', auth, asyncRoute(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: {
    id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedFrame: true, equippedNameStyle: true, equippedBadge: true, equippedCard: true, equippedNumberStyle: true, featuredItemId: true, level: true, anonBalance: true, vipUntil: true, hideFromTop: true, hideBalance: true, hideCollection: true, showCosmetics: true,
    _count: { select: { items: { where: alive }, achievements: true } },
  } });
  if (!user) throw notFound('Игрок не найден');
  const self = user.id === req.user?.id;
  if (user.hideFromTop && !self) throw notFound('Игрок скрыл свой профиль');
  const [items, rareItem, tradeStats, achievements] = await Promise.all([
    prisma.collectible.findMany({ where: { ownerId: user.id, status: { in: [ItemStatus.IN_COLLECTION, ItemStatus.LISTED] } }, orderBy: [{ rarity: 'desc' }, { mintedAt: 'desc' }], take: 100 }),
    prisma.collectible.findFirst({ where: { ownerId: user.id, ...alive }, orderBy: { rarity: 'desc' } }),
    prisma.listing.count({ where: { OR: [{ sellerId: user.id, status: 'SOLD' }, { buyerId: user.id, status: 'SOLD' }] } }),
    prisma.userAchievement.findMany({ where: { userId: user.id }, include: { achievement: true }, orderBy: { unlockedAt: 'desc' }, take: 30 }),
  ]);
  const hideItems = user.hideCollection && !self;
  const featuredFor = await featuredMap([user]);
  const pub: any = { ...user, featuredItemId: undefined, featured: hideItems ? null : (featuredFor.get(user.id) || null), telegramId: undefined, isCreator: isAdminTelegramId(user.telegramId), isVip: !!user.vipUntil && user.vipUntil > new Date() };
  if (user.hideBalance && !self) pub.anonBalance = null;
  if (!user.showCosmetics && !self) Object.assign(pub, { equippedFrame: null, equippedNameStyle: null, equippedBadge: null, equippedCard: null, equippedNumberStyle: null });
  if (hideItems) pub._count = { ...user._count, items: 0 };
  res.json({ user: pub, items: hideItems ? [] : items, rareItem: hideItems ? null : rareItem, tradeStats, achievements, collectionHidden: hideItems });
}));

app.get('/api/trades', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const expired = await prisma.tradeOffer.findMany({ where: { OR: [{ senderId: user.id }, { recipientId: user.id }], status: { in: [TradeStatus.PROPOSED, TradeStatus.CONFIRMING] }, expiresAt: { lt: new Date() } }, include: { lines: true }, take: 100 });
  if (expired.length) await prisma.$transaction(async tx => {
    for (const offer of expired) {
      await tx.tradeOffer.updateMany({ where: { id: offer.id, status: { in: [TradeStatus.PROPOSED, TradeStatus.CONFIRMING] } }, data: { status: TradeStatus.EXPIRED } });
      await tx.collectible.updateMany({ where: { id: { in: offer.lines.map(line => line.itemId) }, status: ItemStatus.TRADE_LOCKED }, data: { status: ItemStatus.IN_COLLECTION } });
    }
  });
  const trades = await prisma.tradeOffer.findMany({
    where: { OR: [{ senderId: user.id }, { recipientId: user.id }] },
    include: { sender: { select: { id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedNameStyle: true, equippedBadge: true } }, recipient: { select: { id: true, telegramId: true, username: true, firstName: true, photoUrl: true, equippedNameStyle: true, equippedBadge: true } }, lines: { include: { item: true } } },
    orderBy: { createdAt: 'desc' }, take: 50,
  });
  res.json({ trades: trades.map(t => ({ ...t,
    sender: { ...t.sender, telegramId: undefined, isCreator: isAdminTelegramId(t.sender.telegramId) },
    recipient: { ...t.recipient, telegramId: undefined, isCreator: isAdminTelegramId(t.recipient.telegramId) },
  })) });
}));

app.post('/api/trades', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const data = z.object({ recipientId: z.string(), offeredItemIds: z.array(z.string()).min(1).max(10), requestedItemIds: z.array(z.string()).max(10).default([]), isGift: z.boolean().default(false), message: z.string().max(200).optional() }).parse(req.body);
  if (!data.isGift && !data.requestedItemIds.length) throw bad('Для обмена выберите предмет, который хотите получить, или включите режим подарка');
  if (data.recipientId === user.id) throw bad('Нельзя обмениваться с самим собой');
  if (new Set(data.offeredItemIds).size !== data.offeredItemIds.length || new Set(data.requestedItemIds).size !== data.requestedItemIds.length) throw bad('В списке есть повторяющиеся предметы');
  const trade = await prisma.$transaction(async tx => {
    const recipient = await tx.user.findUnique({ where: { id: data.recipientId }, select: { id: true } });
    if (!recipient) throw notFound('Игрок не найден');
    if (data.isGift && data.requestedItemIds.length) throw bad('Для подарка не указываются встречные предметы');
    if (data.requestedItemIds.length) {
      const availableRequested = await tx.collectible.count({ where: { id: { in: data.requestedItemIds }, ownerId: data.recipientId, status: ItemStatus.IN_COLLECTION } });
      if (availableRequested !== data.requestedItemIds.length) throw conflict('Один из запрошенных предметов больше недоступен');
    }
    const locked = await tx.collectible.updateMany({ where: { id: { in: data.offeredItemIds }, ownerId: user.id, status: ItemStatus.IN_COLLECTION }, data: { status: ItemStatus.TRADE_LOCKED } });
    if (locked.count !== data.offeredItemIds.length) throw conflict('Один или несколько ваших предметов недоступны');
    const offer = await tx.tradeOffer.create({ data: {
      senderId: user.id, recipientId: data.recipientId, message: data.message, isGift: data.isGift, requestedItemIds: data.requestedItemIds,
      expiresAt: new Date(Date.now() + 48 * 3600000),
      lines: { create: data.offeredItemIds.map(itemId => ({ itemId, side: TradeSide.SENDER })) },
    } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TRADE_CREATED', metadata: { tradeId: offer.id, recipientId: data.recipientId } } });
    return offer;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.status(201).json({ trade });
}));

app.post('/api/trades/:id/accept', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const requestedItemIds = z.object({ requestedItemIds: z.array(z.string()).max(10).default([]) }).parse(req.body).requestedItemIds;
  if (new Set(requestedItemIds).size !== requestedItemIds.length) throw bad('В списке есть повторяющиеся предметы');
  const trade = await prisma.$transaction(async tx => {
    const offer = await tx.tradeOffer.findUnique({ where: { id: req.params.id }, include: { lines: true } });
    if (!offer || offer.recipientId !== user.id) throw notFound('Предложение не найдено');
    if (offer.status !== TradeStatus.PROPOSED || offer.expiresAt < new Date()) throw conflict('Предложение уже недействительно');
    if (!offer.isGift && !requestedItemIds.length) throw bad('Выберите предметы для обмена');
    if (offer.isGift && requestedItemIds.length) throw bad('Для подарка ответные предметы не нужны');
    if (!offer.isGift && requestedItemIds.some(id => !offer.requestedItemIds.includes(id))) throw bad('Выбраны предметы, которые отправитель не запрашивал');
    if (requestedItemIds.length) {
      const locked = await tx.collectible.updateMany({ where: { id: { in: requestedItemIds }, ownerId: user.id, status: ItemStatus.IN_COLLECTION }, data: { status: ItemStatus.TRADE_LOCKED } });
      if (locked.count !== requestedItemIds.length) throw conflict('Один или несколько выбранных предметов недоступны');
      await tx.tradeLine.createMany({ data: requestedItemIds.map(itemId => ({ tradeId: offer.id, itemId, side: TradeSide.RECIPIENT })) });
    }
    const accepted = await tx.tradeOffer.update({ where: { id: offer.id }, data: { status: TradeStatus.CONFIRMING } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TRADE_ACCEPTED', metadata: { tradeId: offer.id, requestedItemIds } } });
    return accepted;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ trade });
}));

app.post('/api/trades/:id/reject', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await prisma.$transaction(async tx => {
    const offer = await tx.tradeOffer.findUnique({ where: { id: req.params.id }, include: { lines: true } });
    if (!offer || offer.recipientId !== user.id || offer.status !== TradeStatus.PROPOSED) throw notFound('Предложение не найдено');
    await tx.tradeOffer.update({ where: { id: offer.id }, data: { status: TradeStatus.REJECTED } });
    await tx.collectible.updateMany({ where: { id: { in: offer.lines.map(l => l.itemId) }, status: ItemStatus.TRADE_LOCKED }, data: { status: ItemStatus.IN_COLLECTION } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TRADE_REJECTED', metadata: { tradeId: offer.id } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true });
}));

app.post('/api/trades/:id/confirm', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const result = await prisma.$transaction(async tx => {
    const offer = await tx.tradeOffer.findUnique({ where: { id: req.params.id }, include: { lines: true } });
    if (!offer || ![offer.senderId, offer.recipientId].includes(user.id)) throw notFound('Обмен не найден');
    if (offer.status !== TradeStatus.CONFIRMING || offer.expiresAt < new Date()) throw conflict('Обмен уже недействителен');
    const now = new Date();
    const patch = offer.senderId === user.id ? { senderConfirmedAt: now } : { recipientConfirmedAt: now };
    const senderConfirmedAt = offer.senderId === user.id ? now : offer.senderConfirmedAt;
    const recipientConfirmedAt = offer.recipientId === user.id ? now : offer.recipientConfirmedAt;
    if (senderConfirmedAt && recipientConfirmedAt) {
      const senderItems = offer.lines.filter(x => x.side === TradeSide.SENDER).map(x => x.itemId);
      const recipientItems = offer.lines.filter(x => x.side === TradeSide.RECIPIENT).map(x => x.itemId);
      if (!senderItems.length || (!offer.isGift && !recipientItems.length)) throw bad('Для обмена нужны предметы с обеих сторон');
      const movedSender = await tx.collectible.updateMany({ where: { id: { in: senderItems }, ownerId: offer.senderId, status: ItemStatus.TRADE_LOCKED }, data: { ownerId: offer.recipientId, status: ItemStatus.IN_COLLECTION, isFavorite: false, source: offer.isGift ? 'GIFT' : 'TRADE', acquiredAt: now } });
      const movedRecipient = recipientItems.length ? await tx.collectible.updateMany({ where: { id: { in: recipientItems }, ownerId: offer.recipientId, status: ItemStatus.TRADE_LOCKED }, data: { ownerId: offer.senderId, status: ItemStatus.IN_COLLECTION, isFavorite: false, source: 'TRADE', acquiredAt: now } }) : { count: 0 };
      if (movedSender.count !== senderItems.length || movedRecipient.count !== recipientItems.length) throw conflict('Один из предметов больше не заблокирован за участником сделки');
      const completed = await tx.tradeOffer.update({ where: { id: offer.id }, data: { ...patch, status: TradeStatus.COMPLETED, completedAt: now } });
      await advanceTasks(tx, offer.senderId, TaskEvent.TRADE_COMPLETED);
      await advanceTasks(tx, offer.recipientId, TaskEvent.TRADE_COMPLETED);
      await addXp(tx, offer.senderId, 10);
      await addXp(tx, offer.recipientId, 10);
      await tx.actionLog.createMany({ data: [
        { userId: offer.senderId, action: 'TRADE_COMPLETED', metadata: { tradeId: offer.id, side: 'SENDER' } },
        { userId: offer.recipientId, action: 'TRADE_COMPLETED', metadata: { tradeId: offer.id, side: 'RECIPIENT' } },
      ] });
      return { trade: completed, completed: true };
    }
    const updated = await tx.tradeOffer.update({ where: { id: offer.id }, data: patch });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TRADE_CONFIRMED', metadata: { tradeId: offer.id } } });
    return { trade: updated, completed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json(result);
}));

app.post('/api/trades/:id/cancel', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await prisma.$transaction(async tx => {
    const offer = await tx.tradeOffer.findUnique({ where: { id: req.params.id }, include: { lines: true } });
    if (!offer || offer.senderId !== user.id || !([TradeStatus.PROPOSED, TradeStatus.CONFIRMING] as TradeStatus[]).includes(offer.status)) throw notFound('Активный обмен не найден');
    await tx.tradeOffer.update({ where: { id: offer.id }, data: { status: TradeStatus.CANCELLED } });
    await tx.collectible.updateMany({ where: { id: { in: offer.lines.map(l => l.itemId) }, status: ItemStatus.TRADE_LOCKED }, data: { status: ItemStatus.IN_COLLECTION } });
    await tx.actionLog.create({ data: { userId: user.id, action: 'TRADE_CANCELLED', metadata: { tradeId: offer.id } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true });
}));

const catalog = [
  { sku: 'VIP_30D', type: 'VIP', name: 'ANON VIP · 30 дней', description: 'VIP-значок, золотая рамка, темы и эффекты на 30 дней. Разовая оплата, без автопродления.', stars: 150, recurring: false },
  { sku: 'FRAME_GOLD', type: 'FRAME', name: 'Золотой контур', description: 'Золотая анимированная рамка профиля.', stars: 75 },
  { sku: 'THEME_AURORA', type: 'THEME', name: 'Аврора', description: 'Сине-фиолетовая тема интерфейса.', stars: 80 },
  { sku: 'EFFECT_GLITCH', type: 'EFFECT', name: 'Цифровой сдвиг', description: 'Цифровой эффект анимации прокрутки.', stars: 55 },
  { sku: 'BUNDLE_NIGHT', type: 'BUNDLE', name: 'Полуночный комплект', description: 'Золотая рамка, тема «Аврора» и цифровой сдвиг — все три предмета набора.', stars: 180 },
];

app.get('/api/shop', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await ensureShowcaseCatalog();
  const [owned, dbUser, cosmetics] = await Promise.all([
    prisma.userCosmetic.findMany({ where: { userId: user.id }, include: { cosmetic: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { vipUntil: true, equippedFrame: true, equippedTheme: true, equippedEffect: true, equippedNameStyle: true, equippedBadge: true, equippedCard: true, equippedNumberStyle: true } }),
    prisma.cosmetic.findMany({ where: { active: true, OR: [{ starsPrice: { gt: 0 } }, { owners: { some: { userId: user.id } } }] }, orderBy: { starsPrice: 'asc' } }),
  ]);
  const visibleCosmetics = cosmetics
    .filter(c =>
      c.type === CosmeticType.PROFILE_CARD ? ECONOMY.cosmeticShowcase.profileCards.includes(c.sku as any)
        : c.type === CosmeticType.NUMBER_STYLE ? ECONOMY.cosmeticShowcase.numberStyles.includes(c.sku as any)
        : true,
    )
    .map(c => {
      const showcase = COSMETIC_CATALOG.find(item => item.sku === c.sku);
      return showcase ? { ...c, showcaseClass: showcase.class, styleKey: showcase.styleKey } : c;
    });
  const ownedSkus = new Set(owned.map(x => x.cosmetic.sku));
  const vipUntil = dbUser.vipUntil;
  const now = new Date();
  const vipActive = !!vipUntil && vipUntil > now;
  const vipRenewable = !vipUntil || vipUntil <= new Date(now.getTime() + 3 * 86400000);
  const vip = catalog.find(p => p.sku === 'VIP_30D')!;
  const equippedBySlot: Partial<Record<CosmeticType, string | null>> = {
    FRAME: dbUser.equippedFrame, THEME: dbUser.equippedTheme, EFFECT: dbUser.equippedEffect, NAME_STYLE: dbUser.equippedNameStyle,
    BADGE: dbUser.equippedBadge, PROFILE_CARD: dbUser.equippedCard, NUMBER_STYLE: dbUser.equippedNumberStyle,
  };
  const products = [
    { ...vip, owned: vipActive, renewable: vipRenewable, equipped: false },
    ...visibleCosmetics.map(c => ({
      sku: c.sku, type: c.type, name: c.name, description: c.description, stars: c.starsPrice, preview: c.preview,
      recurring: false, owned: ownedSkus.has(c.sku) || (c.sku === 'BUNDLE_NIGHT' && ['FRAME_GOLD', 'THEME_AURORA', 'EFFECT_GLITCH'].every(x => ownedSkus.has(x))),
      requiresVip: c.sku.startsWith('VIP_'),
      equipped: c.type === 'BUNDLE' ? (ownedSkus.has('FRAME_GOLD') && ownedSkus.has('THEME_AURORA') && ownedSkus.has('EFFECT_GLITCH')) : equippedBySlot[c.type] === c.sku,
    })),
  ];
  res.json({ catalog: products, owned, vipUntil, vipActive, anonPacks, equipped: { frame: dbUser.equippedFrame, theme: dbUser.equippedTheme, effect: dbUser.equippedEffect, nameStyle: dbUser.equippedNameStyle, badge: dbUser.equippedBadge, card: dbUser.equippedCard, numberStyle: dbUser.equippedNumberStyle } });
}));

app.post('/api/cosmetics/equip', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const sku = z.object({ sku: z.string().min(2) }).parse(req.body).sku;
  const cosmetic = await prisma.cosmetic.findUnique({ where: { sku }, include: { owners: { where: { userId: user.id } } } });
  if (!cosmetic || !cosmetic.active || !cosmetic.owners.length) throw bad('Этот косметический предмет не принадлежит вам');
  const userData = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { vipUntil: true } });
  if (sku.startsWith('VIP_') && (!userData.vipUntil || userData.vipUntil < new Date())) throw bad('Требуется активная подписка VIP');
  const fieldByType: Partial<Record<CosmeticType, 'equippedFrame' | 'equippedTheme' | 'equippedEffect' | 'equippedNameStyle' | 'equippedBadge' | 'equippedCard' | 'equippedNumberStyle'>> = {
    FRAME: 'equippedFrame', THEME: 'equippedTheme', EFFECT: 'equippedEffect', NAME_STYLE: 'equippedNameStyle', BADGE: 'equippedBadge',
    PROFILE_CARD: 'equippedCard', NUMBER_STYLE: 'equippedNumberStyle',
  };
  const field = fieldByType[cosmetic.type];
  if (!field) throw bad('Этот предмет нельзя надеть отдельно');
  await prisma.user.update({ where: { id: user.id }, data: { [field]: sku } });
  await prisma.actionLog.create({ data: { userId: user.id, action: 'COSMETIC_EQUIPPED', metadata: { sku, field } } });
  res.json({ ok: true, sku, field });
}));

const slotFields: Record<string, 'equippedFrame' | 'equippedTheme' | 'equippedEffect' | 'equippedNameStyle' | 'equippedBadge' | 'equippedCard' | 'equippedNumberStyle'> = {
  frame: 'equippedFrame', theme: 'equippedTheme', effect: 'equippedEffect', nameStyle: 'equippedNameStyle', badge: 'equippedBadge',
  card: 'equippedCard', numberStyle: 'equippedNumberStyle',
};

app.post('/api/cosmetics/unequip', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const slot = z.object({ slot: z.enum(['frame', 'theme', 'effect', 'nameStyle', 'badge', 'card', 'numberStyle']) }).parse(req.body).slot;
  await prisma.user.update({ where: { id: user.id }, data: { [slotFields[slot]]: null } });
  res.json({ ok: true, slot });
}));

app.get('/api/settings', auth, asyncRoute(async (req, res) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: me(req).id } });
  res.json({ settings: { hideFromTop: u.hideFromTop, hideBalance: u.hideBalance, hideCollection: u.hideCollection, showCosmetics: u.showCosmetics } });
}));

app.patch('/api/settings', auth, asyncRoute(async (req, res) => {
  const data = z.object({ hideFromTop: z.boolean(), hideBalance: z.boolean(), hideCollection: z.boolean(), showCosmetics: z.boolean() }).partial().parse(req.body);
  const u = await prisma.user.update({ where: { id: me(req).id }, data });
  res.json({ settings: { hideFromTop: u.hideFromTop, hideBalance: u.hideBalance, hideCollection: u.hideCollection, showCosmetics: u.showCosmetics } });
}));

app.post('/api/payments/invoice', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  await ensureShowcaseCatalog();
  if (!process.env.BOT_TOKEN) throw new HttpError(503, 'Платежи не настроены: отсутствует BOT_TOKEN');
  const sku = z.object({ sku: z.string() }).parse(req.body).sku;
  const vipProduct = catalog.find(p => p.sku === 'VIP_30D')!;
  const cosmeticProduct = await prisma.cosmetic.findFirst({ where: { sku, active: true, starsPrice: { gt: 0 } } });
  const anonPack = anonPacks.find(p => p.sku === sku);
  const spaced = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const product: any = sku === 'VIP_30D' ? vipProduct : anonPack ? { sku: anonPack.sku, name: `${spaced(anonPack.anon)} ANON`, description: 'Внутриигровая валюта ANON ROLL. Зачисляется на баланс сразу после оплаты.', stars: anonPack.stars, recurring: false, type: 'ANON' } : cosmeticProduct ? { sku: cosmeticProduct.sku, name: cosmeticProduct.name, description: cosmeticProduct.description, stars: cosmeticProduct.starsPrice, recurring: false, type: cosmeticProduct.type } : null;
  if (!product) throw notFound('Товар не найден');
  const payload = `ar_${sku}_${user.telegramId}_${crypto.randomUUID().replace(/-/g, '')}`;
  const order = await prisma.$transaction(async tx => {
    // Abandoned invoices must not block repurchase forever. Old invoices are
    // rejected by pre_checkout_query once marked FAILED.
    await tx.paymentOrder.updateMany({
      where: { userId: user.id, sku, status: PaymentStatus.PENDING, createdAt: { lt: new Date(Date.now() - 20 * 60 * 1000) } },
      data: { status: PaymentStatus.FAILED },
    });
    const pending = await tx.paymentOrder.findFirst({ where: { userId: user.id, sku, status: PaymentStatus.PENDING }, select: { id: true } });
    if (pending) throw conflict('Счёт на этот товар уже создан. Завершите оплату или дождитесь отмены счёта.');
    if (sku === 'VIP_30D') {
      const activeVip = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { vipUntil: true } });
      if (activeVip.vipUntil && activeVip.vipUntil > new Date(Date.now() + 3 * 86400000)) throw conflict('VIP уже активен. Продление станет доступно за три дня до окончания.');
    } else if (!anonPack) {
      const existing = await tx.userCosmetic.findFirst({ where: { userId: user.id, cosmetic: { sku } } });
      if (existing) throw conflict('Этот предмет уже есть в вашей коллекции');
      if (sku === 'BUNDLE_NIGHT') {
        const ownedComponents = await tx.userCosmetic.count({ where: { userId: user.id, cosmetic: { sku: { in: ['FRAME_GOLD', 'THEME_AURORA', 'EFFECT_GLITCH'] } } } });
        if (ownedComponents === 3) throw conflict('Все предметы этого набора уже есть в вашей коллекции');
      }
    }
    return tx.paymentOrder.create({ data: { userId: user.id, sku, stars: product.stars, anonAmount: anonPack?.anon ?? null, payload } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const body: any = {
    title: product.name.slice(0, 32), description: product.description.slice(0, 255), payload,
    provider_token: '', currency: 'XTR', prices: [{ label: product.name, amount: product.stars }],
  };
  try {
    const response = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/createInvoiceLink`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json() as any;
    if (!response.ok || !data.ok || !data.result) throw new Error(data.description || 'Telegram не создал счёт');
    res.json({ invoiceUrl: data.result, orderId: order.id, product: { ...product, anon: anonPack?.anon || 0 } });
  } catch (error: any) {
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: PaymentStatus.FAILED } });
    throw new HttpError(502, `Не удалось создать счёт Telegram: ${error.message}`);
  }
}));

app.post('/api/payments/:id/cancel', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const changed = await prisma.paymentOrder.updateMany({
    where: { id: req.params.id, userId: user.id, status: PaymentStatus.PENDING },
    data: { status: PaymentStatus.FAILED },
  });
  res.json({ ok: true, cancelled: changed.count === 1 });
}));

async function telegramBotCall(method: string, payload: Record<string, unknown>) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new HttpError(503, 'На сервере не настроен BOT_TOKEN');
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000),
  });
  const data = await response.json() as any;
  if (!response.ok || !data.ok) throw new HttpError(502, data.description || `Telegram Bot API: ${method} failed`);
  return data.result;
}

app.post('/telegram/webhook', asyncRoute(async (req, res) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  const supplied = req.header('x-telegram-bot-api-secret-token') || '';
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  if (!secret || expectedBytes.length !== suppliedBytes.length || !crypto.timingSafeEqual(expectedBytes, suppliedBytes)) {
    return res.status(401).json({ ok: false });
  }
  if (!process.env.BOT_TOKEN) throw new HttpError(503, 'На сервере не настроен BOT_TOKEN');
  const update = req.body;
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let ok = false;
    let errorMessage = 'Счёт недействителен';
    try {
      const order = await prisma.paymentOrder.findUnique({ where: { payload: q.invoice_payload }, include: { user: true } });
      ok = !!order && order.status === PaymentStatus.PENDING && order.stars === q.total_amount && q.currency === 'XTR' && String(order.user.telegramId) === String(q.from.id) && order.payload.startsWith(`ar_${order.sku}_${order.user.telegramId}_`);
      if (!ok) errorMessage = 'Заказ не найден или параметры оплаты не совпадают';
    } catch { ok = false; }
    await telegramBotCall('answerPreCheckoutQuery', { pre_checkout_query_id: q.id, ok, ...(ok ? {} : { error_message: errorMessage }) });
    return res.json({ ok: true });
  }
  const message = update.message;
  if (message?.text && /^\/start(?:@\w+)?(?:\s|$)/i.test(message.text) && message.chat?.type === 'private' && message.from?.id) {
    const from = message.from;
    const telegramId = BigInt(from.id);
    const startMatch = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]+))?/i.exec(String(message.text).trim());
    const startPayload = startMatch?.[1] || '';
    const startedAt = new Date();
    await prisma.user.upsert({
      where: { telegramId },
      create: { telegramId, firstName: String(from.first_name || 'Игрок').slice(0, 64), lastName: from.last_name ? String(from.last_name).slice(0, 64) : null, username: from.username ? String(from.username).slice(0, 32) : null, botStartedAt: startedAt },
      update: {},
    });
    await prisma.user.updateMany({ where: { telegramId, botStartedAt: null }, data: { botStartedAt: startedAt } });
    await attributeReferral(telegramId, startPayload);
    const replyMarkup = process.env.MINI_APP_URL ? { inline_keyboard: [[{ text: 'Открыть ANON ROLL', web_app: { url: process.env.MINI_APP_URL } }]] } : undefined;
    await telegramBotCall('sendMessage', { chat_id: message.chat.id, text: 'Добро пожаловать в ANON ROLL — коллекционируй вымышленные цифровые номера +888.', ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
    return res.json({ ok: true });
  }
  if (message?.text === '/paysupport') {
    const support = process.env.SUPPORT_USERNAME ? ` Свяжитесь с @${process.env.SUPPORT_USERNAME}.` : ' Напишите в службу поддержки проекта.';
    await telegramBotCall('sendMessage', { chat_id: message.chat.id, text: `Поддержка по оплатам ANON ROLL.${support}` });
    return res.json({ ok: true });
  }
  const payment = message?.successful_payment;
  if (payment) {
    const order = await prisma.paymentOrder.findUnique({ where: { payload: payment.invoice_payload }, include: { user: true } });
    const chargeId = String(payment.telegram_payment_charge_id || '');
    if (!order || !chargeId || String(order.user.telegramId) !== String(message.from.id)
      || payment.currency !== 'XTR' || payment.total_amount !== order.stars
      || !order.payload.startsWith(`ar_${order.sku}_${order.user.telegramId}_`)) {
      return res.status(400).json({ ok: false, error: 'Payment/order mismatch' });
    }

    const granted = await prisma.$transaction(async tx => {
      // Telegram can redeliver the same successful_payment update. A charge is globally unique.
      const duplicateCharge = await tx.paymentOrder.findUnique({
        where: { telegramPaymentChargeId: chargeId }, select: { id: true },
      });
      if (duplicateCharge) return false;
      const changed = await tx.paymentOrder.updateMany({
        where: { id: order.id, userId: order.userId, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.PAID, telegramPaymentChargeId: chargeId, providerPaymentChargeId: payment.provider_payment_charge_id || null, paidAt: new Date() },
      });
      if (changed.count !== 1) return false;

      const pack = anonPacks.find(p => p.sku === order.sku);
      if (pack) {
        const anonAmount = order.anonAmount ?? pack.anon;
        await addLedger(tx, order.userId, anonAmount, LedgerType.ANON_PURCHASE, `stars:${order.id}`, order.id, `Покупка ${anonAmount} ANON за ${order.stars} Telegram Stars`);
      } else if (order.sku === 'VIP_30D') {
        const current = await tx.user.findUniqueOrThrow({ where: { id: order.userId }, select: { vipUntil: true } });
        const start = current.vipUntil && current.vipUntil > new Date() ? current.vipUntil : new Date();
        await tx.user.update({ where: { id: order.userId }, data: { vipUntil: new Date(start.getTime() + 30 * 86400000) } });
        for (const sku of ['VIP_FRAME', 'VIP_THEME', 'VIP_EFFECT', 'VIP_BADGE']) {
          const cosmetic = await tx.cosmetic.findUnique({ where: { sku } });
          if (cosmetic) await tx.userCosmetic.createMany({ data: [{ userId: order.userId, cosmeticId: cosmetic.id }], skipDuplicates: true });
        }
      } else {
        const skuToItems: Record<string, string[]> = {
          BUNDLE_NIGHT: ['FRAME_GOLD', 'THEME_AURORA', 'EFFECT_GLITCH'],
        };
        for (const sku of (skuToItems[order.sku] || [order.sku])) {
          const cosmetic = await tx.cosmetic.findUnique({ where: { sku } });
          if (cosmetic) await tx.userCosmetic.createMany({ data: [{ userId: order.userId, cosmeticId: cosmetic.id }], skipDuplicates: true });
        }
      }
      await tx.actionLog.create({ data: { userId: order.userId, action: 'STARS_PAYMENT_SUCCESS', metadata: { orderId: order.id, sku: order.sku, stars: order.stars, chargeId } } });
      return true;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (granted) {
      const pack = anonPacks.find(p => p.sku === order.sku);
      const confirmation = pack
        ? `Зачислено ${(order.anonAmount ?? pack.anon).toLocaleString('ru-RU')} ANON. Спасибо за покупку!`
        : `Оплата ${order.sku} успешно подтверждена. Товар зачислен в аккаунт ANON ROLL.`;
      await sendTelegramMessage(String(order.user.telegramId), confirmation).catch(error => {
        console.error('Payment confirmation message failed', error);
      });
    }
  }
  res.json({ ok: true });
}));

app.get('/api/transactions', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const [ledger, payments, marketHistory] = await Promise.all([
    prisma.ledgerEntry.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.paymentOrder.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, sku: true, stars: true, anonAmount: true, status: true, telegramPaymentChargeId: true, createdAt: true, paidAt: true } }),
    prisma.listing.findMany({
      where: { OR: [{ sellerId: user.id }, { buyerId: user.id }] },
      include: {
        item: true,
        seller: { select: { telegramId: true, username: true, firstName: true, equippedNameStyle: true, equippedBadge: true } },
        buyer: { select: { telegramId: true, username: true, firstName: true, equippedNameStyle: true, equippedBadge: true } },
      },
      orderBy: { createdAt: 'desc' }, take: 50,
    }),
  ]);
  const publicMarketHistory = marketHistory.map(entry => ({
    ...entry,
    seller: { ...entry.seller, isCreator: isAdminTelegramId(entry.seller.telegramId), telegramId: undefined },
    buyer: entry.buyer ? { ...entry.buyer, isCreator: isAdminTelegramId(entry.buyer.telegramId), telegramId: undefined } : null,
  }));
  res.json({ ledger, payments, marketHistory: publicMarketHistory });
}));

app.get('/api/admin/analytics', auth, requireAdmin, asyncRoute(async (_req, res) => {
  const since = new Date(Date.now() - 7 * 86400000);
  const [users, active, rolls, sold, trades, anonVolume, marketTurnover, vipPayments, recentActions] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { rolls: { some: { createdAt: { gte: since } } } } }),
    prisma.roll.count(),
    prisma.listing.count({ where: { status: ListingStatus.SOLD } }),
    prisma.tradeOffer.count({ where: { status: TradeStatus.COMPLETED } }),
    prisma.platformLedger.aggregate({ _sum: { delta: true } }),
    prisma.listing.aggregate({ where: { status: ListingStatus.SOLD }, _sum: { price: true } }),
    prisma.paymentOrder.count({ where: { sku: 'VIP_30D', status: PaymentStatus.PAID } }),
    prisma.actionLog.findMany({ orderBy: { createdAt: 'desc' }, take: 20, include: { user: { select: { telegramId: true, username: true, firstName: true, equippedNameStyle: true, equippedBadge: true } } } }),
  ]);
  res.json({ users, active7d: active, rolls, sales: sold, trades, marketFees: anonVolume._sum.delta || 0, marketTurnover: marketTurnover._sum.price || 0, vipPurchases: vipPayments,
    recentActions: recentActions.map(a => ({ ...a, user: a.user ? { ...a.user, isCreator: isAdminTelegramId(a.user.telegramId), telegramId: undefined } : null })) });
}));

app.get('/api/admin/tasks', auth, requireAdmin, asyncRoute(async (_req, res) => {
  res.json({ tasks: await prisma.taskDefinition.findMany({ include: { _count: { select: { userTasks: true } } }, orderBy: [{ period: 'asc' }, { createdAt: 'asc' }] }) });
}));
function isTelegramDeepLink(raw: string | null | undefined) {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && ['t.me', 'www.t.me', 'telegram.me', 'www.telegram.me'].includes(url.hostname.toLowerCase());
  } catch { return false; }
}
function publicChannelChatId(raw: string) {
  try {
    const url = new URL(raw);
    if (!isTelegramDeepLink(raw)) return '';
    const parts = url.pathname.split('/').filter(Boolean);
    const handle = parts[0] === 's' ? (parts[1] || '') : parts[0] || '';
    if (!handle || handle.startsWith('+') || handle === 'joinchat' || handle === 'c') return '';
    return `@${handle.replace(/^@/, '')}`;
  } catch { return ''; }
}
function isConfiguredBotLink(raw: string | null | undefined) {
  if (!raw || !isTelegramDeepLink(raw)) return false;
  const configured = (process.env.BOT_USERNAME || '').replace(/^@/, '').toLowerCase();
  if (!configured) return false;
  try {
    const url = new URL(raw);
    const path = url.pathname.split('/').filter(Boolean);
    return path.length === 1 && path[0].toLowerCase() === configured;
  } catch { return false; }
}

const adminTaskBaseSchema = z.object({
  code: z.string().min(2).max(64).regex(/^[A-Za-z0-9_-]+$/),
  title: z.string().min(2).max(80), description: z.string().min(1).max(500),
  kind: z.nativeEnum(TaskKind).default(TaskKind.EVENT),
  period: z.enum(['DAILY', 'WEEKLY']).default('DAILY'), event: z.nativeEnum(TaskEvent).default(TaskEvent.SPIN),
  goal: z.number().int().positive().max(100000).default(1),
  targetUrl: z.string().url().max(300).optional().nullable(),
  targetChatId: z.string().trim().regex(/^(@[A-Za-z0-9_]{5,32}|-100\d{5,})$/).max(100).optional().nullable(),
  rewardAnon: z.number().int().nonnegative().max(1000000), rewardSpins: z.number().int().nonnegative().max(1000).default(0), active: z.boolean().default(true),
});
const adminTaskSchema = adminTaskBaseSchema.superRefine((data, ctx) => {
  if (data.kind === TaskKind.CHANNEL_SUBSCRIPTION && (!data.targetUrl || !isTelegramDeepLink(data.targetUrl))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetUrl'], message: 'Укажите ссылку на канал Telegram (t.me). Для закрытого канала также укажите Telegram ID.' });
  if (data.kind === TaskKind.CHANNEL_SUBSCRIPTION && data.targetUrl && !publicChannelChatId(data.targetUrl) && !data.targetChatId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetChatId'], message: 'Для закрытой ссылки-приглашения укажите Telegram ID канала вида -100…' });
  if (data.kind === TaskKind.BOT_START && !isConfiguredBotLink(data.targetUrl)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetUrl'], message: 'Укажите ссылку именно на вашего бота из BOT_USERNAME в настройках сервера (https://t.me/имя_бота).' });
});
app.post('/api/admin/tasks', auth, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = adminTaskSchema.parse(req.body);
  const data = { ...parsed, targetUrl: parsed.targetUrl || null, targetChatId: parsed.targetChatId || null, period: parsed.kind === TaskKind.EVENT ? parsed.period : 'DAILY' as const, goal: parsed.kind === TaskKind.EVENT ? parsed.goal : 1 };
  const task = await prisma.taskDefinition.create({ data, include: { _count: { select: { userTasks: true } } } });
  res.status(201).json({ task });
}));
app.patch('/api/admin/tasks/:id', auth, requireAdmin, asyncRoute(async (req, res) => {
  const taskBefore = await prisma.taskDefinition.findUnique({ where: { id: req.params.id } });
  if (!taskBefore) throw notFound('Задание не найдено');
  const patchSchema = adminTaskBaseSchema.partial().omit({ code: true });
  const parsed = patchSchema.parse(req.body);
  const merged = { ...taskBefore, ...parsed };
  const kindChanged = !!parsed.kind && parsed.kind !== taskBefore.kind;
  if (merged.kind === TaskKind.CHANNEL_SUBSCRIPTION && (!merged.targetUrl || !isTelegramDeepLink(merged.targetUrl))) throw bad('Для задания на подписку укажите ссылку на канал Telegram (t.me)');
  if (merged.kind === TaskKind.CHANNEL_SUBSCRIPTION && merged.targetUrl && !publicChannelChatId(merged.targetUrl) && !merged.targetChatId) throw bad('Для закрытого канала по ссылке-приглашению укажите Telegram ID вида -100…');
  if (merged.kind === TaskKind.BOT_START && !isConfiguredBotLink(merged.targetUrl)) throw bad('Для задания на запуск укажите ссылку именно на вашего бота из BOT_USERNAME в настройках сервера (https://t.me/имя_бота)');
  const data: any = { ...parsed };
  if (kindChanged) {
    data.period = parsed.kind === TaskKind.EVENT ? (parsed.period || 'DAILY') : 'DAILY';
    data.goal = parsed.kind === TaskKind.EVENT ? (parsed.goal || 1) : 1;
  }
  if (parsed.kind && parsed.kind !== TaskKind.EVENT) { data.period = 'DAILY'; data.goal = 1; }
  if (Object.prototype.hasOwnProperty.call(parsed, 'targetUrl')) data.targetUrl = parsed.targetUrl || null;
  if (Object.prototype.hasOwnProperty.call(parsed, 'targetChatId')) data.targetChatId = parsed.targetChatId || null;
  const task = await prisma.$transaction(async tx => {
    if (kindChanged) {
      const assignedCount = await tx.userTask.count({ where: { taskId: taskBefore.id } });
      if (assignedCount > 0) throw conflict('Тип задания нельзя менять после того, как оно стало доступно игрокам. Создайте новое задание, чтобы сохранить историю и защиту от повторной награды.');
    }
    return tx.taskDefinition.update({ where: { id: req.params.id }, data: { ...data, ...(kindChanged ? { period: data.period || 'DAILY', goal: data.goal || 1 } : {}) }, include: { _count: { select: { userTasks: true } } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ task });
}));
app.delete('/api/admin/tasks/:id', auth, requireAdmin, asyncRoute(async (req, res) => {
  await prisma.$transaction(async tx => {
    const task = await tx.taskDefinition.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!task) throw notFound('Задание не найдено');
    await tx.userTask.deleteMany({ where: { taskId: task.id } });
    await tx.taskDefinition.delete({ where: { id: task.id } });
  });
  res.json({ ok: true });
}));
app.get('/api/admin/achievements', auth, requireAdmin, asyncRoute(async (_req, res) => {
  res.json({ achievements: await prisma.achievement.findMany({ orderBy: { threshold: 'asc' } }) });
}));
app.post('/api/admin/achievements', auth, requireAdmin, asyncRoute(async (req, res) => {
  const data = z.object({ code: z.string().min(2), title: z.string().min(2), description: z.string(), event: z.enum(['SPINS', 'SAVED', 'RARE', 'SOLD', 'BOUGHT', 'FULL_SET', 'ACTIVE_DAYS']), threshold: z.number().int().positive(), rewardAnon: z.number().int().nonnegative(), badge: z.string().max(8).optional(), active: z.boolean().default(true) }).parse(req.body);
  res.status(201).json({ achievement: await prisma.achievement.create({ data }) });
}));
app.patch('/api/admin/achievements/:id', auth, requireAdmin, asyncRoute(async (req, res) => {
  const data = z.object({ title: z.string().optional(), description: z.string().optional(), threshold: z.number().int().positive().optional(), rewardAnon: z.number().int().nonnegative().optional(), active: z.boolean().optional() }).parse(req.body);
  res.json({ achievement: await prisma.achievement.update({ where: { id: req.params.id }, data }) });
}));
app.get('/api/admin/cosmetics', auth, requireAdmin, asyncRoute(async (_req, res) => {
  res.json({ cosmetics: await prisma.cosmetic.findMany({ orderBy: { createdAt: 'desc' } }) });
}));
app.post('/api/admin/cosmetics', auth, requireAdmin, asyncRoute(async (req, res) => {
  const data = z.object({ sku: z.string().min(2).max(64).regex(/^[A-Za-z0-9_-]+$/), type: z.nativeEnum(CosmeticType), name: z.string().min(2).max(80), description: z.string().max(500), starsPrice: z.number().int().min(150).max(999), preview: z.string().max(80).optional() }).parse(req.body);
  res.status(201).json({ cosmetic: await prisma.cosmetic.create({ data }) });
}));
app.patch('/api/admin/cosmetics/:id', auth, requireAdmin, asyncRoute(async (req, res) => {
  const data = z.object({ name: z.string().min(2).optional(), description: z.string().optional(), starsPrice: z.number().int().min(150).max(999).optional(), active: z.boolean().optional(), preview: z.string().max(80).nullable().optional() }).refine(v => Object.keys(v).length > 0).parse(req.body);
  res.json({ cosmetic: await prisma.cosmetic.update({ where: { id: req.params.id }, data }) });
}));
app.get('/api/admin/platform-ledger', auth, requireAdmin, asyncRoute(async (_req, res) => {
  res.json({ rows: await prisma.platformLedger.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }) });
}));
app.get('/api/admin/listings', auth, requireAdmin, asyncRoute(async (_req, res) => {
  const listings = await prisma.listing.findMany({ where: { status: ListingStatus.OPEN }, include: { item: true, seller: { select: { id: true, telegramId: true, username: true, firstName: true, equippedNameStyle: true, equippedBadge: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  res.json({ listings: listings.map(l => ({ ...l, seller: { ...l.seller, isCreator: isAdminTelegramId(l.seller.telegramId), telegramId: undefined } })) });
}));
app.post('/api/admin/listings/:id/remove', auth, requireAdmin, asyncRoute(async (req, res) => {
  await prisma.$transaction(async tx => {
    const listing = await tx.listing.findFirst({ where: { id: req.params.id, status: ListingStatus.OPEN } });
    if (!listing) throw notFound('Активное объявление не найдено');
    const changed = await tx.listing.updateMany({ where: { id: listing.id, status: ListingStatus.OPEN }, data: { status: ListingStatus.CANCELLED } });
    if (!changed.count) throw conflict('Объявление уже закрыто');
    await tx.collectible.updateMany({ where: { id: listing.itemId, ownerId: listing.sellerId, status: ItemStatus.LISTED }, data: { status: ItemStatus.IN_COLLECTION } });
    await tx.actionLog.create({ data: { action: 'ADMIN_LISTING_REMOVED', metadata: { listingId: listing.id, sellerId: listing.sellerId } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true });
}));
app.get('/api/admin/payments', auth, requireAdmin, asyncRoute(async (_req, res) => {
  const payments = await prisma.paymentOrder.findMany({ include: { user: { select: { username: true, firstName: true, telegramId: true, equippedNameStyle: true, equippedBadge: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  res.json({ payments: payments.map(p => ({ ...p, anonAmount: p.anonAmount ?? anonPacks.find(pack => pack.sku === p.sku)?.anon ?? 0, user: { ...p.user, isCreator: isAdminTelegramId(p.user.telegramId), telegramId: String(p.user.telegramId) } })) });
}));
app.get('/api/admin/ledger', auth, requireAdmin, asyncRoute(async (req, res) => {
  const rows = await prisma.ledgerEntry.findMany({ include: { user: { select: { username: true, firstName: true, telegramId: true, equippedNameStyle: true, equippedBadge: true } } }, orderBy: { createdAt: 'desc' }, take: Math.min(Number(req.query.take) || 100, 500) });
  res.json({ rows: rows.map(r => ({ ...r, user: { ...r.user, isCreator: isAdminTelegramId(r.user.telegramId), telegramId: String(r.user.telegramId) } })) });
}));

// ---------- Профиль: номер на витрине ----------
app.post('/api/profile/featured', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const { itemId } = z.object({ itemId: z.string().min(1).nullable() }).parse(req.body);
  await prisma.$transaction(async tx => {
    // The same player-row lock is used by crafting and wallet operations.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    if (itemId) {
      const item = await tx.collectible.findFirst({ where: { id: itemId, ownerId: user.id, ...alive }, select: { id: true } });
      if (!item) throw notFound('Номер не найден в вашей коллекции');
    }
    await tx.user.update({ where: { id: user.id }, data: { featuredItemId: itemId } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const featured = (await featuredMap([{ id: user.id, featuredItemId: itemId }])).get(user.id) || null;
  res.json({ ok: true, featured });
}));

// ---------- Пополнение ANON за Stars ----------
app.get('/api/anon-packs', auth, (_req, res) => { res.json({ packs: anonPacks }); });

// ---------- Крафт редкостей ----------
app.post('/api/craft', auth, asyncRoute(async (req, res) => {
  const user = me(req);
  const data = z.object({ itemIds: z.array(z.string().min(1)).length(ECONOMY.craft.itemCount), requestId: z.string().min(8).max(100) }).parse(req.body);
  if (new Set(data.itemIds).size !== ECONOMY.craft.itemCount) throw bad('Выберите ровно 5 разных номеров');
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const prior = await tx.actionLog.findFirst({ where: { userId: user.id, action: 'CRAFT', metadata: { path: ['requestId'], equals: data.requestId } } });
    if (prior) return { ...((prior.metadata as any).result || {}), replayed: true };

    // Rapid duplicated submissions with different request IDs must not burn a second set.
    const recentCraft = await tx.actionLog.findFirst({
      where: { userId: user.id, action: 'CRAFT', createdAt: { gte: new Date(Date.now() - 3000) } },
      select: { id: true },
    });
    if (recentCraft) throw conflict('Кузница уже выполняет предыдущую попытку. Подождите несколько секунд.');

    const items = await tx.collectible.findMany({
      where: { id: { in: data.itemIds }, ownerId: user.id, status: ItemStatus.IN_COLLECTION },
    });
    if (items.length !== ECONOMY.craft.itemCount) throw conflict('Один или несколько номеров недоступны для крафта');
    const from = items[0].rarity;
    if (items.some(i => i.rarity !== from)) throw bad('Для крафта нужны пять номеров одной редкости');
    if (items.some(i => classifyDigits(digitsOf(i.code)) !== i.rarity)) throw bad('Редкость одного из номеров не совпадает с его комбинацией цифр');
    const recipe = craftRecipes.find(r => r.from === from);
    if (!recipe) throw bad('Номера максимальной редкости нельзя улучшить');

    const player = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { featuredItemId: true } });
    if (player.featuredItemId && data.itemIds.includes(player.featuredItemId)) {
      throw bad('Сначала снимите номер с витрины профиля, затем используйте его в крафте');
    }

    // Выбираем свободный номер следующей редкости до сжигания исходных.
    // Если свободных номеров нет, транзакция завершается без потерь.
    const reserved = await reserveCode(tx, recipe.next, recipe.next);
    if (classifyDigits(digitsOf(reserved.code)) !== recipe.next) throw conflict('Не удалось подобрать номер требуемой редкости');

    const success = crypto.randomInt(0, 10000) < recipe.chance * 100;
    const burned = await tx.collectible.updateMany({
      where: { id: { in: data.itemIds }, ownerId: user.id, status: ItemStatus.IN_COLLECTION },
      data: { status: ItemStatus.BURNED, isFavorite: false },
    });
    if (burned.count !== ECONOMY.craft.itemCount) throw conflict('Номера уже изменились. Обновите коллекцию.');

    const created = success
      ? await tx.collectible.create({ data: { code: reserved.code, rarity: reserved.rarity, source: 'CRAFT', ownerId: user.id } })
      : null;
    await addXp(tx, user.id, success ? 15 : 3);
    const out = JSON.parse(JSON.stringify({
      success, chance: recipe.chance, from, next: recipe.next,
      burnedIds: data.itemIds, item: created, keptId: null,
    }));
    await tx.actionLog.create({
      data: {
        userId: user.id, action: 'CRAFT',
        metadata: {
          requestId: data.requestId,
          itemIds: data.itemIds,
          inputCodes: items.map(i => i.code),
          chance: recipe.chance,
          resultCode: created?.code || null,
          resultRarity: created?.rarity || null,
          result: out,
        },
      },
    });
    return out;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
  res.json(result);
}));

// ---------- Админ: игроки, валюта, рассылки ----------
app.get('/api/admin/users', auth, requireAdmin, asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').replace(/^@/, '').trim().slice(0, 64);
  const numeric = /^\d{5,18}$/.test(q);
  const users = await prisma.user.findMany({
    where: q ? { OR: [
      { username: { contains: q, mode: 'insensitive' } },
      { firstName: { contains: q, mode: 'insensitive' } },
      ...(numeric ? [{ telegramId: BigInt(q) }] : []),
    ] } : {},
    orderBy: { createdAt: 'desc' }, take: 20,
    select: { id: true, telegramId: true, username: true, firstName: true, anonBalance: true, extraSpins: true, botStartedAt: true },
  });
  res.json({ users: users.map(u => ({ ...u, telegramId: String(u.telegramId), isCreator: isAdminTelegramId(u.telegramId), botStarted: !!u.botStartedAt, botStartedAt: undefined })) });
}));

app.post('/api/admin/adjust', auth, requireAdmin, asyncRoute(async (req, res) => {
  const admin = me(req);
  const data = z.object({
    userId: z.string().min(1), currency: z.enum(['ANON', 'SPINS']), action: z.enum(['ADD', 'REMOVE']),
    amount: z.number().int().positive().max(1_000_000_000), note: z.string().trim().max(100).optional(),
  }).parse(req.body);
  const result = await prisma.$transaction(async tx => {
    const target = await tx.user.findUnique({ where: { id: data.userId }, select: { id: true, anonBalance: true, extraSpins: true } });
    if (!target) throw notFound('Игрок не найден');
    let applied: number;
    if (data.currency === 'ANON') {
      applied = data.action === 'ADD' ? data.amount : -Math.min(data.amount, target.anonBalance);
      if (applied === 0) throw bad('У игрока нет ANON для списания');
      await addLedger(tx, target.id, applied, LedgerType.ADMIN_ADJUSTMENT, `admin:${crypto.randomUUID()}`, undefined, data.note || (applied > 0 ? 'Начисление от администрации' : 'Списание администрацией'));
    } else {
      applied = data.action === 'ADD' ? data.amount : -Math.min(data.amount, target.extraSpins);
      if (applied === 0) throw bad('У игрока нет бонусных прокруток для списания');
      await tx.user.update({ where: { id: target.id }, data: { extraSpins: { increment: applied } } });
    }
    await tx.actionLog.create({ data: { userId: admin.id, action: 'ADMIN_ADJUST', metadata: { targetId: target.id, currency: data.currency, applied, note: data.note ?? null } } });
    const after = await tx.user.findUniqueOrThrow({ where: { id: target.id }, select: { anonBalance: true, extraSpins: true } });
    return { applied, ...after };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ ok: true, ...result });
}));

async function sendTelegramMessage(chatId: string, text: string, replyMarkup?: unknown): Promise<{ ok: boolean; blocked?: boolean; description?: string }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!response) { await sleep(500); continue; }
    const body: any = await response.json().catch(() => ({}));
    if (response.ok && body.ok) return { ok: true };
    if (response.status === 429) { await sleep((Number(body?.parameters?.retry_after) || 2) * 1000 + 250); continue; }
    return { ok: false, blocked: response.status === 403, description: String(body?.description || response.status) };
  }
  return { ok: false, description: 'Telegram временно недоступен' };
}

function broadcastMarkup(b: { buttonText: string | null; buttonUrl: string | null }) {
  if (!b.buttonUrl) return undefined;
  if (b.buttonUrl === 'APP') {
    const url = process.env.MINI_APP_URL;
    return url ? { inline_keyboard: [[{ text: b.buttonText || 'Открыть ANON ROLL', web_app: { url } }]] } : undefined;
  }
  return { inline_keyboard: [[{ text: b.buttonText || 'Открыть', url: b.buttonUrl }]] };
}

async function runBroadcast(id: string) {
  let sent = 0, failed = 0, blocked = 0;
  try {
    const b = await prisma.broadcast.findUnique({ where: { id } });
    if (!b) return;
    const markup = broadcastMarkup(b);
    let cursor: string | undefined;
    for (;;) {
      const users = await prisma.user.findMany({
        where: b.audience === 'all' ? {} : { botStartedAt: { not: null } },
        orderBy: { id: 'asc' }, take: 200, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, telegramId: true },
      });
      if (!users.length) break;
      cursor = users[users.length - 1].id;
      for (const u of users) {
        const r = await sendTelegramMessage(String(u.telegramId), b.text, markup);
        if (r.ok) sent++; else if (r.blocked) blocked++; else failed++;
        await sleep(40);
      }
      await prisma.broadcast.update({ where: { id }, data: { sent, failed, blocked } });
    }
    await prisma.broadcast.update({ where: { id }, data: { sent, failed, blocked, status: 'DONE', finishedAt: new Date() } });
  } catch (error) {
    console.error('Broadcast failed', error);
    await prisma.broadcast.update({ where: { id }, data: { sent, failed, blocked, status: 'FAILED', finishedAt: new Date() } }).catch(() => undefined);
  }
}

app.get('/api/admin/broadcasts', auth, requireAdmin, asyncRoute(async (_req, res) => {
  const [broadcasts, started, all] = await Promise.all([
    prisma.broadcast.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
    prisma.user.count({ where: { botStartedAt: { not: null } } }),
    prisma.user.count(),
  ]);
  res.json({ broadcasts, audience: { started, all } });
}));

app.post('/api/admin/broadcasts', auth, requireAdmin, asyncRoute(async (req, res) => {
  const admin = me(req);
  if (!process.env.BOT_TOKEN) throw new HttpError(503, 'Бот не настроен: отсутствует BOT_TOKEN');
  const data = z.object({
    text: z.string().trim().min(1).max(3500),
    audience: z.enum(['started', 'all']).default('started'),
    button: z.enum(['none', 'app', 'url']).default('none'),
    buttonText: z.string().trim().min(1).max(40).optional(),
    buttonUrl: z.string().trim().url().max(300).refine(u => u.startsWith('https://'), 'Ссылка должна начинаться с https://').optional(),
    test: z.boolean().default(false),
  }).parse(req.body);
  if (data.button === 'url' && (!data.buttonText || !data.buttonUrl)) throw bad('Для кнопки укажите текст и ссылку');
  if (data.button === 'app' && !process.env.MINI_APP_URL) throw bad('MINI_APP_URL не настроен');
  const buttonUrl = data.button === 'app' ? 'APP' : data.button === 'url' ? data.buttonUrl! : null;
  const buttonText = data.button === 'none' ? null : (data.buttonText || null);
  if (data.test) {
    const result = await sendTelegramMessage(String(admin.telegramId), data.text, broadcastMarkup({ buttonText, buttonUrl }));
    if (!result.ok) throw bad(`Тест не отправлен: ${result.description || 'ошибка Telegram'}. Откройте бота и нажмите /start.`);
    res.json({ ok: true, test: true });
    return;
  }
  const running = await prisma.broadcast.count({ where: { status: 'RUNNING' } });
  if (running) throw conflict('Другая рассылка ещё идёт. Дождитесь завершения.');
  const total = await prisma.user.count({ where: data.audience === 'all' ? {} : { botStartedAt: { not: null } } });
  if (!total) throw bad('В выбранной аудитории пока никого нет');
  const broadcast = await prisma.broadcast.create({ data: { createdById: admin.id, text: data.text, buttonText, buttonUrl, audience: data.audience, total } });
  await prisma.actionLog.create({ data: { userId: admin.id, action: 'BROADCAST', metadata: { id: broadcast.id, total, audience: data.audience } } });
  void runBroadcast(broadcast.id);
  res.status(201).json({ broadcast });
}));

// Return JSON for missing API routes instead of Express' default HTML "Cannot GET" page.
// This also makes stale/misrouted API deployments diagnosable from the Mini App.
app.use('/api', (req, res) => res.status(404).json({
  error: 'API-маршрут не найден',
  method: req.method,
  path: req.originalUrl,
  service: 'anon-roll-api',
  build: API_BUILD,
  hint: 'Проверьте, что Web и API развернуты из одной версии main и Web проксирует /api к API-сервису.',
}));

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof z.ZodError) return res.status(400).json({ error: 'Некорректные данные', details: err.flatten() });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Повторный запрос или такой объект уже существует' });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Объект не найден' });
    if (err.code === 'P2034') return res.status(409).json({ error: 'Конфликт параллельных операций. Повторите действие.' });
  }
  const status = err instanceof HttpError ? err.status : (Number.isInteger(err?.status) && err.status >= 400 && err.status <= 599 ? err.status : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Внутренняя ошибка сервера' });
});

async function registerTelegramWebhook() {
  const configuredUrl = process.env.WEBHOOK_PUBLIC_URL || '';
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  if (!process.env.BOT_TOKEN || !configuredUrl.startsWith('https://') || configuredUrl.includes('example.com') || secret.length < 32 || secret.startsWith('replace-')) {
    console.warn('Telegram webhook не зарегистрирован: проверьте BOT_TOKEN, WEBHOOK_PUBLIC_URL (https) и TELEGRAM_WEBHOOK_SECRET');
    return;
  }
  try {
    // WEBHOOK_PUBLIC_URL may be entered as the host or as a complete webhook URL.
    // Normalize it to the route actually served by the API/Nginx.
    const normalized = new URL(configuredUrl);
    normalized.pathname = '/telegram/webhook';
    normalized.search = '';
    normalized.hash = '';
    const webhookUrl = normalized.toString();
    await telegramBotCall('setWebhook', { url: webhookUrl, secret_token: secret, allowed_updates: ['message', 'pre_checkout_query'], drop_pending_updates: false });
    console.log('Telegram webhook зарегистрирован:', webhookUrl);
  } catch (error: any) {
    console.error('Не удалось зарегистрировать Telegram webhook:', error.message);
  }
}

const server = app.listen(port, () => {
  console.log(`ANON ROLL API listening on :${port} (build ${API_BUILD})`);
  void registerTelegramWebhook();
  // Рассылка живёт в памяти процесса: после рестарта незавершённые помечаем как прерванные.
  void prisma.broadcast.updateMany({ where: { status: 'RUNNING' }, data: { status: 'FAILED', finishedAt: new Date() } }).catch(() => undefined);
});
process.on('SIGINT', async () => { server.close(); await prisma.$disconnect(); process.exit(0); });
process.on('SIGTERM', async () => { server.close(); await prisma.$disconnect(); process.exit(0); });
