import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, pickRarity, rarityOdds } from './game';

test('rarity odds sum to exactly 100 percent', () => {
  assert.equal(rarityOdds.reduce((sum, item) => sum + item.chance, 0), 100);
});

test('server rarity picker returns one of the configured tiers', () => {
  const allowed = new Set(rarityOdds.map(item => item.key));
  for (let i = 0; i < 500; i++) assert.ok(allowed.has(pickRarity()));
});

test('generated collectible code is clearly fictional +888 with eight digits', () => {
  for (let i = 0; i < 20; i++) assert.match(generateCode(), /^\+888 · \d{4} \d{4}$/);
});
