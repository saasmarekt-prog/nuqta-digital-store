create or replace function app_private.create_tap_payment_intent(
  p_user_id uuid,p_order_id uuid,p_amount numeric,p_currency text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_order public.orders%rowtype; v_existing public.payment_intents%rowtype; v_id uuid;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
 if p_user_id is null or p_order_id is null or p_amount is null or p_amount<=0 or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_idempotency_key is null or length(p_idempotency_key)<16 or length(p_idempotency_key)>200 then raise exception 'invalid_tap_payment_intent' using errcode='22023'; end if;
 select * into v_order from public.orders where id=p_order_id and user_id=p_user_id for update;
 if not found then raise exception 'order_not_found' using errcode='P0002'; end if;
 if v_order.status not in ('pending','awaiting_payment') then raise exception 'order_not_payable' using errcode='55000'; end if;
 if v_order.total<>p_amount or v_order.currency<>p_currency then raise exception 'order_amount_currency_mismatch' using errcode='22023'; end if;
 if exists(select 1 from public.payment_intents where order_id=p_order_id and provider_code='wallet' and status='succeeded') then raise exception 'order_already_paid_from_wallet' using errcode='55000'; end if;
 select * into v_existing from public.payment_intents where idempotency_key=p_idempotency_key for update;
 if found then
  if v_existing.order_id is distinct from p_order_id or v_existing.user_id is distinct from p_user_id or v_existing.amount<>p_amount or v_existing.currency<>p_currency or v_existing.provider_code<>'tap' then raise exception 'payment_idempotency_conflict' using errcode='23505'; end if;
  return jsonb_build_object('id',v_existing.id,'status',v_existing.status,'provider_reference',v_existing.provider_reference);
 end if;
 insert into public.payment_intents(user_id,order_id,provider_code,amount,currency,status,idempotency_key) values(p_user_id,p_order_id,'tap',p_amount,p_currency,'processing',p_idempotency_key) returning id into v_id;
 return jsonb_build_object('id',v_id,'status','processing');
end;$function$;
revoke all on function app_private.create_tap_payment_intent(uuid,uuid,numeric,text,text) from public,anon,authenticated;
grant execute on function app_private.create_tap_payment_intent(uuid,uuid,numeric,text,text) to service_role;
create or replace function public.create_tap_payment_intent(p_user_id uuid,p_order_id uuid,p_amount numeric,p_currency text,p_idempotency_key text)
returns jsonb language sql security invoker set search_path='' as $function$
 select app_private.create_tap_payment_intent(p_user_id,p_order_id,p_amount,p_currency,p_idempotency_key);
$function$;
revoke all on function public.create_tap_payment_intent(uuid,uuid,numeric,text,text) from public,anon,authenticated;
grant execute on function public.create_tap_payment_intent(uuid,uuid,numeric,text,text) to service_role;

create or replace function app_private.pay_order_from_wallet(
  p_user_id uuid,p_order_id uuid,p_reservation_id uuid,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_order public.orders%rowtype; v_res public.inventory_reservations%rowtype; v_existing public.payment_intents%rowtype; v_account_code text; v_balance numeric(30,6); v_ledger_tx uuid; v_payment_intent uuid;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
 if p_user_id is null or p_order_id is null or p_reservation_id is null or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,100}$' then raise exception 'invalid_wallet_order_payment' using errcode='22023'; end if;
 select * into v_order from public.orders where id=p_order_id and user_id=p_user_id for update;
 if not found then raise exception 'order_not_found' using errcode='P0002'; end if;
 if v_order.idempotency_key is distinct from p_idempotency_key then raise exception 'order_idempotency_mismatch' using errcode='22023'; end if;
 select * into v_existing from public.payment_intents where idempotency_key='wallet:'||v_order.id::text for update;
 if found and v_existing.status='succeeded' then return jsonb_build_object('ok',true,'status','succeeded','payment_intent_id',v_existing.id,'order_id',v_order.id,'reused',true); end if;
 if v_order.status not in ('pending','awaiting_payment') then raise exception 'order_not_payable' using errcode='55000'; end if;
 if exists(select 1 from public.payment_intents where order_id=v_order.id and provider_code='tap' and status in ('requires_action','processing','succeeded')) then raise exception 'tap_payment_in_progress' using errcode='55000'; end if;
 select * into v_res from public.inventory_reservations where id=p_reservation_id and order_id=v_order.id and user_id=p_user_id for update;
 if not found or v_res.status<>'active' or v_res.expires_at<=pg_catalog.now() then raise exception 'active_inventory_reservation_required' using errcode='55000'; end if;
 perform public.ensure_wallet_currency(p_user_id,v_order.currency);
 v_account_code:='WALLET:'||p_user_id::text||':'||v_order.currency::text||':purchased';
 perform 1 from public.ledger_accounts where account_code=v_account_code and owner_user_id=p_user_id and currency=v_order.currency for update;
 if not found then raise exception 'wallet_account_not_found' using errcode='P0002'; end if;
 select coalesce(-sum(le.amount) filter(where lt.status='posted'),0) into v_balance from public.ledger_accounts la left join public.ledger_entries le on le.ledger_account_id=la.id left join public.ledger_transactions lt on lt.id=le.transaction_id where la.account_code=v_account_code and la.currency=v_order.currency;
 if v_balance<v_order.total then raise exception 'insufficient_wallet_balance' using errcode='23514'; end if;
 v_ledger_tx:=public.post_wallet_ledger_transaction('ORDER-WALLET-'||v_order.id::text,'purchase',v_order.currency::text,'wallet-order:'||v_order.id::text,
 pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_code',v_account_code,'amount',v_order.total),pg_catalog.jsonb_build_object('account_code','SYS:CASH_CLEARING:'||v_order.currency::text,'amount',-v_order.total)),
 pg_catalog.jsonb_build_object('source','nuqta_wallet_checkout','order_id',v_order.id,'user_id',p_user_id));
 insert into public.payment_intents(user_id,order_id,provider_code,provider_reference,amount,currency,status,idempotency_key) values(p_user_id,v_order.id,'wallet',v_ledger_tx::text,v_order.total,v_order.currency,'succeeded','wallet:'||v_order.id::text) returning id into v_payment_intent;
 insert into public.payment_events(payment_intent_id,provider_code,provider_event_id,signature_verified,event_type,payload) values(v_payment_intent,'wallet','wallet:'||v_ledger_tx::text,true,'WALLET_DEBIT',pg_catalog.jsonb_build_object('ledger_transaction_id',v_ledger_tx,'order_id',v_order.id,'amount',v_order.total,'currency',v_order.currency));
 perform app_private.confirm_order_inventory(v_res.id,v_payment_intent);
 return jsonb_build_object('ok',true,'status','succeeded','payment_intent_id',v_payment_intent,'order_id',v_order.id,'ledger_transaction_id',v_ledger_tx);
end;$function$;
