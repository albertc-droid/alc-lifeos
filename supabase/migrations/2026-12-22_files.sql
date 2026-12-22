-- Files (v1.41.0): Buddy as private cloud storage. Records (folders and files) sync in `items` as collection 'files';
-- the files themselves go to a private Storage bucket `files`, one folder per account (`<user id>/<file>`), readable
-- and writable only by its owner. Any type of file, up to 50 MB each (the free plan's limit). Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health','people','money','spends','bills','pots','wants','worth','blocks','focus','plans','notes','reads','prefs','drift','assets','decisions','files'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;

drop policy if exists "files: read own" on storage.objects;
drop policy if exists "files: add own" on storage.objects;
drop policy if exists "files: change own" on storage.objects;
drop policy if exists "files: remove own" on storage.objects;
create policy "files: read own" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "files: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "files: change own" on storage.objects for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "files: remove own" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid()::text));
