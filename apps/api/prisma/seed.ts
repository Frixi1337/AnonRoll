import 'dotenv/config';
import { PrismaClient, TaskEvent, TaskPeriod, CosmeticType } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const tasks = [
    { code: 'DAILY_SPIN_3', title: 'Первые шаги', description: 'Сделайте 3 прокрутки сегодня.', period: TaskPeriod.DAILY, event: TaskEvent.SPIN, goal: 3, rewardAnon: 25, rewardSpins: 1 },
    { code: 'DAILY_SPIN_10', title: 'На удачу', description: 'Сделайте 10 прокруток сегодня.', period: TaskPeriod.DAILY, event: TaskEvent.SPIN, goal: 10, rewardAnon: 60, rewardSpins: 2 },
    { code: 'DAILY_SAVE_2', title: 'Коллекционер', description: 'Сохраните 2 номера в коллекцию.', period: TaskPeriod.DAILY, event: TaskEvent.SAVED_ITEM, goal: 2, rewardAnon: 35, rewardSpins: 1 },
    { code: 'DAILY_MARKET', title: 'На витрину', description: 'Загляните на внутриигровой рынок.', period: TaskPeriod.DAILY, event: TaskEvent.MARKET_VISIT, goal: 1, rewardAnon: 15, rewardSpins: 0 },
    { code: 'DAILY_RARE_1', title: 'Охота началась', description: 'Сохраните один предмет Rare или выше.', period: TaskPeriod.DAILY, event: TaskEvent.RARE_ITEM, goal: 1, rewardAnon: 55, rewardSpins: 1 },
    { code: 'WEEKLY_SPIN_50', title: 'Марафонец', description: 'Сделайте 50 прокруток за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.SPIN, goal: 50, rewardAnon: 250, rewardSpins: 5 },
    { code: 'WEEKLY_SAVE_15', title: 'Архивариус', description: 'Сохраните 15 предметов за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.SAVED_ITEM, goal: 15, rewardAnon: 200, rewardSpins: 3 },
    { code: 'WEEKLY_RARE_5', title: 'Редкий улов', description: 'Сохраните 5 предметов Rare или выше за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.RARE_ITEM, goal: 5, rewardAnon: 250, rewardSpins: 3 },
    { code: 'WEEKLY_TRADE', title: 'Договорились', description: 'Завершите один обмен.', period: TaskPeriod.WEEKLY, event: TaskEvent.TRADE_COMPLETED, goal: 1, rewardAnon: 100, rewardSpins: 2 },
    { code: 'WEEKLY_SELL', title: 'Первый бизнес', description: 'Продайте предмет на рынке.', period: TaskPeriod.WEEKLY, event: TaskEvent.SELL_ITEM, goal: 1, rewardAnon: 100, rewardSpins: 2 },
  ];
  for (const task of tasks) await prisma.taskDefinition.upsert({ where: { code: task.code }, create: task, update: task });

  const achievements = [
    { code: 'FIRST_ROLL', title: 'Первый импульс', description: 'Сделать первую прокрутку.', event: 'SPINS', threshold: 1, rewardAnon: 25, badge: '✦' },
    { code: 'ROLL_100', title: 'Сто попыток', description: 'Сделать 100 прокруток.', event: 'SPINS', threshold: 100, rewardAnon: 150, badge: '◈' },
    { code: 'FIRST_FIND', title: 'Первый экспонат', description: 'Сохранить первый номер.', event: 'SAVED', threshold: 1, rewardAnon: 25, badge: '◆' },
    { code: 'RARE_10', title: 'Охотник за редкостями', description: 'Собрать 10 предметов Rare или выше.', event: 'RARE', threshold: 10, rewardAnon: 300, badge: '✧' },
    { code: 'FIRST_SALE', title: 'Первая сделка', description: 'Продать первый предмет.', event: 'SOLD', threshold: 1, rewardAnon: 75, badge: '↗' },
    { code: 'FIRST_BUY', title: 'Покупатель', description: 'Купить первый предмет.', event: 'BOUGHT', threshold: 1, rewardAnon: 75, badge: '↙' },
    { code: 'FULL_RARITY_SET', title: 'Полный спектр', description: 'Собрать хотя бы по одному предмету каждой редкости.', event: 'FULL_SET', threshold: 6, rewardAnon: 500, badge: '✺' },
    { code: 'ACTIVE_7', title: 'Неделя в игре', description: 'Заходить в игру в течение 7 разных дней.', event: 'ACTIVE_DAYS', threshold: 7, rewardAnon: 100, badge: '◷' },
    { code: 'ACTIVE_30', title: 'Постоянный игрок', description: 'Заходить в игру в течение 30 разных дней.', event: 'ACTIVE_DAYS', threshold: 30, rewardAnon: 500, badge: '◉' },
  ];
  for (const achievement of achievements) await prisma.achievement.upsert({ where: { code: achievement.code }, create: achievement, update: achievement });

  const cosmetics = [
    { sku: 'FRAME_GOLD', type: CosmeticType.FRAME, name: 'Gold Circuit', description: 'Золотая рамка профиля.', starsPrice: 75, preview: 'gold' },
    { sku: 'THEME_AURORA', type: CosmeticType.THEME, name: 'Aurora', description: 'Сине-фиолетовая тема.', starsPrice: 80, preview: 'aurora' },
    { sku: 'EFFECT_GLITCH', type: CosmeticType.EFFECT, name: 'Glitch Shift', description: 'Цифровой эффект прокрутки.', starsPrice: 55, preview: 'glitch' },
    { sku: 'BUNDLE_NIGHT', type: CosmeticType.BUNDLE, name: 'Midnight Kit', description: 'Gold Circuit, тема Aurora и эффект Glitch Shift — все три предмета набора.', starsPrice: 180, preview: 'bundle' },
    { sku: 'VIP_FRAME', type: CosmeticType.FRAME, name: 'VIP · Solar Frame', description: 'Эксклюзивная рамка профиля ANON VIP.', starsPrice: 0, preview: 'vip-frame' },
    { sku: 'VIP_THEME', type: CosmeticType.THEME, name: 'VIP · Dark Matter', description: 'Эксклюзивная тема ANON VIP.', starsPrice: 0, preview: 'vip-theme' },
    { sku: 'VIP_EFFECT', type: CosmeticType.EFFECT, name: 'VIP · Stellar Pulse', description: 'Эксклюзивная анимация ANON VIP.', starsPrice: 0, preview: 'vip-effect' },
    { sku: 'VIP_BADGE', type: CosmeticType.BADGE, name: 'VIP · Insignia', description: 'Эксклюзивный значок ANON VIP.', starsPrice: 0, preview: 'vip-badge' },
  ];
  for (const cosmetic of cosmetics) await prisma.cosmetic.upsert({ where: { sku: cosmetic.sku }, create: cosmetic, update: cosmetic });
  console.log('Seed complete');
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
