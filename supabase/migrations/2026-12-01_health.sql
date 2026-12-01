-- Health data (roadmap step 4): daily sleep, steps and resting heart rate, sent by an Apple Shortcut to the
-- "health" Edge Function. Adds the 'health' collection and the table of private Shortcut keys (stored hashed).
-- Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health'));

create table if not exists public.health_tokens (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  token_hash text        not null unique,   -- sha-256 hex of the key; the key itself is shown once and never stored
  created_at timestamptz not null default now()
);
-- Only the Edge Function (service role) reads or writes keys; the app never touches this table directly.
alter table public.health_tokens enable row level security;
revoke all on table public.health_tokens from anon, authenticated;
-- New projects don't auto-grant tables to API roles: the Edge Function's service role needs these explicitly.
grant select, insert, update, delete on table public.health_tokens to service_role;
grant select, insert, update on table public.items to service_role;
