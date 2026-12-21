create or replace function public.process_tap_charge_event(p_charge_id text,p_status text,p_amount numeric,p_currency text,p_event_id text,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $function$
 select app_private.process_tap_charge_event(p_charge_id,p_status,p_amount,p_currency,p_event_id,p_payload);
$function$;
revoke all on function public.process_tap_charge_event(text,text,numeric,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.process_tap_charge_event(text,text,numeric,text,text,jsonb) to service_role;
