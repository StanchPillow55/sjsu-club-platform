import test from 'node:test';
import assert from 'node:assert/strict';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { safeReturnTo } from '../src/lib/authReturnTo.js';
import { functionErrorMessage } from '../src/lib/functionError.js';

const at = (returnTo) => {
  globalThis.window = { location: { origin: 'https://club.test', search: `?${new URLSearchParams({ returnTo })}` } };
  return safeReturnTo();
};

test('safeReturnTo only returns same-origin paths', () => {
  assert.equal(at('/events?tab=1'), '/events?tab=1');
  assert.equal(at('/events?access_token=x&tab=1'), '/events?tab=1');
  for (const bad of ['https://evil.com', '//evil.com', '/.//evil.com', '/\\evil.com', 'javascript:alert(1)']) {
    assert.equal(at(bad), '/', bad);
  }
});

test('functionErrorMessage shows the reason the function gave', async () => {
  const error = new FunctionsHttpError(Response.json({ error: 'Invalid student ID' }, { status: 400 }));
  assert.equal(await functionErrorMessage(error), 'Invalid student ID');
  assert.equal(await functionErrorMessage(new FunctionsHttpError(new Response('<html>', { status: 502 }))), error.message);
  assert.equal(await functionErrorMessage(new Error('offline')), 'offline');
});
