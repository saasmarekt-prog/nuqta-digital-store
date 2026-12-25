create or replace function app_private.get_my_referral_code()
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_code text;
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  select code into v_code
  from public.reward_referral_codes
  where user_id = v_user;

  if v_code is not null then
    return v_code;
  end if;

  loop
    v_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
    begin
      insert into public.reward_referral_codes(user_id, code)
      values (v_user, v_code);
      return v_code;
    exception when unique_violation then
      select code into v_code
      from public.reward_referral_codes
      where user_id = v_user;
      if v_code is not null then
        return v_code;
      end if;
    end;
  end loop;
end;
$function$;

revoke all on function app_private.get_my_referral_code() from public, anon;
grant execute on function app_private.get_my_referral_code() to authenticated;
