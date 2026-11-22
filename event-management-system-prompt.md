# Build Brief: Event Management System (working name: **Gather**)

> Paste this whole file into Claude Code as the opening prompt. Rename "Gather" to whatever you like.

## Your role

You are my senior full-stack engineer and pair programmer. We are building a production-quality, multi-organization event management web app together. I am a Master's student in AI and comfortable with code, but I want you to drive the architecture and implementation while explaining key decisions briefly.

**How I want us to work:**
1. First, read this whole brief. Then reply with: (a) any questions or contradictions you spot, (b) your proposed folder structure, (c) the database schema as SQL, and (d) the phase plan below, adjusted if needed. **Wait for my OK before writing app code.**
2. Build in the phases listed at the end. At the end of each phase: run lint + type-check + build, tell me what to test manually, and make a git commit with a clear message.
3. Keep everything on **free tiers**. I have no budget. If something needs a paid service, stop and propose a free alternative.
4. Never hard-code secrets. Use `.env.local` and give me an `.env.example`.
5. Prefer simple, boring, well-documented libraries over clever ones.

---

## 1. What the product is

A web app that lets any organization that runs events (a university, a company, a community group) publish events, take registrations through QR codes, record attendance through QR codes, export the data to Excel, and generate flyers with AI.

My first real user is my school (CMU Africa): a staff member in administration is the **Admin**, club presidents are **Moderators**, and students are **Participants**. But nothing in the code may be school-specific: "clubs" are just a configurable kind of group.

---

## 2. Roles & permissions

| Role | Who (school example) | Can do |
|---|---|---|
| **Platform Owner** (optional, me) | Developer | Create organizations, assign their first Admin. Hidden from normal UI. |
| **Admin** (Event Admin) | Admin office staff | Everything inside their organization: create/edit/delete groups (clubs), invite/remove Moderators, assign Moderators to groups, see/edit/delete **all** events, see all registrations & attendance, export everything, approve events (if approval is on), edit org branding & settings, see audit log and analytics. |
| **Moderator** (Event Moderator) | Club president | Create events for the group(s) they're assigned to; see/edit/delete **only events they created** (or co-moderate, see below); see registrations & attendance for those events; export those; run check-in; generate flyers. **Cannot** add moderators, cannot see other people's events in the dashboard, cannot change org settings. |
| **Participant** | Student / staff / public | Browse upcoming events, filter, register, get a ticket, check in, give feedback. |

Rules:
- Permissions must be enforced **on the server and in the database** (Postgres Row Level Security), not just hidden in the UI.
- A Moderator can be in more than one group. An event belongs to exactly one group.
- **Co-moderators:** an Admin (only) can add extra moderators to a specific event so a club's VP can help at check-in. This doesn't break the rule that moderators can't add moderators.
- When an Admin removes a Moderator, their events stay and ownership moves to the Admin (or another moderator the Admin picks).
- Moderators are added by **email invite**: Admin enters email + group → invite email with a sign-up link → invite expires after 7 days. Also support **bulk invite from CSV** (email, name, group).

---

## 3. Registration & sign-in policy

I couldn't decide if participants should sign in, so build it as a **setting**, not a hard-coded choice:

**Org-level default + per-event override, with three modes:**

1. **Members only (sign-in required)**: participant signs in with Google or an email magic link. The org can restrict to email domains (e.g. `@andrew.cmu.edu`). Best for schools/companies: one click, no fake names, no duplicates, and their history ("my events") just works.
2. **Open with email verification (no account)**: participant fills name + email (+ custom fields), gets a 6-digit code or confirmation link by email, and the registration only counts once confirmed. Best for public events. Stops fake and duplicate sign-ups without forcing an account.
3. **Open, no verification**: fastest, for informal events. Protect with Cloudflare Turnstile (free CAPTCHA) and rate limiting.

Why it's a setting: a closed community (school) already knows its people, so sign-in costs nothing and makes the data clean. A public audience won't create accounts for one event, but you still need a verified email to send the ticket and stop spam.

Other registration rules:
- One registration per email (or user) per event.
- Optional **capacity** with automatic **waitlist**: if someone cancels, the next person is promoted and emailed.
- Optional **registration deadline** and **opens-at** time.
- **Custom registration questions** per event (short text, long text, single choice, multiple choice, checkbox, number). Answers go into the registrations table and the exports.
- Participants can **cancel** their own registration via a link in their email.

---

## 4. QR codes

Generate QR codes in-app with the `qrcode` npm package. No external API needed.

### 4a. Registration QR
- Each event has a short public link: `/e/<slug>` → event page with Register button.
- The Registration QR encodes that link. Downloadable as PNG and SVG, and printed on the flyer automatically.

### 4b. Attendance / check-in QR. Support **both** methods, chosen per event:

**Method A: Personal ticket (default, most secure)**
- After registering, each participant gets a **personal ticket QR** (shown on screen + emailed + "Add to wallet-style" downloadable PNG). It encodes a signed, unguessable ticket token.
- Moderators open a **Scanner page** on their phone (`/dashboard/events/<id>/check-in`), which uses the phone camera (`html5-qrcode` or `@zxing/browser`) to scan tickets.
- On scan: show a big green ✅ with the name, or a red ❌ with the reason (not registered / already checked in / wrong event / event not active). Play a sound + vibrate.

**Method B: Venue QR (self check-in)**
- A Moderator opens a **Projector page** that shows a full-screen QR on a screen at the venue.
- The QR's token **rotates every 30 seconds** and is only valid during the event's check-in window (e.g. 30 min before start until end). This stops people sharing a photo of the QR and checking in from home.
- Scanning opens a page where the participant confirms identity (signed-in user, or email + ticket code for open events).
- Setting: **allow walk-ins** (unregistered people can register-and-check-in in one step) on/off.

Both methods:
- Prevent duplicate check-ins (record first check-in time).
- **Manual check-in fallback**: search by name/email and tap "Check in" (for dead phones).
- Live counter on the dashboard: registered / checked in / waitlisted.

---

## 5. Data tables & exports

Inside the app (not Google Sheets), each event has two data tables:
- **Registrations**: name, email, custom answers, registration time, status (confirmed / pending verification / waitlisted / cancelled).
- **Attendance**: name, email, check-in time, method (ticket / venue / manual), checked-in by.

Table features: search, sort, filter by status, pagination, column show/hide.

**Exports:** "Download Excel (.xlsx)" and "Download CSV" on both tables. Use `exceljs` and generate the files server-side. The Excel file should have nicely formatted headers, auto column widths, and a second sheet with a summary (event name, date, totals, attendance rate). Admin also gets **org-wide exports** (all events in a date range, one sheet per event or one combined sheet).

---

## 6. Events

Event fields: title, slug, group (club), description (rich text: use Tiptap or a simple Markdown editor), category/tags, start & end date-time **with timezone**, venue name + address, or online link, or hybrid, cover image (upload), capacity, registration mode, deadline, check-in method, custom questions, contact person, status.

**Event lifecycle:** `draft` → (`pending_approval` if org requires approval) → `published` → `completed` (auto after end time) or `cancelled`.
- Cancelling an event emails all registrants.
- **Duplicate event** button (copy everything except dates and registrations).
- Optional **recurring events** (weekly/monthly) can be a stretch goal.

**Views:**
- **Upcoming / Ongoing / Past** tabs everywhere.
- Every event shows **who created it** and when, plus last edited by.
- Admin sees all events. Moderator sees only their own (plus co-moderated).

---

## 7. Public landing page (Participants)

- Landing page = **all upcoming published events** for the organization, as attractive cards (cover image, date badge, group, title, spots left).
- **Filters:** group/club, category/tag, date range (today / this week / this month / custom), online/in-person, "spots available". Plus a search bar.
- Filters live in the URL query string so filtered views are shareable.
- Each org gets its own public URL: `/o/<org-slug>`. Add an org switcher or a root page that lists public orgs.
- Event detail page: full info, map link, Add to Calendar (`.ics` download + Google Calendar link), share buttons, Register button, spots left.
- **"My events"** page for signed-in participants: upcoming tickets, past attended events, certificates.

---

## 8. AI flyer generator

**Important design decision:** don't ask an image model to draw the whole flyer. Image models garble text, and on the Gemini free tier image models aren't free anyway. Instead:

1. Use the **Gemini API free tier** (Flash / Flash-Lite text model, key from Google AI Studio) to turn the event data into **structured JSON**: headline, sub-headline, 2–4 short highlight bullets, call-to-action text, suggested color palette (hex), suggested font pairing from an allowed list, a template choice from our template list, and a mood keyword.
   - Use structured output / JSON schema so the response always parses.
   - Put the model name in an env var (`GEMINI_MODEL`) because Google renames models often.
   - Add retry-with-backoff for HTTP 429 (rate limit), and cache results per event so we don't burn quota.
2. Render the flyer with **our own HTML/CSS templates** (5–6 distinct, good-looking designs: bold poster, minimal, gradient, photo-background, academic/formal, playful). The text is real text, so it's always sharp and spelled correctly. The org logo, group name, date/time/venue and the **Registration QR** are inserted automatically.
3. Optional background art: use the event's uploaded cover image, or a free image source (e.g. Unsplash API free tier, or Pollinations.ai). Treat this as optional and make it degrade gracefully if the service is down.
4. **Editor:** user can tweak text, swap template, change palette, regenerate copy, toggle QR.
5. **Export:** PNG (Instagram square 1080×1080, story 1080×1920, A4 portrait) and PDF. Use `html-to-image` on the client (or `@vercel/og`/Satori on the server, so pick whichever is more reliable and tell me why).
6. Save generated flyers to the event so they can be re-downloaded.

Also use the same Gemini key for two small helpers: "✨ Improve my description" (rewrites the event description) and "✨ Suggest tags".

---

## 9. Extra features (include these; mark stretch goals clearly)

**Core (build these):**
- Email notifications (Resend free tier): registration confirmation with ticket QR + `.ics`, waitlist promotion, event updated/cancelled, moderator invite.
- **Reminder emails** 24h before the event. Vercel Hobby cron runs at most once a day, so run one daily job that sends reminders for all of tomorrow's events.
- **Analytics dashboard**: per event (registrations over time, attendance rate, no-show rate, check-in time histogram) and org-wide for Admin (events per group, most-attended events, active groups, monthly trend). Use Recharts.
- **Post-event feedback form**: auto-emailed after the event (1–5 rating + comment). Results shown to the event's moderators and Admin.
- **Audit log**: who created/edited/deleted/exported what, and when (Admin only).
- **Org branding**: logo, primary color, name. These are used across the public pages, emails and flyers.
- Responsive, mobile-first (the scanner and check-in will be used on phones), dark mode, accessible (keyboard nav, contrast, alt text).

**Stretch goals (later phases):**
- **Certificates of attendance** (auto-generated PDF for checked-in participants, downloadable from "My events").
- **Announcements**: moderator sends a message to all registrants of their event (with a daily send limit to stay under the email quota).
- **Event approval workflow** (org setting: Admin must approve before publish).
- **PWA**: installable, offline-tolerant scanner that queues check-ins and syncs when back online.
- **Event photo gallery** after the event.
- **Public calendar view** (month grid) alongside the card list.
- **Embeddable widget**: `<iframe>` of an org's upcoming events for their own website.
- **Multi-language UI** (English + French).

---

## 10. Tech stack (all free tier)

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Server Actions / Route Handlers for the backend |
| Hosting | **Vercel Hobby** | Free, but non-commercial only. Fine for a student/school project. |
| UI | **Tailwind CSS + shadcn/ui**, `lucide-react` icons, `framer-motion` for small animations | |
| Database + Auth + File storage | **Supabase Free** (Postgres, Auth, Storage, RLS) | Free projects **pause after ~1 week with no DB activity**, so add a daily Vercel cron that runs a cheap query (the reminder job already does this). |
| ORM / queries | Supabase JS client with generated types (or Drizzle, so propose one) | |
| Validation | **Zod** (shared between forms and server) | |
| Forms | react-hook-form | |
| Tables | TanStack Table | |
| QR generate / scan | `qrcode` / `html5-qrcode` (or `@zxing/browser`) | |
| Excel / CSV | `exceljs` / `papaparse` | |
| Email | **Resend** free tier | 100 emails/day, 3,000/month. Build an email queue + daily counter so we never silently exceed it, and show a warning in the Admin UI when close. |
| AI | **Gemini API** free tier via `@google/genai` | Text model only; model ID in env var |
| Charts | Recharts | |
| Bot protection | Cloudflare Turnstile (free) + simple rate limiting | |
| Dates | `date-fns` + `date-fns-tz` | Store UTC, display in org timezone |

If you think a different free option is clearly better for any row, say so before we start.

---

## 11. Data model (starting point, so refine it)

```
organizations(id, name, slug, logo_url, primary_color, timezone, default_registration_mode, allowed_email_domains[], require_event_approval, created_at)
profiles(id → auth.users, full_name, email, avatar_url)
memberships(id, org_id, user_id, role: 'admin'|'moderator'|'participant', created_at)
groups(id, org_id, name, slug, description, logo_url)          -- "clubs"
group_moderators(group_id, user_id)
invites(id, org_id, email, role, group_id, token, expires_at, accepted_at, invited_by)
events(id, org_id, group_id, created_by, updated_by, title, slug, description, category, tags[], starts_at, ends_at, timezone,
       location_type, venue, address, online_url, cover_url, capacity, registration_mode, registration_opens_at, registration_deadline,
       checkin_method, allow_walk_ins, status, created_at, updated_at)
event_comoderators(event_id, user_id, added_by)
event_questions(id, event_id, label, type, options jsonb, required, position)
registrations(id, event_id, user_id null, name, email, answers jsonb, status, ticket_token, verified_at, created_at, cancelled_at)
check_ins(id, event_id, registration_id, method, checked_in_by null, checked_in_at)   -- unique(registration_id)
venue_qr_secrets(event_id, secret)                               -- for rotating venue tokens (HMAC of secret + time window)
flyers(id, event_id, template, content jsonb, image_url, created_by, created_at)
feedback(id, event_id, registration_id, rating, comment, created_at)
email_log(id, org_id, type, to_email, status, sent_at)            -- also used for daily quota counting
audit_log(id, org_id, actor_id, action, entity_type, entity_id, metadata jsonb, created_at)
```

Write **RLS policies** for every table and a short test script that proves: a moderator cannot read another moderator's event registrations; a participant cannot read anyone else's registration; an admin of org A cannot see org B.

---

## 12. Pages (route map)

```
/                                   → list of public orgs (or redirect if single-org mode)
/o/[org]                            → upcoming events + filters (landing page)
/o/[org]/past                       → past events archive
/e/[slug]                           → event detail + register
/e/[slug]/ticket/[token]            → participant ticket (QR)
/e/[slug]/checkin                   → venue self check-in (from rotating QR)
/e/[slug]/feedback/[token]          → feedback form
/me                                 → my events, tickets, certificates
/login, /invite/[token]

/dashboard                          → role-aware overview (stats, upcoming, quick actions)
/dashboard/events                   → Upcoming / Ongoing / Past tabs (admin: all; moderator: own)
/dashboard/events/new
/dashboard/events/[id]              → overview, edit, questions, QR codes
/dashboard/events/[id]/registrations
/dashboard/events/[id]/attendance
/dashboard/events/[id]/check-in     → camera scanner + manual search
/dashboard/events/[id]/projector    → full-screen rotating venue QR
/dashboard/events/[id]/flyer        → AI flyer generator/editor
/dashboard/events/[id]/analytics
/dashboard/events/[id]/feedback
/dashboard/groups                   → (admin) clubs CRUD
/dashboard/moderators               → (admin) invite, bulk CSV invite, assign groups, remove
/dashboard/analytics                → (admin) org-wide
/dashboard/audit-log                → (admin)
/dashboard/settings                 → (admin) branding, registration defaults, email domains, approval
```

---

## 13. Design direction

I want this to look **genuinely good**, not like a default template.
- Clean, modern, confident: generous whitespace, strong type hierarchy, rounded cards with subtle shadows, one bold accent color (from org branding) on a neutral base.
- Event cards with a big date badge (day number + month), cover image, group chip, and a "spots left" indicator.
- Smooth, small micro-interactions (hover lift on cards, success animation on check-in).
- Empty states with friendly illustrations/messages and a clear next action.
- Skeleton loaders, toast notifications (`sonner`), confirm dialogs for destructive actions.
- The scanner page must be dead simple: huge feedback, works one-handed.
- Light + dark mode. Test at 375px wide.

---

## 14. Quality & security checklist

- Zod validation on every server action; never trust the client.
- RLS on every table; service-role key used **only** in server code.
- Ticket and venue tokens: random, unguessable, signed (HMAC). Venue tokens expire every 30s.
- Rate-limit registration, verification-code and check-in endpoints.
- Escape/sanitize rich-text descriptions.
- Handle timezones correctly (store UTC; display in org timezone; show the timezone label).
- Seed script with demo data: 1 org ("Demo University"), 4 clubs, 1 admin, 3 moderators, ~15 events across past/ongoing/upcoming, ~200 registrations.
- README with setup steps (Supabase project, env vars, Resend, Gemini key, Vercel deploy).
- Basic tests for permission logic and token validation (Vitest).

---

## 15. Build phases

1. **Foundation**: Next.js + Tailwind + shadcn setup, Supabase project wiring, schema + migrations + RLS, auth (Google + magic link), org/membership model, seed data, base layout + dark mode.
2. **Admin & Moderators**: groups CRUD, invite flow (single + CSV), role-aware dashboard, route protection.
3. **Events**: create/edit/duplicate/cancel, custom questions, cover upload, lifecycle statuses, Upcoming/Ongoing/Past views with "created by".
4. **Public side**: org landing page with filters + search, event detail, Add to Calendar, share.
5. **Registration**: three registration modes, email verification, capacity + waitlist, confirmation emails with ticket QR, cancel link, email quota guard.
6. **Check-in**: personal ticket scanning, rotating venue QR + projector page, manual check-in, live counters.
7. **Tables & exports**: registrations/attendance tables, Excel + CSV exports (per event and org-wide).
8. **AI flyers**: Gemini JSON copy, HTML templates, editor, PNG/PDF export, "improve description" helper.
9. **Analytics, feedback, reminders, audit log**: charts, feedback emails, daily cron (reminders + keep-alive), audit log page.
10. **Polish & deploy**: accessibility pass, mobile pass, loading/empty states, README, deploy to Vercel, production env vars.
11. **Stretch goals**: certificates, announcements, approval workflow, PWA offline scanner, calendar view, embed widget, French.

Start now with step 1 of "How I want us to work": questions, folder structure, SQL schema, and the confirmed phase plan.
