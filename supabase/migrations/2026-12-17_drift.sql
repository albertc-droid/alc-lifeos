-- Drift (v1.36.0): things done every so often (haircut, oil change, AC filter), with the days since. Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health','people','money','spends','bills','pots','wants','worth','blocks','focus','plans','notes','reads','prefs','drift'));
