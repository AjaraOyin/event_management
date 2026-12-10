-- Gather 0001: extensions, enums, tables. See docs/PLAN.md for design notes.
create extension if not exists citext;
-- On Supabase, pgcrypto lives in the "extensions" schema; call its functions schema-qualified.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type org_role            as enum ('admin', 'moderator');
create type registration_mode   as enum ('members_only', 'email_verified', 'open');
create type event_status        as enum ('draft', 'pending_approval', 'published', 'completed', 'cancelled');
create type location_type       as enum ('in_person', 'online', 'hybrid');
create type checkin_method      as enum ('ticket', 'venue', 'both');
create type registration_status as enum ('pending_verification', 'confirmed', 'waitlisted', 'cancelled');
create type checkin_source      as enum ('ticket', 'venue', 'manual');
create type question_type       as enum ('short_text', 'long_text', 'single_choice', 'multiple_choice', 'checkbox', 'number');
create type email_status        as enum ('queued', 'sending', 'sent', 'failed', 'skipped');
create type app_locale          as enum ('en', 'fr');

-- ---------------------------------------------------------------------------
-- Organizations & people
-- ---------------------------------------------------------------------------
create table organizations (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null check (length(name) between 2 and 120),
  slug                      text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9])*$'),
  logo_url                  text,
  primary_color             text not null default '#4F46E5' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  timezone                  text not null default 'Africa/Kigali',
  default_locale            app_locale not null default 'en',
  default_registration_mode registration_mode not null default 'members_only',
  allowed_email_domains     text[] not null default '{}',      -- e.g. {andrew.cmu.edu}; empty = any
  require_event_approval    boolean not null default false,
  is_public                 boolean not null default true,      -- listed on "/" and reachable at /o/<slug>
  group_label_singular      jsonb not null default '{"en":"Club","fr":"Club"}',   -- "clubs" is configurable
  group_label_plural        jsonb not null default '{"en":"Clubs","fr":"Clubs"}',
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create table profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  email             citext not null,
  full_name         text,
  avatar_url        text,
  locale            app_locale,                                 -- null = follow browser / org default
  is_platform_admin boolean not null default false,             -- the hidden "Platform Owner"
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on profiles (email);

-- Staff only. Participants do NOT need a membership row (see PLAN.md, decision D3).
create table memberships (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  role       org_role not null,
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index on memberships (user_id);

create table groups (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null check (length(name) between 2 and 120),
  slug        text not null check (slug ~ '^[a-z0-9](-?[a-z0-9])*$'),
  description text,
  logo_url    text,
  color       text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, slug),
  unique (id, org_id)                                           -- lets events FK (group_id, org_id)
);

create table group_moderators (
  group_id   uuid not null references groups(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on group_moderators (user_id);

create table invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  email       citext not null,
  full_name   text,
  role        org_role not null default 'moderator',
  token_hash  text not null unique,                             -- sha256 of the emailed token; raw token never stored
  invited_by  uuid references profiles(id) on delete set null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references profiles(id) on delete set null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index invites_one_open_per_email
  on invites (org_id, email) where accepted_at is null and revoked_at is null;

create table invite_groups (
  invite_id uuid not null references invites(id) on delete cascade,
  group_id  uuid not null references groups(id) on delete cascade,
  primary key (invite_id, group_id)
);

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create table events (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null references organizations(id) on delete cascade,
  group_id                uuid not null,
  owner_id                uuid references profiles(id) on delete set null,   -- responsible person; moves to admin on removal
  created_by              uuid references profiles(id) on delete set null,   -- historical; never changes
  updated_by              uuid references profiles(id) on delete set null,
  title                   text not null check (length(title) between 3 and 160),
  slug                    text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9])*$'),  -- global: /e/<slug>
  description_html        text not null default '',          -- sanitized on the server before insert
  content_locale          app_locale not null default 'en',  -- language the organizer wrote in
  translations            jsonb not null default '{}',       -- {"fr": {"title": "...", "description_html": "..."}}
  category                text,
  tags                    text[] not null default '{}',
  starts_at               timestamptz not null,
  ends_at                 timestamptz not null,
  timezone                text not null,                     -- filled from org by trigger if omitted
  location_type           location_type not null default 'in_person',
  venue                   text,
  address                 text,
  online_url              text,
  cover_path              text,                              -- Supabase Storage path
  capacity                integer check (capacity is null or capacity > 0),
  waitlist_enabled        boolean not null default true,
  registration_mode       registration_mode not null,        -- filled from org default by trigger if omitted
  registration_opens_at   timestamptz,
  registration_deadline   timestamptz,
  checkin_method          checkin_method not null default 'ticket',
  checkin_opens_minutes   integer not null default 30 check (checkin_opens_minutes between 0 and 1440),
  allow_walk_ins          boolean not null default false,
  contact_name            text,
  contact_email           citext,
  status                  event_status not null default 'draft',
  published_at            timestamptz,
  cancelled_at            timestamptz,
  cancel_reason           text,
  -- denormalized counters, maintained by trigger on registrations (fast "spots left" + filters)
  confirmed_count         integer not null default 0,
  waitlist_count          integer not null default 0,
  checked_in_count        integer not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  foreign key (group_id, org_id) references groups (id, org_id),  -- group must belong to same org
  check (ends_at > starts_at),
  check (registration_deadline is null or registration_opens_at is null or registration_deadline > registration_opens_at)
);
create index on events (org_id, status, starts_at);
create index on events (group_id);
create index on events (owner_id);
create index on events using gin (tags);

create table event_comoderators (
  event_id   uuid not null references events(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  added_by   uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index on event_comoderators (user_id);

create table event_questions (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references events(id) on delete cascade,
  label     text not null,
  help_text text,
  type      question_type not null,
  options   jsonb not null default '[]',                      -- ["A","B"] for choice types
  required  boolean not null default false,
  position  integer not null default 0
);
create index on event_questions (event_id, position);

-- ---------------------------------------------------------------------------
-- Registrations & check-in
-- ---------------------------------------------------------------------------
create table registrations (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references events(id) on delete cascade,
  user_id        uuid references profiles(id) on delete set null,   -- null for open-mode registrants
  name           text not null check (length(name) between 1 and 160),
  email          citext not null,
  answers        jsonb not null default '{}',                       -- {question_id: value}
  status         registration_status not null,
  locale         app_locale not null default 'en',                  -- language for their emails
  token_version  integer not null default 1,                        -- bump to invalidate ticket/cancel links
  is_walk_in     boolean not null default false,
  verified_at    timestamptz,
  waitlisted_at  timestamptz,
  created_at     timestamptz not null default now(),
  cancelled_at   timestamptz
);
-- one ACTIVE registration per email / per user per event (cancelled people may re-register)
create unique index registrations_one_per_email on registrations (event_id, email) where status <> 'cancelled';
create unique index registrations_one_per_user  on registrations (event_id, user_id) where status <> 'cancelled' and user_id is not null;
create index on registrations (event_id, status, created_at);
create index on registrations (user_id);

-- 6-digit codes for mode 2. Service-role only (no policies).
create table registration_verifications (
  registration_id uuid primary key references registrations(id) on delete cascade,
  code_hash       text not null,
  expires_at      timestamptz not null default now() + interval '15 minutes',
  attempts        integer not null default 0
);

create table check_ins (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references events(id) on delete cascade,
  registration_id uuid not null unique references registrations(id) on delete cascade,  -- no duplicates
  method          checkin_source not null,
  checked_in_by   uuid references profiles(id) on delete set null,   -- null for venue self check-in
  checked_in_at   timestamptz not null default now()
);
create index on check_ins (event_id, checked_in_at);

-- Rotating venue QR: token = HMAC(secret, event_id || floor(epoch/30)). Service-role only.
create table venue_qr_secrets (
  event_id uuid primary key references events(id) on delete cascade,
  secret   bytea not null default extensions.gen_random_bytes(32)
);

-- ---------------------------------------------------------------------------
-- Flyers, AI cache, feedback
-- ---------------------------------------------------------------------------
create table flyers (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events(id) on delete cascade,
  template   text not null,
  format     text not null check (format in ('square', 'story', 'a4')),
  locale     app_locale not null default 'en',
  content    jsonb not null,                                    -- headline, bullets, palette, fonts, qr toggle...
  image_path text,                                              -- Storage path of last exported PNG
  pdf_path   text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on flyers (event_id);

-- Cache Gemini responses so we don't burn free-tier quota. Service-role write.
create table ai_generations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id) on delete cascade,
  event_id   uuid references events(id) on delete cascade,
  kind       text not null check (kind in ('flyer_copy', 'improve_description', 'suggest_tags', 'translate')),
  input_hash text not null,                                     -- sha256 of (kind, model, prompt inputs)
  model      text not null,
  output     jsonb not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, input_hash)
);

create table feedback (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references events(id) on delete cascade,
  registration_id uuid not null unique references registrations(id) on delete cascade,
  rating          smallint not null check (rating between 1 and 5),
  comment         text check (length(comment) <= 2000),
  created_at      timestamptz not null default now()
);
create index on feedback (event_id);

-- ---------------------------------------------------------------------------
-- Email outbox (queue + log + quota counter in one table)
-- ---------------------------------------------------------------------------
create table email_outbox (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid references organizations(id) on delete cascade,
  event_id      uuid references events(id) on delete set null,
  type          text not null,          -- registration_confirmed, verify_code, waitlist_promoted, event_updated,
                                        -- event_cancelled, reminder, feedback_request, moderator_invite, announcement
  to_email      citext not null,
  locale        app_locale not null default 'en',
  payload       jsonb not null default '{}',
  priority      smallint not null default 5,   -- 1 = transactional (codes, tickets) ... 9 = bulk (reminders)
  status        email_status not null default 'queued',
  attempts      integer not null default 0,
  last_error    text,
  provider_id   text,
  scheduled_for timestamptz not null default now(),
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index on email_outbox (status, priority, scheduled_for);
create index on email_outbox (sent_at);          -- daily/monthly quota counting (quota is PLATFORM-wide)

-- ---------------------------------------------------------------------------
-- Audit log & rate limiting
-- ---------------------------------------------------------------------------
create table audit_log (
  id          bigint generated always as identity primary key,
  org_id      uuid references organizations(id) on delete cascade,
  actor_id    uuid references profiles(id) on delete set null,
  action      text not null,                  -- e.g. event.create, event.update, registration.export
  entity_type text not null,
  entity_id   uuid,
  metadata    jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index on audit_log (org_id, created_at desc);

-- Fixed-window rate limiter in Postgres (no Redis account needed). Service-role only.
create table rate_limits (
  key          text not null,                -- e.g. "register:ip:1.2.3.4"
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (key, window_start)
);

