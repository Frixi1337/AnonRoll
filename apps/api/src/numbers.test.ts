import test from 'node:test';
import assert from 'node:assert/strict';
import { RARITY_ORDER, candidateFor, classifyDigits, craftRecipes, digitsOf, formatCode, isMirror, maxRun } from './numbers';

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

test('craft recipes require three same-rarity items and advance one tier', () => {
  assert.deepEqual(craftRecipes, [
    { from: 'COMMON', next: 'UNCOMMON', need: 3, chance: 60 },
    { from: 'UNCOMMON', next: 'RARE', need: 3, chance: 45 },
    { from: 'RARE', next: 'EPIC', need: 3, chance: 30 },
    { from: 'EPIC', next: 'LEGENDARY', need: 3, chance: 18 },
    { from: 'LEGENDARY', next: 'MYTHIC', need: 3, chance: 7 },
  ]);
  assert.equal(craftRecipes.some(recipe => recipe.from === 'MYTHIC'), false);
  for (let i = 1; i < craftRecipes.length; i++) assert.ok(craftRecipes[i].chance < craftRecipes[i - 1].chance);
});
