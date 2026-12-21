drop function if exists public.get_my_payment_status(uuid);
drop function if exists app_private.get_my_payment_status(uuid);
create function app_private.get_my_payment_status(p_payment_intent_id uuid)
returns table(id uuid,status text,order_id uuid,order_status text)
language sql security definer stable set search_path=''
as $function$
 select pi.id,pi.status,pi.order_id,o.status from public.payment_intents pi
 join public.orders o on o.id=pi.order_id
 where pi.id=p_payment_intent_id and pi.user_id=(select auth.uid()) and (select auth.uid()) is not null limit 1;
$function$;
revoke all on function app_private.get_my_payment_status(uuid) from public,anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.get_my_payment_status(uuid) to authenticated;
create function public.get_my_payment_status(p_payment_intent_id uuid)
returns table(id uuid,status text,order_id uuid,order_status text)
language sql security invoker stable set search_path=''
as $function$
 select * from app_private.get_my_payment_status(p_payment_intent_id);
$function$;
revoke all on function public.get_my_payment_status(uuid) from public,anon;
grant execute on function public.get_my_payment_status(uuid) to authenticated;
