-- Referral program, qualification rewards, and loyalty tiers.
alter table public.rewards_ledger drop constraint if exists rewards_ledger_source_type_check;
alter table public.rewards_ledger add constraint rewards_ledger_source_type_check
  check (source_type in ('order','redemption','expiry','admin','referral_inviter','referral_invitee'));

create table if not exists public.reward_referral_settings (
  id boolean primary key default true check (id),
  inviter_points integer not null default 100 check (inviter_points between 1 and 1000000),
  invitee_points integer not null default 100 check (invitee_points between 1 and 1000000),
  active boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.reward_referral_settings(id) values (true) on conflict (id) do nothing;

create table if not exists public.reward_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-F0-9]{12}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.reward_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete restrict,
  referred_user_id uuid not null unique references auth.users(id) on delete restrict,
  referral_code text not null,
  status text not null default 'pending' check (status in ('pending','qualified','rejected')),
  qualified_order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  qualified_at timestamptz,
  constraint reward_referrals_not_self check (referrer_user_id <> referred_user_id)
);
create index if not exists reward_referrals_referrer_idx on public.reward_referrals(referrer_user_id, created_at desc);

create table if not exists public.reward_tiers (
  id uuid primary key default gen_random_uuid(),
  tier_code text not null unique check (tier_code ~ '^[a-z0-9_-]{2,24}$'),
  tier_name text not null,
  min_completed_orders integer not null unique check (min_completed_orders >= 0),
  sort_order integer not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.reward_tiers(tier_code,tier_name,min_completed_orders,sort_order)
values ('bronze','برونزي',0,1),('silver','فضي',5,2),('gold','ذهبي',15,3),('platinum','بلاتيني',40,4)
on conflict (tier_code) do nothing;

alter table public.reward_referral_settings enable row level security;
alter table public.reward_referral_codes enable row level security;
alter table public.reward_referrals enable row level security;
alter table public.reward_tiers enable row level security;
revoke all on public.reward_referral_settings from anon, authenticated;
revoke all on public.reward_referral_codes from anon, authenticated;
revoke all on public.reward_referrals from anon, authenticated;
revoke all on public.reward_tiers from anon, authenticated;
grant select on public.reward_referral_codes to authenticated;
grant select on public.reward_referrals to authenticated;
grant select on public.reward_tiers to authenticated;
grant select, insert, update, delete on public.reward_referral_settings to authenticated;
grant select, insert, update, delete on public.reward_tiers to authenticated;

drop policy if exists "Users read own referral code" on public.reward_referral_codes;
create policy "Users read own referral code" on public.reward_referral_codes for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users read own referral relationships" on public.reward_referrals;
create policy "Users read own referral relationships" on public.reward_referrals for select to authenticated using ((select auth.uid()) = referrer_user_id or (select auth.uid()) = referred_user_id);
drop policy if exists "Admins read all referral relationships" on public.reward_referrals;
create policy "Admins read all referral relationships" on public.reward_referrals for select to authenticated using (public.current_user_is_admin());
drop policy if exists "Admins manage referral settings" on public.reward_referral_settings;
create policy "Admins manage referral settings" on public.reward_referral_settings for all to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin());
drop policy if exists "Authenticated read active reward tiers" on public.reward_tiers;
create policy "Authenticated read active reward tiers" on public.reward_tiers for select to authenticated using (active or public.current_user_is_admin());
drop policy if exists "Admins manage reward tiers" on public.reward_tiers;
create policy "Admins manage reward tiers" on public.reward_tiers for all to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin());

create or replace function app_private.get_my_referral_code()
returns text language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_code text;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select code into v_code from public.reward_referral_codes where user_id=v_user;
  if v_code is not null then return v_code; end if;
  loop
    v_code := upper(encode(gen_random_bytes(6),'hex'));
    begin
      insert into public.reward_referral_codes(user_id,code) values(v_user,v_code);
      return v_code;
    exception when unique_violation then
      select code into v_code from public.reward_referral_codes where user_id=v_user;
      if v_code is not null then return v_code; end if;
    end;
  end loop;
end;
$$;
revoke all on function app_private.get_my_referral_code() from public,anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.get_my_referral_code() to authenticated;

create or replace function public.get_my_referral_code()
returns text language sql security invoker set search_path = ''
as $$ select app_private.get_my_referral_code(); $$;
revoke all on function public.get_my_referral_code() from public,anon;
grant execute on function public.get_my_referral_code() to authenticated;

create or replace function app_private.claim_referral_code(p_code text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_referrer uuid; v_id uuid; v_active boolean;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_code is null or p_code !~* '^[A-F0-9]{12}$' then raise exception 'invalid_referral_code'; end if;
  select active into v_active from public.reward_referral_settings where id=true;
  if coalesce(v_active,false) is not true then raise exception 'referral_program_disabled'; end if;
  select user_id into v_referrer from public.reward_referral_codes where code=upper(p_code);
  if v_referrer is null then raise exception 'referral_code_not_found'; end if;
  if v_referrer=v_user then raise exception 'self_referral_not_allowed'; end if;
  insert into public.reward_referrals(referrer_user_id,referred_user_id,referral_code)
  values(v_referrer,v_user,upper(p_code)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'referral_already_claimed';
end;
$$;
revoke all on function app_private.claim_referral_code(text) from public,anon;
grant execute on function app_private.claim_referral_code(text) to authenticated;

create or replace function public.claim_referral_code(p_code text)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.claim_referral_code(p_code); $$;
revoke all on function public.claim_referral_code(text) from public,anon;
grant execute on function public.claim_referral_code(text) to authenticated;

create or replace function public.get_my_reward_tier()
returns table(tier_code text,tier_name text,completed_orders bigint,next_tier_name text,next_min_orders integer,remaining_orders integer)
language sql stable security invoker set search_path = ''
as $$
  with totals as (select count(*)::bigint as n from public.orders where user_id=(select auth.uid()) and status='fulfilled'),
  current_tier as (select t.tier_code,t.tier_name,t.min_completed_orders from public.reward_tiers t,totals where t.active and t.min_completed_orders<=totals.n order by t.min_completed_orders desc limit 1),
  next_tier as (select t.tier_name,t.min_completed_orders from public.reward_tiers t,totals where t.active and t.min_completed_orders>totals.n order by t.min_completed_orders limit 1)
  select c.tier_code,c.tier_name,totals.n,n.tier_name,n.min_completed_orders,
    case when n.min_completed_orders is null then 0 else greatest(0,n.min_completed_orders-totals.n::integer) end
  from totals cross join current_tier c left join next_tier n on true;
$$;
revoke all on function public.get_my_reward_tier() from public, anon;
grant execute on function public.get_my_reward_tier() to authenticated;

create or replace function app_private.award_referral_on_order_fulfilled()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_referral record; v_settings record; v_completed_count integer;
begin
  if new.status <> 'fulfilled' or old.status is not distinct from new.status then return new; end if;
  select id,referrer_user_id,referred_user_id,status into v_referral from public.reward_referrals
    where referred_user_id=new.user_id and status='pending' for update;
  if not found then return new; end if;
  select count(*)::integer into v_completed_count from public.orders where user_id=new.user_id and status='fulfilled';
  if v_completed_count<>1 then return new; end if;
  -- active controls new claims only; already-claimed referrals remain eligible.
  select inviter_points,invitee_points into v_settings from public.reward_referral_settings where id=true;
  if not found then return new; end if;
  update public.reward_referrals set status='qualified',qualified_order_id=new.id,qualified_at=now() where id=v_referral.id;
  insert into public.rewards_ledger(user_id,event_type,source_type,source_id,idempotency_key,points,currency,description)
  values (v_referral.referrer_user_id,'award','referral_inviter',new.id,'referral-inviter:'||v_referral.id::text,v_settings.inviter_points,new.currency,'مكافأة إحالة عميل جديد')
  on conflict (idempotency_key) do nothing;
  insert into public.rewards_ledger(user_id,event_type,source_type,source_id,idempotency_key,points,currency,description)
  values (v_referral.referred_user_id,'award','referral_invitee',new.id,'referral-invitee:'||v_referral.id::text,v_settings.invitee_points,new.currency,'مكافأة التسجيل عبر دعوة')
  on conflict (idempotency_key) do nothing;
  return new;
end;
$$;
revoke all on function app_private.award_referral_on_order_fulfilled() from public, anon, authenticated;
drop trigger if exists award_referral_after_order_fulfilled on public.orders;
create trigger award_referral_after_order_fulfilled after update of status on public.orders
for each row when (new.status='fulfilled' and old.status is distinct from new.status)
execute function app_private.award_referral_on_order_fulfilled();
