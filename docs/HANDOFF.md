# Handoff note for the next coding agent

**Read this first, then `docs/PLAN.md` (decisions D1–D38), then `docs/SYSTEM_GUIDE.md` (how everything works and a file map).**
Last updated: 2026-12-11. Last commit: `c452ecd` (Phase 9), branch `main`, working tree clean apart from these docs.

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
| 6 Check-in, 7 Tables & exports, 8 AI flyers, 9 Analytics/feedback/reminders/audit/cron | ✅ done, pushed, deployed |
| **10 Polish & deploy** | ⏭️ **next: start here** |
| 11 Stretch goals | later |

### Blocking item (the owner must do it, or explicitly approve you doing it)
Two migrations are **not yet applied to the production database**:
- `supabase/migrations/20261210000007_flyer_storage_read.sql`
- `supabase/migrations/20261210000008_reminders_feedback_analytics.sql`

Until they're applied in production:
- saving flyers fails;
- the Insights and Analytics pages error;
- the cron's reminder and feedback steps fail.

To apply them, the owner runs `npx supabase db push --remote` from the project folder, or pastes both files into the Supabase SQL editor (0007 first). An earlier attempt by an agent to run the push was blocked by the permission system, so **don't try to work around that; ask the owner.** To check the state: `npx supabase db push --remote --dry-run`.

### Phase 9 manual checks (the owner may not have done these yet)
1. As admin: Dashboard → Analytics (range links, charts, "Show data" tables), the event Insights tab and the Audit log (filters, paging).
2. As a moderator: Analytics and Audit log are hidden and denied; Insights works only for their own events.
3. Feedback link from an email: stars, comment, thank-you; reopening it shows "Update".
4. The cron by hand: `curl -H "Authorization: Bearer $CRON_SECRET" <site>/api/cron/daily` returns a JSON report. A second run sends nothing new.

---

## 3. What to build next: Phase 10 (Polish & deploy)

1. **Accessibility pass**, in both languages:
   - keyboard navigation and visible focus everywhere;
   - labels and `aria-*` on icon buttons;
   - colour contrast (org colours come from users, so see `src/lib/brand.ts` `readableTextOn`);
   - headings order and `lang` attribute;
   - the skip link (`src/components/layout/skip-link.tsx`) works;
   - dialogs trap focus.
2. **Mobile pass at 375px width:**
   - every public page and the registration form;
   - the ticket page, the check-in scanner and the projector;
   - the dashboard tables (TanStack) and the charts.
3. **Loading states:**
   - `loading.tsx` skeletons for slow dashboard pages (`src/components/ui/skeleton.tsx` exists);
   - empty states everywhere a list can be empty (`src/components/empty-state.tsx` exists).
4. **README rewrite:** full from-scratch setup for:
   - Supabase cloud (project, `db push`, auth URLs, `scripts/push-production-auth.sh`);
   - Brevo (API key, verified sender, SMTP for auth);
   - Gemini (AI Studio key);
   - Google OAuth (consent screen, redirect URI for cloud: `https://<ref>.supabase.co/auth/v1/callback`);
   - Turnstile;
   - Vercel (env vars, cron, region);
   - a free-tier limits table.
5. **Real Turnstile keys.**
   - Production still uses Cloudflare's always-pass **test** keys, so there is no real bot protection yet.
   - The owner must create a Cloudflare account and a Turnstile widget for `gather-events-app.vercel.app`.
   - The keys go into `.env.local` and Vercel (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`).
6. **Production review:**
   - all env vars are present in Vercel;
   - security headers (consider adding a CSP, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy` in `next.config.ts` → `headers()`; the camera must stay allowed for the scanner);
   - a final smoke test of the live site as each role.
7. Finish with lint + typecheck + tests + build, a manual test list for the owner, and a commit, "Phase 10: …".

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
- Explain decisions briefly, and record new ones in `docs/PLAN.md` as D39, D40…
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

---

## 9. Testing approach used so far

- **Unit tests** (`tests/unit`) for pure logic.
- **RLS tests** (`tests/rls`) against the local DB: they create users in two orgs and prove isolation. The local stack must be running.
- **Browser checks:** each phase was driven in headless Chrome (puppeteer-core) as each role, in English and French and at mobile width, and emails were checked in Mailpit through its API (`http://127.0.0.1:54324/api/v1/messages`).
- **Current state:** 15 test files, 167 tests, all passing at `c452ecd`.

---

## 10. Suggested first steps for you

1. `git log --oneline -5` and `git status` to confirm you are at `c452ecd` plus the docs.
2. Ask the owner whether the production migrations (section 2) have been applied. If they have, verify with the dry-run command.
3. Start the local stack and run `npm test` to confirm a green baseline.
4. Propose a Phase 10 plan (section 3) to the owner, then build it.
