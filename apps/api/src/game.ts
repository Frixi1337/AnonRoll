import crypto from 'node:crypto';
import { Prisma, Rarity, RollStatus, TaskEvent, TaskPeriod, TaskKind, LedgerType } from '@prisma/client';

export const rarityOdds = [
  { key: 'COMMON', label: 'Обычная', chance: 60, color: '#9aa5b5' },
  { key: 'UNCOMMON', label: 'Необычная', chance: 22, color: '#55d6a5' },
  { key: 'RARE', label: 'Редкая', chance: 10, color: '#55a8ff' },
  { key: 'EPIC', label: 'Эпическая', chance: 5, color: '#b28aff' },
  { key: 'LEGENDARY', label: 'Легендарная', chance: 2.5, color: '#ffc45e' },
  { key: 'MYTHIC', label: 'Мифическая', chance: 0.5, color: '#ff72c8' },
] as const;

export function pickRarity(): Rarity {
  const draw = crypto.randomInt(0, 100000) / 1000;
  let cursor = 0;
  for (const tier of rarityOdds) {
    cursor += tier.chance;
    if (draw < cursor) return tier.key as Rarity;
  }
  return 'COMMON';
}

export function generateCode() {
  const digits = crypto.randomInt(0, 100_000_000).toString().padStart(8, '0');
  // +888 is a fictional in-game prefix; this string is never used for calls or Telegram accounts.
  // Реальные выпадения создаются в numbers.ts: цифры подбираются под редкость.
  return `+888 · ${digits.slice(0, 4)} ${digits.slice(4)}`;
}

export function dayKey(date = new Date()) { return date.toISOString().slice(0, 10); }
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1);
  return d.toISOString().slice(0, 10);
}
export function nextUtcDay(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
  return d.toISOString();
}

export async function addLedger(
  tx: Prisma.TransactionClient,
  userId: string,
  delta: number,
  type: LedgerType,
  idempotencyKey: string,
  referenceId?: string,
  note?: string,
) {
  if (delta === 0) return;

  // Serialize every wallet mutation on the player's row, not just roll/craft requests.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const changed = delta < 0
    ? await tx.user.updateMany({
        where: { id: userId, anonBalance: { gte: -delta } },
        data: { anonBalance: { decrement: -delta } },
      })
    : await tx.user.updateMany({
        where: { id: userId },
        data: { anonBalance: { increment: delta } },
      });
  if (changed.count !== 1) {
    throw Object.assign(new Error('Недостаточно ANON для этой операции'), { status: 400 });
  }

  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { anonBalance: true } });
  await tx.ledgerEntry.create({
    data: { userId, delta, balanceAfter: user.anonBalance, type, idempotencyKey, referenceId, note },
  });
}

export async function advanceTasks(tx: Prisma.TransactionClient, userId: string, event: TaskEvent, amount = 1) {
  const definitions = await tx.taskDefinition.findMany({ where: { active: true, kind: TaskKind.EVENT, event } });
  const now = new Date();
  for (const task of definitions) {
    const periodKey = task.kind !== TaskKind.EVENT ? 'ONCE' : task.period === TaskPeriod.DAILY ? dayKey(now) : weekKey(now);
    const existing = await tx.userTask.findUnique({ where: { userId_taskId_periodKey: { userId, taskId: task.id, periodKey } } });
    if (existing?.completedAt) continue;
    const updated = existing
      ? await tx.userTask.update({ where: { id: existing.id }, data: { progress: { increment: amount } } })
      : await tx.userTask.create({ data: { userId, taskId: task.id, periodKey, progress: amount } });
    if (updated.progress >= task.goal && !updated.completedAt) {
      await tx.userTask.update({ where: { id: updated.id }, data: { completedAt: now } });
    }
  }
}

export async function unlockAchievements(tx: Prisma.TransactionClient, userId: string) {
  const defs = await tx.achievement.findMany({ where: { active: true } });
  if (!defs.length) return;
  const [spins, saved, rare, sold, bought, allRarities, activeDays] = await Promise.all([
    tx.roll.count({ where: { userId } }),
    tx.collectible.count({ where: { originRoll: { userId } } }),
    tx.roll.count({ where: { userId, status: RollStatus.SAVED, rarity: { in: ['RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'] } } }),
    tx.listing.count({ where: { sellerId: userId, status: 'SOLD' } }),
    tx.listing.count({ where: { buyerId: userId, status: 'SOLD' } }),
    tx.collectible.findMany({ where: { ownerId: userId, status: { not: 'BURNED' } }, distinct: ['rarity'], select: { rarity: true } }),
    tx.activityDay.count({ where: { userId } }),
  ]);
  const stats: Record<string, number> = {
    SPINS: spins, SAVED: saved, RARE: rare, SOLD: sold, BOUGHT: bought,
    FULL_SET: allRarities.length, ACTIVE_DAYS: activeDays,
  };
  for (const achievement of defs) {
    if ((stats[achievement.event] ?? 0) < achievement.threshold) continue;
    const created = await tx.userAchievement.createMany({
      data: [{ userId, achievementId: achievement.id }], skipDuplicates: true,
    });
    if (created.count === 1 && achievement.rewardAnon > 0) {
      await addLedger(tx, userId, achievement.rewardAnon, LedgerType.ACHIEVEMENT,
        `achievement:${achievement.code}`, achievement.id, `Достижение: ${achievement.title}`);
    }
  }
}

export async function ensureCurrentTasks(tx: Prisma.TransactionClient, userId: string) {
  const definitions = await tx.taskDefinition.findMany({ where: { active: true } });
  const now = new Date();
  const rows = definitions.map(task => ({
    userId, taskId: task.id,
    periodKey: task.kind !== TaskKind.EVENT ? 'ONCE' : task.period === TaskPeriod.DAILY ? dayKey(now) : weekKey(now),
  }));
  if (rows.length) await tx.userTask.createMany({ data: rows, skipDuplicates: true });
}

export async function addXp(tx: Prisma.TransactionClient, userId: string, amount: number) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } });
  const xp = user.xp + amount;
  await tx.user.update({ where: { id: userId }, data: { xp, level: Math.floor(xp / 100) + 1 } });
}
