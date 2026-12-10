-- Phase 8: event managers can read their flyer files through the API.
-- The bucket is public (anyone with the URL can view a flyer), but Storage's
-- upsert (INSERT … ON CONFLICT DO UPDATE) and delete both need a SELECT policy
-- on storage.objects, so re-saving or deleting a flyer failed without it.
create policy "flyers read" on storage.objects for select to authenticated
  using (bucket_id = 'flyers' and public.can_manage_event(public.try_uuid((storage.foldername(name))[1])));
