import 'dotenv/config';
import { PrismaClient, TaskEvent, TaskPeriod, CosmeticType } from '@prisma/client';
import { classifyDigits, digitsOf } from '../src/numbers';
const prisma = new PrismaClient();

// Разовая миграция: редкость старых номеров приводится к новой логике (редкость = серии цифр и зеркальность).
// Маркер в ActionLog гарантирует, что она выполнится ровно один раз.
async function reclassifyExisting() {
  const done = await prisma.actionLog.findFirst({ where: { action: 'RARITY_RECLASS_V1' }, select: { id: true } });
  if (done) return;
  const changed = { rolls: 0, items: 0 };
  for (const model of ['roll', 'collectible'] as const) {
    const table: any = (prisma as any)[model];
    let cursor: string | undefined;
    for (;;) {
      const rows: { id: string; code: string; rarity: string }[] = await table.findMany({ orderBy: { id: 'asc' }, take: 500, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, code: true, rarity: true } });
      if (!rows.length) break;
      cursor = rows[rows.length - 1].id;
      for (const row of rows) {
        const rarity = classifyDigits(digitsOf(row.code));
        if (rarity === row.rarity) continue;
        await table.update({ where: { id: row.id }, data: { rarity } });
        changed[model === 'roll' ? 'rolls' : 'items']++;
      }
    }
  }
  await prisma.actionLog.create({ data: { action: 'RARITY_RECLASS_V1', metadata: changed } });
  console.log('Rarity reclassified:', changed);
}

async function main() {
  const tasks = [
    { code: 'DAILY_SPIN_3', title: 'Первые шаги', description: 'Сделайте 3 прокрутки сегодня.', period: TaskPeriod.DAILY, event: TaskEvent.SPIN, goal: 3, rewardAnon: 25, rewardSpins: 1 },
    { code: 'DAILY_SPIN_10', title: 'На удачу', description: 'Сделайте 10 прокруток сегодня.', period: TaskPeriod.DAILY, event: TaskEvent.SPIN, goal: 10, rewardAnon: 60, rewardSpins: 2 },
    { code: 'DAILY_SAVE_2', title: 'Коллекционер', description: 'Сохраните 2 номера в коллекцию.', period: TaskPeriod.DAILY, event: TaskEvent.SAVED_ITEM, goal: 2, rewardAnon: 35, rewardSpins: 1 },
    { code: 'DAILY_MARKET', title: 'На витрину', description: 'Загляните на внутриигровой рынок.', period: TaskPeriod.DAILY, event: TaskEvent.MARKET_VISIT, goal: 1, rewardAnon: 15, rewardSpins: 0 },
    { code: 'DAILY_RARE_1', title: 'Охота началась', description: 'Сохраните один предмет «Редкая» или выше.', period: TaskPeriod.DAILY, event: TaskEvent.RARE_ITEM, goal: 1, rewardAnon: 55, rewardSpins: 1 },
    { code: 'WEEKLY_SPIN_50', title: 'Марафонец', description: 'Сделайте 50 прокруток за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.SPIN, goal: 50, rewardAnon: 250, rewardSpins: 5 },
    { code: 'WEEKLY_SAVE_15', title: 'Архивариус', description: 'Сохраните 15 предметов за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.SAVED_ITEM, goal: 15, rewardAnon: 200, rewardSpins: 3 },
    { code: 'WEEKLY_RARE_5', title: 'Редкий улов', description: 'Сохраните 5 предметов «Редкая» или выше за неделю.', period: TaskPeriod.WEEKLY, event: TaskEvent.RARE_ITEM, goal: 5, rewardAnon: 250, rewardSpins: 3 },
    { code: 'WEEKLY_TRADE', title: 'Договорились', description: 'Завершите один обмен.', period: TaskPeriod.WEEKLY, event: TaskEvent.TRADE_COMPLETED, goal: 1, rewardAnon: 100, rewardSpins: 2 },
    { code: 'WEEKLY_SELL', title: 'Первый бизнес', description: 'Продайте предмет на рынке.', period: TaskPeriod.WEEKLY, event: TaskEvent.SELL_ITEM, goal: 1, rewardAnon: 100, rewardSpins: 2 },
  ];
  for (const task of tasks) await prisma.taskDefinition.upsert({ where: { code: task.code }, create: task, update: task });

  const achievements = [
    { code: 'FIRST_ROLL', title: 'Первый импульс', description: 'Сделать первую прокрутку.', event: 'SPINS', threshold: 1, rewardAnon: 25, badge: '✦' },
    { code: 'ROLL_100', title: 'Сто попыток', description: 'Сделать 100 прокруток.', event: 'SPINS', threshold: 100, rewardAnon: 150, badge: '◈' },
    { code: 'FIRST_FIND', title: 'Первый экспонат', description: 'Сохранить первый номер.', event: 'SAVED', threshold: 1, rewardAnon: 25, badge: '◆' },
    { code: 'RARE_10', title: 'Охотник за редкостями', description: 'Собрать 10 предметов «Редкая» или выше.', event: 'RARE', threshold: 10, rewardAnon: 300, badge: '✧' },
    { code: 'FIRST_SALE', title: 'Первая сделка', description: 'Продать первый предмет.', event: 'SOLD', threshold: 1, rewardAnon: 75, badge: '↗' },
    { code: 'FIRST_BUY', title: 'Покупатель', description: 'Купить первый предмет.', event: 'BOUGHT', threshold: 1, rewardAnon: 75, badge: '↙' },
    { code: 'FULL_RARITY_SET', title: 'Полный спектр', description: 'Собрать хотя бы по одному предмету каждой редкости.', event: 'FULL_SET', threshold: 6, rewardAnon: 500, badge: '✺' },
    { code: 'ACTIVE_7', title: 'Неделя в игре', description: 'Заходить в игру в течение 7 разных дней.', event: 'ACTIVE_DAYS', threshold: 7, rewardAnon: 100, badge: '◷' },
    { code: 'ACTIVE_30', title: 'Постоянный игрок', description: 'Заходить в игру в течение 30 разных дней.', event: 'ACTIVE_DAYS', threshold: 30, rewardAnon: 500, badge: '◉' },
  ];
  for (const achievement of achievements) await prisma.achievement.upsert({ where: { code: achievement.code }, create: achievement, update: achievement });

  const cosmetics = [
    { sku: 'FRAME_GOLD', type: CosmeticType.FRAME, name: 'Золотой контур', description: 'Золотая рамка профиля.', starsPrice: 75, preview: 'gold' },
    { sku: 'THEME_AURORA', type: CosmeticType.THEME, name: 'Аврора', description: 'Сине-фиолетовая тема.', starsPrice: 80, preview: 'aurora' },
    { sku: 'EFFECT_GLITCH', type: CosmeticType.EFFECT, name: 'Цифровой сдвиг', description: 'Цифровой эффект прокрутки.', starsPrice: 55, preview: 'glitch' },
    { sku: 'BUNDLE_NIGHT', type: CosmeticType.BUNDLE, name: 'Полуночный комплект', description: 'Золотая рамка, тема «Аврора» и цифровой сдвиг — все три предмета набора.', starsPrice: 180, preview: 'bundle' },
    { sku: 'VIP_FRAME', type: CosmeticType.FRAME, name: 'VIP · Солнечная рамка', description: 'Эксклюзивная рамка профиля ANON VIP.', starsPrice: 0, preview: 'vip-frame' },
    { sku: 'VIP_THEME', type: CosmeticType.THEME, name: 'VIP · Тёмная материя', description: 'Эксклюзивная тема ANON VIP.', starsPrice: 0, preview: 'vip-theme' },
    { sku: 'VIP_EFFECT', type: CosmeticType.EFFECT, name: 'VIP · Звёздный импульс', description: 'Эксклюзивная анимация ANON VIP.', starsPrice: 0, preview: 'vip-effect' },
    { sku: 'VIP_BADGE', type: CosmeticType.BADGE, name: 'VIP · Знак отличия', description: 'Эксклюзивный значок ANON VIP.', starsPrice: 0, preview: 'vip-badge' },
    { sku: 'FRAME_CRIMSON', type: CosmeticType.FRAME, name: 'Алый суверен', description: 'Чёрно-красная рамка с пульсирующим алым контуром и металлическим бликом.', starsPrice: 199, preview: 'crimson' },
    { sku: 'FRAME_GLACIER', type: CosmeticType.FRAME, name: 'Ледяная корона', description: 'Ледяная рамка с холодным свечением и кристаллическими гранями.', starsPrice: 499, preview: 'glacier' },
    { sku: 'THEME_OBSIDIAN', type: CosmeticType.THEME, name: 'Обсидиановое величие', description: 'Глубокая обсидиановая палитра с красным неоновым акцентом.', starsPrice: 249, preview: 'obsidian' },
    { sku: 'THEME_ASTRAL', type: CosmeticType.THEME, name: 'Астральный фиолет', description: 'Насыщенная фиолетовая тема с мягкими космическими переливами.', starsPrice: 399, preview: 'astral' },
    { sku: 'EFFECT_NEBULA', type: CosmeticType.EFFECT, name: 'Двигатель туманности', description: 'Многослойное сияние и частицы вокруг игровых результатов.', starsPrice: 399, preview: 'nebula' },
    { sku: 'EFFECT_ICE', type: CosmeticType.EFFECT, name: 'Абсолютный ноль', description: 'Холодное динамическое свечение для экранов и результатов.', starsPrice: 699, preview: 'ice' },
    { sku: 'BADGE_ROYAL', type: CosmeticType.BADGE, name: 'Королевский герб', description: 'Премиальный знак коллекционера.', starsPrice: 599, preview: 'royal' },
    { sku: 'BADGE_CRIMSON', type: CosmeticType.BADGE, name: 'Алый герб', description: 'Металлическая эмблема с чёрно-красным свечением.', starsPrice: 299, preview: 'badge-crimson' },
    { sku: 'BADGE_GLACIER', type: CosmeticType.BADGE, name: 'Ледяной знак', description: 'Кристальная эмблема с холодным голубым ореолом.', starsPrice: 799, preview: 'badge-glacier' },
    { sku: 'NAME_STYLE_CRIMSON', type: CosmeticType.NAME_STYLE, name: 'Алый импульс', description: 'Чёрно-красный градиент с аккуратным неоновым свечением.', starsPrice: 150, preview: 'name-crimson' },
    { sku: 'NAME_STYLE_NEON', type: CosmeticType.NAME_STYLE, name: 'Фиолетовый неон', description: 'Электрический фиолетовый градиент с мягкой анимацией.', starsPrice: 249, preview: 'name-neon' },
    { sku: 'NAME_STYLE_GOLD', type: CosmeticType.NAME_STYLE, name: 'Королевское золото', description: 'Золотой металлический перелив с эффектом полированного металла.', starsPrice: 499, preview: 'name-gold' },
    { sku: 'NAME_STYLE_ICE', type: CosmeticType.NAME_STYLE, name: 'Ледяной неон', description: 'Холодный голубой градиент с ледяным свечением.', starsPrice: 699, preview: 'name-ice' },
    { sku: 'NAME_STYLE_COSMIC', type: CosmeticType.NAME_STYLE, name: 'Космическая корона', description: 'Многоцветный спектральный градиент с расширенным анимированным свечением.', starsPrice: 999, preview: 'name-cosmic' },
    // Официальная витрина карточек профиля: 12 ступеней от базовой до флагманской.
    { sku: 'CARD_MIDNIGHT', type: CosmeticType.PROFILE_CARD, name: 'Полночь', description: 'Ночное индиго, звёздная пыль и мягкий диагональный блик.', starsPrice: 150, preview: 'card-midnight' },
    { sku: 'CARD_CRIMSON', type: CosmeticType.PROFILE_CARD, name: 'Багровая сталь', description: 'Матовый чёрный металл с пульсирующей багровой кромкой.', starsPrice: 199, preview: 'card-crimson' },
    { sku: 'CARD_NEON', type: CosmeticType.PROFILE_CARD, name: 'Ультрафиолет', description: 'Фиолетовая неоновая сетка до линии горизонта.', starsPrice: 249, preview: 'card-neon' },
    { sku: 'CARD_EMERALD', type: CosmeticType.PROFILE_CARD, name: 'Изумрудный дым', description: 'Три слоя зелёного дыма и мятная световая кромка.', starsPrice: 299, preview: 'card-emerald' },
    { sku: 'CARD_SAKURA', type: CosmeticType.PROFILE_CARD, name: 'Сакура', description: 'Ветвь сакуры и медленно падающие розовые лепестки.', starsPrice: 349, preview: 'card-sakura' },
    { sku: 'CARD_ROYAL', type: CosmeticType.PROFILE_CARD, name: 'Золотая жила', description: 'Чёрный мрамор с тонкими золотыми прожилками и фольговым бликом.', starsPrice: 399, preview: 'card-royal' },
    { sku: 'CARD_GLACIER', type: CosmeticType.PROFILE_CARD, name: 'Ледяной кристалл', description: 'Матовые стеклянные грани, голубые блики и иней.', starsPrice: 449, preview: 'card-glacier' },
    { sku: 'CARD_AURORA', type: CosmeticType.PROFILE_CARD, name: 'Северное сияние', description: 'Три ленты полярного сияния над силуэтом гор.', starsPrice: 549, preview: 'card-aurora' },
    { sku: 'CARD_INFERNO', type: CosmeticType.PROFILE_CARD, name: 'Раскалённая лава', description: 'Светящиеся трещины базальта, искры и жаркое марево.', starsPrice: 649, preview: 'card-inferno' },
    { sku: 'CARD_CYBER', type: CosmeticType.PROFILE_CARD, name: 'Неоновый дождь', description: 'Косые струи дождя и отражения циана с фуксией.', starsPrice: 749, preview: 'card-cyber' },
    { sku: 'CARD_HOLO', type: CosmeticType.PROFILE_CARD, name: 'Голограмма', description: 'Радужная фольга, гильоше и волна света при открытии профиля.', starsPrice: 849, preview: 'card-holo' },
    { sku: 'CARD_VOID', type: CosmeticType.PROFILE_CARD, name: 'Чёрная дыра', description: 'Диск аккреции золота и фиолета с линзирующей дугой.', starsPrice: 999, preview: 'card-void' },
    // Дополнительные рамки, темы, эффекты и знаки — во всех разделах магазина есть выбор.
    { sku: 'FRAME_OBSIDIAN', type: CosmeticType.FRAME, name: 'Обсидиановый обод', description: 'Графитовая рамка с фиолетовым свечением по граням.', starsPrice: 299, preview: 'obsidian-frame' },
    { sku: 'FRAME_AMETHYST', type: CosmeticType.FRAME, name: 'Аметистовая корона', description: 'Кристальная сиреневая рамка с мерцающими гранями.', starsPrice: 499, preview: 'amethyst' },
    { sku: 'FRAME_ARCTIC', type: CosmeticType.FRAME, name: 'Арктический свет', description: 'Холодное бирюзовое кольцо с ледяными бликами.', starsPrice: 699, preview: 'arctic' },
    { sku: 'THEME_MIDNIGHT', type: CosmeticType.THEME, name: 'Синяя полночь', description: 'Глубокая ночная тема с сапфировыми акцентами.', starsPrice: 299, preview: 'midnight' },
    { sku: 'THEME_CELESTIAL', type: CosmeticType.THEME, name: 'Небесный атлас', description: 'Звёздно-синяя палитра с мягким золотым свечением.', starsPrice: 499, preview: 'celestial' },
    { sku: 'THEME_EMBER', type: CosmeticType.THEME, name: 'Жаркое затмение', description: 'Тёмная огненная тема с янтарными акцентами.', starsPrice: 699, preview: 'ember' },
    { sku: 'EFFECT_CHROMA', type: CosmeticType.EFFECT, name: 'Хроматический импульс', description: 'Переливающиеся бирюзовые и фиолетовые вспышки.', starsPrice: 299, preview: 'chroma' },
    { sku: 'EFFECT_VOID', type: CosmeticType.EFFECT, name: 'Эхо пустоты', description: 'Тёмная аура с фиолетовой энергией и частицами.', starsPrice: 499, preview: 'void' },
    { sku: 'EFFECT_METEOR', type: CosmeticType.EFFECT, name: 'Метеорный след', description: 'Золотистые искры и огненный след вокруг результата.', starsPrice: 799, preview: 'meteor' },
    { sku: 'BADGE_PHOENIX', type: CosmeticType.BADGE, name: 'Герб Феникса', description: 'Золотой знак возрождения в алом ореоле.', starsPrice: 399, preview: 'phoenix' },
    { sku: 'BADGE_ORBIT', type: CosmeticType.BADGE, name: 'Орбитальный знак', description: 'Сапфировая эмблема с кольцами орбиты.', starsPrice: 599, preview: 'orbit' },
    { sku: 'BADGE_CROWN', type: CosmeticType.BADGE, name: 'Корона коллекционера', description: 'Полированный золотой знак редкого коллекционера.', starsPrice: 799, preview: 'crown' },
    { sku: 'NAME_STYLE_PLASMA', type: CosmeticType.NAME_STYLE, name: 'Плазменный поток', description: 'Живой градиент фуксии, индиго и электрического циана.', starsPrice: 399, preview: 'name-plasma' },
    { sku: 'NAME_STYLE_SILVER', type: CosmeticType.NAME_STYLE, name: 'Серебряный хром', description: 'Холодный металлический блеск и мягкий световой пробег.', starsPrice: 599, preview: 'name-silver' },
    { sku: 'NAME_STYLE_CELESTIAL', type: CosmeticType.NAME_STYLE, name: 'Звёздный титул', description: 'Сочетание лунного золота и небесного сапфира.', starsPrice: 899, preview: 'name-celestial' },
    // Новая коллекция карточек профиля: каждая имеет отдельный фон и анимацию.
    { sku: 'CARD_VOID', type: CosmeticType.PROFILE_CARD, name: 'Пустотный дворец', description: 'Чёрно-фиолетовая бездна, орбитальные кольца и мерцающие звёзды.', starsPrice: 399, preview: 'card-void' },
    { sku: 'CARD_PHOENIX', type: CosmeticType.PROFILE_CARD, name: 'Восхождение Феникса', description: 'Огненно-алый фон, золотые перья света и летящие искры.', starsPrice: 499, preview: 'card-phoenix' },
    { sku: 'CARD_AQUA', type: CosmeticType.PROFILE_CARD, name: 'Бездна океана', description: 'Глубокая бирюза, световые волны и пузырьки подводного мира.', starsPrice: 599, preview: 'card-aqua' },
    { sku: 'CARD_ORACLE', type: CosmeticType.PROFILE_CARD, name: 'Золотой оракул', description: 'Аметистовая геометрия, тонкая золотая сетка и древний блеск.', starsPrice: 699, preview: 'card-oracle' },
    { sku: 'CARD_CELESTIAL', type: CosmeticType.PROFILE_CARD, name: 'Небесный трон', description: 'Сапфировая галактика с орбитами, звёздами и лунным светом.', starsPrice: 799, preview: 'card-celestial' },
    { sku: 'CARD_OBSIDIAN', type: CosmeticType.PROFILE_CARD, name: 'Розовый обсидиан', description: 'Графитовый карбон, розовые кристаллические жилы и металлический блик.', starsPrice: 899, preview: 'card-obsidian' },
    // Официальная витрина оформления номера: 12 ступеней от базовой до флагманской.
    { sku: 'NUM_STEEL', type: CosmeticType.NUMBER_STYLE, name: 'Гравировка', description: 'Тёплые металлические цифры с одиночным бликом.', starsPrice: 150, preview: 'num-steel' },
    { sku: 'NUM_NEON', type: CosmeticType.NUMBER_STYLE, name: 'Неоновая трубка', description: 'Фиолетовые трубки с белым ядром и мягким ореолом.', starsPrice: 199, preview: 'num-neon' },
    { sku: 'NUM_GOLD', type: CosmeticType.NUMBER_STYLE, name: 'Золотая фольга', description: 'Тиснёные золотые цифры и тонкая золотая рамка.', starsPrice: 249, preview: 'num-gold' },
    { sku: 'NUM_GLASS', type: CosmeticType.NUMBER_STYLE, name: 'Матовое стекло', description: 'Полупрозрачная стеклянная плашка с холодным бликом.', starsPrice: 299, preview: 'num-glass' },
    { sku: 'NUM_CRIMSON', type: CosmeticType.NUMBER_STYLE, name: 'Багровый неон', description: 'Красные светящиеся цифры и тёмная дымчатая плашка.', starsPrice: 349, preview: 'num-crimson' },
    { sku: 'NUM_CHROMIUM', type: CosmeticType.NUMBER_STYLE, name: 'Жидкий хром', description: 'Текучее серебро с голубыми отражениями.', starsPrice: 399, preview: 'num-chromium' },
    { sku: 'NUM_GLACIER', type: CosmeticType.NUMBER_STYLE, name: 'Иней', description: 'Ледяные цифры с кристалликами инея по краям.', starsPrice: 449, preview: 'num-glacier' },
    { sku: 'NUM_INFERNO', type: CosmeticType.NUMBER_STYLE, name: 'Пламя', description: 'Огненный градиент, живое пламя и поднимающиеся искры.', starsPrice: 549, preview: 'num-inferno' },
    { sku: 'NUM_DISTORTION', type: CosmeticType.NUMBER_STYLE, name: 'Помехи', description: 'Цифровое расслоение, дрожание и линии развёртки.', starsPrice: 649, preview: 'num-distortion' },
    { sku: 'NUM_BOLT', type: CosmeticType.NUMBER_STYLE, name: 'Разряд', description: 'Молниевые дуги с ярким электрическим ядром.', starsPrice: 749, preview: 'num-bolt' },
    { sku: 'NUM_HOLO', type: CosmeticType.NUMBER_STYLE, name: 'Галактика', description: 'Цифры с туманностью и звёздами внутри.', starsPrice: 849, preview: 'num-holo' },
    { sku: 'NUM_DIAMOND', type: CosmeticType.NUMBER_STYLE, name: 'Алмаз', description: 'Огранённые цифры, призматическая кромка и четырёхлучевые блики.', starsPrice: 999, preview: 'num-diamond' },
  ];
  ];
  for (const cosmetic of cosmetics) await prisma.cosmetic.upsert({ where: { sku: cosmetic.sku }, create: cosmetic, update: { ...cosmetic, active: true } });
  console.log('Seed complete');
  await reclassifyExisting();
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
