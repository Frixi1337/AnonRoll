import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Guard against shipping a Web build whose required craft endpoints are absent
// from the API entrypoint. Runtime/database behavior is covered in staging.
const apiSource = readFileSync(join(__dirname, 'index.ts'), 'utf8');

test('craft GET and POST endpoints are registered before the API 404 fallback', () => {
  const getRoute = apiSource.indexOf("app.get('/api/craft'");
  const postRoute = apiSource.indexOf("app.post('/api/craft'");
  const fallback = apiSource.indexOf("app.use('/api', (req, res)");
  assert.ok(getRoute >= 0, 'GET /api/craft must be registered');
  assert.ok(postRoute > getRoute, 'POST /api/craft must be registered');
  assert.ok(fallback > postRoute, 'API 404 fallback must be registered after the craft routes');
});

test('API exposes a public deployment identity endpoint', () => {
  assert.ok(apiSource.includes("app.get('/health'"));
  assert.ok(apiSource.includes("app.get('/api/health'"));
  assert.ok(apiSource.includes('RAILWAY_GIT_COMMIT_SHA'));
});


test('profile selection and ANON pack endpoints are registered before the API 404 fallback', () => {
  const featuredRoute = apiSource.indexOf("app.post('/api/profile/featured'");
  const packRoute = apiSource.indexOf("app.get('/api/anon-packs'");
  const fallback = apiSource.indexOf("app.use('/api', (req, res)");
  assert.ok(featuredRoute >= 0, 'POST /api/profile/featured must be registered');
  assert.ok(packRoute >= 0, 'GET /api/anon-packs must be registered');
  assert.ok(fallback > featuredRoute && fallback > packRoute, 'required profile and package routes must precede the API 404 fallback');
});

test('server uses one VIP limit helper and locks player rows for wallet mutations', () => {
  const numbersSource = readFileSync(join(__dirname, 'numbers.ts'), 'utf8');
  const gameSource = readFileSync(join(__dirname, 'game.ts'), 'utf8');
  assert.ok(numbersSource.includes('export function getSpinLimit'));
  assert.ok(numbersSource.includes('vip: 100'));
  assert.ok(numbersSource.includes('regular: 20'));
  assert.ok(gameSource.includes('FOR UPDATE'));
  assert.ok(gameSource.includes('anonBalance: { gte: -delta }'));
});


test('API self-heals the 24-item showcase before serving the shop', () => {
  assert.ok(apiSource.includes('async function ensureShowcaseCatalog()'));
  assert.ok(apiSource.includes("await ensureShowcaseCatalog();"));
  assert.ok(apiSource.includes("expectedProfileCards = ECONOMY.cosmeticShowcase.profileCards.length"));
  assert.ok(apiSource.includes("expectedNumberStyles = ECONOMY.cosmeticShowcase.numberStyles.length"));
  assert.ok(apiSource.includes("if (!ready)"));
});

test('API Docker runtime starts compiled bootstrap scripts that are present in dist', () => {
  const dockerfile = readFileSync(join(__dirname, '../../..', 'Dockerfile.api'), 'utf8');
  assert.ok(dockerfile.includes('node dist/prisma/seed.js'));
  assert.ok(dockerfile.includes('node dist/prisma/grant-admin.js'));
  assert.ok(!dockerfile.includes('tsx prisma/seed.ts'));
});
