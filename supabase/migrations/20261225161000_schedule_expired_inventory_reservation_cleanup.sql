create or replace function app_private.expire_inventory_reservations(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row record;
  v_count integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid_batch_limit' using errcode = '22023';
  end if;

  for v_row in
    select r.id
    from public.inventory_reservations r
    where r.status = 'active'
      and r.expires_at <= now()
    order by r.expires_at, r.id
    limit p_limit
    for update skip locked
  loop
    if app_private.release_order_inventory(v_row.id, true) then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$function$;

create or replace function public.expire_inventory_reservations(p_limit integer default 100)
returns integer
language sql
set search_path = ''
as $function$
  select app_private.expire_inventory_reservations(p_limit);
$function$;

revoke all on function app_private.expire_inventory_reservations(integer) from public, anon, authenticated;
revoke all on function public.expire_inventory_reservations(integer) from public, anon, authenticated;
grant execute on function app_private.expire_inventory_reservations(integer) to service_role;
grant execute on function public.expire_inventory_reservations(integer) to service_role;
