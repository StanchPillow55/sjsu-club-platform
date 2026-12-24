// Runs the Edge Function handlers with the real supabase-js client, so an
// invalid query-builder call fails here. Only HTTP is faked: no database or
// network is used, and JWT checks and RLS are not covered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { setContext } from './fake-supabase-server.mjs';

const load = async (name) => (await import(`../supabase/functions/${name}/index.ts`)).default.fetch;
const approve = await load('approve-member');
const reject = await load('reject-member');
const checkInUser = await load('check-in-user');
const checkInGuest = await load('check-in-guest');
const register = await load('register-member');

// routes: { 'GET users': rows | { status, body } | (request) => either }
function client(routes, calls, who) {
  return createClient('http://db.test', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url, init = {}) => {
        const u = new URL(url);
        const method = init.method ?? 'GET';
        const name = u.pathname.replace('/rest/v1/', '').replace(/^\//, '');
        const call = {
          who, key: `${method} ${name}`, query: u.searchParams,
          prefer: new Headers(init.headers).get('prefer') ?? '',
          body: init.body ? JSON.parse(init.body) : undefined,
        };
        calls.push(call);
        let r = routes[call.key];
        if (typeof r === 'function') r = r(call);
        if (r === undefined) r = null;
        const { status, body } = r?.status ? r : { status: 200, body: r };
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      },
    },
  });
}

async function run(handler, body, { caller = {}, admin = {} } = {}) {
  const calls = [];
  const supabase = client(caller, calls, 'caller');
  if (caller.user) supabase.auth.getUser = async () => ({ data: { user: caller.user }, error: null });
  setContext({ data: { supabase, supabaseAdmin: client(admin, calls, 'admin') }, error: null });
  const res = await handler(new Request('http://fn.test', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), calls, find: (key) => calls.filter((c) => c.key === key) };
}

const future = new Date(Date.now() + 3600_000).toISOString();
const past = new Date(Date.now() - 3600_000).toISOString();
const qr = (over = {}) => [{ event_id: 'ev1', expires_at: future, is_active: true, ...over }];
const adminCaller = { 'POST rpc/can_approve_membership': true, 'POST rpc/current_app_user_id': 'admin1' };
const pending = [{ id: 'u1', is_pending: true, is_rejected: false }];

test('member check-in records attendance once and hashes the token', async () => {
  const r = await run(checkInUser, { token: 'secret' }, {
    caller: { 'POST rpc/current_app_user_id': 'u1' },
    admin: { 'GET event_qr_tokens': qr() },
  });
  assert.deepEqual([r.status, r.body], [200, { status: 'checked_in' }]);
  const [lookup] = r.find('GET event_qr_tokens');
  assert.equal(lookup.query.get('token_hash'), `eq.${createHash('sha256').update('secret').digest('hex')}`);
  const [insert] = r.find('POST attendances');
  assert.deepEqual(insert.body, { event_id: 'ev1', user_id: 'u1', source: 'qr_user' });
  assert.equal(insert.query.get('on_conflict'), 'event_id,user_id');
  assert.match(insert.prefer, /resolution=ignore-duplicates/);
});

test('member check-in refuses unapproved members and bad tokens', async () => {
  const caller = { 'POST rpc/current_app_user_id': 'u1' };
  assert.equal((await run(checkInUser, { token: 't' })).status, 403);
  assert.equal((await run(checkInUser, { token: 't' }, { caller, admin: { 'GET event_qr_tokens': [] } })).status, 404);
  assert.equal((await run(checkInUser, { token: 't' }, { caller, admin: { 'GET event_qr_tokens': qr({ is_active: false }) } })).status, 404);
  const expired = await run(checkInUser, { token: 't' }, { caller, admin: { 'GET event_qr_tokens': qr({ expires_at: past }) } });
  assert.equal(expired.status, 410);
  assert.equal(expired.find('POST attendances').length, 0);
});

test('guest check-in normalizes the email and merges only for a matching member', async () => {
  const admin = { 'GET event_qr_tokens': qr(), 'POST guest_identities': { status: 201, body: { id: 'g1' } } };
  const guest = await run(checkInGuest, { token: 't', email: ' Guest@Example.com ' }, { admin: { ...admin, 'GET users': [] } });
  assert.deepEqual([guest.status, guest.body], [200, { status: 'checked_in', merged: false }]);
  assert.equal(guest.find('POST guest_identities')[0].body.normalized_email, 'guest@example.com');
  assert.match(guest.find('POST guest_attendances')[0].prefer, /resolution=ignore-duplicates/);

  const member = await run(checkInGuest, { token: 't', email: 'm@example.com' }, { admin: { ...admin, 'GET users': [{ id: 'u1' }] } });
  assert.equal(member.body.merged, true);
  assert.deepEqual(member.find('POST rpc/merge_guest_attendance_into_user')[0].body, { p_user_id: 'u1' });
});

test('approve checks the role as the caller and writes as the server', async () => {
  const r = await run(approve, { user_id: 'u1' }, { caller: adminCaller, admin: { 'GET users': pending, 'GET student_id_collisions': [] } });
  assert.deepEqual([r.status, r.body], [200, { status: 'approved' }]);
  assert.equal(r.find('POST rpc/can_approve_membership')[0].who, 'caller');
  const [update] = r.find('PATCH users');
  assert.equal(update.who, 'admin');
  assert.equal(update.query.get('id'), 'eq.u1');
  assert.equal(update.body.is_pending, false);
  assert.equal(update.body.approved_by, 'admin1');
});

test('approve refuses everyone and everything it should', async () => {
  const cases = [
    [403, {}, {}],
    [400, { ...adminCaller, 'POST rpc/current_app_user_id': 'u1' }, {}],
    [404, adminCaller, { 'GET users': [] }],
    [409, adminCaller, { 'GET users': [{ id: 'u1', is_pending: false, is_rejected: true }] }],
    [409, adminCaller, { 'GET users': [{ id: 'u1', is_pending: false, is_rejected: false }] }],
    [409, adminCaller, { 'GET users': pending, 'GET student_id_collisions': [{ id: 'c1' }] }],
  ];
  for (const [status, caller, admin] of cases) {
    const r = await run(approve, { user_id: 'u1' }, { caller, admin });
    assert.equal(r.status, status);
    assert.equal(r.find('PATCH users').length, 0);
  }
});

test('a failed database write is an error, not an approval or rejection', async () => {
  const admin = { 'GET users': pending, 'GET student_id_collisions': [], 'PATCH users': { status: 500, body: { message: 'boom' } } };
  for (const [fn, body] of [[approve, { user_id: 'u1' }], [reject, { user_id: 'u1', reason: 'r' }]]) {
    const r = await run(fn, body, { caller: adminCaller, admin });
    assert.deepEqual([r.status, r.body], [500, { error: 'boom' }]);
    assert.equal(r.find('POST rpc/log_audit').length, 0);
  }
});

test('reject needs a reason and records it', async () => {
  assert.equal((await run(reject, { user_id: 'u1', reason: '  ' }, { caller: adminCaller })).status, 400);
  const r = await run(reject, { user_id: 'u1', reason: ' not a student ' }, { caller: adminCaller, admin: { 'GET users': pending } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.find('PATCH users')[0].body, { is_pending: false, is_rejected: true });
  assert.equal(r.find('POST rpc/log_audit')[0].body.p_after.reason, 'not a student');
});

test('register uses the signed-in identity, never the body, and flags a duplicate student ID', async () => {
  const user = { id: 'auth1', email: 'a@example.com', email_confirmed_at: past };
  const r = await run(register, { student_id: ' 0123 ', auth_user_id: 'someone-else' }, {
    caller: { user },
    admin: {
      'GET users': (c) => (c.query.has('student_id') ? [{ id: 'old' }] : []),
      'POST users': { status: 201, body: { id: 'new' } },
    },
  });
  assert.deepEqual([r.status, r.body], [200, { status: 'pending', collision: true }]);
  assert.equal(r.find('POST users')[0].body.auth_user_id, 'auth1');
  assert.equal(r.find('POST users')[0].body.student_id, '0123');
  assert.equal(r.find('POST student_id_collisions')[0].body.existing_user_id, 'old');
  assert.ok(!JSON.stringify(r.find('POST rpc/log_audit')[0].body).includes('0123'), 'student ID stays out of the audit log');

  assert.equal((await run(register, { student_id: '1' }, { caller: { user: { ...user, email_confirmed_at: null } } })).status, 403);
  assert.equal((await run(register, { student_id: 'x'.repeat(33) }, { caller: { user } })).status, 400);
  assert.equal((await run(register, { student_id: '1' }, { caller: { user }, admin: { 'GET users': [{ id: 'u' }] } })).status, 409);
});
