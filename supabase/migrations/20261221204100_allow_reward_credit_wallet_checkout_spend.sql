-- Permit the promotional wallet bucket to be spent at checkout.
-- Reward redemption credits this bucket. Checkout consumes promotional funds first,
-- then the purchased balance, with a single balanced ledger transaction.

CREATE OR REPLACE FUNCTION app_private.pay_order_from_wallet(
  p_user_id uuid,
  p_order_id uuid,
  p_reservation_id uuid,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_order public.orders%rowtype;
  v_res public.inventory_reservations%rowtype;
  v_existing public.payment_intents%rowtype;
  v_purchased_code text;
  v_promo_code text;
  v_purchased_balance numeric(30,6);
  v_promo_balance numeric(30,6);
  v_promo_used numeric(30,6);
  v_purchased_used numeric(30,6);
  v_entries jsonb;
  v_ledger_tx uuid;
  v_payment_intent uuid;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode='42501';
  end if;
  if p_user_id is null or p_order_id is null or p_reservation_id is null
     or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,100}$' then
    raise exception 'invalid_wallet_order_payment' using errcode='22023';
  end if;

  select * into v_order from public.orders
  where id=p_order_id and user_id=p_user_id for update;
  if not found then raise exception 'order_not_found' using errcode='P0002'; end if;
  if v_order.idempotency_key is distinct from p_idempotency_key then
    raise exception 'order_idempotency_mismatch' using errcode='22023';
  end if;

  select * into v_existing from public.payment_intents
  where idempotency_key='wallet:'||v_order.id::text for update;
  if found and v_existing.status='succeeded' then
    return jsonb_build_object(
      'ok',true,'status','succeeded','payment_intent_id',v_existing.id,
      'order_id',v_order.id,'reused',true
    );
  end if;

  if v_order.status not in ('pending','awaiting_payment') then
    raise exception 'order_not_payable' using errcode='55000';
  end if;
  if exists(
    select 1 from public.payment_intents
    where order_id=v_order.id and provider_code='tap'
      and status in ('requires_action','processing','succeeded')
  ) then
    raise exception 'tap_payment_in_progress' using errcode='55000';
  end if;

  select * into v_res from public.inventory_reservations
  where id=p_reservation_id and order_id=v_order.id and user_id=p_user_id for update;
  if not found or v_res.status<>'active' or v_res.expires_at<=pg_catalog.now() then
    raise exception 'active_inventory_reservation_required' using errcode='55000';
  end if;

  perform public.ensure_wallet_currency(p_user_id,v_order.currency);
  v_purchased_code:='WALLET:'||p_user_id::text||':'||v_order.currency::text||':purchased';
  v_promo_code:='WALLET:'||p_user_id::text||':'||v_order.currency::text||':promotional';

  perform 1
  from public.ledger_accounts la
  where la.owner_user_id=p_user_id
    and la.account_code in (v_purchased_code,v_promo_code)
    and la.currency=v_order.currency
  order by la.id
  for update of la;

  if (select count(*) from public.ledger_accounts la
      where la.owner_user_id=p_user_id
        and la.account_code in (v_purchased_code,v_promo_code)
        and la.currency=v_order.currency) <> 2 then
    raise exception 'wallet_account_not_found' using errcode='P0002';
  end if;

  select coalesce(-sum(le.amount) filter(where lt.status='posted'),0)
    into v_purchased_balance
  from public.ledger_accounts la
  left join public.ledger_entries le on le.ledger_account_id=la.id
  left join public.ledger_transactions lt on lt.id=le.transaction_id
  where la.account_code=v_purchased_code and la.currency=v_order.currency;

  select coalesce(-sum(le.amount) filter(where lt.status='posted'),0)
    into v_promo_balance
  from public.ledger_accounts la
  left join public.ledger_entries le on le.ledger_account_id=la.id
  left join public.ledger_transactions lt on lt.id=le.transaction_id
  where la.account_code=v_promo_code and la.currency=v_order.currency;

  if v_purchased_balance + v_promo_balance < v_order.total then
    raise exception 'insufficient_wallet_balance' using errcode='23514';
  end if;

  v_promo_used := least(v_promo_balance,v_order.total);
  v_purchased_used := v_order.total-v_promo_used;
  v_entries := pg_catalog.jsonb_build_array();

  if v_promo_used > 0 then
    v_entries := v_entries || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('account_code',v_promo_code,'amount',v_promo_used)
    );
  end if;
  if v_purchased_used > 0 then
    v_entries := v_entries || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('account_code',v_purchased_code,'amount',v_purchased_used)
    );
  end if;
  v_entries := v_entries || pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'account_code','SYS:CASH_CLEARING:'||v_order.currency::text,
      'amount',-v_order.total
    )
  );

  v_ledger_tx:=public.post_wallet_ledger_transaction(
    'ORDER-WALLET-'||v_order.id::text,'purchase',v_order.currency::text,
    'wallet-order:'||v_order.id::text,
    v_entries,
    pg_catalog.jsonb_build_object(
      'source','nuqta_wallet_checkout','order_id',v_order.id,'user_id',p_user_id,
      'promotional_amount_used',v_promo_used,'purchased_amount_used',v_purchased_used
    )
  );

  insert into public.payment_intents(
    user_id,order_id,provider_code,provider_reference,amount,currency,status,idempotency_key
  ) values(
    p_user_id,v_order.id,'wallet',v_ledger_tx::text,v_order.total,
    v_order.currency,'succeeded','wallet:'||v_order.id::text
  ) returning id into v_payment_intent;

  insert into public.payment_events(
    payment_intent_id,provider_code,provider_event_id,signature_verified,event_type,payload
  ) values(
    v_payment_intent,'wallet','wallet:'||v_ledger_tx::text,true,'WALLET_DEBIT',
    pg_catalog.jsonb_build_object(
      'ledger_transaction_id',v_ledger_tx,'order_id',v_order.id,
      'amount',v_order.total,'currency',v_order.currency,
      'promotional_amount_used',v_promo_used,'purchased_amount_used',v_purchased_used
    )
  );

  perform app_private.confirm_order_inventory(v_res.id,v_payment_intent);
  return jsonb_build_object(
    'ok',true,'status','succeeded','payment_intent_id',v_payment_intent,
    'order_id',v_order.id,'ledger_transaction_id',v_ledger_tx,
    'promotional_amount_used',v_promo_used,'purchased_amount_used',v_purchased_used
  );
end;
$function$;
