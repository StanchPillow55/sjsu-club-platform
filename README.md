# SJSU Club Platform

Open-source club website for membership registration, admin approvals, events, and projects. Built with **Vite**, **React**, and **Supabase** (Auth, Postgres/RLS, Edge Functions).

## Stack

- Frontend: Vite + React + Tailwind + React Router
- Backend: Supabase Auth, Postgres with RLS, Edge Functions (`npm:@supabase/server`)

## Prerequisites

- Node.js 20+
- [Supabase CLI](https://supabase.com/docs/guides/cli) (`brew install supabase/tap/supabase`)
- A Supabase project (this club uses `usvidjktgqxhtyejpnzy`)

## Setup

```bash
npm install
cp .env.example .env.local
# Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from
# Supabase Dashboard → Project Settings → API (publishable key only)
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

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
# or run migrations/001 … 007 in the SQL Editor, then seed_roles_and_teams.sql
```

See [`supabase/README.md`](supabase/README.md) for bootstrap admin, RLS notes, and the security test plan.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Frontend only (talks to hosted Supabase) |
| `npm run build` | Production frontend build |
| `npm run lint` | ESLint |
| `npm run supabase:link` | Link CLI to the club Supabase project |
| `npm run supabase:functions:deploy` | Deploy all Edge Functions |

## License

MIT — see [LICENSE](LICENSE).
