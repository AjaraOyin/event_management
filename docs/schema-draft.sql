-- =============================================================================
-- Gather: database schema DRAFT (for review, not yet a migration)
-- Target: Supabase Postgres 15+. Will be split into supabase/migrations/*.sql
-- in Phase 1 after review.
--
-- Conventions
--   * All timestamps are timestamptz, stored in UTC.
--   * Emails are citext (case-insensitive) so "Ana@x.com" == "ana@x.com".
--   * Every table has RLS enabled. Tables with RLS but NO policies are
--     reachable only by the service role (server code), on purpose.
--   * Writes that must be atomic (capacity, waitlist, check-in) go through
--     SECURITY DEFINER functions that only the service role may execute.
-- =============================================================================

create extension if not exists citext;
create extension if not exists pgcrypto;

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
  timezone                text not null,
  location_type           location_type not null default 'in_person',
  venue                   text,
  address                 text,
  online_url              text,
  cover_path              text,                              -- Supabase Storage path
  capacity                integer check (capacity is null or capacity > 0),
  waitlist_enabled        boolean not null default true,
  registration_mode       registration_mode not null,        -- copied from org default at creation, overridable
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
  check (registration_deadline is null or registration_opens_at is null or registration_deadline > registration_opens_at),
  check (location_type = 'in_person' or online_url is not null)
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
  secret   bytea not null default gen_random_bytes(32)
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

-- =============================================================================
-- Helper functions for RLS (SECURITY DEFINER so they can read memberships
-- without recursive RLS; STABLE so Postgres caches them per statement)
-- =============================================================================
create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false)
$$;

create or replace function is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships
                 where org_id = p_org and user_id = auth.uid() and role = 'admin')
      or is_platform_admin()
$$;

create or replace function is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where org_id = p_org and user_id = auth.uid())
      or is_platform_admin()
$$;

create or replace function is_group_moderator(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_moderators where group_id = p_group and user_id = auth.uid())
$$;

-- Admin of the org, owner, or co-moderator
create or replace function can_manage_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e
    where e.id = p_event
      and ( is_org_admin(e.org_id)
            or e.owner_id = auth.uid()
            or exists (select 1 from event_comoderators c where c.event_id = e.id and c.user_id = auth.uid()) )
  )
$$;

create or replace function is_event_public(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e join organizations o on o.id = e.org_id
    where e.id = p_event and o.is_public and e.status in ('published', 'completed', 'cancelled')
  )
$$;

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table organizations              enable row level security;
alter table profiles                   enable row level security;
alter table memberships                enable row level security;
alter table groups                     enable row level security;
alter table group_moderators           enable row level security;
alter table invites                    enable row level security;
alter table invite_groups              enable row level security;
alter table events                     enable row level security;
alter table event_comoderators         enable row level security;
alter table event_questions            enable row level security;
alter table registrations              enable row level security;
alter table registration_verifications enable row level security;  -- no policies: service role only
alter table check_ins                  enable row level security;
alter table venue_qr_secrets           enable row level security;  -- no policies: service role only
alter table flyers                     enable row level security;
alter table ai_generations             enable row level security;
alter table feedback                   enable row level security;
alter table email_outbox               enable row level security;
alter table audit_log                  enable row level security;
alter table rate_limits                enable row level security;  -- no policies: service role only

-- organizations -------------------------------------------------------------
create policy org_select on organizations for select to anon, authenticated
  using (is_public or is_org_staff(id));
create policy org_update on organizations for update to authenticated
  using (is_org_admin(id)) with check (is_org_admin(id));
create policy org_insert on organizations for insert to authenticated with check (is_platform_admin());
create policy org_delete on organizations for delete to authenticated using (is_platform_admin());

-- profiles ------------------------------------------------------------------
create policy profile_select_self on profiles for select to authenticated using (id = auth.uid());
create policy profile_select_colleagues on profiles for select to authenticated using (
  exists (select 1 from memberships mine join memberships theirs on theirs.org_id = mine.org_id
          where mine.user_id = auth.uid() and theirs.user_id = profiles.id)
  or exists (select 1 from memberships m where m.user_id = profiles.id and is_org_admin(m.org_id))
);
create policy profile_update_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- users may only change these columns (blocks self-promotion to platform admin)
revoke update on profiles from authenticated;
grant update (full_name, avatar_url, locale) on profiles to authenticated;

-- memberships ---------------------------------------------------------------
create policy membership_select on memberships for select to authenticated
  using (user_id = auth.uid() or is_org_staff(org_id));
create policy membership_write on memberships for all to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- groups --------------------------------------------------------------------
create policy group_select on groups for select to anon, authenticated using (
  is_org_staff(org_id) or exists (select 1 from organizations o where o.id = org_id and o.is_public)
);
create policy group_write on groups for all to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

create policy group_mod_select on group_moderators for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from groups g where g.id = group_id and is_org_staff(g.org_id))
);
create policy group_mod_write on group_moderators for all to authenticated
  using (exists (select 1 from groups g where g.id = group_id and is_org_admin(g.org_id)))
  with check (exists (select 1 from groups g where g.id = group_id and is_org_admin(g.org_id)));

-- invites (acceptance happens server-side with the service role) -------------
create policy invite_admin on invites for all to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy invite_groups_admin on invite_groups for all to authenticated
  using (exists (select 1 from invites i where i.id = invite_id and is_org_admin(i.org_id)))
  with check (exists (select 1 from invites i where i.id = invite_id and is_org_admin(i.org_id)));

-- events --------------------------------------------------------------------
create policy event_select_public on events for select to anon, authenticated
  using (is_event_public(id));
create policy event_select_staff on events for select to authenticated
  using (can_manage_event(id));
create policy event_insert on events for insert to authenticated with check (
  is_org_admin(org_id)
  or (is_group_moderator(group_id) and owner_id = auth.uid() and created_by = auth.uid())
);
create policy event_update on events for update to authenticated
  using (can_manage_event(id))
  with check (is_org_admin(org_id) or is_group_moderator(group_id) or can_manage_event(id));
create policy event_delete on events for delete to authenticated
  using (is_org_admin(org_id) or owner_id = auth.uid());
-- protect ownership/history/counters from direct client updates
revoke update on events from authenticated;
grant update (group_id, title, slug, description_html, content_locale, translations, category, tags,
              starts_at, ends_at, timezone, location_type, venue, address, online_url, cover_path,
              capacity, waitlist_enabled, registration_mode, registration_opens_at, registration_deadline,
              checkin_method, checkin_opens_minutes, allow_walk_ins, contact_name, contact_email,
              status, cancel_reason, updated_by)
  on events to authenticated;
-- (status transitions, e.g. "moderator cannot publish when approval is required",
--  are enforced by trigger events_guard_status below)

create policy comod_select on event_comoderators for select to authenticated
  using (user_id = auth.uid() or can_manage_event(event_id));
create policy comod_write on event_comoderators for all to authenticated
  using (exists (select 1 from events e where e.id = event_id and is_org_admin(e.org_id)))
  with check (exists (select 1 from events e where e.id = event_id and is_org_admin(e.org_id)));

create policy question_select on event_questions for select to anon, authenticated
  using (is_event_public(event_id) or can_manage_event(event_id));
create policy question_write on event_questions for all to authenticated
  using (can_manage_event(event_id)) with check (can_manage_event(event_id));

-- registrations: read by managers or by the registrant; all writes via functions
create policy reg_select on registrations for select to authenticated
  using (user_id = auth.uid() or can_manage_event(event_id));

create policy checkin_select on check_ins for select to authenticated using (
  can_manage_event(event_id)
  or exists (select 1 from registrations r where r.id = registration_id and r.user_id = auth.uid())
);

create policy flyer_all on flyers for all to authenticated
  using (can_manage_event(event_id)) with check (can_manage_event(event_id));

create policy ai_select on ai_generations for select to authenticated
  using (event_id is not null and can_manage_event(event_id));

create policy feedback_select on feedback for select to authenticated
  using (can_manage_event(event_id));

create policy outbox_select on email_outbox for select to authenticated
  using (org_id is not null and is_org_admin(org_id));

create policy audit_select on audit_log for select to authenticated
  using (org_id is not null and is_org_admin(org_id));

-- =============================================================================
-- Triggers
-- =============================================================================
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger t_org_updated     before update on organizations for each row execute function set_updated_at();
create trigger t_profile_updated before update on profiles      for each row execute function set_updated_at();
create trigger t_group_updated   before update on groups        for each row execute function set_updated_at();
create trigger t_event_updated   before update on events        for each row execute function set_updated_at();
create trigger t_flyer_updated   before update on flyers        for each row execute function set_updated_at();

-- create a profile when someone signs up
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, avatar_url)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- status rules that RLS can't express (needs OLD row)
create or replace function events_guard_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_requires boolean;
begin
  -- moving an event to another group: admin, or a moderator of the target group
  if new.group_id is distinct from old.group_id and auth.uid() is not null
     and not is_org_admin(new.org_id) and not is_group_moderator(new.group_id) then
    raise exception 'not_group_moderator' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    select require_event_approval into v_requires from organizations where id = new.org_id;
    -- only admins may publish when approval is required (service role bypasses: auth.uid() is null)
    if new.status = 'published' and old.status <> 'published' and v_requires
       and auth.uid() is not null and not is_org_admin(new.org_id) then
      raise exception 'approval_required' using errcode = '42501';
    end if;
    if old.status = 'cancelled' and new.status <> 'cancelled' then
      raise exception 'cannot_uncancel' using errcode = '42501';
    end if;
    if new.status = 'published' and new.published_at is null then new.published_at = now(); end if;
    if new.status = 'cancelled' then new.cancelled_at = now(); end if;
  end if;
  return new;
end $$;
create trigger t_events_guard_status before update on events
  for each row execute function events_guard_status();

-- keep events.confirmed_count / waitlist_count in sync
create or replace function sync_event_counters() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_event uuid := coalesce(new.event_id, old.event_id);
begin
  update events e set
    confirmed_count = (select count(*) from registrations where event_id = v_event and status = 'confirmed'),
    waitlist_count  = (select count(*) from registrations where event_id = v_event and status = 'waitlisted')
  where e.id = v_event;
  return null;
end $$;
create trigger t_reg_counters after insert or update of status or delete on registrations
  for each row execute function sync_event_counters();

create or replace function sync_checkin_counter() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_event uuid := coalesce(new.event_id, old.event_id);
begin
  update events set checked_in_count = (select count(*) from check_ins where event_id = v_event)
  where id = v_event;
  return null;
end $$;
create trigger t_checkin_counter after insert or delete on check_ins
  for each row execute function sync_checkin_counter();

-- generic audit trigger for staff-side writes (exports are logged from app code)
create or replace function audit_row_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_org uuid;
begin
  v_org := coalesce((v_row->>'org_id')::uuid,
                    case when tg_table_name = 'organizations' then (v_row->>'id')::uuid end);
  insert into audit_log (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_org, auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name,
          (v_row->>'id')::uuid,
          case when tg_op = 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
               else jsonb_build_object('row', v_row) end);
  return null;
end $$;
create trigger t_audit_events  after insert or update or delete on events        for each row execute function audit_row_change();
create trigger t_audit_groups  after insert or update or delete on groups        for each row execute function audit_row_change();
create trigger t_audit_members after insert or update or delete on memberships   for each row execute function audit_row_change();
create trigger t_audit_orgs    after update on organizations                     for each row execute function audit_row_change();
-- (event counter updates will be excluded from the audit trigger in the real migration
--  via a WHEN clause, so check-ins don't spam the audit log)

-- =============================================================================
-- Atomic business functions (service role only)
-- =============================================================================

-- Registers someone, respecting capacity/waitlist under a row lock so two
-- people can't take the last seat at the same time.
create or replace function create_registration(
  p_event_id uuid, p_user_id uuid, p_name text, p_email citext,
  p_answers jsonb, p_locale app_locale, p_needs_verification boolean, p_walk_in boolean default false
) returns registrations
language plpgsql security definer set search_path = public as $$
declare v_event events; v_status registration_status; v_reg registrations;
begin
  select * into v_event from events where id = p_event_id for update;
  if v_event.id is null or v_event.status <> 'published' then raise exception 'event_not_open'; end if;
  if not p_walk_in then
    if v_event.registration_opens_at is not null and now() < v_event.registration_opens_at then raise exception 'registration_not_open'; end if;
    if v_event.registration_deadline is not null and now() > v_event.registration_deadline then raise exception 'registration_closed'; end if;
  end if;

  if p_needs_verification then
    v_status := 'pending_verification';             -- seat is decided when they confirm
  elsif v_event.capacity is null or v_event.confirmed_count < v_event.capacity then
    v_status := 'confirmed';
  elsif v_event.waitlist_enabled and not p_walk_in then
    v_status := 'waitlisted';
  else
    raise exception 'event_full';
  end if;

  insert into registrations (event_id, user_id, name, email, answers, status, locale, is_walk_in,
                             verified_at, waitlisted_at)
  values (p_event_id, p_user_id, p_name, p_email, coalesce(p_answers, '{}'), v_status, p_locale, p_walk_in,
          case when not p_needs_verification then now() end,
          case when v_status = 'waitlisted' then now() end)
  returning * into v_reg;          -- unique index raises 23505 on duplicates -> "already registered"
  return v_reg;
end $$;

-- Called after the 6-digit code / link is verified.
create or replace function confirm_registration(p_registration_id uuid) returns registrations
language plpgsql security definer set search_path = public as $$
declare v_reg registrations; v_event events;
begin
  select * into v_reg from registrations where id = p_registration_id;
  if v_reg.status <> 'pending_verification' then return v_reg; end if;
  select * into v_event from events where id = v_reg.event_id for update;
  update registrations set
    verified_at = now(),
    status = case when v_event.capacity is null or v_event.confirmed_count < v_event.capacity then 'confirmed'
                  when v_event.waitlist_enabled then 'waitlisted' else 'cancelled' end,
    waitlisted_at = case when v_event.capacity is not null and v_event.confirmed_count >= v_event.capacity then now() end
  where id = p_registration_id returning * into v_reg;
  return v_reg;
end $$;

-- Cancels and promotes the first waitlisted person. Returns the promoted
-- registration id (or null) so the server can email them.
create or replace function cancel_registration(p_registration_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_reg registrations; v_event events; v_next uuid;
begin
  select * into v_reg from registrations where id = p_registration_id;
  select * into v_event from events where id = v_reg.event_id for update;
  update registrations set status = 'cancelled', cancelled_at = now(), token_version = token_version + 1
   where id = p_registration_id and status <> 'cancelled';
  if v_reg.status = 'confirmed' and v_event.status = 'published' then
    select id into v_next from registrations
     where event_id = v_reg.event_id and status = 'waitlisted'
     order by waitlisted_at, created_at limit 1 for update skip locked;
    if v_next is not null then
      update registrations set status = 'confirmed' where id = v_next;
    end if;
  end if;
  return v_next;
end $$;

-- Returns 'ok' | 'already_checked_in' | 'wrong_event' | 'not_confirmed' | 'not_active'
create or replace function perform_check_in(
  p_event_id uuid, p_registration_id uuid, p_method checkin_source, p_by uuid
) returns text
language plpgsql security definer set search_path = public as $$
declare v_reg registrations; v_event events;
begin
  select * into v_reg from registrations where id = p_registration_id;
  if v_reg.id is null or v_reg.event_id <> p_event_id then return 'wrong_event'; end if;
  if v_reg.status <> 'confirmed' then return 'not_confirmed'; end if;
  select * into v_event from events where id = p_event_id;
  if v_event.status <> 'published'
     or now() < v_event.starts_at - make_interval(mins => v_event.checkin_opens_minutes)
     or now() > v_event.ends_at then
    return 'not_active';
  end if;
  insert into check_ins (event_id, registration_id, method, checked_in_by)
  values (p_event_id, p_registration_id, p_method, p_by)
  on conflict (registration_id) do nothing;
  if not found then return 'already_checked_in'; end if;
  return 'ok';
end $$;

-- Fixed-window rate limiter: returns true if allowed.
create or replace function hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
        v_count integer;
begin
  insert into rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end $$;

-- Moderator removal: hand their events to a new owner, drop group links + membership.
create or replace function remove_moderator(p_org uuid, p_user uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update events set owner_id = p_new_owner where org_id = p_org and owner_id = p_user;
  delete from group_moderators gm using groups g where gm.group_id = g.id and g.org_id = p_org and gm.user_id = p_user;
  delete from event_comoderators c using events e where c.event_id = e.id and e.org_id = p_org and c.user_id = p_user;
  delete from memberships where org_id = p_org and user_id = p_user and role = 'moderator';
end $$;

revoke execute on function create_registration, confirm_registration, cancel_registration,
                         perform_check_in, hit_rate_limit, remove_moderator
  from public, anon, authenticated;
grant execute on function create_registration, confirm_registration, cancel_registration,
                        perform_check_in, hit_rate_limit, remove_moderator
  to service_role;

-- =============================================================================
-- Storage buckets (created in migration; policies use the path prefix)
--   org-assets/<org_id>/...      public read, org admin write   (logos)
--   event-covers/<org_id>/...    public read, org staff write   (cover images, compressed client-side)
--   flyers/<event_id>/...        public read, event managers write
--   certificates/<event_id>/...  private, service role only     (stretch)
-- Realtime: publish check_ins + events (counters) so the dashboard counter is live; RLS applies.
-- =============================================================================
