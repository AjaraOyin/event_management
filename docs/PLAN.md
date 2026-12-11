# Gather: architecture & plan (step 1 of the brief)

Status: **approved 2026-11-21, Phase 1 starting.** Schema: [schema-draft.sql](schema-draft.sql).

### Resolved answers (2026-11-21)
- **Email: no domain → Brevo free** (300/day). We use the API for app mail and SMTP for Supabase auth mail (magic links). The app-side daily cap is set to **250** because auth emails go straight through SMTP and bypass our counter. Sender: a verified single address (ideally a dedicated Gmail for the project). Brevo sends mail from free-mail addresses via its own domain, so some messages may land in spam. A CMU subdomain later would fix that, and switching only touches the email adapter.
- **Node:** the user installs it themselves (current LTS + pnpm). The Supabase CLI comes in as a dev dependency (`pnpm supabase ...`), so no global install is needed.
- **Supabase:** local stack via Docker Desktop for development and RLS tests. A cloud project is needed by Phase 6 at the latest, because the phone camera needs HTTPS.
- **Accounts already held:** GitHub, Vercel, Google Cloud, Google AI Studio. **Still to create:** Supabase, Brevo, Cloudflare (Turnstile can wait: Cloudflare's official test keys work locally until Phase 10).
- Product questions 5–10: defaults apply.

---

## 1. Decisions I've made (tell me if you disagree)

| # | Decision | Why |
|---|---|---|
| D1 | **Supabase JS client + generated types**, not Drizzle | RLS is the security boundary. supabase-js sends the user's JWT, so every query runs *as that user* and RLS applies automatically. Drizzle connects as a Postgres superuser-ish role and bypasses RLS unless we hand-set JWT claims per transaction, which is easy to get wrong. Migrations are plain SQL via the Supabase CLI. |
| D2 | **French + English from Phase 1** (moved out of stretch goals) | Adding i18n later means touching every string twice. Using `next-intl` from day 1 is cheap. |
| D3 | **No locale prefix in URLs** (`/e/my-event`, not `/fr/e/my-event`) | QR codes on printed flyers must never go stale or force a language. The locale comes from: user profile → cookie → `Accept-Language` → org default, plus a switcher in the header. Emails go out in the registrant's language (`registrations.locale`). |
| D4 | **Memberships are for staff only** (admin / moderator) | Participants don't need to join an org. In members-only mode we check their email domain against `allowed_email_domains` at registration. This removes a join step and a whole class of "why can't I register" bugs. |
| D5 | **Platform Owner = `profiles.is_platform_admin` flag**, not a role | It's cross-org, so it doesn't fit a per-org membership. It can only be set from the SQL console (the column is not client-writable). |
| D6 | **`owner_id` separate from `created_by` on events** | The brief says ownership moves to the Admin when a moderator is removed, *and* every event shows who created it. One column can't do both. |
| D7 | **Ticket / cancel / feedback links are HMAC-signed, not stored** | Token = `base64url(registration_id) . HMAC(secret, purpose + id + token_version)`. Nothing secret sits in the DB, the server can always re-show a ticket on `/me`, and bumping `token_version` revokes old links. Invite tokens are random and stored only as a SHA-256 hash. |
| D8 | **Capacity, waitlist and check-in run in Postgres functions with row locks** | Two people tapping "Register" for the last seat at the same moment must not both get it. A `SELECT … FOR UPDATE` inside one function is the simplest correct fix. |
| D9 | **Rate limiting in Postgres** (`rate_limits` table) instead of Upstash Redis | One less account. Our traffic is tiny. |
| D10 | **Flyer export: `html-to-image` on the client** (+ `jsPDF` for PDF), not Satori | The editor already shows the flyer as real HTML/CSS, so exporting that same DOM is true WYSIWYG. Satori only supports a flexbox subset of CSS (no grid, limited filters and gradients), so we'd maintain every template twice. We'll self-host fonts and proxy cover images same-origin to avoid the usual CORS/font glitches. The exported PNG is uploaded to Storage so it can be re-downloaded. |
| D11 | **QR scanning with `qr-scanner` (nimiq)** instead of `html5-qrcode` | `html5-qrcode` has been unmaintained since 2023 and has iOS Safari camera issues. `qr-scanner` is small, uses the native `BarcodeDetector` when available and a web worker otherwise, and is faster on low-end phones. |
| D12 | **Rich text: Tiptap**, HTML sanitized server-side with `sanitize-html` before storing | WYSIWYG is friendlier for club presidents than Markdown. We sanitize on write, so rendering is safe. |
| D13 | **"Completed" is computed from time**, and the daily cron also flips the stored status | Tabs (Upcoming / Ongoing / Past) use `starts_at` / `ends_at` vs now, so they're correct to the second even if the cron is late. |
| D14 | **Event content can be bilingual too** (`translations` jsonb + a "✨ Translate" Gemini button) | The UI being bilingual is only half the story if every event is in one language. This is optional per event, and the page falls back to the original language. |
| D16 | **Next.js Cache Components turned off** (`cacheComponents: false`) | Next 16 makes every cookie read stream behind `<Suspense>`, or the build fails. Nearly every page here reads the session or the locale cookie, so the static-shell model adds friction for little gain. Next 17 is expected to make Cache Components the default, so we'll revisit then. |
| D17 | **npm instead of pnpm** | It ships with Node, so there's nothing extra to install. |
| D18 | **Dashboards filter to "events I manage" explicitly** (`src/lib/events/managed.ts`) | Published events are publicly readable via RLS, and Postgres ORs policies together. So "events I can see" is wider than "events I manage". Registrations, check-ins and exports stay protected by RLS (`can_manage_event`). Found during Phase 1 testing. |
| D19 | **Email layer built in Phase 2** (`src/lib/email`), not Phase 5 | Moderator invites need email. One `sendEmail()` handles every send: it logs to `email_outbox`, enforces the platform-wide daily cap (over the cap, mail is queued, never dropped), and refuses reserved test domains on real providers. Providers: `mailpit` (local inbox, the dev default), `console`, `brevo`. Phase 5 adds the queue drain and the admin warning banner. |
| D20 | **Public pages in a `(site)` route group**; the dashboard has its own sidebar layout | The URLs don't change. Each area gets the right chrome without conditionals in the root layout. |
| D21 | **Dashboard "active org" cookie** + org switcher | A person can be staff in several orgs, and the platform owner sees all of them. Switching validates membership on the server. |
| D22 | **Invites are accepted by an explicit click**, inside one DB function (`accept_invite`) | Email link scanners pre-open links, so a GET must never accept. The function locks the invite, checks the email against the one Supabase Auth verified, creates the membership and group links, and audits, all atomically. |
| D23 | **Signed-in people skip the CAPTCHA and the code in every mode**, and always register with their account email | Their email is already verified by Supabase Auth. Using it (and ignoring any typed address) also links the registration to "My events" automatically. |
| D24 | **"My events" claims earlier email-only registrations** on visit | Someone who registered without an account and signs in later with the same (verified) email sees those tickets too. |
| D25 | **Registration emails carry a hosted QR image + an `.ics` attachment** | Gmail blocks inline `data:` images, so the QR is served from the ticket link (`/ticket/[token]/qr.png`, signed, 404 once cancelled). |
| D26 | **Every token link needs an explicit click** (confirm, cancel, accept invite) | Corporate email scanners pre-open links; a GET must never change anything. |
| D27 | **TanStack Table pinned to v8** (`^8.21.3`) | v9 changes the core API and its docs/ecosystem are still settling; v8 is stable and covers sorting, filtering, pagination and column visibility. The React Compiler skips `useReactTable` (lint rule silenced with a comment), which is harmless. |
| D28 | **Exports are built on the server by route handlers** (`exceljs` for .xlsx, `papaparse` for .csv), capped at 10,000 rows per event and 100 events per org export | Downloads stay behind the same "events I manage" check and RLS, and every export is audit-logged. Times are written as wall-clock time in the event's timezone (the header names it). CSV has a UTF-8 BOM so Excel keeps accents, and any text cell starting with `= + - @` is prefixed with `'` (formula injection). |
| D30 | **Gemini: `gemini-3.5-flash-lite` + fallback `gemini-3.1-flash-lite`**, 20 s per attempt, ~50 s total, minimal "thinking" | `gemini-flash-latest` was retired. The free tier often answers 503 "high demand" (one request hung 67 s), so each attempt has a timeout and retries alternate between models, which have separate capacity. Answers are cached in `ai_generations` per (kind, model, inputs); "Try another" bumps a variant number to get a fresh answer. Per-user (30/h) and per-org (300/day) caps protect the free quota. |
| D31 | **Flyers confirmed as `html-to-image` (D10)**, with a same-origin image proxy, `includeQueryParams`, and shrink-to-fit text | Tested in headless Chrome: exports take ~0.5 s and fonts embed correctly. Cover, logo and art go through `/dashboard/events/[id]/flyer/asset` so the canvas isn't tainted; html-to-image caches by URL *without* the query string unless told otherwise (the cover showed the logo before this fix). Long text steps down in size until it fits; the QR code never shrinks. |
| D32 | **Optional AI background art from Pollinations.ai** (free, no key) | Only a mood word and three colours are sent. Slow (5–30 s) and sometimes down, so it loads in the background and falls back to no image. Free-tier images carry a small Pollinations mark. |
| D33 | **Proxied images get `Content-Security-Policy: sandbox`** | Org logos may be SVG and art comes from a third party; served from our origin, an SVG with a script could otherwise run as a page. |
| D34 | **One cron run a day (05:00 UTC): "24 h before" becomes "the morning before"** | Vercel Hobby allows one daily run. Reminders go to events starting later today or tomorrow *in the event's timezone*, so lead time is ~12–36 h. `reminder_sent_at` / `feedback_requested_at` on each registration make every step idempotent: a re-run or a manual trigger never emails twice. |
| D35 | **Bulk mail is queued, then drained** (queue first, mark second; claim rows `queued → sending` before sending) | A crash can at worst re-queue, never drop or double-send. Most urgent first (reminders 6, feedback 8, announcements 9), stops at the daily quota or after 240 s, and skips stale mail (a reminder after the start, anything for a cancelled event). Rows stuck in `sending` for an hour are retried. |
| D36 | **Feedback requests go to people who checked in**, or to everyone confirmed if check-in wasn't used | Asking no-shows "how was it?" is odd. Requests go out for up to 7 days after the end; the form accepts answers from the start until 30 days after, one per registration (re-submitting updates it). Email star buttons only pre-select a rating; saving still needs a click (D26). Comments are shown to organizers without names. |
| D37 | **Analytics are aggregated in Postgres** (`event_analytics`, `org_analytics`, security definer with explicit permission checks) | PostgREST caps responses at 1000 rows, and a few hundred bytes of JSON is cheaper than shipping every registration. Single-series charts in the org colour with a "Show data" table under each (no colour-only meaning, screen-reader friendly). |
| D38 | **The audit log ignores `is_full`** like the other counters | It flips with registrations, so every full event looked "edited" by System. |
| D39 | **Org colours get two accessible shades** (`brandAttrs`: one nudged for light surfaces, one for dark, each to ≥ 4.5:1) | An org can pick any colour, but a light yellow on white or a navy on dark grey is unreadable. Mixing toward black/white in 5 % steps keeps the hue recognisable. CSS picks the shade with `[data-brand]` / `.dark [data-brand]`, so the theme toggle needs no JavaScript. |
| D40 | **Content Security Policy with a per-request nonce** (`'strict-dynamic'`, `style-src 'unsafe-inline'`) | The proxy makes a nonce per request; Next stamps it on its scripts and next-themes gets it for the theme script. `'strict-dynamic'` lets the Turnstile script we inject run. Styles stay `'unsafe-inline'` because React `style` attributes (brand colours, charts) can't carry a nonce, and style injection is far less dangerous than script. The flyer image proxy keeps its own stricter `sandbox` policy (D33). |
| D41 | **Zod runs `jitless`; image compression runs without a web worker** | Zod 4 probes `new Function` (blocked by CSP, logged as a violation on every form page). browser-image-compression would load its worker code from a CDN; one image on the main thread is fast enough. Neither weakens the CSP. |
| D42 | **The dashboard inset is a `<div>`, not `<main>`** | shadcn's sidebar renders `<main>` and each page has its own, which gave two (nested) main landmarks. Each page now owns its single `<main id="main">` for the skip link. |
| D43 | **Darker muted text and red, reduced motion respected** | Grey helper text and the red error colour were ~4.0:1 on cards; now ≥ 4.5:1 in both themes. `prefers-reduced-motion` turns off animations and transitions (spinners stay, as they signal work). |
| D44 | **Errors and loading have their own UI** (`error.tsx` per area, `global-error.tsx`, `loading.tsx` skeletons) | A crash shows a translated message, a retry button and a reference code (the error digest, which matches the server log) instead of a blank page. Skeletons are announced once (`role="status"`) and are otherwise hidden from screen readers. |
| D29 | **Accepting `npm audit` warnings from `exceljs`** (transitive `glob`/`unzipper`/`uuid`) | They affect reading/unzipping untrusted archives; we only ever *write* workbooks from our own data. Revisit when exceljs 5 ships. |
| D15 | **Email outbox table** = queue + log + quota counter | Transactional mail (codes, tickets) is sent immediately if quota allows. Bulk mail (reminders, feedback requests, announcements) is queued and drained by the daily cron. Over quota → stays queued for tomorrow and the Admin sees a banner. **The quota is platform-wide**, since it's one provider account shared by all orgs. |

## 2. Questions & contradictions I found

**Blocking (I need answers before Phase 1):**

1. **Email sender / domain: the biggest issue.**
   - **Resend free tier can only email *your own address* until you verify a domain you own.** Without a domain, students would get no tickets.
   - **Supabase's built-in email** (used for magic links) now only delivers to your project's team members and is limited to a few per hour. So magic-link sign-in needs a custom SMTP provider in any case.
   - Free options:
     - (a) **You own or can get a domain** (Rwanda `.rw`, a cheap `.xyz`, or a subdomain from CMU IT) → Resend for app email + Resend SMTP for Supabase auth. Cleanest.
     - (b) **No domain** → **Brevo** free (300/day; you verify a single sender email address, no domain needed) or **Gmail SMTP with an app password** (~500/day; works from a Gmail account, though deliverability is weaker). I'd pick Brevo.
   - I'd build the email layer behind a small adapter so we can switch providers later. Which situation are you in?
2. **Node.js isn't installed** on this machine (or isn't on PATH). Can I install **Node 22 LTS** for you (via `winget install OpenJS.NodeJS.LTS`), or would you rather do it yourself or use `nvm-windows`? Package manager: I suggest **pnpm**.
3. **Local Supabase or cloud-only?** Docker Desktop is installed but not running. The RLS test suite is best run against a local Supabase stack (`supabase start` uses Docker), so tests can reset the DB freely. The alternative is a second free Supabase project as a "test" DB. Are you OK running Docker Desktop while developing?
4. **Accounts.** Which of these do you already have? Supabase, Vercel, GitHub (to push the repo and for Vercel deploys), Google Cloud (for Google sign-in OAuth credentials), Google AI Studio (Gemini key), Cloudflare (Turnstile). None cost money. I'll walk you through each when its phase comes, so you don't need them all today.

**Product questions (I'll use the default in brackets if you don't answer):**

5. **Two moderators of the same club:** should they see each other's events for that club? The brief says moderators see only events they created or co-moderate. That means two co-presidents of one club wouldn't see each other's drafts. [Default: follow the brief, own + co-moderated only.]
6. **Co-moderators:** can they edit the event, or only see registrations and run check-in? [Default: view + edit + check-in + export; no delete.]
7. **Single-org mode:** at launch it's just CMU Africa. Should `/` redirect straight to that org's page? [Default: env var `SINGLE_ORG_SLUG`; if set, `/` redirects there.]
8. **Name:** keep "Gather"? It works in both languages.
9. **Gemini free tier privacy note:** Google may use free-tier prompts to improve their models. We only send event text, never registrant data, so I think that's fine. Agreed?
10. **Members-only + domain restriction:** should Google sign-in be restricted to the domain too? If CMU emails are Google Workspace accounts, "Sign in with Google" + domain check is one click. [Default: yes, enforce domain on any sign-in method at registration time.]

**Smaller things I've already adjusted:**
- Vercel Hobby cron runs once a day, so anything that needs to be immediate (waitlist promotion, cancellation emails, verification codes) is sent inline in the request. Only bulk mail waits for the cron.
- Moderator invites can cover several groups (the CSV can repeat an email with different groups; they're merged into one invite).
- Seed data uses `@example.test` emails, and the mailer refuses to send to that domain, so seeding can't burn the quota.
- Event slugs are global (because of `/e/<slug>`), and generated as `title-xxxx` with a short random suffix.
- `pending_approval` exists in the schema from day 1 (cheap), but the approval UI stays a stretch goal as you listed.

## 3. Folder structure

```
gather/
├─ .env.example
├─ README.md
├─ docs/                          PLAN.md, schema-draft.sql, decisions
├─ messages/
│  ├─ en.json                     all UI strings (next-intl)
│  └─ fr.json
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/                 0001_core.sql, 0002_rls.sql, 0003_functions.sql, 0004_storage.sql ...
│  └─ tests/                      (optional pgTAP)
├─ scripts/
│  ├─ seed.ts                     Demo University: 4 clubs, 1 admin, 3 mods, ~15 events, ~200 regs
│  └─ gen-types.ts
├─ public/                        static assets, sounds (scan beep), fonts
├─ src/
│  ├─ app/
│  │  ├─ (public)/
│  │  │  ├─ page.tsx              org list / single-org redirect
│  │  │  ├─ o/[org]/page.tsx      landing + filters
│  │  │  ├─ o/[org]/past/
│  │  │  ├─ e/[slug]/             detail, ticket/[token], checkin, feedback/[token], cancel/[token]
│  │  │  ├─ me/
│  │  │  ├─ login/  invite/[token]/
│  │  ├─ dashboard/
│  │  │  ├─ layout.tsx            role-aware sidebar, guards
│  │  │  ├─ page.tsx
│  │  │  ├─ events/ ...           new, [id]/{registrations,attendance,check-in,projector,flyer,analytics,feedback}
│  │  │  ├─ groups/ moderators/ analytics/ audit-log/ settings/
│  │  ├─ api/
│  │  │  ├─ cron/daily/route.ts   reminders, feedback mails, outbox drain, status flip, keep-alive
│  │  │  ├─ export/[...]/route.ts xlsx/csv streams
│  │  │  ├─ ics/[slug]/route.ts
│  │  │  └─ venue-token/[id]/route.ts
│  │  └─ auth/callback/route.ts
│  ├─ components/
│  │  ├─ ui/                      shadcn primitives
│  │  ├─ events/ registration/ checkin/ flyer/ tables/ charts/ layout/
│  ├─ features/                   server actions + zod schemas, one folder per domain
│  │  ├─ events/{actions.ts,schema.ts,queries.ts}
│  │  ├─ registrations/ checkin/ groups/ invites/ flyers/ exports/ analytics/ settings/
│  ├─ lib/
│  │  ├─ supabase/{server.ts,client.ts,admin.ts,middleware.ts}   admin.ts = service role, server-only
│  │  ├─ auth/{session.ts,permissions.ts}
│  │  ├─ tokens.ts                HMAC ticket / venue / cancel tokens
│  │  ├─ email/{index.ts,provider.ts,templates/*.tsx,quota.ts}   react-email templates, en+fr
│  │  ├─ ai/{gemini.ts,prompts.ts,schemas.ts}
│  │  ├─ qr.ts  ics.ts  dates.ts  rate-limit.ts  turnstile.ts  sanitize.ts  audit.ts
│  ├─ i18n/{request.ts,config.ts}
│  ├─ types/database.ts           generated by supabase gen types
│  └─ middleware.ts               session refresh + locale detection
├─ tests/
│  ├─ unit/                       tokens, permissions, capacity logic, date handling
│  └─ rls/                        moderator A vs B, participant isolation, org A vs org B
└─ vercel.json                    daily cron
```

## 4. Stack changes vs. the brief

| Row | Brief | Proposal | Reason |
|---|---|---|---|
| Email | Resend | **Brevo** (API + SMTP), behind an adapter | No domain; Resend needs one |
| QR scan | html5-qrcode / zxing | `qr-scanner` | D11 |
| i18n | (stretch) | `next-intl`, from Phase 1 | D2 |
| Email templates | – | `react-email` | Bilingual, typed, previews locally |
| Rate limit | "simple" | Postgres function | D9 |
| Dates | date-fns + date-fns-tz | `date-fns` v4 + `@date-fns/tz` (+ `fr` locale) | The official tz package for date-fns v4 |
| PDF | – | `jsPDF` (flyer PDF), `pdf-lib` (certificates) | Free, client/server, no headless Chrome needed |

Everything else stays as in the brief: Next.js App Router + TS, Tailwind + shadcn/ui, lucide, framer-motion, Supabase, Zod, react-hook-form, TanStack Table, qrcode, exceljs, papaparse, Gemini via `@google/genai` (`GEMINI_MODEL` env var), Recharts, Turnstile, sonner, Vitest.

## 5. Phase plan (adjusted)

Each phase ends with lint + type-check + build + tests, a manual test list for you, and a git commit.

1. **Foundation.** Next.js + TS + Tailwind + shadcn, **next-intl (en/fr) + language switcher**, Supabase local + cloud wiring, migrations (schema + RLS + functions + storage), RLS test suite (Vitest against local Supabase), auth (Google + magic link) with custom SMTP, org/membership model, seed script, base layout, dark mode, `.env.example`.
2. **Admin & Moderators.** Groups CRUD, invite flow (single + CSV, multi-group), accept invite, remove moderator with event hand-off, role-aware dashboard, route guards, settings page (branding, timezone, default language, registration defaults, email domains).
3. **Events.** Create / edit / duplicate / cancel, Tiptap description, custom questions builder, cover upload (client-side compression), lifecycle statuses, Upcoming / Ongoing / Past tabs with created-by / edited-by, co-moderators (admin), optional FR/EN translation fields.
4. **Public side.** `/` + `/o/[org]` landing with URL-based filters + search, past archive, event detail, `.ics` + Google Calendar, share buttons, registration QR (PNG/SVG).
5. **Registration.** Three modes, domain restriction, 6-digit code verification, Turnstile, rate limits, capacity + waitlist + promotion, email adapter + outbox + quota guard + Admin banner, bilingual confirmation email with ticket QR + `.ics`, cancel link, `/me` page.
6. **Check-in.** Ticket scanner (big ✅ / ❌, sound, vibration, one-handed), rotating venue QR projector + self check-in page, walk-ins, manual search fallback, live counters via Supabase Realtime.
7. **Tables & exports.** TanStack registrations / attendance tables (search, sort, filter, paginate, column toggle), xlsx with summary sheet + CSV, org-wide export (date range, per-event sheets or combined), export audit entries.
8. **AI flyers.** Gemini structured JSON (with retry/backoff + cache), 6 HTML templates, editor (text, template, palette, fonts, QR toggle, language), PNG square / story / A4 + PDF, saved flyers, "✨ Improve description", "✨ Suggest tags", "✨ Translate".
9. **Analytics, feedback, reminders, audit log.** Recharts per-event + org-wide dashboards, feedback form + results, daily cron (reminders, feedback requests, outbox drain, status flip, keep-alive), audit log page with filters.
10. **Polish & deploy.** Accessibility pass, 375px mobile pass, skeletons / empty states, README (Supabase, SMTP/Resend, Gemini, Google OAuth, Turnstile, Vercel), deploy, production env vars.
11. **Stretch.** Certificates, announcements (daily limit), approval workflow UI, PWA offline scanner, calendar view, embed widget, recurring events, photo gallery.
