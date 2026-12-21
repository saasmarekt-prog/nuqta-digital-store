create or replace function app_private.process_tap_charge_event(
 p_charge_id text,p_status text,p_amount numeric,p_currency text,p_event_id text,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_pi public.payment_intents%rowtype; v_res public.inventory_reservations%rowtype;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
 if p_charge_id is null or p_charge_id !~ '^chg_[A-Za-z0-9]+' or p_event_id is null or length(p_event_id)<4 or length(p_event_id)>200 or p_status is null or p_status !~ '^[A-Z_]{3,32}$' or p_amount is null or p_amount<=0 or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_tap_event' using errcode='22023'; end if;
 select * into v_pi from public.payment_intents where provider_code='tap' and provider_reference=p_charge_id for update;
 if not found then raise exception 'payment_intent_not_found' using errcode='P0002'; end if;
 if v_pi.amount<>p_amount or v_pi.currency<>p_currency then raise exception 'tap_payment_amount_mismatch' using errcode='22023'; end if;
 insert into public.payment_events(payment_intent_id,provider_code,provider_event_id,signature_verified,event_type,payload) values(v_pi.id,'tap',p_event_id,true,p_status,p_payload) on conflict(provider_code,provider_event_id) do nothing;
 if p_status='CAPTURED' then
  update public.payment_intents set status='succeeded',updated_at=pg_catalog.now() where id=v_pi.id and status<>'succeeded';
  select * into v_res from public.inventory_reservations where order_id=v_pi.order_id and user_id=v_pi.user_id and status='active' order by created_at desc limit 1 for update;
  if not found then
   if exists(select 1 from public.inventory_reservations where order_id=v_pi.order_id and status='confirmed') then return jsonb_build_object('ok',true,'status','succeeded','already_confirmed',true); end if;
   return jsonb_build_object('ok',true,'status','succeeded','needs_manual_review',true,'reason','reservation_not_active_after_capture','order_id',v_pi.order_id);
  end if;
  perform app_private.confirm_order_inventory(v_res.id,v_pi.id);
  return jsonb_build_object('ok',true,'status','succeeded','order_id',v_pi.order_id);
 elsif p_status in ('FAILED','DECLINED','CANCELLED','TIMEDOUT','RESTRICTED','ABANDONED') then
  update public.payment_intents set status='failed',updated_at=pg_catalog.now() where id=v_pi.id and status not in ('succeeded','refunded');
  select * into v_res from public.inventory_reservations where order_id=v_pi.order_id and user_id=v_pi.user_id and status='active' order by created_at desc limit 1 for update;
  if found then perform public.release_order_inventory(v_res.id,false); end if;
  return jsonb_build_object('ok',true,'status','failed');
 else
  update public.payment_intents set status='processing',updated_at=pg_catalog.now() where id=v_pi.id and status in ('created','requires_action');
  return jsonb_build_object('ok',true,'status','processing');
 end if;
end;$function$;
revoke all on function app_private.process_tap_charge_event(text,text,numeric,text,text,jsonb) from public,anon,authenticated;
grant execute on function app_private.process_tap_charge_event(text,text,numeric,text,text,jsonb) to service_role;
