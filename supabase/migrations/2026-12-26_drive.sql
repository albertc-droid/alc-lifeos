-- Files in Google Drive (v1.46.0): one long-lasting Google key per account, for the "drive" Edge Function.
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
