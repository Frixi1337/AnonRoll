import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { validateInitData } from './auth';

const token = '123456:unit-test-bot-token';
const user = { id: 987654321, first_name: 'Test', username: 'test_user' };

function signedInitData(authDate = Math.floor(Date.now() / 1000), withSignature = false) {
  const pairs: [string, string][] = [
    ['auth_date', String(authDate)],
    ['query_id', 'AAEAAAE-test-query'],
    ['user', JSON.stringify(user)],
    ...(withSignature ? [['signature', 'c2lnbmF0dXJlLXRlc3Q'] as [string, string]] : []),
  ];
  const dataCheckString = [...pairs].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  return new URLSearchParams([...pairs, ['hash', hash]]).toString();
}

test('accepts a correctly signed Telegram initData payload', () => {
  assert.deepEqual(validateInitData(signedInitData(), token, 86400), user);
});

test('rejects tampered Telegram initData', () => {
  const tampered = signedInitData().replace('test_user', 'attacker');
  assert.throws(() => validateInitData(tampered, token, 86400));
});

test('rejects an expired Telegram initData payload', () => {
  assert.throws(() => validateInitData(signedInitData(Math.floor(Date.now() / 1000) - 90000), token, 86400), /устарела/);
});

test('accepts initData that includes the signature field', () => {
  assert.deepEqual(validateInitData(signedInitData(undefined, true), token, 86400), user);
});
