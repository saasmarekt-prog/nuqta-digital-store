-- Wallet top-up redemption rate limit (8 attempts per user per 15-minute window)
create table if not exists app_private.wallet_topup_card_attempt_limits (
  user_id uuid not null,
  window_start timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, window_start)
);
revoke all on app_private.wallet_topup_card_attempt_limits from public, anon, authenticated;
grant select, insert, update, delete on app_private.wallet_topup_card_attempt_limits to service_role;

create or replace function public.consume_wallet_card_attempt_limit(
  p_user_id uuid,
  p_max_attempts integer default 8,
  p_window_seconds integer default 900
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_window_start timestamptz;
  v_attempts integer;
begin
  if p_user_id is null or p_max_attempts < 1 or p_max_attempts > 30
     or p_window_seconds < 60 or p_window_seconds > 3600 then
    raise exception 'invalid_rate_limit_arguments' using errcode = '22023';
  end if;
  v_window_start := pg_catalog.to_timestamp(
    pg_catalog.floor(extract(epoch from pg_catalog.now()) / p_window_seconds) * p_window_seconds
  );
  insert into app_private.wallet_topup_card_attempt_limits(user_id,window_start,attempts,updated_at)
  values (p_user_id,v_window_start,1,pg_catalog.now())
  on conflict (user_id,window_start)
  do update set attempts = app_private.wallet_topup_card_attempt_limits.attempts + 1,
                updated_at = pg_catalog.now()
  returning attempts into v_attempts;
  return pg_catalog.jsonb_build_object(
    'allowed', v_attempts <= p_max_attempts,
    'attempts', v_attempts,
    'limit', p_max_attempts,
    'window_seconds', p_window_seconds,
    'reset_at', v_window_start + pg_catalog.make_interval(secs => p_window_seconds)
  );
end;
$function$;
revoke all on function public.consume_wallet_card_attempt_limit(uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.consume_wallet_card_attempt_limit(uuid,integer,integer) to service_role;
