create or replace function app_private.get_my_payment_status(p_payment_intent_id uuid)
returns table(id uuid,status text,order_id uuid)
language sql security definer stable set search_path=''
as $function$
 select pi.id,pi.status,pi.order_id from public.payment_intents pi
 where pi.id=p_payment_intent_id and pi.user_id=(select auth.uid()) and (select auth.uid()) is not null limit 1;
$function$;
revoke all on function app_private.get_my_payment_status(uuid) from public,anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.get_my_payment_status(uuid) to authenticated;
create or replace function public.get_my_payment_status(p_payment_intent_id uuid)
returns table(id uuid,status text,order_id uuid)
language sql security invoker stable set search_path=''
as $function$
 select * from app_private.get_my_payment_status(p_payment_intent_id);
$function$;
revoke all on function public.get_my_payment_status(uuid) from public,anon;
grant execute on function public.get_my_payment_status(uuid) to authenticated;
