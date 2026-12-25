// Applies the real migrations to a private, temporary Postgres and checks who may do what.
// It listens on a local socket only and is deleted afterwards. Run with `npm run test:db`.
// Needs initdb, pg_ctl and psql (Postgres 15+) on PATH, or their folder in PG_BIN.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const LAST = '008_server_only_writes.sql';
const sqlDir = new URL('../../supabase/', import.meta.url);
const read = (name) => readFileSync(new URL(name, sqlDir), 'utf8');
const bin = (name) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);

// Stand-ins for what Supabase provides, including its default grants on the public schema.
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text);
alter table storage.objects enable row level security;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [member, lead, pending, president, event, guest] = [1, 2, 3, 4, 5, 6].map(id);
const login = (user) => user.replace(/^0/, 'a');
const DATA = `
insert into public.users (id, auth_user_id, student_id, email, is_pending) values
  ('${member}', '${login(member)}', 'S-1', 'member@example.test', false),
  ('${lead}', '${login(lead)}', 'S-2', 'lead@example.test', false),
  ('${pending}', '${login(pending)}', 'S-3', 'pending@example.test', true),
  ('${president}', '${login(president)}', 'S-4', 'president@example.test', false);
insert into public.role_assignments (user_id, role_id)
  select u.id, r.id from (values ('${lead}'::uuid, 'website_lead'), ('${president}'::uuid, 'president')) u(id, key)
  join public.roles r on r.key = u.key;
`;

let dir;
let db;

function psql(sql, database = db) {
  return execFileSync(bin('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', dir, '-U', 'postgres', '-d', database], {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

// Runs one statement the way the Data API does, then undoes it. Returns { out } or { error }.
function as(role, user, sql, { database = db, check = '' } = {}) {
  try {
    const out = psql(
      `begin; set local role ${role}; set local "request.jwt.claim.sub" = '${user ? login(user) : ''}';
       ${sql}; reset role; ${check}; rollback;`,
      database
    );
    return { out };
  } catch (error) {
    return { error: String(error.stderr) };
  }
}

const denied = (result, thing) => assert.match(result.error ?? `allowed: ${result.out}`, new RegExp(`permission denied for ${thing}`));

before(() => {
  dir = mkdtempSync('/tmp/club-db-'); // short: a socket path has a length limit
  execFileSync(bin('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync'], { stdio: 'pipe' });
  const log = join(dir, 'log');
  try {
    // On macOS, Postgres refuses to start when no locale is set.
    execFileSync(bin('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-l', log, '-o', `-k ${dir} -c listen_addresses='' -c fsync=off`, 'start'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  } catch {
    throw new Error(`Postgres did not start:\n${readFileSync(log, 'utf8')}`);
  }
  const files = readdirSync(new URL('migrations/', sqlDir)).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.includes(LAST));
  psql('create database earlier', 'postgres');
  psql(SUPABASE, 'earlier');
  for (const f of files.filter((name) => name < LAST)) psql(read(`migrations/${f}`), 'earlier');
  psql(read('seed_roles_and_teams.sql') + DATA, 'earlier');
  psql('create database current template earlier', 'postgres');
  for (const f of files.filter((name) => name >= LAST)) psql(read(`migrations/${f}`), 'current');
  db = 'current';
});

after(() => {
  if (!dir) return;
  try {
    execFileSync(bin('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const SERVER_ONLY = {
  log_audit: `select public.log_audit('approve_member', 'user', '${pending}', null, null)`,
  recalculate_membership: `select public.recalculate_membership('${member}')`,
  merge_guest_attendance_into_user: `select public.merge_guest_attendance_into_user('${member}')`,
};

for (const [name, call] of Object.entries(SERVER_ONLY)) {
  test(`only the server can call ${name}`, () => {
    for (const [role, user] of [['anon', null], ['authenticated', pending], ['authenticated', member], ['authenticated', president]]) {
      assert.equal(as(role, user, call, { database: 'earlier' }).error, undefined, 'this check must notice the earlier rules');
      denied(as(role, user, call), `function ${name}`);
    }
    assert.equal(as('service_role', null, call).error, undefined);
  });
}

const approve = `update public.users set is_pending = false, approved_at = now() where id = '${pending}'`;
const isPending = `select is_pending from public.users where id = '${pending}'`;

test('a site editor cannot approve a member by editing the record', () => {
  for (const user of [lead, president]) {
    assert.equal(as('authenticated', user, approve, { database: 'earlier', check: isPending }).out, 'f', 'this check must notice the earlier rules');
    denied(as('authenticated', user, approve), 'table users');
  }
  assert.equal(as('service_role', null, approve, { check: isPending }).out, 'f');
});

test('a member cannot change their own student ID or email', () => {
  for (const [column, value] of [['student_id', 'S-9'], ['email', 'other@example.test']]) {
    const change = `update public.users set ${column} = '${value}' where id = '${member}'`;
    const check = `select ${column} from public.users where id = '${member}'`;
    assert.equal(as('authenticated', member, change, { database: 'earlier', check }).out, value, 'this check must notice the earlier rules');
    denied(as('authenticated', member, change), 'table users');
    assert.equal(as('service_role', null, change, { check }).out, value);
  }
});

test('the policy blocks member record updates even if the grant comes back', () => {
  psql('create database regranted template current', 'postgres');
  psql('grant update on public.users to anon, authenticated', 'regranted');
  for (const [role, user] of [['anon', null], ['authenticated', member], ['authenticated', president]]) {
    assert.equal(as(role, user, approve, { database: 'regranted', check: isPending }).out, 't');
  }
});

test('what members and the server rely on still works', () => {
  const own = as('authenticated', member, 'select student_id from public.users');
  assert.equal(own.out, 'S-1');
  assert.equal(as('authenticated', lead, 'select count(*) from public.users').out, '4');

  const profile = `insert into public.profiles (user_id, first_name) values ('${member}', 'A'); update public.profiles set first_name = 'B'`;
  assert.equal(as('authenticated', member, profile, { check: 'select first_name from public.profiles' }).out, 'B');

  // Role requests write to the audit log through a function that runs as its owner.
  const request = `select public.submit_role_request(r.id, null, 'please') is not null from public.roles r where key = 'events_lead';
    set local "request.jwt.claim.sub" = '${login(president)}';
    select public.approve_role_request(q.id) from public.role_requests q`;
  const audit = "select string_agg(action_type::text || ':' || actor_user_id, ',' order by action_type) from public.audit_logs";
  assert.equal(as('authenticated', member, request, { check: audit }).out, `t\n\ncreate:${member},approve:${president}`);

  // Check-in: the trigger recalculates membership, and a guest's visits move to their account.
  const checkIn = `insert into public.guest_attendances (event_id, guest_identity_id) values ('${event}', '${guest}');
    select public.merge_guest_attendance_into_user('${member}')`;
  const setUp = `insert into public.events (id, title, starts_at, ends_at, semester, year) values ('${event}', 'E', now(), now(), 'fall', 2026);
    insert into public.guest_identities (id, normalized_email, normalized_email_hash) values ('${guest}', 'member@example.test', 'h')`;
  const status = `select qualifying_attendance_count from public.membership_status where user_id = '${member}'`;
  assert.equal(as('service_role', null, `${setUp}; ${checkIn}`, { check: status }).out, '1\n1');
});
