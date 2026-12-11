# Gather: how the system works and how it was built

This guide explains Gather from top to bottom: what it does, how it is built, why each choice was made, and what each part of the code is for. Section 11 lists likely interview questions with short answers.

Read it in order the first time. After that, the file map in section 9 lets you jump to the code behind any feature.

---

## 1. What Gather is, in one minute

Gather is a web app that any organization that runs events can use: a university, a company or a community group. With it, they can:

- publish events on a public page;
- take registrations (people scan a QR code on a flyer, open the event page and register);
- send each registrant a ticket by email, with a QR code;
- check people in at the door by scanning their ticket, or with a QR code projected on a screen;
- see registrations and attendance in tables, and export them to Excel or CSV;
- make event flyers with AI-written text (Google Gemini);
- see analytics, collect feedback, send reminders, and keep an audit log.

The first real user is CMU Africa. A staff member is the **Admin**, club presidents are **Moderators**, and students are **Participants**. Nothing in the code is specific to a school, though. "Clubs" are just a configurable kind of *group*, and each organization picks its own word for them ("Club", "Team", "Équipe").

**Constraints that shaped every decision:**
- **Zero budget.** Everything runs on free tiers: Vercel Hobby, Supabase Free, Brevo Free (300 emails/day), Gemini free tier and Cloudflare Turnstile.
- **Bilingual:** French and English from day one.
- **Real security:** permissions are enforced in the database, not only hidden in the UI.

**Live URL:** https://gather-events-app.vercel.app

---

## 2. The four roles

| Role | Example | What they can do |
|---|---|---|
| **Platform Owner** | the developer | Creates organizations and invites each one's first Admin. This is a flag on the user's profile (`is_platform_admin`), not a per-org role, because it spans every org. It can only be set from the database (`npm run make-platform-admin`). |
| **Admin** | school admin office | Everything inside their organization: groups, inviting and removing moderators, every event, every registration, exports, settings, analytics and the audit log. |
| **Moderator** | club president | Creates events for the groups they are assigned to. Sees and edits **only** events they own or co-moderate. Cannot invite people or change settings. |
| **Participant** | student | Browses, registers, gets a ticket, checks in and gives feedback. **Participants need no account and no membership row.** |

Two details are worth mentioning in an interview:
- **Co-moderators.** An Admin can add extra moderators to one event (for example a club's VP who helps at check-in). Moderators still can't add moderators.
- **Ownership hand-off.** When an Admin removes a moderator, that person's events are not deleted. Ownership moves to someone the Admin picks. This is why events have both `owner_id` (who is responsible now) and `created_by` (who made it, which never changes).

---

## 3. Tech stack, and why each piece

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16** (App Router, TypeScript, React 19) | One codebase for the pages, the server logic (Server Actions and Route Handlers) and the API. It deploys to Vercel for free. |
| Styling | **Tailwind CSS 4 + shadcn/ui** (Radix primitives) | Accessible components that we own as source files (`src/components/ui`), not a black-box library. |
| Database + auth + files | **Supabase**: Postgres, Auth, Storage, Realtime | Postgres **Row Level Security (RLS)** puts the permission rules inside the database. Auth handles magic links and Google sign-in. Storage holds images. Realtime powers the live check-in counters. |
| DB access | **supabase-js + generated types** (not an ORM such as Drizzle or Prisma) | supabase-js sends the user's login token (JWT), so every query runs *as that user* and RLS applies automatically. An ORM connects as a privileged role and would bypass RLS. Types are generated from the schema (`npm run db:types`). |
| Validation | **Zod** | Every input from the browser is re-validated on the server. The same schemas feed the forms. |
| Forms | **react-hook-form** | Large forms (the event editor) without re-rendering on every keystroke. |
| i18n | **next-intl** | All UI text lives in `messages/en.json` and `messages/fr.json`. |
| Tables | **TanStack Table v8** | Sorting, filtering, pagination and column toggles, headless (we control the markup). |
| Rich text | **Tiptap**, then **sanitize-html** on the server | A friendly editor for club presidents. The HTML is cleaned server-side before it is stored, so displaying it is safe. |
| QR | **qrcode** (generate), **qr-scanner** (scan) | qr-scanner uses the browser's native `BarcodeDetector` when it exists, falls back to a web worker otherwise, and works on iOS Safari. |
| Excel/CSV | **exceljs**, **papaparse** | Files are built on the server, behind the same permission checks. |
| Email | **Brevo** (API for app mail, SMTP for login mail) | Free with no domain needed. Resend would need a domain we own. |
| AI | **Gemini** via `@google/genai` | Free tier. Returns structured JSON validated by Zod. |
| Charts | **Recharts** | Simple React charts. |
| Flyer export | **html-to-image** + **jsPDF** (in the browser) | The editor shows the flyer as real HTML/CSS, so exporting that same DOM is true "what you see is what you get". |
| Bot protection | **Cloudflare Turnstile** | Free CAPTCHA. |
| Tests | **Vitest** | Unit tests plus RLS tests against a real local database. |
| Hosting | **Vercel** (region `fra1`, Frankfurt) | Close to the Supabase database (eu-central-1, also Frankfurt), so each query round-trip is short. |

All the decisions, with their reasons, are recorded as D1–D38 in [PLAN.md](PLAN.md). Interviewers like hearing that you kept a decision log.

---

## 4. Architecture

```
 Browser (React)                          Vercel (Next.js server)                     Supabase
 ───────────────                          ───────────────────────                     ────────
 Pages + client components  ──request──▶  src/proxy.ts (refresh session,             Postgres
                                           redirect if not signed in)                 ├─ tables + RLS policies
                                           │                                          ├─ triggers (counters, audit,
                                           ▼                                          │   defaults, guards)
                                          Server Components (read data)  ─user JWT─▶  ├─ SECURITY DEFINER functions
                                          Server Actions (writes)        ─────────▶   │   (register, check-in, cancel…)
                                          Route Handlers (exports, QR,   ─service──▶  └─ analytics functions
                                           .ics, cron)                     role       Auth (magic link, Google)
                                           │                                          Storage (covers, logos, flyers)
 Supabase Realtime ◀──────── live counters ┼──────────────────────────────────────── Realtime
                                           │
                                           ├──▶ Brevo (email)     ├──▶ Gemini (AI text)
                                           └──▶ Turnstile (bots)  └──▶ Pollinations (flyer art, optional)

 Vercel Cron (05:00 UTC daily) ──▶ /api/cron/daily ──▶ reminders, feedback requests, email queue, cleanup
```

**Two Supabase clients, used deliberately:**
1. **User client** (`src/lib/supabase/server.ts`, `client.ts`): carries the signed-in user's JWT, so RLS applies. This is the default for anything a logged-in person reads.
2. **Admin / service-role client** (`src/lib/supabase/admin.ts`): bypasses RLS. It is used only on the server, after the code has checked permissions itself, or for flows with no signed-in user (open registration, emailed links, the cron). The file imports `server-only`, so the build fails if browser code ever imports it.

**Where the rules live (defence in depth):**
1. `src/proxy.ts` gives a fast redirect to /login for `/dashboard` and `/me`. This is for convenience, not security. It also attaches the Content Security Policy to every page (6.13).
2. Pages and actions check permissions again: `requireStaff`, `getAdminContext`, `getManagedEvent`.
3. Postgres RLS is the real wall. Even if the app code had a bug, the database refuses rows the user may not see.

**How the app is organized:**
- `src/app/`: routes (URLs). `(site)` holds the public pages, `dashboard` the staff area, `api` the machine endpoints.
- `src/features/<domain>/`: the business logic for each domain (`registration`, `checkin`, `events`…). It contains Server Actions (`actions.ts`), Zod schemas (`schema.ts`) and pure helpers.
- `src/lib/`: shared building blocks (Supabase clients, email, tokens, dates, AI, rate limiting).
- `src/components/`: reusable UI.

---

## 5. The database

The schema is in `supabase/migrations/` (plain SQL, applied in filename order).

| Migration | What it adds |
|---|---|
| `…0001_core.sql` | Enums and all the tables |
| `…0002_rls.sql` | Grants, permission helper functions, RLS policies |
| `…0003_triggers_functions.sql` | Triggers (timestamps, defaults, counters, audit) and the atomic business functions |
| `…0004_storage_realtime.sql` | Storage buckets with per-folder policies; Realtime publication |
| `…0005_invites.sql` | `accept_invite()`; a guard that a moderator's group belongs to the same org |
| `…0006_public_listing.sql` | Index for the public event listing |
| `…0007_flyer_storage_read.sql` | Lets event managers read saved flyer files |
| `…0008_reminders_feedback_analytics.sql` | Reminder/feedback timestamps, `event_analytics()`, `org_analytics()`, audit noise fix |

### Main tables

| Table | Holds |
|---|---|
| `organizations` | Name, slug, branding colour, timezone, default language, default registration mode, allowed email domains, the org's word for "group" (in en/fr) |
| `profiles` | One per user (created by a trigger when someone signs up). Language, `is_platform_admin` |
| `memberships` | **Staff only**: (org, user, role = admin/moderator) |
| `groups`, `group_moderators` | Clubs, and which moderators belong to which club |
| `invites`, `invite_groups` | Moderator invites. **Only a SHA-256 hash of the token is stored** |
| `events` | Everything about an event, plus denormalized counters `confirmed_count`, `waitlist_count`, `checked_in_count` and `is_full` |
| `event_comoderators` | Extra moderators per event |
| `event_questions` | Custom registration questions (6 types) |
| `registrations` | Name, email, answers (jsonb), status (`pending_verification` / `confirmed` / `waitlisted` / `cancelled`), language, `token_version` |
| `registration_verifications` | The 6-digit code (hashed), expiry and attempt counter |
| `check_ins` | One row per registration (a unique constraint prevents double check-in), and the method used |
| `venue_qr_secrets` | A random secret per event for the rotating venue QR |
| `flyers`, `ai_generations` | Saved flyer designs; a cache of AI answers |
| `feedback` | 1–5 rating and a comment, one per registration |
| `email_outbox` | Every email: a log, the queue and the daily quota counter in one table |
| `audit_log` | Who did what, when |
| `rate_limits` | Counters for rate limiting |

**Clever bits worth explaining:**
- **One registration per person per event** is a *partial unique index*: `unique (event_id, email) where status <> 'cancelled'`. Someone who cancels can register again later.
- **Counters are kept by triggers.** When a registration's status changes, a trigger recounts. The public page can then show "12 spots left" without counting rows, and the Realtime subscription only needs to watch one row.
- **Tables nobody should touch directly** (`registration_verifications`, `venue_qr_secrets`, `rate_limits`) have RLS on and *no policies*, and their grants are revoked. Only the service role can reach them.
- **Column-level grants.** Users can only update `full_name`, `avatar_url` and `locale` on their profile, so nobody can make themselves platform admin. On events, the counters, `owner_id` and `created_by` can't be written by clients.

### RLS helper functions

These live in `0002_rls.sql`, and every policy is built from them:
- `is_platform_admin()`, `is_org_admin(org)`, `is_org_staff(org)`, `is_group_moderator(group)`
- `can_manage_event(event)`: true for an admin of the event's org, the owner, or a co-moderator
- `is_event_public(event)`, `is_org_public(org)`

They are `SECURITY DEFINER` so they can look up memberships without recursive RLS checks. Each one has a fixed `search_path` (a standard hardening step).

### The atomic business functions

These are in `0003_triggers_functions.sql`. **Only the service role can execute them.**

| Function | What it guarantees |
|---|---|
| `create_registration` | Locks the event row (`SELECT … FOR UPDATE`), checks it's open, then decides confirmed / waitlisted / full. **Two people tapping "Register" for the last seat at the same instant can't both get it.** |
| `confirm_registration` | After the email code is verified, decides seat vs waitlist under the same lock |
| `cancel_registration` | Cancels, bumps `token_version` (which kills old ticket links), and promotes the first waitlisted person (`FOR UPDATE SKIP LOCKED`). It returns that person's id so the app can email them. |
| `perform_check_in` | Checks the event, the status and the check-in time window. Inserts with `on conflict do nothing`, so a second scan returns `already_checked_in` |
| `hit_rate_limit` | Fixed-window counter: insert-or-increment, returns allowed or not |
| `remove_moderator` | Hands their events to a new owner and removes their links, in one transaction |
| `accept_invite` (0005) | Locks the invite, checks expiry, revocation and that the email matches, then creates the membership and group links and writes the audit entry, all at once |
| `event_analytics`, `org_analytics` (0008) | Compute all the chart data in SQL and return a small JSON document |

### Triggers

- `events_fill_defaults`: fills the timezone, language and registration mode from the org; zeroes the counters; forces `pending_approval` if the org requires approval.
- `events_guard`: blocks moving an event to a group you don't moderate, publishing without approval, and un-cancelling.
- `sync_event_counters` and `sync_checkin_counter`: keep the counters right.
- `audit_row_change`: writes to `audit_log` on changes to events, groups, memberships and orgs. It records exactly which fields changed (from → to). `event_meaningful_change` skips changes that only touch counters, so check-ins don't spam the log.
- `handle_new_user`: creates the profile row when someone signs up.

---

## 6. How the main features work

### 6.1 Sign-in
- **Magic link + 6-digit code** (`src/app/(site)/login/actions.ts`): Supabase sends one email containing both a link and a code. The code helps when the link opens on another device.
- **Google sign-in** (`src/app/auth/callback/route.ts`): the OAuth PKCE code is exchanged for a session.
- `src/proxy.ts` refreshes the session cookie on every request. It **fails open**: if the refresh errors, the page still loads and its own checks apply, rather than the whole site returning 500.
- `src/lib/auth/session.ts` → `getCurrentUser()` verifies the JWT signature with `getClaims()`. It is cached per request with React `cache()`.
- The login email templates (`supabase/templates/*.html`) are bilingual.

### 6.2 Language (i18n)
- **There is no `/fr/` in URLs** (`/e/my-event`, not `/fr/e/my-event`). Printed QR codes must never break or force a language.
- The language is chosen from: cookie (set by the switcher, or from the user's profile at sign-in) → browser `Accept-Language` → English (`src/i18n/request.ts`).
- Emails go out in the **registrant's** language (`registrations.locale`), not the organizer's.
- Event content can also be bilingual: `events.translations` holds a French or English version of the title and description, and a "✨ Translate" button calls Gemini.
- A unit test checks that `en.json` and `fr.json` have exactly the same keys and no empty strings.

### 6.3 Organizations, groups and the team (Phase 2)
- The **active org** is stored in a cookie. A person can be staff in several orgs and switches with the org switcher. `getOrgContext()` (`src/lib/org/context.ts`) re-validates the choice on every request.
- **Invites** (`src/features/team/`): the Admin enters an email and groups, or uploads a CSV (merged per email, up to 200 rows). A random 32-byte token is emailed; only its hash is stored. The invite expires after 7 days.
- **Accepting an invite needs an explicit click** (`invite/[token]/accept-button.tsx`), never a page load. Corporate email scanners pre-open links, and a GET must never change anything. The person must be signed in with the **same email** the invite was sent to.

### 6.4 Events (Phase 3)
- `src/features/events/actions.ts`: create, update, publish, unpublish, cancel (with a reason), duplicate, delete, and add/remove co-moderators.
- The description is sanitized with an allowlist of tags (`src/lib/sanitize.ts`). Links always get `rel="noopener noreferrer nofollow"`.
- **Time zones:** the form takes "wall-clock" time in the event's timezone; `src/lib/datetime.ts` converts it to UTC for storage. Everything is displayed in the event's timezone, not the viewer's.
- **Phase tabs** (Upcoming / Ongoing / Past) are computed from `starts_at`/`ends_at` against the current time, so they are correct to the second even if the daily cron runs late.
- Cancelling or materially changing a published event emails the registrants (`src/features/events/notify.ts`).
- **"Events I manage" filter** (`src/lib/events/managed.ts`): published events are publicly readable, and Postgres combines policies with OR. So "events I can see" is wider than "events I manage". Dashboard lists apply this filter explicitly. This bug was found during Phase 1 testing.

### 6.5 Public pages (Phase 4)
- `/` lists the organizations, or redirects straight to one if `SINGLE_ORG_SLUG` is set. `/o/[org]` is the org landing page; its filters (search, group, category, date) live in the URL so they can be shared. `/o/[org]/past` is the archive.
- `/e/[slug]` is the event page: an "Add to calendar" `.ics` file (`calendar.ics/route.ts`), a Google Calendar link, share buttons, and a downloadable QR code pointing to the page (`qr/route.ts`).

### 6.6 Registration (Phase 5), the core flow
There are three modes, set per org with a per-event override:
1. **Members only:** sign-in is required. Optionally only some email domains are allowed (e.g. `@andrew.cmu.edu`).
2. **Email verified:** no account needed. A 6-digit code (or link) confirms the email before the registration counts.
3. **Open:** no verification. Protected by Turnstile and rate limits.

The steps (`src/features/registration/actions.ts` → `registerForEvent`):
1. Validate the input with Zod. Rate-limit by IP (10 per 10 minutes).
2. Load the event with the admin client, then check the registration window (opens-at, deadline, ended, cancelled) and whether it's full.
3. **If the person is signed in, use their account email and ignore any typed one.** They also skip the CAPTCHA and the code, because Supabase already verified their email. Otherwise, check Turnstile.
4. Check the email domain if needed. Rate-limit by email (6 per hour).
5. Validate the answers to custom questions against a Zod schema **built dynamically** from the event's questions (`answers.ts`).
6. If they are already registered, re-send the ticket **to the registered address only**, so the response leaks nothing about who registered.
7. Call `create_registration` (the locked DB function).
8. Send the code email, or the ticket email.

**Codes** (`service.ts`): 6 random digits, stored as `sha256(registrationId:code)`, valid for 15 minutes, maximum 5 attempts, compared in constant time.

**Ticket email:** includes the QR image, a calendar `.ics` attachment, and ticket and cancel links. Gmail blocks inline `data:` images, so the QR is served from a URL (`/e/[slug]/ticket/[token]/qr.png`), and that URL returns 404 once the registration is cancelled.

**Waitlist:** when someone cancels, `cancel_registration` promotes the next person and the app emails them their ticket.

**`/me` ("My events"):** a signed-in user sees their tickets. Earlier registrations made **without an account** using the same verified email are claimed automatically.

### 6.7 Signed links (no secrets in the database)
`src/lib/tickets.ts`:
```
token = base64url(registration_id) + "." + HMAC-SHA256(TOKEN_SECRET, purpose | id | token_version)[first 22 chars]
```
- **Purpose** is one of `ticket`, `cancel`, `confirm` or `feedback`. Different purposes produce different signatures, so a ticket link can never be used as a cancel link.
- **Nothing is stored.** The server can regenerate any link from the registration id. Cancelling bumps `token_version`, which revokes every old link at once.
- Comparisons use `timingSafeEqual`, which avoids timing attacks.
- The **ticket code** (6 characters, e.g. `K7Q2MX`, with no 0/O/1/I/L) is derived the same way. It is for self check-in without an account.

### 6.8 Check-in (Phase 6)
There are three ways in:
1. **Staff scans the ticket** (`dashboard/events/[id]/check-in/check-in-console.tsx`). It runs `qr-scanner` on the phone camera; the ticket QR contains the ticket URL, so a normal phone camera opens the ticket and the scanner extracts the token. The response is a big ✅/❌ with sound and vibration, designed for one-handed use. Older cancelled tickets show "no longer valid"; forged ones show "not a ticket".
2. **Rotating venue QR** (`projector/`, `src/lib/venue-token.ts`). A screen shows a QR that **changes every 30 seconds**: `window.HMAC(eventSecret, eventId|window)`. A scanned token stays valid for 5 minutes. A photo sent to a friend at home stops working within minutes, but someone who scanned it at the door has time to fill in the form. Attendees then confirm with their account or with email + ticket code (`/e/[slug]/checkin`).
3. **Manual search** for a dead phone or forgotten ticket, plus **walk-ins** (register and check in in one step, if the event allows it).

Undo is possible and is audited. **Live counters** use Supabase Realtime: the dashboard subscribes to changes on the event row (`use-live-counts.ts`), and RLS still applies to the subscriber.

### 6.9 Tables and exports (Phase 7)
- TanStack Table (`src/components/tables/data-table.tsx`) provides search, sort, filter, pagination and column visibility.
- Exports are built **on the server** by Route Handlers: `dashboard/events/[id]/export/route.ts` for one event, `dashboard/export/route.ts` for the whole org (a date range, one sheet per event or a combined sheet).
- The `.xlsx` file includes a **summary sheet** (counts, attendance rate) in the org's colours.
- **CSV safety:** a UTF-8 BOM so Excel keeps accents. Any text cell starting with `= + - @` gets a leading `'`, which prevents **formula injection** (a registrant named `=HYPERLINK(...)` can't run anything in the organizer's Excel).
- Times are written as wall-clock time in the event's timezone (the header names the zone).
- Caps: 10,000 rows per event, 100 events per org export. Every export is written to the audit log.

### 6.10 AI flyers and writing helpers (Phase 8)
- `src/lib/ai/gemini.ts` → `generateJson()`:
  - Asks Gemini for **structured JSON** (a response schema) and validates it with Zod.
  - **Caches** answers in `ai_generations`, keyed by a hash of (kind, model, inputs). "Try another" bumps a variant number to get a fresh answer.
  - **Retries** with exponential backoff and jitter (`retry.ts`) on 429/5xx, **alternating between models**, because each model has separate free capacity. There is a 20 s timeout per attempt and about 50 s in total.
  - **Rate limits:** 30 per user per hour, 300 per org per day, which protects the free quota.
  - **Privacy:** only event text is sent, never registrant data.
- Helpers: ✨ Improve description, ✨ Suggest tags, ✨ Translate (`src/features/events/ai-actions.ts`).
- **The flyer editor** (`dashboard/events/[id]/flyer/`):
  - 6 templates, 3 formats (square, story, A4), palettes, 6 font pairs, an optional QR code, a language choice and optional AI background art from Pollinations.ai (free, no key).
  - The flyer is real HTML (`src/features/flyers/flyer-canvas.tsx`). **html-to-image** turns that DOM into a PNG, and **jsPDF** makes the PDF.
  - Images go through a same-origin proxy (`flyer/asset/route.ts`) so the canvas isn't "tainted" by CORS.
  - That proxy sets `Content-Security-Policy: sandbox`, so an uploaded SVG logo can't run scripts.
  - Long text shrinks to fit, but the QR code never shrinks.

### 6.11 Analytics, feedback, reminders and audit log (Phase 9)
- **The daily cron** (`vercel.json`, `src/app/api/cron/daily/route.ts`, `src/features/cron/jobs.ts`):
  - Vercel Hobby allows one run per day (05:00 UTC). The route checks `Authorization: Bearer CRON_SECRET` with a constant-time compare.
  - It runs these steps:
    1. Mark past events as completed.
    2. Queue reminders for events starting later today or tomorrow, in the event's timezone (`windows.ts`).
    3. Queue feedback requests for events that ended within the last 7 days. They go only to people who checked in, or to everyone confirmed if check-in wasn't used.
    4. Drain the email queue.
    5. Housekeeping: delete old rate-limit rows and blank old email bodies.
  - **Idempotent:** `reminder_sent_at` and `feedback_requested_at` on each registration mean that running it twice never emails twice.
- **Email queue** (`src/lib/email/index.ts`):
  - `sendEmail` records every message in `email_outbox`, enforces the platform-wide daily cap (250, below Brevo's 300 because login emails bypass our counter), and **queues instead of dropping** when over the cap.
  - `drainOutbox` *claims* rows (`queued → sending`) before sending, so a crash can at worst re-send to the queue, never lose or double-send a message. It sends the most urgent first, skips stale mail (a reminder after the event started, anything for a cancelled event), retries failures every 15 minutes up to 5 times, and stops after 240 s.
- **Feedback** (`/e/[slug]/feedback/[token]`): an accessible star rating (arrow keys work) and a comment. One per registration; submitting again updates it. It is open from the event's start until 30 days after it ends. The email's star links only *pre-select* a rating; saving still needs a click. Organizers see comments without names.
- **Analytics:**
  - `event_analytics` and `org_analytics` aggregate **in Postgres** and return small JSON. This avoids PostgREST's 1000-row cap and avoids shipping every registration to the browser.
  - Pages: per-event **Insights** tab; org-wide **Analytics** for admins (3/6/12-month range).
  - Charts use one colour, and each has a "Show data" table underneath, so no information depends on colour alone and screen readers can read the numbers.
- **Audit log** (`dashboard/audit`): admin only. Filters by category and actor, 50 entries per page using cursor paging (`?before=<id>`). Every entry is turned into a human sentence ("Ada edited the event X: title, capacity").

### 6.12 Security measures, as a checklist
- RLS on every table, plus column-level grants
- Atomic, row-locked DB functions for anything involving capacity
- HMAC-signed links; invite tokens stored only as hashes; constant-time comparisons
- Rate limiting in Postgres (no Redis account needed)
- Turnstile CAPTCHA for anonymous forms
- Server-side HTML sanitizing; CSV formula-injection guard; sandboxed image proxy
- Open-redirect protection on `?next=` (`src/lib/auth/safe-redirect.ts`, which has tests)
- Service-role key only in `server-only` files; env vars validated with Zod at startup (`src/lib/env.server.ts`)
- No GET request changes data (protects against link scanners)
- Seed data uses `@demo.example.test`, which real email providers refuse, so testing can't burn the quota
- An audit log for staff actions and exports
- A Content Security Policy with a per-request nonce, plus HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, and a permissions policy that allows only the camera (6.13)

### 6.13 Polish: accessibility, mobile, loading, errors, headers (Phase 10)
- **How it was checked:** a script opened every page as each role (anonymous, participant, moderator, admin), in English and French, in light and dark themes, at 375 px and 1280 px. It ran **axe-core** (an automated accessibility checker) on each page and measured horizontal overflow. The first run flagged about 400 rule violations (counted per page variant, mostly a few shared components repeated everywhere); the final run found none. Keyboard order was checked by tabbing through each page.
- **Brand colours** (`src/lib/brand.ts`): organizations pick any colour, which may be unreadable. `accessibleOn()` mixes the colour toward black or white in 5% steps until it reaches 4.5:1 contrast. `brandAttrs()` produces one shade for light mode and one for dark mode as CSS variables, and `globals.css` picks the right one with `[data-brand]` / `.dark [data-brand]`.
- **Landmarks and headings:** each page has exactly one `<main>` (the shadcn sidebar's own `<main>` became a `div`), a skip link, and headings in order (`EmptyState` and `EventCard` take a `heading` level).
- **Accessible names:** an icon button's name must contain its visible text, so the language and account buttons use hidden prefixes ("Language: EN") instead of `aria-label` overrides.
- **Forms:** help and error text are linked with `aria-describedby`; after a failed submit, focus moves to the first invalid field.
- **Tables and charts** that scroll sideways are focusable regions with a label, so keyboard users can scroll them.
- **Motion:** `prefers-reduced-motion` turns off animations (spinners stay).
- **Loading:** `loading.tsx` files show skeletons (`src/components/skeletons.tsx`) on the slow pages. A screen reader hears "Loading…" once.
- **Errors:** `error.tsx` in the public area and the dashboard renders `ErrorState` (`src/components/error-state.tsx`), which shows a translated message, a retry button and a reference code (the error *digest*, which matches the server log). `global-error.tsx` covers crashes in the root layout itself.
- **Content Security Policy** (`src/lib/security/csp.ts`, applied in `src/proxy.ts`):
  - every request gets a random **nonce**; only scripts carrying it may run (`'strict-dynamic'` lets those scripts load others, such as Turnstile);
  - Next.js stamps the nonce on its own scripts, and the root layout passes it to the theme script;
  - Supabase (including its realtime WebSocket) and Cloudflare are the only outside origins the browser may talk to;
  - `frame-ancestors 'none'` stops other sites from framing the app (clickjacking).
  - Two libraries had to adapt: Zod 4 probes `new Function` (now `jitless`), and the image compressor tried to load a worker from a CDN (now runs on the main thread).

---

## 7. How it was built (process)

The project followed the brief in `event-management-system-prompt.md`:
1. **Plan first.** `docs/PLAN.md` holds the decisions, questions, folder structure and phase plan, and `docs/schema-draft.sql` the draft schema. Both were approved before any code was written.
2. **Eleven phases.** Each one ended with lint, type-check, tests and build, then a manual test list and a git commit:

| Phase | Commit | Date |
|---|---|---|
| 1 Foundation (Next.js, schema, RLS, auth, i18n, seed) | `74c533b` | 2026-11-22 |
| 2 Admin and moderators (groups, invites, team, settings, platform) | `9072f2d` | 2026-11-27 |
| 3 Events | `10c7442` | 2026-12-07 |
| 4 Public side | `53c5b87` | 2026-12-07 |
| 5 Registration | `8beda2f` | 2026-12-07 |
| Deploy to Vercel + Supabase cloud | several | 2026-12-10 |
| 6 Check-in | `a128a46` | 2026-12-10 |
| 7 Tables and exports | `ac0b32f` | 2026-12-10 |
| 8 AI flyers | `8a52864` | 2026-12-10 |
| 9 Analytics, feedback, reminders, audit log, cron | `c452ecd` | 2026-12-10 |
| 10 Polish (accessibility, mobile, skeletons, error pages, CSP, README) | "Phase 10" commit | 2026-12-11 |
| 11 Stretch goals | not yet | |

3. **Testing at three levels:**
   - **Unit tests** (`tests/unit`): tokens, dates, CSV parsing, exports, AI schemas, cron windows, i18n key parity…
   - **RLS tests** (`tests/rls`): they create real users (admin, moderators, participants from **two orgs**), sign in as each, and prove that every one of them can't read or write what they shouldn't. They also test capacity, waitlist and check-in against the real database functions.
   - **Browser tests:** each phase was driven in headless Chrome (puppeteer) as each role, including French, mobile widths and email rendering in Mailpit.
   - **Accessibility audit** (Phase 10): axe-core on every page and role, both languages, both themes, phone and desktop widths.
   - In total there are 181 tests in 16 files, run with `npm test`.
4. **Local development:** Supabase runs in Docker (`npm run db:start`). All emails are caught by **Mailpit** (http://127.0.0.1:54324), so nothing reaches a real inbox. `npm run seed` creates "Demo University" with 4 clubs, 15 events and about 200 registrations.

---

## 8. Deployment

- **Code:** GitHub (private repo). Pushing to `main` auto-deploys to Vercel.
- **Vercel:** project `gather-events`, Hobby plan, region `fra1`, URL https://gather-events-app.vercel.app. Secrets are set as Vercel environment variables, never in the code.
- **Supabase cloud:** a project in eu-central-1. Migrations are applied with `npx supabase db push --remote`. The production auth settings (site URL, redirect URLs, Brevo SMTP, bilingual email templates) live in `deploy/production/supabase/config.toml` and are applied with `scripts/push-production-auth.sh`.
- **Email:** Brevo. App mail goes through the API (`BREVO_API_KEY`); login mail goes through SMTP, configured in Supabase.
- **Cron:** `vercel.json` → daily at 05:00 UTC.

---

## 9. File map: what each file does

### Root
| File | Purpose |
|---|---|
| `event-management-system-prompt.md` | The original brief (requirements) |
| `docs/PLAN.md` | Architecture plan and decision log (D1–D44) |
| `docs/schema-draft.sql` | The first schema draft (historical) |
| `docs/HANDOFF.md` | Notes for whoever (or whichever AI agent) continues the work |
| `README.md` | Setup and deployment guide, environment variables, free-tier limits |
| `AGENTS.md` | Instructions for AI coding agents (Next 16 warning, pointer to the handoff) |
| `.env.example` | Every environment variable, with empty values and explanations (committed). Real values go in `.env.local` (git-ignored) |
| `next.config.ts` | Next config: Cache Components off (D16), image hosts, next-intl plugin, security headers |
| `vercel.json` | Region and daily cron |
| `vitest.config.mts`, `eslint.config.mjs`, `tsconfig.json`, `components.json` | Tool configs (`components.json` is for shadcn) |

### `scripts/`
| File | Purpose |
|---|---|
| `seed.ts` | Builds Demo University (refuses to run against a non-local DB) |
| `make-platform-admin.ts` | Sets `is_platform_admin` for an email |
| `dev-login.sh` | Signs a seeded user in from the terminal and saves cookies (for curl testing). **It clears Mailpit.** |
| `merge-messages.py` | Merges new translation keys into `messages/en.json` and `fr.json` |
| `push-production-auth.sh` | Pushes the production auth config to Supabase cloud |
| `vitest.mjs` | Windows wrapper for Vitest (fixes `c:` vs `C:` drive-letter case) |

### `supabase/`
| Path | Purpose |
|---|---|
| `migrations/*.sql` | The schema (see section 5) |
| `templates/*.html` | Bilingual magic-link and confirmation emails |
| `config.toml` | Local Supabase config |
| `deploy/production/supabase/config.toml` | Production auth config |

### `src/app/` (routes)
| Path | Page or endpoint |
|---|---|
| `layout.tsx`, `globals.css`, `not-found.tsx` | Root HTML, theme and fonts (passes the CSP nonce to the theme script), 404 |
| `global-error.tsx`, `(site)/error.tsx`, `dashboard/error.tsx` | Error screens: retry button and reference code |
| `**/loading.tsx` | Skeletons while a page loads (dashboard, event overview, org page, event page, My events) |
| `(site)/layout.tsx` | Public header and footer |
| `(site)/page.tsx` | `/`: list of orgs, or redirect to the single org |
| `(site)/o/[org]/page.tsx`, `filter-bar.tsx`, `past/page.tsx` | Org landing with filters; past events archive |
| `(site)/e/[slug]/page.tsx` | Event detail page |
| `(site)/e/[slug]/register-section.tsx`, `register-form.tsx` | Registration UI (all 3 modes, code step, Turnstile) |
| `(site)/e/[slug]/ticket/[token]/page.tsx`, `qr.png/route.ts` | Ticket page; ticket QR image |
| `(site)/e/[slug]/confirm/[token]`, `cancel/[token]`, `token-action-button.tsx` | Email-link pages that need an explicit click |
| `(site)/e/[slug]/checkin/` | Self check-in after scanning the venue QR (and walk-ins) |
| `(site)/e/[slug]/feedback/[token]/` | Feedback form |
| `(site)/e/[slug]/calendar.ics/route.ts`, `qr/route.ts`, `share-buttons.tsx` | Calendar file, event QR, share buttons |
| `(site)/login/` | Magic link + code, Google button |
| `(site)/me/page.tsx` | "My events" |
| `(site)/invite/[token]/` | Accept a moderator invite |
| `auth/callback/route.ts`, `auth/confirm/route.ts` | Google OAuth landing; magic-link landing |
| `api/cron/daily/route.ts` | The daily cron |
| `dashboard/layout.tsx` | Sidebar (role-aware nav), org switcher, email-quota banner |
| `dashboard/page.tsx` | Dashboard home |
| `dashboard/events/page.tsx`, `new/`, `event-form.tsx`, `org-export-dialog.tsx` | Event list (tabs), create form, org-wide export |
| `dashboard/events/[id]/page.tsx` | Event overview (stats, recent registrations, registration QR, co-moderators, actions) |
| `dashboard/events/[id]/edit/` | Edit form |
| `dashboard/events/[id]/registrations/`, `attendance/` | TanStack tables |
| `dashboard/events/[id]/check-in/` | Staff scanner console |
| `dashboard/events/[id]/projector/` | Rotating venue QR screen |
| `dashboard/events/[id]/flyer/` | Flyer editor, saved flyers, image proxy |
| `dashboard/events/[id]/insights/` | Per-event analytics and feedback |
| `dashboard/events/[id]/export/route.ts`, `dashboard/export/route.ts` | Excel/CSV downloads |
| `dashboard/groups/` | Groups CRUD (admin) |
| `dashboard/moderators/` | Team: invite (single or CSV), roles, groups, remove |
| `dashboard/settings/` | Org settings and branding (admin) |
| `dashboard/analytics/` | Org-wide analytics (admin) |
| `dashboard/audit/` | Audit log (admin) |
| `dashboard/platform/` | Create organizations (platform owner) |

### `src/features/` (business logic per domain)
| Folder | Contents |
|---|---|
| `registration/` | `actions.ts` (register, verify code, resend, confirm, cancel), `service.ts` (codes, ticket emails, cancel and promote), `answers.ts` (dynamic Zod for custom questions, domain check), `staff-actions.ts` (staff cancel or resend) |
| `checkin/actions.ts` | Scan ticket, manual check-in, undo, search, venue QR, self check-in, walk-in |
| `events/` | `actions.ts` (CRUD and lifecycle), `schema.ts` (event form Zod), `access.ts` (`getManagedEvent`, `canDelete`), `ai-actions.ts`, `notify.ts`, `form-defaults.ts` |
| `public/` | Public queries, URL filters, localization of event content |
| `team/` | Invites (single, CSV, resend, revoke, accept), member groups, removal |
| `groups/`, `settings/`, `platform/` | Admin and platform actions with Zod schemas |
| `exports/` | `data.ts` (fetch rows), `sheets.ts` (column layouts and labels), `files.ts` (xlsx/csv building, formula guard) |
| `flyers/` | `model.ts` (templates, formats, palettes), `flyer-canvas.tsx` (the HTML flyer), `actions.ts` (AI copy, save, delete), `facts.ts`, `fonts.ts` |
| `cron/` | `windows.ts` (pure timing rules), `jobs.ts` (the daily steps) |
| `feedback/` | Schema and the submit action |
| `analytics/shape.ts` | Turns SQL JSON into chart series |
| `audit/describe.ts` | Turns audit rows into readable sentences |

### `src/lib/` (shared building blocks)
| File | Purpose |
|---|---|
| `supabase/server.ts`, `client.ts`, `admin.ts`, `proxy.ts` | The Supabase clients (user, browser, service role, session refresh) |
| `auth/session.ts` | `getCurrentUser`, `getStaffMemberships`, `requireUser` |
| `auth/actions.ts`, `safe-redirect.ts`, `sync-locale.ts` | Sign out; safe `?next=`; language from profile |
| `org/context.ts`, `org/actions.ts` | Active org, `requireStaff`, `getAdminContext`, org switching |
| `events/managed.ts` | The "events I manage" filter |
| `tickets.ts`, `tickets.server.ts` | Signed registration links and ticket codes |
| `tokens.ts` | Random tokens, SHA-256, constant-time compare |
| `venue-token.ts` | Rotating venue QR tokens |
| `email/index.ts` | `sendEmail`, quota, `enqueueEmails`, `drainOutbox` |
| `email/providers.ts` | Brevo, Mailpit, console adapters |
| `email/layout.ts`, `translator.ts`, `reserved.ts`, `templates/*` | Email HTML shell, translations, blocked test domains, each email |
| `ai/gemini.ts`, `retry.ts`, `prompts.ts`, `schemas.ts` | Gemini client, backoff, prompts, output schemas |
| `rate-limit.ts`, `turnstile.ts` | Rate limiting via the DB function; CAPTCHA check |
| `sanitize.ts` | HTML allowlist |
| `dates.ts`, `datetime.ts` | Formatting in a timezone; wall-clock ↔ UTC |
| `ics.ts`, `qr.ts`, `storage.ts`, `slug.ts` | Calendar files, QR images, storage URLs, slugs |
| `brand.ts` | Colour contrast; `brandAttrs` gives an org colour a readable shade for each theme |
| `security/csp.ts` | Builds the Content Security Policy and the per-request nonce |
| `audit.ts` | `logAudit()` for app-level events (exports, undo) |
| `env.server.ts`, `env.public.ts` | Zod-validated environment variables |
| `action-result.ts` | Shared `{ ok, error }` result type for Server Actions |

### Other
| Path | Purpose |
|---|---|
| `src/components/ui/` | shadcn primitives (button, dialog, table, sidebar…) |
| `src/components/layout/` | Header, language switcher, theme toggle, user menu, skip link |
| `src/components/dashboard/` | Nav, org switcher, quota banner, access-denied state |
| `src/components/events/` | Event card, cover upload (compressed in the browser), rich text editor, tags input |
| `src/components/checkin/` | Sound and vibration feedback, live counts hook |
| `src/components/charts/` | Recharts wrappers and chart cards with a "Show data" table |
| `src/components/tables/data-table.tsx` | Generic TanStack table (labelled, keyboard-scrollable) |
| `src/components/empty-state.tsx`, `error-state.tsx`, `skeletons.tsx` | Empty lists, error screens, loading skeletons |
| `src/i18n/` | Locale config and resolution |
| `src/types/database.ts` | Generated DB types (don't edit by hand) |
| `messages/en.json`, `fr.json` | All UI strings |
| `tests/unit`, `tests/rls` | Test suites |

---

## 10. Problems hit and how they were solved

These make good interview stories (situation → problem → fix):

1. **Dashboards showed other people's events.** Published events are publicly readable, and Postgres ORs RLS policies together. **Fix:** an explicit "events I manage" filter for dashboard lists, with RLS still protecting registrations. A test now covers it.
2. **Race for the last seat.** Two requests could both read "1 seat left". **Fix:** a Postgres function with `SELECT … FOR UPDATE`, tested in the RLS suite.
3. **Email scanners "clicking" links.** Outlook and Gmail safety scanners open links, which would auto-accept invites or cancel tickets. **Fix:** every link opens a page with a button; GET never changes data.
4. **No email domain.** Resend needs a domain we own. **Fix:** Brevo with a verified single sender, a provider adapter, an outbox with quota and queue, and a cap of 250 because login emails bypass the app counter.
5. **Gemini free tier overloads** (503s, a request that hung for 67 s). **Fix:** per-attempt timeouts, backoff with jitter, alternating models, a result cache and per-user/org limits.
6. **Flyer export showed the wrong image.** html-to-image caches by URL without the query string. **Fix:** `includeQueryParams`, plus a same-origin proxy to avoid tainted canvases.
7. **The email drain sent nothing and spun for 240 s.** Postgres couldn't order an `UPDATE … RETURNING` by columns that weren't selected. **Fix:** select those columns, sort in JS, and throw on claim errors instead of looping.
8. **The audit log was flooded with "edited event".** The `is_full` flag flips with every registration. **Fix:** ignore counter-like fields in the audit trigger.
9. **A unit test caught a crash:** `isAuditCategory("toString")` returned true through the object prototype. **Fix:** `Object.hasOwn`.
10. **Vercel Hobby cron runs once a day**, so "24 hours before" reminders weren't possible. **Fix:** "the morning before", computed in the event's timezone, with idempotency timestamps.
11. **Deploy gotchas:**
    - The `gather-events.vercel.app` name belonged to someone else, which cost an hour of debugging a stranger's 500 errors.
    - On Supabase cloud, `pgcrypto` lives in the `extensions` schema, so calls must be schema-qualified.
    - The proxy now fails open, so a session-refresh error can't take down the whole site.
12. **Org colours made text unreadable.** A club could pick yellow, and white text on it failed contrast; dark mode made it worse. **Fix:** compute a contrast-safe shade per theme at render time (`brandAttrs`) and select it in CSS, so the theme toggle still works without JavaScript.
13. **The CSP broke forms silently.** After adding the policy, every page with a form logged "blocked eval". Zod 4 tests whether `new Function` works to speed up validation. **Fix:** `z.config({ jitless: true })`. The same audit caught the image compressor loading code from a CDN.
14. **An invisible caption made the page scroll sideways on phones.** A screen-reader-only table caption is `position: absolute`. With no positioned parent it escaped the table's scroll box and widened the page to 748 px. **Fix:** `relative` on the scroll wrapper. Found by measuring overflow at 375 px on every page, not by eye.

---

## 11. Likely interview questions, with short answers

**Q: Walk me through the architecture.**
Next.js on Vercel handles pages and server logic; Supabase provides Postgres, Auth, Storage and Realtime. Reads go through a Supabase client that carries the user's JWT, so Postgres RLS decides what they see. Writes go through Server Actions that validate with Zod, check permissions, and for anything involving capacity call a locked Postgres function. External services sit behind small adapters: Brevo, Gemini, Turnstile.

**Q: How do you enforce permissions?**
In three layers: an optimistic redirect in the proxy, checks in every page and action (`requireStaff`, `getManagedEvent`), and RLS in Postgres as the real wall. Helper functions like `can_manage_event()` keep the policies readable. A test suite signs in as users from two orgs and proves isolation.

**Q: Why not use an ORM?**
Most ORMs connect as a privileged role and bypass RLS unless you set JWT claims on every transaction by hand. supabase-js sends the user's token, so RLS works automatically. Types are still generated from the schema.

**Q: How do you stop overbooking?**
`create_registration` locks the event row with `SELECT … FOR UPDATE`, so concurrent registrations queue up. Counters are kept by triggers. A partial unique index stops duplicate registrations.

**Q: How do the ticket links work without storing tokens?**
They're HMAC signatures of (purpose, registration id, token version) using a server secret. The server can always regenerate them, a ticket link can't be used as a cancel link, and bumping `token_version` revokes all old links.

**Q: How does the rotating venue QR prevent cheating?**
The token is an HMAC of the event id and the current 30-second window, signed with a per-event secret. It expires after 5 minutes, so a photo shared with someone at home soon stops working.

**Q: How do you handle the email limits?**
Every email goes through one function that logs it in `email_outbox` and checks a platform-wide daily cap. Over the cap, mail is queued, never dropped. The daily cron drains the queue by priority, claiming rows first so a crash can't double-send.

**Q: How do you use AI responsibly here?**
Only event text is sent, never personal data. The output is constrained to a JSON schema and validated. There are caps per user and per org. Results are cached, and failures degrade gracefully ("AI is busy, try again").

**Q: How did you handle bilingual support?**
next-intl with two message files and a test that keeps their keys identical. There's no locale in the URL, so printed QR codes stay valid. Emails go out in each registrant's language, and event content can carry a translation.

**Q: How did you test it?**
Unit tests for pure logic; RLS tests against a real local Postgres with real users from two orgs; and end-to-end runs in headless Chrome for every role, in both languages and at mobile width. Each phase ended with lint, type-check, tests and build.

**Q: How did you make it accessible?**
I ran axe-core on every page as every role, in both languages and both themes, at phone and desktop width, and fixed everything until it reported zero. The main fixes: brand colours are adjusted automatically to keep 4.5:1 contrast; there's one `main` landmark per page and headings are in order; buttons' accessible names contain their visible text; form errors are linked to their fields and focus moves to the first error; scrollable tables are keyboard-reachable; reduced motion is respected. Automated tools catch only part of the problems, so I also tabbed through every page.

**Q: What security headers does it send, and why a nonce?**
A Content Security Policy with a fresh random nonce per request: only scripts carrying that nonce run, so an injected `<script>` is inert even if sanitizing ever failed. `'strict-dynamic'` lets trusted scripts load what they need, such as Turnstile. Also HSTS, `X-Frame-Options: DENY` plus `frame-ancestors 'none'` against clickjacking, `nosniff`, a strict referrer policy, and a permissions policy that only allows the camera for the scanner. The cost is that every page is rendered per request, which this app already did.

**Q: What would you do with more time or money?**
- A custom email domain (better deliverability; Resend becomes possible).
- An hourly cron for true "24 h before" reminders.
- An offline-capable (PWA) scanner.
- Certificates and an approval-workflow UI.
- Error monitoring (Sentry).
- Rate limiting at the edge.

**Q: What was the hardest part?**
Pick one story from section 10. The dashboard RLS-OR bug and the email-scanner problem are good ones: each shows a non-obvious failure and a principled fix.

**Q: How does a moderator's data stay separate from another club's?**
RLS: a moderator can only insert events for groups they moderate (`is_group_moderator`). They can only see or update events they own or co-moderate. Registrations are readable only through `can_manage_event`. The `events_guard` trigger also blocks moving an event to a group they don't moderate.

**Q: What happens when an Admin removes a moderator?**
`remove_moderator()` moves their events to a new owner the Admin chose and removes their group and co-moderator links and their membership, all in one transaction. `created_by` keeps the history.
