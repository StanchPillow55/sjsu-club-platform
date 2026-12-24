---
inclusion: always
---

# Autonomous Execution

This project is set up for fire-and-forget spec execution: hand off an approved spec and let it run end-to-end without stopping for routine confirmation.

## Verification Commands

Run these after code changes and before finishing frontend work:

- `npm run lint` — ESLint (quiet)
- `npm run build` — Vite production build
- `npm run lint:fix` — auto-fix lint issues when appropriate

Fix any errors you introduce before moving on. If a failure is pre-existing and unrelated, note it and keep going.

## Do Not Pause For (reversible, routine)

- Editing, creating, or deleting source files in `src/`
- Creating components, hooks, routes, utilities
- Running lint, build, or installing standard npm dependencies
- Refactors scoped to the task

## Pause and Confirm (high-risk / irreversible)

- Supabase database migrations (`supabase/migrations/`)
- Supabase Edge Function deploys (`npm run supabase:functions:deploy`) — editing the repo does NOT deploy them
- Production deploys
- Deleting data / dropping tables or columns
- Changes to authentication, authorization, RLS policies, or secrets

## Hard Rules

- Never put secret or service-role keys in `VITE_*` env vars or frontend code. `src/lib/supabaseClient.js` uses the publishable key only.
- Keep Edge Function imports as `npm:@supabase/server` — never `esm.sh`.
- The `@` alias maps to `src/` (see `vite.config.js`); `supabase/functions` is excluded from the bundle.
