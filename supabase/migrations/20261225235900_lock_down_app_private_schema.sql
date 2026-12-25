-- Keep app_private callable only from trusted server code and tightly-scoped RLS helpers.
-- Public RPC wrappers run as their trusted owner and preserve auth.uid() from the caller JWT.
alter function public.add_to_cart(uuid,integer,text,text) security definer;
alter function public.claim_referral_code(text) security definer;
alter function public.get_my_cart(text,text) security definer;
alter function public.get_my_payment_status(uuid) security definer;
alter function public.get_my_referral_code() security definer;
alter function public.get_public_store_catalog(text,text) security definer;
alter function public.redeem_my_reward_points(integer,uuid) security definer;
alter function public.reserve_order_inventory(uuid,integer) security definer;
alter function public.current_user_is_admin() security definer;

alter function public.add_to_cart(uuid,integer,text,text) set search_path = '';
alter function public.claim_referral_code(text) set search_path = '';
alter function public.get_my_cart(text,text) set search_path = '';
alter function public.get_my_payment_status(uuid) set search_path = '';
alter function public.get_my_referral_code() set search_path = '';
alter function public.get_public_store_catalog(text,text) set search_path = '';
alter function public.redeem_my_reward_points(integer,uuid) set search_path = '';
alter function public.reserve_order_inventory(uuid,integer) set search_path = '';
alter function public.current_user_is_admin() set search_path = '';

revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on all functions in schema app_private to service_role;
grant execute on function app_private.is_admin() to authenticated;

revoke usage on schema app_private from public, anon;
grant usage on schema app_private to authenticated, service_role;

alter default privileges in schema app_private revoke execute on functions from public;
alter default privileges in schema app_private revoke execute on functions from anon, authenticated;
