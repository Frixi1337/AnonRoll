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
    profileCards: ['CARD_MIDNIGHT', 'CARD_CRIMSON', 'CARD_NEON', 'CARD_EMERALD', 'CARD_SAKURA', 'CARD_ROYAL', 'CARD_GLACIER', 'CARD_AURORA', 'CARD_INFERNO', 'CARD_CYBER', 'CARD_HOLO', 'CARD_VOID'],
    numberStyles: ['NUM_STEEL', 'NUM_NEON', 'NUM_GOLD', 'NUM_GLASS', 'NUM_CRIMSON', 'NUM_CHROMIUM', 'NUM_GLACIER', 'NUM_INFERNO', 'NUM_DISTORTION', 'NUM_BOLT', 'NUM_HOLO', 'NUM_DIAMOND'],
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
