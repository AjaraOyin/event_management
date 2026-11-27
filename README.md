# Gather

A multi-organization event platform: publish events, take registrations, check people in with QR codes, export to Excel and generate flyers with AI. The UI is in English and French, and everything runs on free tiers.

Design notes and decisions: [docs/PLAN.md](docs/PLAN.md).

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 + shadcn/ui · Supabase (Postgres + RLS, Auth, Storage, Realtime) · next-intl (en/fr) · Zod · Vitest

## Local setup

**Requirements:** Node.js 24+ (LTS), Docker Desktop (running).

```bash
npm install
npm run db:start              # local Supabase in Docker (first run downloads ~3 GB)
cp .env.example .env.local    # then fill in the values below
npm run seed                  # Demo University: 4 clubs, 15 events, ~200 registrations
npm run dev                   # http://localhost:3000
```

Fill `.env.local`:

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | `npx supabase status` (`API_URL`, `PUBLISHABLE_KEY`, `SECRET_KEY`) |
| `TOKEN_SECRET`, `CRON_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` (run once per variable) |
| Everything else | Optional for local development. Defaults are documented in `.env.example`. |

### Signing in locally

Every email sent locally is caught by **Mailpit** at <http://127.0.0.1:54324>: magic links, and app emails such as moderator invites (`EMAIL_PROVIDER=mailpit`). Nothing reaches a real inbox. Seeded accounts:

| Role | Email |
|---|---|
| Admin | `admin@demo.example.test` |
| Moderators | `robotics.president@…`, `debate.president@…` (2 clubs), `startup.president@…` |
| Participants | `student01@demo.example.test` … `student40@…` |

To make yourself the platform owner: sign in once, then run `npm run make-platform-admin -- you@example.com`. You'll get an **Organizations** page in the dashboard for creating orgs (e.g. CMU Africa) and inviting their first admin.

From a terminal, `scripts/dev-login.sh admin@demo.example.test cookies.txt` signs a seeded user in and saves the session as a curl cookie jar. It's handy for testing pages without a browser.

### Email providers

| `EMAIL_PROVIDER` | Use |
|---|---|
| `mailpit` | Local development (default): real-looking emails in the Mailpit inbox |
| `console` | Prints emails to the terminal |
| `brevo` | Real delivery (needs `BREVO_API_KEY` + a verified `EMAIL_FROM_ADDRESS`) |

Every email is logged in the `email_outbox` table, which also counts the daily quota (`EMAIL_DAILY_LIMIT`, platform-wide). Over the limit, emails are queued rather than dropped. Real providers never send to reserved test domains like `@demo.example.test`.

### Google sign-in (optional)

1. In Google Cloud Console, go to APIs & Services → OAuth consent screen and choose **External**.
2. Under Credentials, create an **OAuth client ID** of type **Web application**. Authorized redirect URI: `http://127.0.0.1:54321/auth/v1/callback`.
3. Create `supabase/.env` (git-ignored) with `SUPABASE_AUTH_GOOGLE_CLIENT_ID=…` and `SUPABASE_AUTH_GOOGLE_SECRET=…`.
4. In `supabase/config.toml`, set `[auth.external.google] enabled = true`, then run `npm run db:stop && npm run db:start`.
5. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` in `.env.local`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | Unit tests + **RLS permission tests** against the local database |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase. `db:reset` re-applies all migrations and wipes data. |
| `npm run db:types` | Regenerate `src/types/database.ts` after changing a migration |
| `npm run seed` | Recreate the demo data (refuses to run against a non-local database) |

## Security model in one paragraph

Every table has Row Level Security, and permissions live in Postgres, not just the UI. `tests/rls` signs in as real admins, moderators and participants from two orgs and proves they can't read or write what they shouldn't. Capacity, waitlist and check-in run in Postgres functions with row locks, and only server code can call them. The service-role key is used only in server code (`src/lib/supabase/admin.ts`, guarded by `server-only`).

## Project layout

```
supabase/migrations   schema, RLS, triggers/functions, storage
supabase/templates    bilingual auth emails
messages/{en,fr}.json all UI strings (a test checks both files have the same keys)
src/app               routes (public pages, /login, /dashboard, /me)
src/lib               supabase clients, auth/session, dates, env validation
tests/rls, tests/unit Vitest suites
scripts/              seed, make-platform-admin, Windows vitest wrapper
```

> **Windows note:** `npm test` goes through `scripts/vitest.mjs`. It normalizes the drive-letter case (`c:` vs `C:`), which otherwise makes Vitest fail with "failed to find the runner" when it's started from VS Code's terminal.
