-- Explicit Data API grants for the items table.
-- Needed on Supabase projects created after 2026-05-30 (and existing ones after 2026-10-30), which no longer
-- auto-grant new public tables to anon/authenticated. Safe to run more than once.
grant select, insert, update, delete on table public.items to authenticated;
revoke all on table public.items from anon;
