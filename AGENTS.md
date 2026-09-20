# AGENTS.md

## Project Context

Open-source SJSU club website (Vite + React frontend, Supabase backend). Keep changes focused on the user's request and match existing conventions.

Start with `README.md` for local setup, env vars, and Edge Function deployment.

## Key Paths

- `src/` — frontend application
- `src/lib/supabaseClient.js` — Supabase browser client (publishable key only)
- `src/lib/AuthContext.jsx` / `src/lib/authAdapter.jsx` — auth provider
- `supabase/migrations/` — Postgres schema, RLS, RPCs
- `supabase/functions/` — Deno Edge Functions (deploy with Supabase CLI)
- `vite.config.js` — Vite + `@` alias; excludes `supabase/functions` from the bundle

## Working Notes

- Use `npm run dev` for local frontend work against the hosted Supabase project.
- Edge Functions are **not** deployed by editing this repo alone. After changing `supabase/functions/`, run `npm run supabase:functions:deploy` (or deploy a single function).
- Keep Edge Function imports as `npm:@supabase/server` — never `esm.sh`.
- Never put secret/service-role keys in `VITE_*` env vars or frontend code.
- Prefer fixing deployment/routing (`OPTIONS` 404) before changing student-ID validation or RLS.
- Run `npm run lint` / `npm run build` before finishing frontend changes.
