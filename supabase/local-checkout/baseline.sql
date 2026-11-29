-- Install as the first migration of the disposable local checkout stack.
begin;

create table public.local_checkout_fixture (
  name text primary key
);

insert into public.local_checkout_fixture (name) values ('yard-sailor-stripe');
revoke all on public.local_checkout_fixture from public, anon, authenticated, service_role;
grant select on public.local_checkout_fixture to service_role;
alter table public.local_checkout_fixture enable row level security;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  username text unique,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  price numeric(12, 2) not null,
  image_urls text[] not null default '{}',
  brand text,
  category text not null default 'other',
  condition text,
  pickup boolean not null default false,
  shipping boolean not null default false,
  created_at timestamptz not null default now()
);

-- Checkout does not use yard sales. The hardening migration still requires
-- their legacy table and the home page expects to be able to read it.
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  address text not null,
  images text[] not null default '{}',
  start_time timestamptz not null,
  end_time timestamptz not null,
  status text not null default 'upcoming',
  lat numeric,
  lng numeric,
  location text
);

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;

revoke all on public.profiles, public.products, public.sales from public, anon, authenticated, service_role;
grant select (id, username, avatar_url) on public.profiles to anon, authenticated;
grant select on public.products, public.sales to anon, authenticated;
grant insert, update, delete on public.products, public.sales to authenticated;
grant select, insert on public.profiles, public.products to service_role;

create policy fixture_profiles_read on public.profiles
  for select to anon, authenticated using (true);

create policy fixture_products_read on public.products
  for select to anon, authenticated using (true);
create policy fixture_products_owner on public.products
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy fixture_sales_read on public.sales
  for select to anon, authenticated using (true);
create policy fixture_sales_owner on public.sales
  for all to authenticated using (host_id = (select auth.uid()))
  with check (host_id = (select auth.uid()));

commit;
