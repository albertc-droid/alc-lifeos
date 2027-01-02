-- LifeOS sync schema. Paste into Supabase → SQL Editor → Run.
-- One generic table: every record (task, goal, habit, journal day, review, area, spark, friction entry) is a JSON row.
-- Already ran an older version? Run the files in supabase/migrations/ in date order instead.

create table if not exists public.items (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  collection text        not null check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health','people','money','spends','bills','pots','wants','worth','blocks','focus','plans','notes','reads','prefs','drift','assets','decisions','files','incomes','facts','trips','letters','experiments','gear')),
  id         text        not null,
  data       jsonb       not null,
  updated_at bigint      not null,              -- client ms timestamp, used for last-writer-wins
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),  -- server clock, used as the pull cursor
  primary key (user_id, collection, id)
);

-- Data API access. Since 2026-05-30 new Supabase projects no longer auto-grant new public tables
-- to the API roles, so grant explicitly. Signed-in users only; RLS below still limits them to their own rows.
grant select, insert, update, delete on table public.items to authenticated;
revoke all on table public.items from anon;

create index if not exists items_user_synced on public.items (user_id, synced_at);

-- Last-writer-wins: an older write never overwrites a newer one.
create or replace function public.items_lww() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return old;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists items_lww on public.items;
create trigger items_lww before insert or update on public.items
  for each row execute function public.items_lww();

-- Row level security: each person only ever sees their own rows.
alter table public.items enable row level security;

drop policy if exists "own rows" on public.items;
create policy "own rows" on public.items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Private keys for the Apple Health Shortcut (see migrations/2026-12-01_health.sql). Edge Function only.
create table if not exists public.health_tokens (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  token_hash text        not null unique,
  created_at timestamptz not null default now()
);
alter table public.health_tokens enable row level security;
revoke all on table public.health_tokens from anon, authenticated;
grant select, insert, update, delete on table public.health_tokens to service_role;
grant select, insert, update on table public.items to service_role;

-- Photos and voice notes (v1.21.0): private Storage bucket `media`, one folder per account. See migrations/2026-12-02d_second_brain.sql.

-- Files (v1.42.0): private Storage bucket `files`, any type up to 50 MB, one folder per account. See migrations/2026-12-22_files.sql.

-- Files in Google Drive (v1.47.0): one long-lasting Google key per account, for the "drive" Edge Function.
-- The files themselves live in the user's Drive; their records sync in `items` as before. Safe to run more than once.
create table if not exists public.drive_links (
  user_id       uuid        primary key references auth.users (id) on delete cascade,
  refresh_token text        not null,
  email         text,
  created_at    timestamptz not null default now()
);
-- Only the Edge Function (service role) reads or writes this; the app never touches the table directly.
alter table public.drive_links enable row level security;
revoke all on table public.drive_links from anon, authenticated;
grant select, insert, update, delete on table public.drive_links to service_role;

-- Double-tap payments (v1.53.0): private keys for the "pay" Edge Function. See migrations/2026-12-27_pay.sql.
create table if not exists public.pay_tokens (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  token_hash text        not null unique,
  created_at timestamptz not null default now()
);
alter table public.pay_tokens enable row level security;
revoke all on table public.pay_tokens from anon, authenticated;
grant select, insert, update, delete on table public.pay_tokens to service_role;

-- Buddy inside Claude (v1.84.0): what a connected app may read and change, on top of "own rows". Why and what: see
-- migrations/2027-01-02_claude_connector.sql (the same rules).
create or replace function public.from_connected_app() returns boolean
language sql stable set search_path = '' as $$
  select (auth.jwt() ->> 'client_id') is not null
$$;
revoke all on function public.from_connected_app() from public, anon;
grant execute on function public.from_connected_app() to authenticated, service_role;

drop policy if exists "connected apps: read" on public.items;
create policy "connected apps: read" on public.items as restrictive for select to authenticated
  using (not (select public.from_connected_app())
    or collection in ('areas', 'tasks', 'habits', 'goals', 'telos')
    or (collection = 'prefs' and id = 'clock'));

drop policy if exists "connected apps: add" on public.items;
create policy "connected apps: add" on public.items as restrictive for insert to authenticated
  with check (not (select public.from_connected_app())
    or (collection in ('tasks', 'notes') and not deleted
      and coalesce(data -> 'deleted', 'false'::jsonb) in ('false'::jsonb, 'null'::jsonb)));

drop policy if exists "connected apps: change" on public.items;
create policy "connected apps: change" on public.items as restrictive for update to authenticated
  using (not (select public.from_connected_app()) or collection in ('tasks', 'habits'))
  with check (not (select public.from_connected_app())
    or (collection in ('tasks', 'habits') and not deleted
      and coalesce(data -> 'deleted', 'false'::jsonb) in ('false'::jsonb, 'null'::jsonb)));

drop policy if exists "connected apps: never delete" on public.items;
create policy "connected apps: never delete" on public.items as restrictive for delete to authenticated
  using (not (select public.from_connected_app()));

-- Photos, voice notes and files: nothing at all.
drop policy if exists "connected apps: no files" on storage.objects;
create policy "connected apps: no files" on storage.objects as restrictive for all to authenticated
  using (not (select public.from_connected_app()))
  with check (not (select public.from_connected_app()));

-- The big three sits on the day's check-in, next to the mood, the win and the gratitude line. This hands over the three and
-- nothing else, for the signed-in person only.
create or replace function public.big_three(day text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select i.data -> 'big3' from public.items i
  where i.user_id = (select auth.uid()) and i.collection = 'journal' and i.id = day and not i.deleted
$$;
revoke all on function public.big_three(text) from public, anon;
grant execute on function public.big_three(text) to authenticated;
