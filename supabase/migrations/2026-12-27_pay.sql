-- Double-tap payment logging (v1.53.0): one private key per account for the "pay" Edge Function, which an iPhone
-- Shortcut sends the words of a payment screen to. Spends are written into `items` like any other. Safe to run again.
create table if not exists public.pay_tokens (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  token_hash text        not null unique,   -- sha-256 hex of the key; the key itself is shown once and never stored
  created_at timestamptz not null default now()
);
-- Only the Edge Function (service role) reads or writes keys; the app never touches this table directly.
alter table public.pay_tokens enable row level security;
revoke all on table public.pay_tokens from anon, authenticated;
grant select, insert, update, delete on table public.pay_tokens to service_role;
