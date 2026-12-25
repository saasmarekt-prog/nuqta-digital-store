-- Restore least-privilege SECURITY INVOKER public RPC wrappers.
-- app_private remains outside the exposed API schema; only the specific
-- user-scoped functions required by wrappers/RLS receive authenticated EXECUTE.
alter function public.add_to_cart(uuid,integer,text,text) security invoker;
alter function public.claim_referral_code(text) security invoker;
alter function public.get_my_cart(text,text) security invoker;
alter function public.get_my_payment_status(uuid) security invoker;
alter function public.get_my_referral_code() security invoker;
alter function public.get_public_store_catalog(text,text) security invoker;
alter function public.redeem_my_reward_points(integer,uuid) security invoker;
alter function public.reserve_order_inventory(uuid,integer) security invoker;
alter function public.current_user_is_admin() security invoker;

grant usage on schema app_private to anon, authenticated, service_role;

revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on all functions in schema app_private to service_role;

grant execute on function app_private.add_to_cart(uuid,integer,text,text) to authenticated;
grant execute on function app_private.claim_referral_code(text) to authenticated;
grant execute on function app_private.get_my_cart(text,text) to authenticated;
grant execute on function app_private.get_my_payment_status(uuid) to authenticated;
grant execute on function app_private.get_my_referral_code() to authenticated;
grant execute on function app_private.get_public_store_catalog(text,text) to anon, authenticated;
grant execute on function app_private.redeem_my_reward_points(integer,uuid) to authenticated;
grant execute on function app_private.reserve_order_inventory(uuid,integer,uuid) to authenticated;
grant execute on function app_private.is_admin() to authenticated;
