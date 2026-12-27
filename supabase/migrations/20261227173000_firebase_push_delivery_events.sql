create table if not exists public.push_delivery_events (
  notification_id uuid primary key references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'processing' check (status in ('processing','sent','failed')),
  sent_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_delivery_events enable row level security;
revoke all on public.push_delivery_events from anon, authenticated;
grant all on public.push_delivery_events to service_role;
