# Contributing

Thanks for helping with the SJSU Club Platform.

## Development

1. Fork and clone the repo.
2. `npm install`
3. Copy `.env.example` to `.env.local` and set your Supabase publishable values.
4. `npm run dev`

## Edge Functions

If you change anything under `supabase/functions/`, deploy with the Supabase CLI against the linked project. A missing function shows up as `OPTIONS … 404` in the browser — that is a deployment problem, not a frontend bug.

## Pull requests

- Keep PRs focused.
- Run `npm run lint` and `npm run build` before opening a PR.
- Do not commit `.env.local`, secret keys, or service-role credentials.
