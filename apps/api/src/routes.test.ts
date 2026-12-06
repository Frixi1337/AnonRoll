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
