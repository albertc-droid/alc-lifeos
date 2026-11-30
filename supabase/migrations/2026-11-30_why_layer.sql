-- Why layer: allow the new record types.
-- sparks + friction ship in Why layer part 1; telos (the Why screen) is allowed now so part 2 needs no second migration.
-- Only needed if you ran supabase/schema.sql before 2026-11-30. Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction'));
