-- Tables and columns the app reads that exist only in the hosted project (no
-- repo migration creates them). The sandbox needs them so My yard sales, Saved
-- searches, and the notification bell load. Safe to run more than once.
begin;

alter table public.sales add column if not exists created_at timestamptz not null default now();

create table if not exists public.yard_sale_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  location_label text,
  latitude double precision,
  longitude double precision,
  date_filter text,
  distance_filter text,
  sort_by text,
  custom_date date,
  time_zone text,
  alerts_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.yard_sale_notifications enable row level security;
alter table public.saved_searches enable row level security;
revoke all on public.yard_sale_notifications, public.saved_searches from public, anon, authenticated;
grant select, update (read_at) on public.yard_sale_notifications to authenticated;
grant select, insert, update, delete on public.saved_searches to authenticated;

drop policy if exists sandbox_notifications_owner_read on public.yard_sale_notifications;
create policy sandbox_notifications_owner_read on public.yard_sale_notifications
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists sandbox_notifications_owner_update on public.yard_sale_notifications;
create policy sandbox_notifications_owner_update on public.yard_sale_notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists sandbox_saved_searches_owner on public.saved_searches;
create policy sandbox_saved_searches_owner on public.saved_searches
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

commit;
notify pgrst, 'reload schema';
