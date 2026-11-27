-- Gather 0005: invite acceptance, invite locale, group-moderator guard.

-- Language of the invite email (and the accept page default)
alter table invites add column locale app_locale not null default 'en';

-- Only staff of the group's org can be assigned as its moderator
create or replace function public.group_moderators_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from memberships m join groups g on g.org_id = m.org_id
    where g.id = new.group_id and m.user_id = new.user_id
  ) then
    raise exception 'not_org_member' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger t_group_moderators_guard before insert on group_moderators
  for each row execute function group_moderators_guard();

-- Accepts an invite atomically. The caller (server, service role) has already
-- verified the signed-in user; p_email is that user's verified email.
-- Returns: 'ok' | 'not_found' | 'expired' | 'revoked' | 'already_accepted' | 'email_mismatch'
create or replace function public.accept_invite(p_token_hash text, p_user_id uuid, p_email citext)
returns text
language plpgsql security definer set search_path = public as $$
declare v_inv invites;
begin
  select * into v_inv from invites where token_hash = p_token_hash for update;
  if v_inv.id is null then return 'not_found'; end if;
  if v_inv.revoked_at is not null then return 'revoked'; end if;
  if v_inv.accepted_at is not null then
    return case when v_inv.accepted_by = p_user_id then 'ok' else 'already_accepted' end;
  end if;
  if v_inv.expires_at < now() then return 'expired'; end if;
  if v_inv.email <> p_email then return 'email_mismatch'; end if;

  -- membership: create, or upgrade moderator -> admin (never downgrade)
  insert into memberships (org_id, user_id, role) values (v_inv.org_id, p_user_id, v_inv.role)
  on conflict (org_id, user_id) do update
    set role = case when excluded.role = 'admin' then 'admin'::org_role else memberships.role end;

  insert into group_moderators (group_id, user_id)
  select ig.group_id, p_user_id from invite_groups ig where ig.invite_id = v_inv.id
  on conflict do nothing;

  update invites set accepted_at = now(), accepted_by = p_user_id where id = v_inv.id;

  insert into audit_log (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_inv.org_id, p_user_id, 'invite.accept', 'invites', v_inv.id,
          jsonb_build_object('email', v_inv.email, 'role', v_inv.role));
  return 'ok';
end $$;

revoke execute on function public.accept_invite(text, uuid, citext) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid, citext) to service_role;
