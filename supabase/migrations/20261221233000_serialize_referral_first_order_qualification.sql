create or replace function app_private.award_referral_on_order_fulfilled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referral record;
  v_settings record;
  v_completed_count integer;
begin
  if new.status <> 'fulfilled' or old.status is not distinct from new.status then
    return new;
  end if;

  -- Serialize first-order qualification for the same customer.
  -- Without this lock, two concurrent fulfilled-order updates can both
  -- observe an ambiguous first-order count and skip the referral award.
  perform 1
  from auth.users u
  where u.id = new.user_id
  for update;

  if not found then
    return new;
  end if;

  select id, referrer_user_id, referred_user_id, status
    into v_referral
  from public.reward_referrals
  where referred_user_id = new.user_id
    and status = 'pending'
  for update;

  if not found then
    return new;
  end if;

  select count(*)::integer
    into v_completed_count
  from public.orders
  where user_id = new.user_id
    and status = 'fulfilled';

  if v_completed_count <> 1 then
    return new;
  end if;

  select inviter_points, invitee_points
    into v_settings
  from public.reward_referral_settings
  where id = true;

  if not found then
    return new;
  end if;

  update public.reward_referrals
  set status = 'qualified',
      qualified_order_id = new.id,
      qualified_at = now()
  where id = v_referral.id;

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  )
  values (
    v_referral.referrer_user_id, 'award', 'referral_inviter', new.id,
    'referral-inviter:' || v_referral.id::text,
    v_settings.inviter_points, new.currency, 'مكافأة إحالة عميل جديد'
  )
  on conflict (idempotency_key) do nothing;

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  )
  values (
    v_referral.referred_user_id, 'award', 'referral_invitee', new.id,
    'referral-invitee:' || v_referral.id::text,
    v_settings.invitee_points, new.currency, 'مكافأة التسجيل عبر دعوة'
  )
  on conflict (idempotency_key) do nothing;

  return new;
end;
$$;

revoke all on function app_private.award_referral_on_order_fulfilled()
from public, anon, authenticated;
