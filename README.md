# SJSU Club Platform

Open-source club website for membership registration, admin approvals, events, and projects. Built with **Vite**, **React**, and **Supabase** (Auth, Postgres/RLS, Edge Functions).

This is the earlier, open-source version of the club site. The club's current site is developed separately in [Hoplite-Website](https://github.com/hoplitetechsjsu-lab/Hoplite-Website).

## What works

- Sign up with email or Google, reset a password, submit a student ID for membership
- Approve or reject members (`membership_admin` role)
- Create, edit, publish and delete events and projects (officer roles); approved members see the published ones

## Limits

- The Edge Functions `check-in-user` and `check-in-guest` record attendance, but there is no check-in page and nothing here creates the QR tokens they need.
- Role requests, leadership and project charts, exports, profiles and account deactivation exist only as database tables, views or functions. They have no screens.
- When two people submit the same student ID, the second cannot be approved until someone closes the matching `student_id_collisions` row in the SQL Editor.
- The backend has not passed its live security checks. Do not store real student data until it has: see [`supabase/README.md`](supabase/README.md).

## Stack

- Frontend: Vite + React + Tailwind + React Router
- Backend: Supabase Auth, Postgres with RLS, Edge Functions (`npm:@supabase/server`)

## Prerequisites

- Node.js 22.18+ (the tests load TypeScript directly)
- [Supabase CLI](https://supabase.com/docs/guides/cli) (`brew install supabase/tap/supabase`)
- A Supabase project. The scripts and `.env.example` name this club's project, `usvidjktgqxhtyejpnzy`. Other clubs should create their own and replace that ref in `.env.example` and in the `supabase:link` script in `package.json`.

## Setup

```bash
npm ci
cp .env.example .env.local
# Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from
# Supabase Dashboard → Project Settings → API (publishable key only)
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). The app will not start without both variables.

## Test

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

`npm test` runs the Edge Function handlers with the real `supabase-js` client and faked HTTP, plus the redirect and error helpers. It needs no Supabase project. It does not cover the pages, sign-in, or the database rules.

## Deploy Edge Functions (required)

Editing files under `supabase/functions/` does **not** deploy them. A missing function causes:

```text
OPTIONS /functions/v1/register-member → 404
```

The browser never sends the real `POST` until the function exists. Deploy from the project root:

```bash
supabase login
npm run supabase:link
npm run supabase:functions:deploy
```

Or deploy one function:

```bash
npm run supabase:functions:deploy:register
```

After a successful deploy, `register-member` is available at:

```text
https://usvidjktgqxhtyejpnzy.supabase.co/functions/v1/register-member
```

`OPTIONS` should return `200`/`204` with CORS headers; then the client `POST` from Complete Profile can run.

### Interpreting logs after deploy

| Result | Meaning |
| --- | --- |
| `OPTIONS` 200/204 + `POST` 401 | Auth / JWT issue |
| `OPTIONS` 200/204 + `POST` 400 | Request body / student ID |
| `POST` 409 | Membership already exists |
| `POST` 500 | Function runtime / secrets / SQL |
| `OPTIONS` 404 | Still missing, misnamed, or wrong project |

Edge Functions must import `@supabase/server` with the official specifier:

```ts
import { createSupabaseContext } from 'npm:@supabase/server';
```

Do not use `https://esm.sh/@supabase/server` — that can break Deno Deploy builds. Vite is configured to ignore `supabase/functions/` so the frontend build does not try to parse Deno `npm:` imports.

## Database

Apply migrations in order, then seed roles:

```bash
supabase db push
# or run migrations/001 … 008 in the SQL Editor, then seed_roles_and_teams.sql
```

See [`supabase/README.md`](supabase/README.md) for bootstrap admin, RLS notes, and the security test plan.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Frontend only (talks to hosted Supabase) |
| `npm run build` | Production frontend build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check of the JSX |
| `npm test` | Unit tests |
| `npm run test:db` | Database access rules, on a private temporary Postgres (needs Postgres 15+ installed) |
| `npm run supabase:link` | Link CLI to the club Supabase project |
| `npm run supabase:functions:deploy` | Deploy all Edge Functions |

## License

MIT — see [LICENSE](LICENSE).
