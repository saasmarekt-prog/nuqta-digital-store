create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fcm_token text not null unique,
  platform text not null default 'web' check (platform in ('web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant select, insert, update, delete on public.push_devices to authenticated;
drop policy if exists push_devices_select_self on public.push_devices;
create policy push_devices_select_self on public.push_devices for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists push_devices_insert_self on public.push_devices;
create policy push_devices_insert_self on public.push_devices for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists push_devices_update_self on public.push_devices;
create policy push_devices_update_self on public.push_devices for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists push_devices_delete_self on public.push_devices;
create policy push_devices_delete_self on public.push_devices for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists push_devices_user_id_idx on public.push_devices(user_id);
