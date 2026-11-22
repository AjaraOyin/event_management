-- Gather 0002: grants, RLS helper functions, RLS policies.
--
-- Model: every table has RLS on. Tables with no policy for a role are
-- unreachable for that role. Writes that must be atomic go through
-- SECURITY DEFINER functions (0003) that only service_role can execute.

-- ---------------------------------------------------------------------------
-- Explicit table grants (don't rely on platform defaults). RLS then narrows.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Users may only change these profile columns (blocks self-promotion to platform admin)
revoke update on profiles from authenticated;
grant update (full_name, avatar_url, locale) on profiles to authenticated;

-- Protect ownership, history, org and counters on events from direct client updates
revoke update on events from authenticated;
grant update (group_id, title, slug, description_html, content_locale, translations, category, tags,
              starts_at, ends_at, timezone, location_type, venue, address, online_url, cover_path,
              capacity, waitlist_enabled, registration_mode, registration_opens_at, registration_deadline,
              checkin_method, checkin_opens_minutes, allow_walk_ins, contact_name, contact_email,
              status, cancel_reason, updated_by)
  on events to authenticated;

-- Service-only tables: no client access at all, even before RLS
revoke all on registration_verifications, venue_qr_secrets, rate_limits from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER so they can read memberships without
-- triggering recursive RLS; STABLE so Postgres can reuse results per statement.
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_platform_admin from profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships
                 where org_id = p_org and user_id = auth.uid() and role = 'admin')
      or is_platform_admin()
$$;

create or replace function public.is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where org_id = p_org and user_id = auth.uid())
      or is_platform_admin()
$$;

create or replace function public.is_group_moderator(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_moderators where group_id = p_group and user_id = auth.uid())
$$;

-- Admin of the event's org, the event owner, or a co-moderator
create or replace function public.can_manage_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e
    where e.id = p_event
      and ( is_org_admin(e.org_id)
            or e.owner_id = auth.uid()
            or exists (select 1 from event_comoderators c where c.event_id = e.id and c.user_id = auth.uid()) )
  )
$$;

create or replace function public.is_event_comoderator(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_comoderators where event_id = p_event and user_id = auth.uid())
$$;

create or replace function public.is_org_public(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_public from organizations where id = p_org), false)
$$;

create or replace function public.is_event_public(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e join organizations o on o.id = e.org_id
    where e.id = p_event and o.is_public and e.status in ('published', 'completed', 'cancelled')
  )
$$;

-- Safe uuid cast for storage paths (a bad path must deny, not error)
create or replace function public.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin return p::uuid; exception when others then return null; end $$;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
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
create policy org_insert on organizations for insert to authenticated
  with check (is_platform_admin());
create policy org_delete on organizations for delete to authenticated
  using (is_platform_admin());

-- profiles ------------------------------------------------------------------
create policy profile_select_self on profiles for select to authenticated
  using (id = auth.uid());
-- staff can see the profiles of other staff in their org ("created by", "checked in by")
create policy profile_select_colleagues on profiles for select to authenticated using (
  exists (select 1 from memberships m where m.user_id = profiles.id and is_org_staff(m.org_id))
);
create policy profile_select_platform on profiles for select to authenticated
  using (is_platform_admin());
create policy profile_update_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- memberships ---------------------------------------------------------------
create policy membership_select on memberships for select to authenticated
  using (user_id = auth.uid() or is_org_staff(org_id));
create policy membership_insert on memberships for insert to authenticated
  with check (is_org_admin(org_id));
create policy membership_update on memberships for update to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy membership_delete on memberships for delete to authenticated
  using (is_org_admin(org_id));

-- groups --------------------------------------------------------------------
create policy group_select on groups for select to anon, authenticated using (
  is_org_staff(org_id) or exists (select 1 from organizations o where o.id = org_id and o.is_public)
);
create policy group_insert on groups for insert to authenticated with check (is_org_admin(org_id));
create policy group_update on groups for update to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy group_delete on groups for delete to authenticated using (is_org_admin(org_id));

create policy group_mod_select on group_moderators for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from groups g where g.id = group_id and is_org_staff(g.org_id))
);
create policy group_mod_insert on group_moderators for insert to authenticated
  with check (exists (select 1 from groups g where g.id = group_id and is_org_admin(g.org_id)));
create policy group_mod_delete on group_moderators for delete to authenticated
  using (exists (select 1 from groups g where g.id = group_id and is_org_admin(g.org_id)));

-- invites (acceptance happens server-side with the service role) -------------
create policy invite_select on invites for select to authenticated using (is_org_admin(org_id));
create policy invite_insert on invites for insert to authenticated with check (is_org_admin(org_id));
create policy invite_update on invites for update to authenticated
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy invite_delete on invites for delete to authenticated using (is_org_admin(org_id));

create policy invite_groups_all on invite_groups for all to authenticated
  using (exists (select 1 from invites i where i.id = invite_id and is_org_admin(i.org_id)))
  with check (exists (select 1 from invites i where i.id = invite_id and is_org_admin(i.org_id)));

-- events --------------------------------------------------------------------
-- NB: event policies test the row's own columns instead of re-querying events
-- by id, because a lookup can't see a row being inserted in the same statement
-- (INSERT ... RETURNING would fail).
create policy event_select_public on events for select to anon, authenticated
  using (status in ('published', 'completed', 'cancelled') and is_org_public(org_id));
create policy event_select_staff on events for select to authenticated
  using (is_org_admin(org_id) or owner_id = auth.uid() or is_event_comoderator(id));
create policy event_insert on events for insert to authenticated with check (
  is_org_admin(org_id)
  or (is_group_moderator(group_id) and owner_id = auth.uid() and created_by = auth.uid())
);
-- group changes are additionally checked by trigger events_guard (needs OLD row)
create policy event_update on events for update to authenticated
  using (is_org_admin(org_id) or owner_id = auth.uid() or is_event_comoderator(id))
  with check (is_org_admin(org_id) or owner_id = auth.uid() or is_event_comoderator(id));
create policy event_delete on events for delete to authenticated
  using (is_org_admin(org_id) or owner_id = auth.uid());

create policy comod_select on event_comoderators for select to authenticated
  using (user_id = auth.uid() or can_manage_event(event_id));
create policy comod_insert on event_comoderators for insert to authenticated
  with check (exists (select 1 from events e where e.id = event_id and is_org_admin(e.org_id)));
create policy comod_delete on event_comoderators for delete to authenticated
  using (exists (select 1 from events e where e.id = event_id and is_org_admin(e.org_id)));

create policy question_select on event_questions for select to anon, authenticated
  using (is_event_public(event_id) or can_manage_event(event_id));
create policy question_insert on event_questions for insert to authenticated
  with check (can_manage_event(event_id));
create policy question_update on event_questions for update to authenticated
  using (can_manage_event(event_id)) with check (can_manage_event(event_id));
create policy question_delete on event_questions for delete to authenticated
  using (can_manage_event(event_id));

-- registrations: readable by event managers or the registrant themself.
-- No insert/update/delete policies: all writes go through 0003 functions.
create policy reg_select on registrations for select to authenticated
  using (user_id = auth.uid() or can_manage_event(event_id));

create policy checkin_select on check_ins for select to authenticated using (
  can_manage_event(event_id)
  or exists (select 1 from registrations r where r.id = registration_id and r.user_id = auth.uid())
);

create policy flyer_select on flyers for select to authenticated using (can_manage_event(event_id));
create policy flyer_insert on flyers for insert to authenticated with check (can_manage_event(event_id));
create policy flyer_update on flyers for update to authenticated
  using (can_manage_event(event_id)) with check (can_manage_event(event_id));
create policy flyer_delete on flyers for delete to authenticated using (can_manage_event(event_id));

create policy ai_select on ai_generations for select to authenticated
  using (event_id is not null and can_manage_event(event_id));

create policy feedback_select on feedback for select to authenticated
  using (can_manage_event(event_id));

create policy outbox_select on email_outbox for select to authenticated
  using (org_id is not null and is_org_admin(org_id));

create policy audit_select on audit_log for select to authenticated
  using (org_id is not null and is_org_admin(org_id));
