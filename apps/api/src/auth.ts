import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from './prisma';
import { addLedger, dayKey } from './game';
import { LedgerType, Prisma } from '@prisma/client';

declare global {
  namespace Express {
    interface Request { user?: { id: string; telegramId: bigint; isAdmin: boolean } }
  }
}

function parseTelegramUser(raw: string): any {
  const params = new URLSearchParams(raw);
  const rawUser = params.get('user');
  if (!rawUser) throw new Error('В initData отсутствует пользователь');
  return JSON.parse(rawUser);
}

export function validateInitData(initData: string, botToken: string, maxAgeSeconds: number) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!receivedHash || !Number.isFinite(authDate)) throw new Error('Некорректный initData');
  const age = Math.floor(Date.now() / 1000) - authDate;
  if (age < -60 || age > maxAgeSeconds) throw new Error('Сессия Telegram устарела. Перезапустите приложение.');

  const entries = [...params.entries()].filter(([key]) => key !== 'hash');
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  const a = Buffer.from(calculatedHash, 'hex');
  const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Не удалось подтвердить подпись Telegram');
  const user = parseTelegramUser(initData);
  if (!user?.id || !user?.first_name) throw new Error('Некорректный профиль Telegram');
  return user;
}

/**
 * Applies a one-time referral from either Telegram Mini App start_param or
 * the classic bot /start ref_<telegram_id> payload. Referral + both ledger credits
 * are committed together, so webhook retries cannot double-pay.
 */
export async function attributeReferral(inviteeTelegramId: bigint, rawPayload: string | null | undefined) {
  const match = /^ref_(\d{5,20})$/.exec(String(rawPayload || '').trim());
  if (!match) return false;
  const inviterTelegramId = BigInt(match[1]);
  if (inviterTelegramId === inviteeTelegramId) return false;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const [inviter, invitee] = await Promise.all([
          tx.user.findUnique({ where: { telegramId: inviterTelegramId }, select: { id: true } }),
          tx.user.findUnique({ where: { telegramId: inviteeTelegramId }, select: { id: true } }),
        ]);
        if (!inviter || !invitee) return false;
        const previous = await tx.referral.findUnique({ where: { inviteeId: invitee.id }, select: { id: true } });
        if (previous) return false;

        const referral = await tx.referral.create({
          data: { inviterId: inviter.id, inviteeId: invitee.id, reward: 100 },
        });
        await addLedger(tx, inviter.id, 100, LedgerType.REFERRAL,
          'referral:' + referral.id + ':inviter', referral.id, 'Награда за приглашение');
        await addLedger(tx, invitee.id, 25, LedgerType.REFERRAL,
          'referral:' + referral.id + ':invitee', referral.id, 'Бонус за регистрацию по приглашению');
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error: any) {
      // A concurrent /start and Mini App initData can race for the same invitee.
      if (error?.code === 'P2002') return false;
      if (error?.code === 'P2034' && attempt < 2) continue;
      throw error;
    }
  }
  return false;
}

export async function requireTelegram(req: Request, res: Response, next: NextFunction) {
  try {
    const initData = req.header('x-telegram-init-data') || '';
    let tgUser: any;
    if (process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_ENABLED === 'true' && initData.startsWith('dev:')) {
      const id = Number(initData.slice(4)) || Number(process.env.DEV_TELEGRAM_ID) || 100000001;
      tgUser = { id, first_name: 'Anon', last_name: 'Explorer', username: `player${id}`, photo_url: null };
    } else {
      if (!process.env.BOT_TOKEN) throw new Error('На сервере не настроен BOT_TOKEN');
      tgUser = validateInitData(initData, process.env.BOT_TOKEN, Number(process.env.INIT_DATA_MAX_AGE_SECONDS || 86400));
    }

    const telegramId = BigInt(tgUser.id);
    const dbUser = await prisma.user.upsert({
      where: { telegramId },
      create: {
        telegramId,
        firstName: String(tgUser.first_name).slice(0, 64),
        lastName: tgUser.last_name ? String(tgUser.last_name).slice(0, 64) : null,
        username: tgUser.username ? String(tgUser.username).slice(0, 32) : null,
        photoUrl: tgUser.photo_url || null,
      },
      update: {
        firstName: String(tgUser.first_name).slice(0, 64),
        lastName: tgUser.last_name ? String(tgUser.last_name).slice(0, 64) : null,
        username: tgUser.username ? String(tgUser.username).slice(0, 32) : null,
        photoUrl: tgUser.photo_url || null,
      },
      select: { id: true, telegramId: true, isCreator: true },
    });
    // Mini App startapp links carry signed start_param. Classic bot /start
    // referral payloads are attributed in the webhook handler.
    const params = new URLSearchParams(initData);
    const startParam = params.get('start_param') || params.get('startapp') || '';
    await attributeReferral(telegramId, startParam);
    const admins = (process.env.ADMIN_TELEGRAM_IDS || '').split(',').map(x => x.trim()).filter(Boolean);
    await prisma.activityDay.createMany({ data: [{ userId: dbUser.id, dayKey: dayKey() }], skipDuplicates: true });
    const isAdmin = admins.includes(String(tgUser.id));
    // Титул Creator выдаётся только администраторам из ADMIN_TELEGRAM_IDS и снимается, если ID убрали из списка.
    if (dbUser.isCreator !== isAdmin) await prisma.user.update({ where: { id: dbUser.id }, data: { isCreator: isAdmin } });
    req.user = { id: dbUser.id, telegramId: dbUser.telegramId, isAdmin };
    next();
  } catch (error: any) {
    res.status(401).json({ error: error.message || 'Ошибка авторизации Telegram' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Доступ только для администратора' });
  next();
}
