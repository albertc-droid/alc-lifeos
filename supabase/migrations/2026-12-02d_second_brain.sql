-- Second brain (v1.21.0): notes and the reading list sync like everything else; photos and voice notes go to a
-- private Storage bucket, one folder per account (`<user id>/<file>`), readable and writable only by its owner.
-- Safe to run more than once.
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction','entries','health','people','money','spends','bills','pots','wants','worth','blocks','focus','plans','notes','reads'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 26214400, array['image/jpeg', 'image/png', 'audio/mp4', 'audio/webm', 'audio/aac', 'audio/mpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "media: read own" on storage.objects;
drop policy if exists "media: add own" on storage.objects;
drop policy if exists "media: change own" on storage.objects;
drop policy if exists "media: remove own" on storage.objects;
create policy "media: read own" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "media: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "media: change own" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "media: remove own" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid()::text));
