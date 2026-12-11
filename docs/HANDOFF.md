# Handoff note for the next coding agent

**Read this first, then `docs/PLAN.md` (decisions D1–D44), then `docs/SYSTEM_GUIDE.md` (how everything works and a file map).**
Last updated: 2026-12-11. Last commit: the "Phase 10" commit on branch `main` (`git log -1` for the hash).

---

## 1. What this project is

**Gather** is a multi-organization event management web app (events, registration, QR tickets, QR check-in, Excel exports, AI flyers, analytics). It's bilingual (English + French) and must run on **free tiers only**. The original brief is `event-management-system-prompt.md`. The first real user is CMU Africa (Kigali).

The owner is a Master's student in AI, comfortable with code. They want you to drive the architecture and implementation as a senior full-stack engineer and to explain key decisions briefly.

**Live:** https://gather-events-app.vercel.app (Vercel, auto-deploys on push to `main`).

---

## 2. Where we are

| Phase | Status |
|---|---|
| 1 Foundation, 2 Admin & moderators, 3 Events, 4 Public side, 5 Registration | ✅ done |
| Deploy (Vercel + Supabase cloud + Brevo) | ✅ done |
| 6 Check-in, 7 Tables & exports, 8 AI flyers, 9 Analytics/feedback/reminders/audit/cron | ✅ done, deployed. Production migrations applied (verified with `--dry-run`). |
| 10 Polish & deploy (accessibility, mobile, skeletons, error pages, CSP, README) | ✅ done, pushed |
| **11 Stretch goals** | ⏭️ **next: ask the owner which ones** |

### Still open from Phase 10 (owner actions)
1. **Real Turnstile keys.** Production still uses Cloudflare's always-pass **test** keys, so open-registration events have no real bot protection. The owner creates a Turnstile widget for `gather-events-app.vercel.app` (README §2.4) and puts the keys in Vercel (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`), then redeploys. Keep the test keys in `.env.local`.
2. **Live smoke test** after the Phase 10 deploy, in particular that the new Content Security Policy doesn't block anything in production: magic-link sign-in, registration with Turnstile, the ticket page, the camera scanner, realtime counters, flyer export, cover upload. Open the browser console and look for "Content-Security-Policy" errors.
3. The Phase 9 manual checks, if not done yet: Analytics, Insights, Audit log as admin (moderators denied), the feedback link from an email, and the cron by hand (`curl -H "Authorization: Bearer $CRON_SECRET" <site>/api/cron/daily`; a second run sends nothing new).

---

## 3. What Phase 10 changed (so you know what's there)

- **Accessibility** (checked with axe-core: 0 violations in en/fr, light/dark, all roles, 375 px and 1280 px):
  - org colours get two contrast-safe shades (`brandAttrs` in `src/lib/brand.ts`, D39);
  - one `<main>` per page (sidebar inset is a `div`, D42), ordered headings (`heading` props on `EmptyState` and `EventCard`);
  - visible text is part of every accessible name (sr-only prefixes instead of `aria-label` on the language and account buttons);
  - scrollable tables/charts are focusable regions with captions;
  - form errors are linked with `aria-describedby` and the first invalid field gets focus;
  - darker muted text and red, `prefers-reduced-motion` (D43).
- **Mobile:** no horizontal overflow at 375 px on any page (grid `grid-cols-1` + `minmax(0,…)` fixes, `relative` on scroll wrappers so sr-only captions don't escape).
- **Loading and errors:** `src/components/skeletons.tsx` + `loading.tsx` files, `src/components/error-state.tsx` + `error.tsx` in `(site)` and `dashboard`, and `src/app/global-error.tsx` (D44).
- **Security headers:** CSP with a per-request nonce (`src/lib/security/csp.ts`, applied in `src/proxy.ts`, D40), plus HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` in `next.config.ts`.
- **README** rewritten as a from-scratch setup and deploy guide with a free-tier limits table.

### Phase 11 (stretch, ask the owner which ones)
Certificates (PDF; there's a private `certificates` storage bucket already) · announcements to registrants (email type `announcement` exists, priority 9, respects quota) · approval workflow UI (`pending_approval` status, `require_event_approval` setting and DB guards already exist) · PWA offline scanner · calendar view · embeddable widget · recurring events · photo gallery.

---

## 4. How the owner wants us to work (rules)

- **Free tiers only.** If something costs money, stop and propose a free alternative.
- **Every phase ends with:**
  - `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, all passing;
  - a manual test list for the owner;
  - a git commit, then a push, which deploys.

  Commit and push only at the end of a phase or when the owner asks.
- **Secrets:**
  - Never hard-code them and never put them in chat or in tool-call arguments.
  - Real values live only in `.env.local` (git-ignored). Cloud keys are in `.env.cloud.local` (git-ignored).
  - `.env.example` holds `""` placeholders and is committed.
  - Add secrets to Vercel by piping them from local files into `vercel env add --sensitive`.
  - Scan the staged diff for secrets before every commit.
- **The owner installs system tools themselves** (Node, CLIs, PATH changes). Give instructions; don't install them.
- **Production sends real email** (Brevo, 300/day, app cap 250). Never trigger bulk sends in production for testing.
- **Gemini gets event text only**, never registrant data.
- **Ask before production database changes** (migrations, `supabase config push`).
- Explain decisions briefly, and record new ones in `docs/PLAN.md` as D45, D46…
- Stop only processes you started.

---

## 5. Environment and commands

- **OS:** Windows 11. Shells: PowerShell 5.1 and Git Bash. Node 24, npm (not pnpm).
- **Local stack:** Docker Desktop must be running.

```bash
npm run db:start            # local Supabase (Docker); Mailpit at http://127.0.0.1:54324
npm run db:reset            # re-apply all migrations (wipes local data), then:
npm run seed                # Demo University: 4 clubs, 15 events, ~200 registrations
npm run db:types            # regenerate src/types/database.ts after changing SQL
npm run dev                 # http://localhost:3000
npm run lint; npm run typecheck; npm test; npm run build
npx next typegen            # after adding routes (typed PageProps / RouteContext)
npx supabase migration up   # apply new local migrations without wiping data
```

**Seeded users** (sign in by magic link; read the email in Mailpit):
- `admin@demo.example.test`
- moderators: `robotics.president@`, `debate.president@` (2 clubs), `startup.president@`
- participants: `student01…40@demo.example.test`

`scripts/dev-login.sh <email> <cookie-jar>` signs a user in from the terminal for curl testing. Note that it **clears Mailpit**.

**Local DB shell:** `docker exec -it supabase_db_gather psql -U postgres`. Enum and jsonb literals in raw SQL need casts (`'queued'::email_status`, `'{}'::jsonb`).

---

## 6. Accounts and production

These are identifiers, not secrets. No keys appear here.

| Service | Details |
|---|---|
| GitHub | private repo `AjaraOyin/event_management`, branch `main` |
| Vercel | project `gather-events`, team `ajara-lawals-projects`, Hobby plan, Node 24, region `fra1`, URL `gather-events-app.vercel.app` |
| Supabase cloud | project ref `uloegwszjccxchivnydo`, region eu-central-1. CLI is linked. The DB password is in `.env.local` as `SUPABASE_DB_PASSWORD` (never print it) |
| Brevo | API for app mail, SMTP for Supabase auth mail; keys in `.env.local` |
| Gemini | Google AI Studio key in `.env.local` / Vercel |
| Cloudflare Turnstile | **not created yet** (test keys in use) |

Production auth config (site URL, redirects, SMTP, email templates) lives in `deploy/production/supabase/config.toml` and is pushed with `scripts/push-production-auth.sh`. **Never run a plain `supabase config push`**: it would push the localhost settings to production.

---

## 7. Conventions in this codebase

- **Next.js 16.4 is not the Next.js in your training data.** Read `node_modules/next/dist/docs/` before using an unfamiliar API.
  - Middleware is `src/proxy.ts`.
  - `params` and `searchParams` are async.
  - Use typed `PageProps<"/route">` and `RouteContext<"/route">`.
  - `cacheComponents: false` (see D16).
  - The React Compiler lint rules are on.
- **Layout:**
  - routes in `src/app/` (public pages in `(site)`, staff area in `dashboard`);
  - domain logic and Server Actions in `src/features/<domain>/`;
  - shared code in `src/lib/`;
  - UI in `src/components/` (shadcn in `components/ui`).
- **Server Actions** return `ActionResult` (`src/lib/action-result.ts`), re-validate input with Zod, and check permissions with `requireStaff`, `getAdminContext` or `getManagedEvent`.
- **Supabase clients:**
  - `lib/supabase/server.ts` is the user client, where RLS applies. Use it by default.
  - `lib/supabase/admin.ts` is the service role, which bypasses RLS. Use it only after checking permissions in code, or for token links and the cron.
- **Dashboard event lists** must use `managedEventsFilter` (`src/lib/events/managed.ts`), because published events are publicly readable through RLS (see D18).
- **Writes that touch capacity or check-in** go through the Postgres functions (`create_registration`, `cancel_registration`, `perform_check_in`…), which only the service role can execute.
- **New tables:**
  - enable RLS, add policies built from `can_manage_event` / `is_org_admin` / `is_org_staff`, and grant explicitly;
  - add RLS tests in `tests/rls/`;
  - run `npm run db:types`.
- **Migrations** are named `supabase/migrations/2026MMDD0000NN_name.sql`. On Supabase cloud, pgcrypto is in the `extensions` schema, so write `extensions.gen_random_bytes()`.
- **i18n:**
  - Every UI string goes in **both** `messages/en.json` and `messages/fr.json`; a test enforces identical keys.
  - To add many keys, write two fragment JSON files and run `python scripts/merge-messages.py en-frag.json fr-frag.json`.
  - French uses "vous" consistently.
  - Keys can't contain dots (dots nest).
  - `t.has()` needs a cast to the key type.
  - No locale prefix in URLs.
- **Links in emails never change data on GET.** They open a page with a button (D26).
- **Emails:**
  - always go through `sendEmail` (transactional, priority 1) or `enqueueEmails` (bulk, drained by the cron);
  - templates live in `src/lib/email/templates/` and take the registrant's locale.
- **Timezones:** store UTC and display in the event's or org's timezone (`src/lib/dates.ts`, `datetime.ts`).

---

## 8. Gotchas we already hit (save yourself time)

**Database and PostgREST**
- PostgREST returns at most **1000 rows**. Paginate, or aggregate in SQL.
- An `update().select()` can't `.order()` by columns that aren't in the select.
- `src/types/database.ts` is generated. Don't hand-edit it; run `npm run db:types`.

**Windows and Git Bash**
- Python file writes need `newline="\n"`, or files get CRLF line endings.
- `cat > file` without a heredoc hangs waiting on stdin.
- Foreground `sleep` may be blocked; use `python -c "import time; time.sleep(n)"`.
- Git Bash rewrites `/dashboard`-style arguments into Windows paths. Set `MSYS_NO_PATHCONV=1`.
- To run a production server you can stop later: `node node_modules/next/dist/bin/next start -p 3000` (after `npm run build`).
- Run `npm test` through `scripts/vitest.mjs` (the `c:` vs `C:` drive-letter fix).

**Vercel**
- `gather-events.vercel.app` is **someone else's** site. Ours is `gather-events-app.vercel.app`.
- Hobby cron runs only once a day. The cron route is excluded from the proxy matcher.

**Libraries and services**
- Gemini's free tier often returns 503. The retry and fallback logic is in `src/lib/ai/`. Model names come from env vars (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`).
- `html-to-image` needs `includeQueryParams: true`, and images must come through the same-origin proxy (`flyer/asset/route.ts`).

**Content Security Policy** (`src/lib/security/csp.ts`)
- Any **new third-party origin** (a script, an API the browser calls, an iframe, a font) must be added to the right directive, or the browser silently blocks it. Test with the browser console open; violations are logged as errors.
- Don't add inline `<script>` tags; Next's own scripts and next-themes get the nonce automatically. Libraries that use `eval`/`new Function` or load code from a CDN break under the CSP (Zod is set to `jitless` in `providers.tsx`; image compression runs without its CDN worker).
- `error.tsx` receives `retry()` (not `reset()`) in this Next version. `global-error.tsx` must render its own `<html>`/`<body>` and gets no global CSS.

---

## 9. Testing approach used so far

- **Unit tests** (`tests/unit`) for pure logic.
- **RLS tests** (`tests/rls`) against the local DB: they create users in two orgs and prove isolation. The local stack must be running.
- **Browser checks:** each phase was driven in headless Chrome (puppeteer-core) as each role, in English and French and at mobile width, and emails were checked in Mailpit through its API (`http://127.0.0.1:54324/api/v1/messages`).
- **Current state:** 16 test files, 181 tests, all passing at the Phase 10 commit.
- **Accessibility and CSP checks** were scripted in headless Chrome with axe-core (not committed). To repeat them, inject axe-core into each page and listen for `securitypolicyviolation` events.

---

## 10. Suggested first steps for you

1. `git log --oneline -5` and `git status` to confirm you are at the Phase 10 commit with a clean tree.
2. Ask the owner about the open items in section 2 (Turnstile keys, live smoke test).
3. Start the local stack and run `npm test` to confirm a green baseline.
4. Ask the owner which Phase 11 stretch goals they want, propose a plan, then build it.
