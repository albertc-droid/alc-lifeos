-- Journal tab: allow journal entries (collection 'entries').
-- Named "30b" so it sorts after the other 2026-11-30 files (each one rewrites the full list). Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries'));
