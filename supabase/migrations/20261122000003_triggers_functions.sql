-- Gather 0003: triggers and atomic business functions.

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger t_org_updated     before update on organizations for each row execute function set_updated_at();
create trigger t_profile_updated before update on profiles      for each row execute function set_updated_at();
create trigger t_group_updated   before update on groups        for each row execute function set_updated_at();
create trigger t_event_updated   before update on events        for each row execute function set_updated_at();
create trigger t_flyer_updated   before update on flyers        for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Profile on sign-up
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------------
-- Events: defaults from org, guard rules that need OLD, venue secret
-- ---------------------------------------------------------------------------
create or replace function public.events_fill_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org organizations;
begin
  select * into v_org from organizations where id = new.org_id;
  new.registration_mode := coalesce(new.registration_mode, v_org.default_registration_mode);
  new.timezone          := coalesce(new.timezone, v_org.timezone);
  new.content_locale    := coalesce(new.content_locale, v_org.default_locale);
  new.created_by        := coalesce(new.created_by, auth.uid());
  new.owner_id          := coalesce(new.owner_id, new.created_by);
  new.updated_by        := coalesce(new.updated_by, new.created_by);
  -- counters can never be set by the client
  new.confirmed_count := 0; new.waitlist_count := 0; new.checked_in_count := 0;
  -- a moderator can't create an already-published event when approval is required
  if new.status = 'published' and v_org.require_event_approval
     and auth.uid() is not null and not is_org_admin(new.org_id) then
    new.status := 'pending_approval';
  end if;
  if new.status = 'published' then new.published_at := now(); end if;
  return new;
end $$;

create trigger t_events_fill_defaults before insert on events
  for each row execute function events_fill_defaults();

create or replace function public.events_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_requires boolean;
begin
  -- service role (server code) has auth.uid() = null and is trusted
  if auth.uid() is not null then
    new.updated_by := auth.uid();
    -- moving to another group: admin, or a moderator of the target group
    if new.group_id is distinct from old.group_id
       and not is_org_admin(new.org_id) and not is_group_moderator(new.group_id) then
      raise exception 'not_group_moderator' using errcode = '42501';
    end if;
  end if;

  if new.status is distinct from old.status then
    select require_event_approval into v_requires from organizations where id = new.org_id;
    if new.status = 'published' and v_requires
       and auth.uid() is not null and not is_org_admin(new.org_id) then
      raise exception 'approval_required' using errcode = '42501';
    end if;
    if old.status = 'cancelled' then
      raise exception 'cannot_uncancel' using errcode = '42501';
    end if;
    if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); end if;
  end if;
  return new;
end $$;

create trigger t_events_guard before update on events
  for each row execute function events_guard();

create or replace function public.events_create_venue_secret() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into venue_qr_secrets (event_id) values (new.id) on conflict do nothing;
  return null;
end $$;

create trigger t_events_venue_secret after insert on events
  for each row execute function events_create_venue_secret();

-- ---------------------------------------------------------------------------
-- Denormalized counters on events
-- ---------------------------------------------------------------------------
create or replace function public.sync_event_counters() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_event uuid := coalesce(new.event_id, old.event_id);
begin
  update events set
    confirmed_count = (select count(*) from registrations where event_id = v_event and status = 'confirmed'),
    waitlist_count  = (select count(*) from registrations where event_id = v_event and status = 'waitlisted')
  where id = v_event;
  return null;
end $$;

create trigger t_reg_counters after insert or update of status or delete on registrations
  for each row execute function sync_event_counters();

create or replace function public.sync_checkin_counter() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_event uuid := coalesce(new.event_id, old.event_id);
begin
  update events set checked_in_count = (select count(*) from check_ins where event_id = v_event)
  where id = v_event;
  return null;
end $$;

create trigger t_checkin_counter after insert or delete on check_ins
  for each row execute function sync_checkin_counter();

-- ---------------------------------------------------------------------------
-- Audit log for staff-side writes (exports etc. are logged from app code)
-- ---------------------------------------------------------------------------
create or replace function public.audit_row_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_org uuid;
begin
  v_org := case when tg_table_name = 'organizations' then (v_row->>'id')::uuid
                else (v_row->>'org_id')::uuid end;
  -- deleting a whole org cascades here; its audit log is going away too
  if tg_op = 'DELETE' and not exists (select 1 from organizations where id = v_org) then
    return null;
  end if;
  insert into audit_log (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_org, auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name,
          (v_row->>'id')::uuid,
          case when tg_op = 'UPDATE'
               then jsonb_build_object('changed', (
                      select coalesce(jsonb_object_agg(k, jsonb_build_object('from', to_jsonb(old)->k, 'to', to_jsonb(new)->k)), '{}')
                      from jsonb_object_keys(to_jsonb(new)) k
                      where to_jsonb(new)->k is distinct from to_jsonb(old)->k
                        and k not in ('updated_at', 'updated_by')))
               else jsonb_build_object('row', v_row - 'description_html') end);
  return null;
end $$;

-- Ignore changes that only touch counters/timestamps (check-ins would spam the log)
create or replace function public.event_meaningful_change(o events, n events) returns boolean
language sql immutable as $$
  select (to_jsonb(o) - '{confirmed_count,waitlist_count,checked_in_count,updated_at,updated_by}'::text[])
         is distinct from
         (to_jsonb(n) - '{confirmed_count,waitlist_count,checked_in_count,updated_at,updated_by}'::text[])
$$;

create trigger t_audit_events_ins_del after insert or delete on events
  for each row execute function audit_row_change();
create trigger t_audit_events_upd after update on events
  for each row when (public.event_meaningful_change(old, new)) execute function audit_row_change();
create trigger t_audit_groups after insert or update or delete on groups
  for each row execute function audit_row_change();
create trigger t_audit_members after insert or update or delete on memberships
  for each row execute function audit_row_change();
create trigger t_audit_orgs after update on organizations
  for each row execute function audit_row_change();

-- ---------------------------------------------------------------------------
-- Atomic business functions (service role only)
-- ---------------------------------------------------------------------------

-- Registers someone, respecting capacity/waitlist under a row lock on the
-- event so two people can't take the last seat at the same time.
-- Raises: event_not_open | registration_not_open | registration_closed | event_full
-- Unique violation (23505) means "already registered".
create or replace function public.create_registration(
  p_event_id uuid, p_user_id uuid, p_name text, p_email citext, p_answers jsonb,
  p_locale app_locale, p_needs_verification boolean, p_walk_in boolean default false
) returns registrations
language plpgsql security definer set search_path = public as $$
declare v_event events; v_status registration_status; v_reg registrations;
begin
  select * into v_event from events where id = p_event_id for update;
  if v_event.id is null or v_event.status <> 'published' then raise exception 'event_not_open'; end if;
  if not p_walk_in then
    if v_event.registration_opens_at is not null and now() < v_event.registration_opens_at then
      raise exception 'registration_not_open';
    end if;
    if (v_event.registration_deadline is not null and now() > v_event.registration_deadline)
       or now() > v_event.ends_at then
      raise exception 'registration_closed';
    end if;
  end if;

  if p_needs_verification then
    v_status := 'pending_verification';              -- seat is decided on confirmation
  elsif v_event.capacity is null or v_event.confirmed_count < v_event.capacity then
    v_status := 'confirmed';
  elsif v_event.waitlist_enabled and not p_walk_in then
    v_status := 'waitlisted';
  else
    raise exception 'event_full';
  end if;

  insert into registrations (event_id, user_id, name, email, answers, status, locale, is_walk_in,
                             verified_at, waitlisted_at)
  values (p_event_id, p_user_id, p_name, p_email, coalesce(p_answers, '{}'::jsonb), v_status,
          p_locale, p_walk_in,
          case when not p_needs_verification then now() end,
          case when v_status = 'waitlisted' then now() end)
  returning * into v_reg;
  return v_reg;
end $$;

-- Called after the 6-digit code / link is verified. Returns the updated row;
-- status 'cancelled' means the event filled up with no waitlist.
create or replace function public.confirm_registration(p_registration_id uuid) returns registrations
language plpgsql security definer set search_path = public as $$
declare v_reg registrations; v_event events; v_has_seat boolean;
begin
  select * into v_reg from registrations where id = p_registration_id;
  if v_reg.id is null or v_reg.status <> 'pending_verification' then return v_reg; end if;
  select * into v_event from events where id = v_reg.event_id for update;
  v_has_seat := v_event.capacity is null or v_event.confirmed_count < v_event.capacity;
  update registrations set
    verified_at   = now(),
    status        = case when v_has_seat then 'confirmed'::registration_status
                         when v_event.waitlist_enabled then 'waitlisted'::registration_status
                         else 'cancelled'::registration_status end,
    waitlisted_at = case when not v_has_seat and v_event.waitlist_enabled then now() end,
    cancelled_at  = case when not v_has_seat and not v_event.waitlist_enabled then now() end
  where id = p_registration_id
  returning * into v_reg;
  return v_reg;
end $$;

-- Cancels a registration and promotes the first waitlisted person.
-- Returns the promoted registration id (or null) so the server can email them.
create or replace function public.cancel_registration(p_registration_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_reg registrations; v_event events; v_next uuid;
begin
  select * into v_reg from registrations where id = p_registration_id;
  if v_reg.id is null or v_reg.status = 'cancelled' then return null; end if;
  select * into v_event from events where id = v_reg.event_id for update;

  update registrations
     set status = 'cancelled', cancelled_at = now(), token_version = token_version + 1
   where id = p_registration_id;

  if v_reg.status = 'confirmed' and v_event.status = 'published' and now() < v_event.ends_at
     and (v_event.capacity is null or v_event.confirmed_count - 1 < v_event.capacity) then
    select id into v_next from registrations
     where event_id = v_reg.event_id and status = 'waitlisted'
     order by waitlisted_at, created_at
     limit 1 for update skip locked;
    if v_next is not null then
      update registrations set status = 'confirmed' where id = v_next;
    end if;
  end if;
  return v_next;
end $$;

-- Returns 'ok' | 'already_checked_in' | 'wrong_event' | 'not_confirmed' | 'not_active'
create or replace function public.perform_check_in(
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

-- Fixed-window rate limiter: returns true if the call is allowed.
create or replace function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end $$;

-- Moderator removal: hand their events to a new owner, drop group links + membership.
create or replace function public.remove_moderator(p_org uuid, p_user uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update events set owner_id = p_new_owner where org_id = p_org and owner_id = p_user;
  delete from group_moderators gm using groups g
   where gm.group_id = g.id and g.org_id = p_org and gm.user_id = p_user;
  delete from event_comoderators c using events e
   where c.event_id = e.id and e.org_id = p_org and c.user_id = p_user;
  delete from memberships where org_id = p_org and user_id = p_user and role = 'moderator';
end $$;

revoke execute on function
  public.create_registration(uuid, uuid, text, citext, jsonb, app_locale, boolean, boolean),
  public.confirm_registration(uuid),
  public.cancel_registration(uuid),
  public.perform_check_in(uuid, uuid, checkin_source, uuid),
  public.hit_rate_limit(text, integer, integer),
  public.remove_moderator(uuid, uuid, uuid)
  from public, anon, authenticated;

grant execute on function
  public.create_registration(uuid, uuid, text, citext, jsonb, app_locale, boolean, boolean),
  public.confirm_registration(uuid),
  public.cancel_registration(uuid),
  public.perform_check_in(uuid, uuid, checkin_source, uuid),
  public.hit_rate_limit(text, integer, integer),
  public.remove_moderator(uuid, uuid, uuid)
  to service_role;
