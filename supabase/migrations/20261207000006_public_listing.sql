-- Gather 0006: helpers for the public listing.

-- "Spots available" filter: PostgREST can't compare two columns, so keep a
-- generated flag that Postgres maintains on every counter update.
alter table events
  add column is_full boolean generated always as (capacity is not null and confirmed_count >= capacity) stored;

-- The public landing page filters published events of one org by time
create index events_public_listing on events (org_id, ends_at) where status = 'published';
