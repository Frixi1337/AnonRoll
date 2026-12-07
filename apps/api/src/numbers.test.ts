import test from 'node:test';
import assert from 'node:assert/strict';
import { COSMETIC_CATALOG, ECONOMY, RARITY_ORDER, anonPacks, candidateFor, classifyDigits, craftRecipes, digitsOf, formatCode, getSpinLimit, isMirror, maxRun } from './numbers';

test('classification follows repeated digits and mirrors', () => {
  assert.equal(classifyDigits('12345678'), 'COMMON');
  assert.equal(classifyDigits('12355578'), 'UNCOMMON');
  assert.equal(classifyDigits('12555578'), 'RARE');
  assert.equal(classifyDigits('12555558'), 'EPIC');
  assert.equal(classifyDigits('12666666'), 'LEGENDARY');
  assert.equal(classifyDigits('12344321'), 'LEGENDARY');
  assert.equal(classifyDigits('12777721'), 'MYTHIC');
  assert.equal(classifyDigits('99999991'), 'MYTHIC');
  assert.equal(classifyDigits('77777777'), 'MYTHIC');
});

test('generated candidates always match their target rarity', () => {
  for (const tier of RARITY_ORDER) for (let i = 0; i < 300; i++) {
    const d = candidateFor(tier);
    assert.equal(d.length, 8);
    assert.equal(classifyDigits(d), tier, `${tier}: ${d} (run ${maxRun(d)}, mirror ${isMirror(d)})`);
  }
});

test('code formatting round-trips', () => {
  assert.equal(formatCode('12345678'), '+888 · 1234 5678');
  assert.equal(digitsOf('+888 · 1234 5678'), '12345678');
});

test('craft recipes require five same-rarity items and advance one tier', () => {
  assert.deepEqual(craftRecipes, [
    { from: 'COMMON', next: 'UNCOMMON', need: 5, chance: 60 },
    { from: 'UNCOMMON', next: 'RARE', need: 5, chance: 45 },
    { from: 'RARE', next: 'EPIC', need: 5, chance: 30 },
    { from: 'EPIC', next: 'LEGENDARY', need: 5, chance: 18 },
    { from: 'LEGENDARY', next: 'MYTHIC', need: 5, chance: 7 },
  ]);
  assert.equal(craftRecipes.some(recipe => recipe.from === 'MYTHIC'), false);
  for (let i = 1; i < craftRecipes.length; i++) assert.ok(craftRecipes[i].chance < craftRecipes[i - 1].chance);
});


test('daily spin limit follows server VIP expiration immediately', () => {
  const now = new Date('2026-12-07T12:00:00.000Z');
  assert.equal(getSpinLimit({ vipUntil: null }, now), 20);
  assert.equal(getSpinLimit({ vipUntil: new Date('2026-12-07T11:59:59.999Z') }, now), 20);
  assert.equal(getSpinLimit({ vipUntil: new Date('2026-12-07T12:00:00.001Z') }, now), 100);
});

test('ANON packages match the configured Stars prices and amounts', () => {
  assert.deepEqual(anonPacks.map(({ sku, anon, stars }) => ({ sku, anon, stars })), [
    { sku: 'ANON_1000', anon: 1000, stars: 125 },
    { sku: 'ANON_5000', anon: 5000, stars: 300 },
    { sku: 'ANON_10000', anon: 10000, stars: 500 },
    { sku: 'ANON_50000', anon: 50000, stars: 1399 },
  ]);
  assert.equal(ECONOMY.paidSpin.anon, 100);
});

test('cosmetics storefront has exactly twelve cards and twelve number styles from one catalogue', () => {
  assert.equal(ECONOMY.cosmeticShowcase.profileCards.length, 12);
  assert.equal(ECONOMY.cosmeticShowcase.numberStyles.length, 12);
  assert.equal(new Set(ECONOMY.cosmeticShowcase.profileCards).size, 12);
  assert.equal(new Set(ECONOMY.cosmeticShowcase.numberStyles).size, 12);
  assert.equal(COSMETIC_CATALOG.length, 24);
  assert.equal(new Set(COSMETIC_CATALOG.map(item => item.sku)).size, 24);
  assert.equal(COSMETIC_CATALOG.find(item => item.sku === 'CARD_VOID')?.starsPrice, 999);
  assert.equal(COSMETIC_CATALOG.find(item => item.sku === 'NUM_DIAMOND')?.starsPrice, 999);
  assert.equal(COSMETIC_CATALOG.find(item => item.sku === 'CARD_MIDNIGHT')?.class, 'Базовый');
  assert.equal(COSMETIC_CATALOG.find(item => item.sku === 'CARD_HOLO')?.class, 'Флагман');
});
