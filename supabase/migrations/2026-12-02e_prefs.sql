-- Hub (v1.23.0): synced preferences (one record, e.g. the hub's pinned tiles). Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health','people','money','spends','bills','pots','wants','worth','blocks','focus','plans','notes','reads','prefs'));
