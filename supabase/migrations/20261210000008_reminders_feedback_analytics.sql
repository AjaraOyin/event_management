-- Gather 0008 (Phase 9): reminder / feedback-request tracking and analytics aggregates.

-- When the daily cron queued each registrant's reminder and feedback request.
-- Set once, so a re-run (or a manual trigger) never emails anyone twice.
alter table registrations
  add column reminder_sent_at      timestamptz,
  add column feedback_requested_at timestamptz;

-- Finds the events the cron has to look at without scanning every row.
create index events_cron_window on events (starts_at, ends_at) where status in ('published', 'completed');

-- ---------------------------------------------------------------------------
-- Per-event analytics (moderators of the event and admins).
-- Aggregated in Postgres: PostgREST caps responses at 1000 rows, and this
-- sends a few hundred bytes instead of every registration.
-- ---------------------------------------------------------------------------
create or replace function public.event_analytics(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_event events; v_tz text;
begin
  if not can_manage_event(p_event) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_event from events where id = p_event;
  v_tz := v_event.timezone;

  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'confirmed',   count(*) filter (where r.status = 'confirmed'),
        'waitlisted',  count(*) filter (where r.status = 'waitlisted'),
        'cancelled',   count(*) filter (where r.status = 'cancelled'),
        'walk_ins',    count(*) filter (where r.is_walk_in),
        'checked_in',  (select count(*) from check_ins c where c.event_id = p_event)
      )
      from registrations r where r.event_id = p_event
    ),
    'methods', (
      select coalesce(jsonb_object_agg(method, n), '{}'::jsonb)
      from (select method, count(*) as n from check_ins where event_id = p_event group by method) m
    ),
    -- New registrations and cancellations per local calendar day
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d_day, 'registrations', regs, 'cancellations', cans) order by d_day), '[]'::jsonb)
      from (
        select d_day, sum(reg)::int as regs, sum(can)::int as cans
        from (
          select (r.created_at at time zone v_tz)::date as d_day, 1 as reg, 0 as can
            from registrations r where r.event_id = p_event and r.status <> 'pending_verification'
          union all
          select (r.cancelled_at at time zone v_tz)::date, 0, 1
            from registrations r where r.event_id = p_event and r.cancelled_at is not null
        ) x group by d_day
      ) d
    ),
    -- Check-ins in 15-minute buckets, as minutes from the start time
    'checkins', (
      select coalesce(jsonb_agg(jsonb_build_object('minute', minute, 'count', n) order by minute), '[]'::jsonb)
      from (
        select (floor(extract(epoch from (c.checked_in_at - v_event.starts_at)) / 900) * 15)::int as minute, count(*)::int as n
        from check_ins c where c.event_id = p_event group by 1
      ) b
    ),
    'feedback', (
      select jsonb_build_object(
        'count', count(*),
        'average', round(avg(rating)::numeric, 2),
        'distribution', jsonb_build_array(
          count(*) filter (where rating = 1), count(*) filter (where rating = 2), count(*) filter (where rating = 3),
          count(*) filter (where rating = 4), count(*) filter (where rating = 5))
      )
      from feedback where event_id = p_event
    )
  );
end $$;

-- ---------------------------------------------------------------------------
-- Org-wide analytics (admins only), for events starting from p_from.
-- ---------------------------------------------------------------------------
create or replace function public.org_analytics(p_org uuid, p_from timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_tz text;
begin
  if not is_org_admin(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select timezone into v_tz from organizations where id = p_org;

  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'events',        count(*),
        'registrations', coalesce(sum(e.confirmed_count), 0),
        'checked_in',    coalesce(sum(e.checked_in_count), 0),
        -- attendance only means something once the event is over
        'past_confirmed',  coalesce(sum(e.confirmed_count) filter (where e.ends_at < now()), 0),
        'past_checked_in', coalesce(sum(e.checked_in_count) filter (where e.ends_at < now()), 0),
        'avg_rating', (select round(avg(f.rating)::numeric, 2) from feedback f join events fe on fe.id = f.event_id
                        where fe.org_id = p_org and fe.starts_at >= p_from),
        'ratings',    (select count(*) from feedback f join events fe on fe.id = f.event_id
                        where fe.org_id = p_org and fe.starts_at >= p_from)
      )
      from events e
      where e.org_id = p_org and e.status in ('published', 'completed') and e.starts_at >= p_from
    ),
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', g.id, 'name', g.name, 'color', g.color, 'archived', g.archived_at is not null,
               'events', s.events, 'registrations', s.regs, 'checked_in', s.checked,
               'last_event', s.last_event) order by s.events desc, g.name), '[]'::jsonb)
      from groups g
      cross join lateral (
        select count(e.id)::int as events, coalesce(sum(e.confirmed_count), 0)::int as regs,
               coalesce(sum(e.checked_in_count), 0)::int as checked, max(e.starts_at) as last_event
        from events e
        where e.group_id = g.id and e.status in ('published', 'completed') and e.starts_at >= p_from
      ) s
      where g.org_id = p_org and (g.archived_at is null or s.events > 0)
    ),
    'top_events', (
      select coalesce(jsonb_agg(t order by t.checked_in desc, t.confirmed desc), '[]'::jsonb)
      from (
        select e.id, e.title, e.starts_at, g.name as group_name, e.confirmed_count as confirmed, e.checked_in_count as checked_in,
               (select round(avg(f.rating)::numeric, 1) from feedback f where f.event_id = e.id) as rating
        from events e join groups g on g.id = e.group_id
        where e.org_id = p_org and e.status in ('published', 'completed') and e.starts_at >= p_from and e.ends_at < now()
        order by e.checked_in_count desc, e.confirmed_count desc
        limit 10
      ) t
    ),
    -- Per local month: events held, registrations made, check-ins
    'monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', to_char(m, 'YYYY-MM'),
               'events', (select count(*) from events e where e.org_id = p_org and e.status in ('published', 'completed')
                           and date_trunc('month', e.starts_at at time zone v_tz) = m),
               'registrations', (select count(*) from registrations r join events e on e.id = r.event_id
                           where e.org_id = p_org and r.status <> 'pending_verification'
                           and date_trunc('month', r.created_at at time zone v_tz) = m),
               'checked_in', (select count(*) from check_ins c join events e on e.id = c.event_id
                           where e.org_id = p_org and date_trunc('month', c.checked_in_at at time zone v_tz) = m)
             ) order by m), '[]'::jsonb)
      from generate_series(date_trunc('month', p_from at time zone v_tz),
                           date_trunc('month', now() at time zone v_tz), interval '1 month') m
    )
  );
end $$;

revoke execute on function public.event_analytics(uuid) from public, anon;
revoke execute on function public.org_analytics(uuid, timestamptz) from public, anon;
grant execute on function public.event_analytics(uuid) to authenticated;
grant execute on function public.org_analytics(uuid, timestamptz) to authenticated;

-- The audit trigger already ignored counter-only updates, but not `is_full`,
-- which flips with the counters, so registrations showed up as "edited an event".
create or replace function public.event_meaningful_change(o events, n events) returns boolean
language sql immutable as $$
  select (to_jsonb(o) - '{confirmed_count,waitlist_count,checked_in_count,is_full,updated_at,updated_by}'::text[])
         is distinct from
         (to_jsonb(n) - '{confirmed_count,waitlist_count,checked_in_count,is_full,updated_at,updated_by}'::text[])
$$;
