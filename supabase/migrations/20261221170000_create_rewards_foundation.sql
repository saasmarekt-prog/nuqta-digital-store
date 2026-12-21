create table if not exists public.reward_earning_rules (
  id uuid primary key default gen_random_uuid(),
  currency char(3) not null,
  spend_unit numeric(18,2) not null check (spend_unit > 0),
  points_awarded integer not null check (points_awarded > 0),
  min_order_amount numeric(18,2) not null default 0 check (min_order_amount >= 0),
  active boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(currency)
);

create table if not exists public.rewards_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('award','redemption','expiration','adjustment')),
  source_type text not null check (source_type in ('order','redemption','expiry','admin')),
  source_id uuid,
  idempotency_key text not null unique,
  points integer not null check (points <> 0),
  currency char(3) not null,
  description text,
  expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint rewards_ledger_event_sign check (
    (event_type = 'award' and points > 0) or
    (event_type in ('redemption','expiration') and points < 0) or
    (event_type = 'adjustment' and points <> 0)
  )
);

create index if not exists rewards_ledger_user_created_idx
  on public.rewards_ledger(user_id, created_at desc);
create index if not exists rewards_ledger_user_expiry_idx
  on public.rewards_ledger(user_id, expires_at)
  where expires_at is not null;
create unique index if not exists rewards_ledger_source_event_uidx
  on public.rewards_ledger(source_type, source_id, event_type)
  where source_id is not null;

alter table public.reward_earning_rules enable row level security;
alter table public.rewards_ledger enable row level security;

revoke all on public.reward_earning_rules from anon, authenticated;
revoke all on public.rewards_ledger from anon, authenticated;
grant select, insert, update, delete on public.reward_earning_rules to authenticated;
grant select on public.rewards_ledger to authenticated;

drop policy if exists "Admins manage reward earning rules" on public.reward_earning_rules;
create policy "Admins manage reward earning rules"
  on public.reward_earning_rules for all to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

drop policy if exists "Users read own reward ledger" on public.rewards_ledger;
create policy "Users read own reward ledger"
  on public.rewards_ledger for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Admins read all reward ledger" on public.rewards_ledger;
create policy "Admins read all reward ledger"
  on public.rewards_ledger for select to authenticated
  using (public.current_user_is_admin());

create or replace function app_private.prevent_rewards_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Rewards ledger is immutable';
end;
$$;

drop trigger if exists rewards_ledger_immutable on public.rewards_ledger;
create trigger rewards_ledger_immutable
before update or delete on public.rewards_ledger
for each row execute function app_private.prevent_rewards_ledger_mutation();

create or replace function public.get_my_reward_balance()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(points), 0)::bigint
  from public.rewards_ledger
  where user_id = (select auth.uid())
    and (expires_at is null or expires_at > now());
$$;

revoke all on function public.get_my_reward_balance() from public;
grant execute on function public.get_my_reward_balance() to authenticated;

create or replace function app_private.award_order_rewards(p_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_rule record;
  v_eligible numeric(18,2);
  v_points integer;
  v_key text;
begin
  select o.id, o.user_id, o.order_number, o.status, o.currency,
         o.subtotal, o.discount_total
    into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'order_not_found';
  end if;

  if v_order.status <> 'fulfilled' then
    raise exception 'order_not_eligible';
  end if;

  select r.spend_unit, r.points_awarded, r.min_order_amount
    into v_rule
  from public.reward_earning_rules r
  where r.currency = v_order.currency
    and r.active = true
  limit 1;

  if not found then
    return 0;
  end if;

  v_eligible := greatest(0, v_order.subtotal - v_order.discount_total);
  if v_eligible < v_rule.min_order_amount then
    return 0;
  end if;

  v_points := floor((v_eligible / v_rule.spend_unit) * v_rule.points_awarded)::integer;
  if v_points <= 0 then
    return 0;
  end if;

  v_key := 'order-reward:' || v_order.id::text;

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  )
  values (
    v_order.user_id, 'award', 'order', v_order.id, v_key,
    v_points, v_order.currency, 'مكافأة الطلب ' || v_order.order_number
  )
  on conflict (idempotency_key) do nothing;

  if not found then
    return 0;
  end if;

  return v_points;
end;
$$;

revoke all on function app_private.award_order_rewards(uuid) from public, anon, authenticated;
grant execute on function app_private.award_order_rewards(uuid) to service_role;

insert into public.reward_earning_rules(currency, spend_unit, points_awarded, min_order_amount, active)
values ('SAR', 10, 1, 0, false)
on conflict (currency) do nothing;
