// Редкость номера зависит от цифр: серии одинаковых цифр подряд и зеркальные номера.
// Та же логика есть на сервере (apps/api/src/numbers.ts); здесь она нужна для подсветки в анимации.
export const RARITY_COLOR: Record<string, string> = {
  COMMON: '#9aa5b5', UNCOMMON: '#55d6a5', RARE: '#55a8ff', EPIC: '#b28aff', LEGENDARY: '#ffc45e', MYTHIC: '#ff72c8',
};
export const RARITY_ORDER = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

export const digitsOf = (code: string) => String(code || '').replace(/\D/g, '').slice(-8);
export const spaceDigits = (d: string) => `${d.slice(0, 4)} ${d.slice(4)}`.trim();

export function maxRun(d: string) {
  let best = d.length ? 1 : 0, cur = 1;
  for (let i = 1; i < d.length; i++) { cur = d[i] === d[i - 1] ? cur + 1 : 1; if (cur > best) best = cur; }
  return best;
}
export const isMirror = (d: string) => d.length > 1 && d === [...d].reverse().join('');

export type Pattern = { run: number; mirror: boolean; hot: boolean[]; note: string };

export function patternOf(code: string): Pattern {
  const d = digitsOf(code);
  const hot = Array<boolean>(d.length).fill(false);
  for (let i = 0; i < d.length;) {
    let j = i;
    while (j + 1 < d.length && d[j + 1] === d[i]) j++;
    if (j - i + 1 >= 3) for (let k = i; k <= j; k++) hot[k] = true;
    i = j + 1;
  }
  const run = maxRun(d);
  const mirror = isMirror(d);
  if (mirror) hot.fill(true);
  const note = mirror && run >= 4 ? `Зеркальный номер с серией из ${run} одинаковых цифр`
    : mirror ? 'Зеркальный номер: читается одинаково с обеих сторон'
    : run >= 3 ? `${run} ${run < 5 ? 'одинаковые цифры' : 'одинаковых цифр'} подряд`
    : 'Без особых сочетаний цифр';
  return { run, mirror, hot, note };
}

// Угол, на который нужно повернуть колесо, чтобы указатель сверху оказался на секторе этой редкости.
export const WHEEL_STOP: Record<string, number> = { MYTHIC: 0, LEGENDARY: 300, EPIC: 240, RARE: 180, UNCOMMON: 120, COMMON: 60 };
export function nextWheelAngle(current: number, rarity: string, turns = 5) {
  const stop = WHEEL_STOP[rarity] ?? 0;
  let angle = Math.ceil((current + 360 * turns) / 360) * 360 + stop;
  if (angle < current + 360 * (turns - 1)) angle += 360;
  return angle;
}
