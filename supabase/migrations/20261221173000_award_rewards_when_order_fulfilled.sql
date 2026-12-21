create or replace function app_private.award_order_rewards_on_fulfillment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'fulfilled' and old.status is distinct from new.status then
    perform app_private.award_order_rewards(new.id);
  end if;
  return new;
end;
$$;

revoke all on function app_private.award_order_rewards_on_fulfillment() from public, anon, authenticated;

drop trigger if exists award_rewards_after_order_fulfilled on public.orders;
create trigger award_rewards_after_order_fulfilled
after update of status on public.orders
for each row
when (new.status = 'fulfilled' and old.status is distinct from new.status)
execute function app_private.award_order_rewards_on_fulfillment();
