create or replace function public.get_my_payment_status(p_payment_intent_id uuid)
returns table(id uuid,status text,order_id uuid)
language sql security definer stable set search_path='' as $function$
 select pi.id,pi.status,pi.order_id from public.payment_intents pi
 where pi.id=p_payment_intent_id and pi.user_id=(select auth.uid()) and (select auth.uid()) is not null limit 1;
$function$;
revoke all on function public.get_my_payment_status(uuid) from public,anon;
grant execute on function public.get_my_payment_status(uuid) to authenticated;
