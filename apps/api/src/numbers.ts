import crypto from 'node:crypto';
import type { Prisma, Rarity } from '@prisma/client';

// Редкость номера определяется его цифрами:
//  • серия одинаковых цифр подряд (3 → необычная … 7+ → мифическая);
//  • зеркальный номер (читается одинаково в обе стороны);
//  • зеркальный номер с серией из 4+ одинаковых цифр в центре — мифический.
const LEN = 8;
const rnd = (n: number) => crypto.randomInt(0, n);

export const RARITY_ORDER: Rarity[] = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

export function digitsOf(code: string) { return code.replace(/\D/g, '').slice(-LEN); }
export function formatCode(d: string) { return `+888 · ${d.slice(0, 4)} ${d.slice(4)}`; }

export function maxRun(d: string) {
  let best = 1, cur = 1;
  for (let i = 1; i < d.length; i++) { cur = d[i] === d[i - 1] ? cur + 1 : 1; if (cur > best) best = cur; }
  return best;
}
export function isMirror(d: string) { return d === [...d].reverse().join(''); }

export function classifyDigits(d: string): Rarity {
  const run = maxRun(d);
  const mirror = isMirror(d);
  if (run >= 7 || (mirror && run >= 4)) return 'MYTHIC';
  if (run === 6 || mirror) return 'LEGENDARY';
  if (run === 5) return 'EPIC';
  if (run === 4) return 'RARE';
  if (run === 3) return 'UNCOMMON';
  return 'COMMON';
}

const randomDigits = () => Array.from({ length: LEN }, () => rnd(10)).join('');
function withRun(len: number) {
  const arr = Array.from({ length: LEN }, () => rnd(10));
  const pos = rnd(LEN - len + 1), v = rnd(10);
  for (let i = 0; i < len; i++) arr[pos + i] = v;
  return arr.join('');
}
function mirror() {
  const half = Array.from({ length: 4 }, () => rnd(10));
  return [...half, ...[...half].reverse()].join('');
}
function mirrorBlock() {
  const a = rnd(10), b = rnd(10), c = rnd(10);
  return `${a}${b}${c}${c}${c}${c}${b}${a}`;
}
const generators: Record<Rarity, () => string> = {
  COMMON: randomDigits,
  UNCOMMON: () => withRun(3),
  RARE: () => withRun(4),
  EPIC: () => withRun(5),
  LEGENDARY: () => (rnd(2) ? withRun(6) : mirror()),
  MYTHIC: () => { const x = rnd(20); return x < 11 ? mirrorBlock() : x < 19 ? withRun(7) : withRun(8); },
};

export function candidateFor(rarity: Rarity): string {
  for (let i = 0; i < 80; i++) {
    const d = generators[rarity]();
    if (classifyDigits(d) === rarity) return d;
  }
  return generators[rarity]();
}

/** Подбирает свободный номер нужной редкости. Если редкость исчерпана — опускается ниже, но не ниже minRarity. */
export async function reserveCode(tx: Prisma.TransactionClient, target: Rarity, minRarity: Rarity = 'COMMON'): Promise<{ code: string; rarity: Rarity }> {
  const floor = RARITY_ORDER.indexOf(minRarity);
  for (let level = RARITY_ORDER.indexOf(target); level >= floor; level--) {
    const tier = RARITY_ORDER[level];
    for (let attempt = 0; attempt < 60; attempt++) {
      const d = candidateFor(tier);
      if (classifyDigits(d) !== tier) continue;
      const code = formatCode(d);
      const taken = await tx.roll.findUnique({ where: { code }, select: { id: true } })
        || await tx.collectible.findUnique({ where: { code }, select: { id: true } });
      if (!taken) return { code, rarity: tier };
    }
  }
  throw Object.assign(new Error('Свободные номера этой редкости закончились. Попробуйте позже.'), { status: 503 });
}

export type CosmeticClass = 'Базовый' | 'Живой' | 'Объёмный' | 'Флагман';
export type ShowcaseCosmetic = {
  sku: string;
  type: 'PROFILE_CARD' | 'NUMBER_STYLE';
  name: string;
  description: string;
  starsPrice: number;
  class: CosmeticClass;
  styleKey: string;
};

// Единый каталог витрины. Seed, API и тесты используют эти же значения.
export const COSMETIC_CATALOG: ShowcaseCosmetic[] = [
  { sku: 'CARD_MIDNIGHT', type: 'PROFILE_CARD', name: 'Полночь', description: 'Ночное индиго, звёздная пыль и мягкий диагональный блик.', starsPrice: 150, class: 'Базовый', styleKey: 'midnight' },
  { sku: 'CARD_CRIMSON', type: 'PROFILE_CARD', name: 'Багровая сталь', description: 'Матовый чёрный металл с пульсирующей багровой кромкой.', starsPrice: 199, class: 'Базовый', styleKey: 'crimson' },
  { sku: 'CARD_NEON', type: 'PROFILE_CARD', name: 'Ультрафиолет', description: 'Фиолетовая неоновая сетка до линии горизонта.', starsPrice: 249, class: 'Базовый', styleKey: 'neon' },
  { sku: 'CARD_EMERALD', type: 'PROFILE_CARD', name: 'Изумрудный дым', description: 'Три слоя зелёного дыма и мятная световая кромка.', starsPrice: 299, class: 'Живой', styleKey: 'emerald' },
  { sku: 'CARD_SAKURA', type: 'PROFILE_CARD', name: 'Сакура', description: 'Ветвь сакуры и медленно падающие розовые лепестки.', starsPrice: 349, class: 'Живой', styleKey: 'sakura' },
  { sku: 'CARD_ROYAL', type: 'PROFILE_CARD', name: 'Золотая жила', description: 'Чёрный мрамор с тонкими золотыми прожилками и фольговым бликом.', starsPrice: 399, class: 'Живой', styleKey: 'royal' },
  { sku: 'CARD_GLACIER', type: 'PROFILE_CARD', name: 'Ледяной кристалл', description: 'Матовые стеклянные грани, голубые блики и иней.', starsPrice: 449, class: 'Живой', styleKey: 'glacier' },
  { sku: 'CARD_AURORA', type: 'PROFILE_CARD', name: 'Северное сияние', description: 'Три ленты полярного сияния над силуэтом гор.', starsPrice: 549, class: 'Объёмный', styleKey: 'aurora' },
  { sku: 'CARD_INFERNO', type: 'PROFILE_CARD', name: 'Раскалённая лава', description: 'Светящиеся трещины базальта, искры и жаркое марево.', starsPrice: 649, class: 'Объёмный', styleKey: 'inferno' },
  { sku: 'CARD_CYBER', type: 'PROFILE_CARD', name: 'Неоновый дождь', description: 'Косые струи дождя и отражения циана с фуксией.', starsPrice: 749, class: 'Объёмный', styleKey: 'cyber' },
  { sku: 'CARD_HOLO', type: 'PROFILE_CARD', name: 'Голограмма', description: 'Радужная фольга, гильоше и волна света при открытии профиля.', starsPrice: 849, class: 'Флагман', styleKey: 'holo' },
  { sku: 'CARD_VOID', type: 'PROFILE_CARD', name: 'Чёрная дыра', description: 'Диск аккреции золота и фиолета с линзирующей дугой.', starsPrice: 999, class: 'Флагман', styleKey: 'void' },
  { sku: 'NUM_STEEL', type: 'NUMBER_STYLE', name: 'Гравировка', description: 'Тёплые металлические цифры с одиночным бликом.', starsPrice: 150, class: 'Базовый', styleKey: 'steel' },
  { sku: 'NUM_NEON', type: 'NUMBER_STYLE', name: 'Неоновая трубка', description: 'Фиолетовые трубки с белым ядром и мягким ореолом.', starsPrice: 199, class: 'Базовый', styleKey: 'neon' },
  { sku: 'NUM_GOLD', type: 'NUMBER_STYLE', name: 'Золотая фольга', description: 'Тиснёные золотые цифры и тонкая золотая рамка.', starsPrice: 249, class: 'Базовый', styleKey: 'gold' },
  { sku: 'NUM_GLASS', type: 'NUMBER_STYLE', name: 'Матовое стекло', description: 'Полупрозрачная стеклянная плашка с холодным бликом.', starsPrice: 299, class: 'Живой', styleKey: 'glass' },
  { sku: 'NUM_CRIMSON', type: 'NUMBER_STYLE', name: 'Багровый неон', description: 'Красные светящиеся цифры и тёмная дымчатая плашка.', starsPrice: 349, class: 'Живой', styleKey: 'crimson' },
  { sku: 'NUM_CHROMIUM', type: 'NUMBER_STYLE', name: 'Жидкий хром', description: 'Текучее серебро с голубыми отражениями.', starsPrice: 399, class: 'Живой', styleKey: 'chromium' },
  { sku: 'NUM_GLACIER', type: 'NUMBER_STYLE', name: 'Иней', description: 'Ледяные цифры с кристалликами инея по краям.', starsPrice: 449, class: 'Живой', styleKey: 'glacier' },
  { sku: 'NUM_INFERNO', type: 'NUMBER_STYLE', name: 'Пламя', description: 'Огненный градиент, живое пламя и поднимающиеся искры.', starsPrice: 549, class: 'Объёмный', styleKey: 'inferno' },
  { sku: 'NUM_DISTORTION', type: 'NUMBER_STYLE', name: 'Помехи', description: 'Цифровое расслоение, дрожание и линии развёртки.', starsPrice: 649, class: 'Объёмный', styleKey: 'distortion' },
  { sku: 'NUM_BOLT', type: 'NUMBER_STYLE', name: 'Разряд', description: 'Молниевые дуги с ярким электрическим ядром.', starsPrice: 749, class: 'Объёмный', styleKey: 'bolt' },
  { sku: 'NUM_HOLO', type: 'NUMBER_STYLE', name: 'Галактика', description: 'Цифры с туманностью и звёздами внутри.', starsPrice: 849, class: 'Флагман', styleKey: 'holo' },
  { sku: 'NUM_DIAMOND', type: 'NUMBER_STYLE', name: 'Алмаз', description: 'Огранённые цифры, призматическая кромка и четырёхлучевые блики.', starsPrice: 999, class: 'Флагман', styleKey: 'diamond' },
];

// Единый серверный конфиг игровой экономики. Клиент получает цены и лимиты через API.
export const ECONOMY = {
  dailySpins: { regular: 20, vip: 100 },
  paidSpin: { anon: 100 },
  craft: {
    itemCount: 5,
    // Сохраняем существующие шансы проекта; меняется только требуемое число номеров.
    chances: { COMMON: 60, UNCOMMON: 45, RARE: 30, EPIC: 18, LEGENDARY: 7 } as Record<string, number>,
  },
  anonPacks: [
    { sku: 'ANON_1000', anon: 1000, stars: 125, name: 'Стартовый запас' },
    { sku: 'ANON_5000', anon: 5000, stars: 300, name: 'Большой запас' },
    { sku: 'ANON_10000', anon: 10000, stars: 500, name: 'Крупный запас' },
    { sku: 'ANON_50000', anon: 50000, stars: 1399, name: 'Сокровищница' },
  ],
  cosmeticShowcase: {
    profileCards: COSMETIC_CATALOG.filter(item => item.type === 'PROFILE_CARD').map(item => item.sku),
    numberStyles: COSMETIC_CATALOG.filter(item => item.type === 'NUMBER_STYLE').map(item => item.sku),
  },
} as const;

// VIP проверяется по серверному сроку действия, а не по сохранённому флагу клиента.
export function getSpinLimit(user: { vipUntil?: Date | string | null }, now = new Date()) {
  return user.vipUntil && new Date(user.vipUntil) > now
    ? ECONOMY.dailySpins.vip
    : ECONOMY.dailySpins.regular;
}

export const craftRecipes: { from: Rarity; next: Rarity; need: number; chance: number }[] = [
  { from: 'COMMON', next: 'UNCOMMON', need: ECONOMY.craft.itemCount, chance: ECONOMY.craft.chances.COMMON },
  { from: 'UNCOMMON', next: 'RARE', need: ECONOMY.craft.itemCount, chance: ECONOMY.craft.chances.UNCOMMON },
  { from: 'RARE', next: 'EPIC', need: ECONOMY.craft.itemCount, chance: ECONOMY.craft.chances.RARE },
  { from: 'EPIC', next: 'LEGENDARY', need: ECONOMY.craft.itemCount, chance: ECONOMY.craft.chances.EPIC },
  { from: 'LEGENDARY', next: 'MYTHIC', need: ECONOMY.craft.itemCount, chance: ECONOMY.craft.chances.LEGENDARY },
];

export const anonPacks = ECONOMY.anonPacks.map(p => ({
  ...p,
  bonusPercent: Math.round((p.anon / (p.stars * 20) - 1) * 100),
}));
