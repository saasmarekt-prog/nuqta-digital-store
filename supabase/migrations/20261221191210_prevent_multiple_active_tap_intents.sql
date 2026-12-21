create or replace function app_private.create_tap_payment_intent(
 p_user_id uuid,p_order_id uuid,p_amount numeric,p_currency text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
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
 if exists(select 1 from public.payment_intents where order_id=p_order_id and provider_code='tap' and status in ('requires_action','processing')) then raise exception 'tap_payment_in_progress' using errcode='55000'; end if;
 insert into public.payment_intents(user_id,order_id,provider_code,amount,currency,status,idempotency_key) values(p_user_id,p_order_id,'tap',p_amount,p_currency,'processing',p_idempotency_key) returning id into v_id;
 return jsonb_build_object('id',v_id,'status','processing');
end;$function$;
revoke all on function app_private.create_tap_payment_intent(uuid,uuid,numeric,text,text) from public,anon,authenticated;
grant execute on function app_private.create_tap_payment_intent(uuid,uuid,numeric,text,text) to service_role;
