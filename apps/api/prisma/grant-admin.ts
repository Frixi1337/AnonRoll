// Идемпотентно: VIP, вся косметика и баланс ровно 777 АНОН для каждого ID из ADMIN_TELEGRAM_IDS.
import { PrismaClient, LedgerType } from '@prisma/client';

const prisma = new PrismaClient();
const TARGET_BALANCE = 777;

async function main() {
  const ids = (process.env.ADMIN_TELEGRAM_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!ids.length) { console.log('ADMIN_TELEGRAM_IDS пуст, пропуск'); return; }
  const cosmetics = await prisma.cosmetic.findMany();
  // Титул Creator — только у администраторов из ADMIN_TELEGRAM_IDS.
  await prisma.user.updateMany({ where: { isCreator: true, telegramId: { notIn: ids.map(x => BigInt(x)) } }, data: { isCreator: false } });
  for (const raw of ids) {
    const telegramId = BigInt(raw);
    const user = await prisma.user.upsert({
      where: { telegramId }, update: {},
      create: { telegramId, firstName: 'Admin' },
    });
    const vipUntil = new Date(Date.now() + 10 * 365 * 86400000);
    if (!user.vipUntil || user.vipUntil < vipUntil) await prisma.user.update({ where: { id: user.id }, data: { vipUntil } });
    await prisma.user.update({ where: { id: user.id }, data: { isCreator: true } });
    await prisma.userCosmetic.createMany({ data: cosmetics.map(c => ({ userId: user.id, cosmeticId: c.id })), skipDuplicates: true });
    const already = await prisma.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: 'admin-grant-777' } } });
    const delta = TARGET_BALANCE - user.anonBalance;
    if (!already && delta !== 0) {
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { anonBalance: TARGET_BALANCE } }),
        prisma.ledgerEntry.create({ data: { userId: user.id, delta, balanceAfter: TARGET_BALANCE, type: LedgerType.ADMIN_ADJUSTMENT, idempotencyKey: "admin-grant-777", note: 'Выдача администратору: баланс 777' } }),
      ]);
    }
    console.log(`Админ ${raw}: VIP, косметика (${cosmetics.length}), баланс выдан один раз (${TARGET_BALANCE})`);
  }
}
main().finally(() => prisma.$disconnect());
