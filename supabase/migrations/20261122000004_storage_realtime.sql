-- Gather 0004: storage buckets + policies, realtime publication.
-- Paths always start with the owning id so policies can check permissions:
--   org-assets/<org_id>/...     public read, org admin write   (logos)
--   event-covers/<org_id>/...   public read, org staff write   (cover images)
--   flyers/<event_id>/...       public read, event managers write
--   certificates/<event_id>/... private, service role only     (stretch goal)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('org-assets',   'org-assets',   true,  2097152, array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('event-covers', 'event-covers', true,  5242880, array['image/png','image/jpeg','image/webp']),
  ('flyers',       'flyers',       true, 10485760, array['image/png','application/pdf']),
  ('certificates', 'certificates', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy "org-assets write" on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets' and public.is_org_admin(public.try_uuid((storage.foldername(name))[1])));
create policy "org-assets update" on storage.objects for update to authenticated
  using (bucket_id = 'org-assets' and public.is_org_admin(public.try_uuid((storage.foldername(name))[1])));
create policy "org-assets delete" on storage.objects for delete to authenticated
  using (bucket_id = 'org-assets' and public.is_org_admin(public.try_uuid((storage.foldername(name))[1])));

create policy "event-covers write" on storage.objects for insert to authenticated
  with check (bucket_id = 'event-covers' and public.is_org_staff(public.try_uuid((storage.foldername(name))[1])));
create policy "event-covers update" on storage.objects for update to authenticated
  using (bucket_id = 'event-covers' and public.is_org_staff(public.try_uuid((storage.foldername(name))[1])));
create policy "event-covers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'event-covers' and public.is_org_staff(public.try_uuid((storage.foldername(name))[1])));

create policy "flyers write" on storage.objects for insert to authenticated
  with check (bucket_id = 'flyers' and public.can_manage_event(public.try_uuid((storage.foldername(name))[1])));
create policy "flyers update" on storage.objects for update to authenticated
  using (bucket_id = 'flyers' and public.can_manage_event(public.try_uuid((storage.foldername(name))[1])));
create policy "flyers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'flyers' and public.can_manage_event(public.try_uuid((storage.foldername(name))[1])));

-- Live check-in counters on the dashboard (RLS still applies to subscribers)
alter publication supabase_realtime add table public.check_ins, public.events;
