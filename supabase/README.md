# Supabase backend — SJSU Club Platform

Deployable Supabase artifacts for the Vite/React frontend. The frontend uses the
**publishable key** only; the secret key lives only in the Edge Function
environment. All privileged operations run server-side.

> **Status: ready to deploy — NOT security-verified** until migrations, RLS, and
> Edge Functions are applied and the tests below pass against the live project.

## Deploy order

1. Apply migrations `migrations/001` → `007` in order (`supabase db push` or SQL Editor).
2. Apply `seed_roles_and_teams.sql` (creates the `membership_admin` role).
3. Deploy Edge Functions (required — source in this repo is not live until deployed):

   ```bash
   supabase link --project-ref <your-project-ref>   # this club: usvidjktgqxhtyejpnzy
   supabase functions deploy
   ```

4. Supabase Dashboard → Authentication → enable Email + Google; set email-
   confirmation redirect to `<app-origin>/` and password-reset to
   `<app-origin>/reset-password`.
5. Confirm platform secrets exist under Edge Functions → Secrets
   (`SUPABASE_SECRET_KEYS`, `SUPABASE_PUBLISHABLE_KEYS` — usually auto-provisioned).
6. **Bootstrap the first admin (one-time, owner-only):** after the target person
   signs up and verifies email, run as the database owner:

   ```sql
   select public.bootstrap_first_admin('<verified-auth-user-uuid>'::uuid);
   drop function public.bootstrap_first_admin(uuid);  -- optional
   ```

7. Frontend env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
   (publishable only — never a secret key).

## Registration flow

1. Sign up (email/password or Google) → verify email.
2. Authenticated user submits student ID via `register-member` → pending row.
3. A `membership_admin` approves/rejects via `approve-member` / `reject-member`.

`register-member` derives the caller from the JWT; `auth_user_id` is never
accepted from the body.

## Edge Functions

| Function | Purpose |
| --- | --- |
| `register-member` | Pending `users` row for the authenticated caller |
| `approve-member` | Admin approval |
| `reject-member` | Admin rejection (requires reason) |
| `check-in-guest` / `check-in-user` | QR check-in |

Imports must use `npm:@supabase/server` (see `functions/_shared/supabase.ts`).
Vite excludes this directory from the frontend build.

### CORS / 404 diagnosis

If the browser shows `OPTIONS /functions/v1/register-member → 404`, the function
is not deployed (or is on a different project than `VITE_SUPABASE_URL`). Deploy
it; do not change student-ID handling until `OPTIONS` returns 200/204 and a
`POST` appears in the logs.

## Student ID privacy

Stored as nullable private text (max 32 chars). Readable only by the user or
site admins. Never returned by queue RPCs, charts, or Edge Function responses.

## Test plan (before calling the deploy "verified")

`security-tests.sh` automates most of this against a deployed project. Use a
test project: it needs three test accounts and the secret key, and it calls the
live functions. It has not been run against a live project from this repo.

1. Unauthorized `bootstrap_first_admin` is denied for non-owners.
2. Non-admin `get_admin_member_queue` returns empty, for signed-in users and anon.
3. Admin approval works once; self-approval and re-approval rejected.
4. Rejection requires a reason; rejected users cannot act.
5. Pending users cannot read member-only data via RLS.
