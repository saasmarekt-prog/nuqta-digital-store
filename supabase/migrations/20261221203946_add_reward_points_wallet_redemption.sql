-- Reward points redemption: 100 points = SAR 1.00; minimum 500 points.
-- The conversion is posted to the promotional wallet bucket and balanced through
-- SYS:PROMO_EXPENSE:SAR. All reward mutations serialize on auth.users rows.

CREATE OR REPLACE FUNCTION app_private.award_order_rewards(p_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
  if not found then raise exception 'order_not_found'; end if;
  if v_order.status <> 'fulfilled' then raise exception 'order_not_eligible'; end if;

  perform 1 from auth.users u where u.id = v_order.user_id for update;
  if not found then raise exception 'reward_user_not_found'; end if;

  select r.spend_unit, r.points_awarded, r.min_order_amount
    into v_rule
  from public.reward_earning_rules r
  where r.currency = v_order.currency and r.active = true
  limit 1;
  if not found then return 0; end if;

  v_eligible := greatest(0, v_order.subtotal - v_order.discount_total);
  if v_eligible < v_rule.min_order_amount then return 0; end if;
  v_points := floor((v_eligible / v_rule.spend_unit) * v_rule.points_awarded)::integer;
  if v_points <= 0 then return 0; end if;

  v_key := 'order-reward:' || v_order.id::text;
  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  ) values (
    v_order.user_id, 'award', 'order', v_order.id, v_key,
    v_points, v_order.currency, 'مكافأة الطلب ' || v_order.order_number
  ) on conflict (idempotency_key) do nothing;

  if not found then return 0; end if;
  return v_points;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.award_referral_on_order_fulfilled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_referral record;
  v_settings record;
  v_completed_count integer;
begin
  if new.status <> 'fulfilled' or old.status is not distinct from new.status then
    return new;
  end if;

  perform 1 from auth.users u where u.id = new.user_id for update;
  if not found then return new; end if;

  select id, referrer_user_id, referred_user_id, status
    into v_referral
  from public.reward_referrals
  where referred_user_id = new.user_id and status = 'pending'
  for update;
  if not found then return new; end if;

  perform 1 from auth.users u where u.id = v_referral.referrer_user_id for update;
  if not found then return new; end if;

  select count(*)::integer into v_completed_count
  from public.orders
  where user_id = new.user_id and status = 'fulfilled';
  if v_completed_count <> 1 then return new; end if;

  select inviter_points, invitee_points, active
    into v_settings
  from public.reward_referral_settings
  where id = true;
  if not found or v_settings.active is not true then return new; end if;

  update public.reward_referrals
  set status = 'qualified', qualified_order_id = new.id, qualified_at = now()
  where id = v_referral.id;

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  ) values (
    v_referral.referrer_user_id, 'award', 'referral_inviter', new.id,
    'referral-inviter:' || v_referral.id::text,
    v_settings.inviter_points, new.currency, 'مكافأة إحالة عميل جديد'
  ) on conflict (idempotency_key) do nothing;

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description
  ) values (
    v_referral.referred_user_id, 'award', 'referral_invitee', new.id,
    'referral-invitee:' || v_referral.id::text,
    v_settings.invitee_points, new.currency, 'مكافأة التسجيل عبر دعوة'
  ) on conflict (idempotency_key) do nothing;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.redeem_my_reward_points(p_points integer, p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_balance bigint;
  v_amount numeric(18,2);
  v_key text;
  v_existing public.rewards_ledger%rowtype;
  v_transaction_id uuid;
begin
  if v_user is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_points is null or p_points < 500 then
    raise exception 'minimum_redemption_is_500_points' using errcode = '22023';
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  perform 1 from auth.users u where u.id = v_user for update;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;

  v_key := 'reward-redemption:' || v_user::text || ':' || p_request_id::text;
  select * into v_existing
  from public.rewards_ledger
  where idempotency_key = v_key
  for update;

  if found then
    if v_existing.user_id <> v_user or v_existing.points <> -p_points then
      raise exception 'idempotency_key_reused_with_different_request' using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object(
      'ok', true, 'status', 'succeeded', 'points_redeemed', p_points,
      'amount', (p_points::numeric / 100)::numeric(18,2),
      'currency', 'SAR', 'transaction_id', v_existing.source_id, 'reused', true
    );
  end if;

  select coalesce(sum(r.points), 0)::bigint into v_balance
  from public.rewards_ledger r
  where r.user_id = v_user
    and (r.expires_at is null or r.expires_at > pg_catalog.now());
  if v_balance < p_points then
    raise exception 'insufficient_reward_points' using errcode = '23514';
  end if;

  v_amount := (p_points::numeric / 100)::numeric(18,2);
  perform public.ensure_wallet_currency(v_user, 'SAR');

  v_transaction_id := public.post_wallet_ledger_transaction(
    'NUQTA-REWARD-REDEMPTION-' || replace(p_request_id::text, '-', ''),
    'redemption', 'SAR', v_key,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('account_code', 'SYS:PROMO_EXPENSE:SAR', 'amount', v_amount),
      pg_catalog.jsonb_build_object('account_code', 'WALLET:' || v_user::text || ':SAR:promotional', 'amount', -v_amount)
    ),
    pg_catalog.jsonb_build_object(
      'source', 'reward_points_redemption',
      'user_id', v_user,
      'points_redeemed', p_points,
      'conversion_points_per_sar', 100,
      'request_id', p_request_id
    )
  );

  insert into public.rewards_ledger (
    user_id, event_type, source_type, source_id, idempotency_key,
    points, currency, description, created_by
  ) values (
    v_user, 'redemption', 'redemption', v_transaction_id, v_key,
    -p_points, 'SAR',
    'استبدال ' || p_points::text || ' نقطة إلى رصيد المحفظة',
    v_user
  );

  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'succeeded', 'points_redeemed', p_points,
    'amount', v_amount, 'currency', 'SAR',
    'transaction_id', v_transaction_id, 'reused', false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_my_reward_points(p_points integer, p_request_id uuid)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
  select app_private.redeem_my_reward_points(p_points, p_request_id);
$function$;

REVOKE ALL ON FUNCTION app_private.redeem_my_reward_points(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.redeem_my_reward_points(integer, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.redeem_my_reward_points(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_my_reward_points(integer, uuid) TO authenticated;
