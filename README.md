# Gather

A multi-organization event platform. Organizations publish events and take registrations. They check people in with QR codes, export lists to Excel and CSV, and generate flyers with AI. After an event they collect feedback and see analytics. The UI is in English and French, it works at phone width, and it runs entirely on free tiers.

- How the system works, file by file: [docs/SYSTEM_GUIDE.md](docs/SYSTEM_GUIDE.md)
- Design decisions and why: [docs/PLAN.md](docs/PLAN.md)

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 + shadcn/ui · Supabase (Postgres + RLS, Auth, Storage, Realtime) · next-intl (en/fr) · Zod · React Hook Form · TanStack Table · Recharts · Brevo (email) · Gemini (AI text) · Cloudflare Turnstile (CAPTCHA) · Vitest · Vercel

---

## 1. Run it locally

**Requirements:** Node.js 24+ (LTS), Docker Desktop (running).

```bash
npm install
npm run db:start              # local Supabase in Docker (first run downloads ~3 GB)
cp .env.example .env.local    # then fill in the values below
npm run seed                  # Demo University: 4 clubs, 15 events, ~200 registrations
npm run dev                   # http://localhost:3000
```

The only values you must fill in locally:

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | `npx supabase status` (`PUBLISHABLE_KEY`, `SECRET_KEY`) |
| `TOKEN_SECRET`, `CRON_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`, run once for each |

Everything else has a working local default. The Turnstile entries are Cloudflare's always-pass test keys, and emails go to Mailpit. See [Environment variables](#4-environment-variables) for the full list.

### Signing in locally

Every email sent locally (magic links, invites, tickets) lands in **Mailpit** at <http://127.0.0.1:54324>. Nothing reaches a real inbox. Seeded accounts:

| Role | Email |
|---|---|
| Admin | `admin@demo.example.test` |
| Moderators | `robotics.president@…`, `debate.president@…` (2 clubs), `startup.president@…` |
| Participants | `student01@demo.example.test` … `student40@…` |

To become the **platform owner**, sign in once, then run `npm run make-platform-admin -- you@example.com`. The owner gets an **Organizations** page for creating organizations and inviting each one's first admin.

`scripts/dev-login.sh admin@demo.example.test cookies.txt` signs a seeded user in from the terminal and saves a curl cookie jar, which is useful for testing pages without a browser.

### Google sign-in locally (optional)

1. In Google Cloud Console, open APIs & Services → OAuth consent screen and choose **External**.
2. Under Credentials, create an **OAuth client ID** of type **Web application** with the redirect URI `http://127.0.0.1:54321/auth/v1/callback`.
3. Create `supabase/.env` (git-ignored) with `SUPABASE_AUTH_GOOGLE_CLIENT_ID=…` and `SUPABASE_AUTH_GOOGLE_SECRET=…`.
4. In `supabase/config.toml`, set `[auth.external.google] enabled = true`, then run `npm run db:stop && npm run db:start`.
5. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` in `.env.local`.

---

## 2. Deploy to production

The live setup is GitHub → Vercel (auto-deploys on every push to `main`), with Supabase cloud as the database. Do the steps in this order, because later steps need values from earlier ones.

### 2.1 Supabase (database, auth, storage)

1. Create a project at [supabase.com](https://supabase.com) (Free plan). Choose a region close to your users and the Vercel region; this repo uses `eu-central-1` with Vercel `fra1`. Save the database password.
2. Apply the schema. This creates the tables, RLS policies, functions and storage buckets:
   ```bash
   npx supabase link --project-ref <your-ref>
   npx supabase db push
   ```
3. From Project Settings → API Keys, copy the **project URL**, the **publishable key** and a **secret key** for Vercel.
4. Configure auth for your domain. The settings live in `deploy/production/supabase/config.toml`: site URL, redirect URLs, Brevo SMTP and the bilingual email templates.
   - Edit the domain in that file.
   - Put `SUPABASE_AUTH_SMTP_USER`, `SUPABASE_AUTH_SMTP_PASS` and `EMAIL_FROM_ADDRESS` in `.env.local` (see 2.2). The config reads them with `env()`, so they're never written into the file.
   - Run `bash scripts/push-production-auth.sh <your-ref>`.

   > **Never run a plain `supabase config push`** from the repo root. It would push the *local* settings (localhost URLs, no SMTP) to production.

### 2.2 Brevo (email, free: 300/day)

Brevo sends two kinds of mail. Both are needed.

| Kind | What it sends | How | Where the key goes |
|---|---|---|---|
| API | Tickets, invites, reminders, waitlist and feedback emails | `BREVO_API_KEY` (`xkeysib-…`) | Vercel |
| SMTP | Supabase's magic-link and confirmation emails | SMTP key (`xsmtpsib-…`) and login | `SUPABASE_AUTH_SMTP_USER` / `SUPABASE_AUTH_SMTP_PASS` in `.env.local`, pushed to Supabase by the script |

1. Create a free account at [brevo.com](https://www.brevo.com).
2. Go to **Senders, Domains & Dedicated IPs → Senders**, then add and verify the address you'll send from. That address becomes `EMAIL_FROM_ADDRESS`.
3. Go to **SMTP & API**:
   - create an API key, for `BREVO_API_KEY`;
   - create an SMTP key, for `SUPABASE_AUTH_SMTP_PASS`, and note your SMTP login.
4. In Vercel, set `EMAIL_PROVIDER=brevo`.

Supabase's built-in mailer allows only a couple of emails per hour, which is why auth mail goes through Brevo SMTP. Without your own domain, some inboxes may file mail from a free-mail sender under spam. Verifying a domain you own in Brevo (SPF/DKIM) fixes that.

### 2.3 Google sign-in (optional)

1. Create an OAuth client as in the local steps above, but use the redirect URI **`https://<your-ref>.supabase.co/auth/v1/callback`**. Add your site under *Authorized JavaScript origins*.
2. On the OAuth consent screen, publish the app (**In production**). While it is in "Testing", only listed test users can sign in. The app uses only basic scopes (email, profile), so Google doesn't require verification.
3. In the Supabase dashboard, go to **Authentication → Sign In / Providers → Google**, paste the client ID and secret, and enable it.
4. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` in Vercel, then redeploy.

### 2.4 Cloudflare Turnstile (CAPTCHA, free)

Turnstile protects registration on "open, no verification" events.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), go to **Turnstile → Add widget**.
2. Enter a name, add the hostname (for example `gather-events-app.vercel.app`), and choose the widget mode **Managed**.
3. Copy the **site key** into `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the **secret key** into `TURNSTILE_SECRET_KEY` in Vercel.
4. Redeploy. `NEXT_PUBLIC_*` values are baked in at build time.

Keep the test keys from `.env.example` in `.env.local`. Real keys only work on the hostnames you listed.

### 2.5 Gemini (AI writing and flyer text, free)

1. Go to [Google AI Studio](https://aistudio.google.com) and choose **Get API key**. Put the key in `GEMINI_API_KEY`.
2. Google renames and retires free models often. If AI features start failing with "model not found", check AI Studio for the current free Flash/Flash-Lite model and update `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`. No code change is needed.

Only event text (titles, descriptions) is sent to Gemini, never registrant data. On the free tier, Google may use prompts to improve its models.

### 2.6 Vercel (hosting)

1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new). It's detected as Next.js, and no build settings are needed.
2. Add every variable from [section 4](#4-environment-variables) under Project → Settings → Environment Variables. Mark the secret ones as **Sensitive**. Set `NEXT_PUBLIC_SITE_URL` to the production URL, without a trailing slash.
3. Deploy. `vercel.json` sets the region (`fra1`, next to the database) and a **daily cron** at 05:00 UTC. The cron calls `/api/cron/daily` with `Authorization: Bearer $CRON_SECRET`, which sends reminders and feedback requests and drains the email queue.

### 2.7 After the first deploy

1. Sign in on the live site, then make yourself platform owner against the cloud database:
   ```bash
   npx tsx --env-file=.env.cloud.local scripts/make-platform-admin.ts you@example.com
   ```
   `.env.cloud.local` is a git-ignored file holding only the cloud `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
2. Create your organization from **Dashboard → Organizations** and invite its admin.
3. Smoke-test the deploy:
   - sign in by magic link (and Google, if enabled);
   - register for an event, receive the ticket email, and scan it at check-in;
   - run the cron by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/daily`. It returns a JSON report, and a second run sends nothing new.

---

## 3. Free-tier limits

These limits were current when this was written; check each provider's pricing page.

| Service | Limit that matters here | How the app copes |
|---|---|---|
| **Vercel Hobby** | Non-commercial use only. Cron jobs run at most once a day. | One daily cron does all background work (reminders, feedback, queued email). |
| **Supabase Free** | 500 MB database, 1 GB storage, 5 GB egress/month, 50k monthly active users. **Projects pause after 7 days without activity.** | Images are size-capped and compressed. The daily cron touches the database, which keeps the project awake. |
| **Brevo Free** | 300 emails/day (API and SMTP together) | `EMAIL_DAILY_LIMIT=250` leaves room for auth emails. Over the cap, bulk mail is queued for the next day rather than dropped, while tickets and auth go first. The quota is shown in Settings. |
| **Gemini Free** | Per-minute and per-day request limits per model, and frequent 503 "high demand" errors | Timeouts, retries and a fallback model. Answers are cached, with caps of 30/hour per user and 300/day per org. |
| **Cloudflare Turnstile** | Free, no request limit | — |
| **Google OAuth** | Free; "Testing" mode allows only listed test users | Publish the consent screen (2.3). |
| **Pollinations** (flyer background art) | Free, no key, sometimes slow | 60 s timeout, plus a limit of 20 images/hour per user. |

---

## 4. Environment variables

`.env.example` documents every variable. Copy it to `.env.local` for development, and set the same names in Vercel for production. Never commit real keys; `.env.local` and `.env.cloud.local` are git-ignored.

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | Base URL used in emails, QR codes and calendar links |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | Safe for the browser |
| `SUPABASE_SECRET_KEY` | yes | **Server only**; bypasses RLS |
| `TOKEN_SECRET` | yes | Signs ticket, cancel and feedback links. Changing it invalidates every link already sent. |
| `CRON_SECRET` | yes | Protects `/api/cron/daily` |
| `EMAIL_PROVIDER` | yes | `mailpit` (local), `console`, or `brevo` (production) |
| `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | production | See 2.2 |
| `EMAIL_DAILY_LIMIT` | no | Default 250 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | production | Test keys locally; real keys from 2.4 |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS` | for AI | AI buttons are hidden while the key is empty |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | no | Shows the Google button |
| `SINGLE_ORG_SLUG` | no | Makes `/` open one organization's page directly |
| `SUPABASE_AUTH_SMTP_USER`, `SUPABASE_AUTH_SMTP_PASS` | deploy only | Read by `push-production-auth.sh`; not needed in Vercel |

---

## 5. Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | Unit tests plus **RLS permission tests** against the local database (the local stack must be running) |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase. `db:reset` re-applies all migrations and wipes data. |
| `npm run db:types` | Regenerates `src/types/database.ts` after a migration change |
| `npm run seed` | Recreates the demo data; refuses to run against a non-local database |
| `npm run make-platform-admin -- <email>` | Grants platform-owner rights |

---

## 6. Security

- **Permissions live in Postgres.** Every table has Row Level Security. `tests/rls` signs in as admins, moderators and participants from two orgs and proves each one can't read or write what it shouldn't. Capacity, waitlist and check-in run in locked Postgres functions that only server code can call.
- **The service-role key** is used only in server code (`src/lib/supabase/admin.ts`, guarded by `server-only`).
- **Headers:** every page gets a Content Security Policy with a per-request nonce (`src/lib/security/csp.ts`, applied in `src/proxy.ts`), plus HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, and a permissions policy that allows only the camera (for the QR scanner).
- **Abuse limits:** Turnstile on open registration; rate limits on sign-in (Supabase Auth), registration, check-in, feedback, AI and flyer art; signed, versioned tokens in every emailed link.

## 7. Accessibility

Pages are checked with axe-core in English and French, in light and dark themes, at 375 px and desktop widths. Other measures:

- every page has a single `<main>`, a skip link and ordered headings;
- form errors are announced and the first invalid field is focused;
- scrollable tables can be reached by keyboard;
- organization brand colours are automatically darkened or lightened to keep 4.5:1 contrast;
- animations are reduced when the OS asks for less motion.

## 8. Project layout

```
supabase/migrations     schema, RLS, triggers/functions, storage
supabase/templates      bilingual auth emails
deploy/production       production auth config (pushed by scripts/push-production-auth.sh)
messages/{en,fr}.json   all UI strings (a test checks both files have the same keys)
src/app                 routes: public pages, /login, /dashboard, /me, /api/cron
src/features            server actions and queries, by feature
src/components          UI (shadcn in components/ui)
src/lib                 Supabase clients, auth, email, AI, dates, security
tests/rls, tests/unit   Vitest suites
scripts/                seed, make-platform-admin, dev-login, Windows Vitest wrapper
```

> **Windows note:** `npm test` goes through `scripts/vitest.mjs`. It normalizes the drive-letter case (`c:` vs `C:`), which otherwise makes Vitest fail with "failed to find the runner" when it's started from VS Code's terminal.
