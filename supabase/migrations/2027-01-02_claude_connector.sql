-- Buddy inside Claude (v1.84.0). Run once; safe to run again.
--
-- When Claude is connected it signs in as the user, so the "own rows" rule alone would let it read everything they can. These
-- rules come on top (RESTRICTIVE: every one of them has to agree). They only bite for a login that belongs to a connected app
-- (its token has a client_id); Buddy's own apps and the website have none and work exactly as before.
--
-- A connected app may: read tasks, habits, goals, the Why, the areas and the one preference that holds the time zone;
-- add tasks and notes; change tasks and habits. It can't read notes, journal, money, people, health or files, and it can't
-- delete anything, not even by marking it deleted.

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
