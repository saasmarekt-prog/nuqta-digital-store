create or replace function public.get_my_affiliate_profile()
returns table(referral_code text, status text, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_code text;
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select ap.referral_code into v_code from public.affiliate_profiles ap where ap.user_id=v_user_id;
  if v_code is null then
    loop
      v_code := upper(encode(extensions.gen_random_bytes(5),'hex'));
      begin
        insert into public.affiliate_profiles(user_id,referral_code) values(v_user_id,v_code);
        exit;
      exception when unique_violation then
        if exists(select 1 from public.affiliate_profiles ap where ap.user_id=v_user_id) then
          select ap.referral_code into v_code from public.affiliate_profiles ap where ap.user_id=v_user_id;
          exit;
        end if;
      end;
    end loop;
  end if;
  return query select ap.referral_code,ap.status,ap.created_at from public.affiliate_profiles ap where ap.user_id=v_user_id;
end;
$$;
revoke all on function public.get_my_affiliate_profile() from public, anon;
grant execute on function public.get_my_affiliate_profile() to authenticated;

create or replace function public.claim_affiliate_referral(p_code text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_affiliate_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_code is null or p_code !~ '^[A-F0-9]{10}$' then raise exception 'invalid_affiliate_code' using errcode='22023'; end if;
  select ap.user_id into v_affiliate_id from public.affiliate_profiles ap where ap.referral_code=p_code and ap.status='active';
  if v_affiliate_id is null then raise exception 'invalid_affiliate_code' using errcode='P0002'; end if;
  if v_affiliate_id=v_user_id then raise exception 'affiliate_self_referral_not_allowed' using errcode='42501'; end if;
  insert into public.affiliate_attributions(affiliate_user_id,referred_user_id) values(v_affiliate_id,v_user_id)
  on conflict(referred_user_id) do nothing;
  if not found then raise exception 'affiliate_attribution_already_exists' using errcode='23505'; end if;
  return true;
end;
$$;
revoke all on function public.claim_affiliate_referral(text) from public, anon;
grant execute on function public.claim_affiliate_referral(text) to authenticated;

create or replace function app_private.create_affiliate_commissions_for_fulfilled_order()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_attribution public.affiliate_attributions%rowtype; v_item record; v_rule public.affiliate_commission_rules%rowtype; v_amount numeric(18,6);
begin
  if new.status <> 'fulfilled' or old.status is not distinct from new.status then return new; end if;
  select * into v_attribution from public.affiliate_attributions a where a.referred_user_id=new.user_id and a.expires_at >= new.created_at for update;
  if not found then return new; end if;
  for v_item in
    select oi.id as item_id, oi.quantity, oi.line_total, oi.currency, pv.product_id, p.category_id
    from public.order_items oi join public.product_variants pv on pv.id=oi.variant_id join public.products p on p.id=pv.product_id
    where oi.order_id=new.id
  loop
    select r.* into v_rule from public.affiliate_commission_rules r
    where r.active=true and r.starts_at <= new.created_at and (r.ends_at is null or r.ends_at > new.created_at)
      and (r.currency is null or r.currency=v_item.currency)
      and (r.product_id=v_item.product_id or r.category_id=v_item.category_id or (r.product_id is null and r.category_id is null))
    order by case when r.product_id=v_item.product_id then 1 when r.category_id=v_item.category_id then 2 else 3 end, r.created_at desc limit 1;
    if not found then continue; end if;
    if v_rule.commission_type='percentage' then v_amount := round(greatest(v_item.line_total,0)*v_rule.commission_value/100,6);
    else v_amount := round(v_rule.commission_value*v_item.quantity,6); end if;
    if v_amount <= 0 then continue; end if;
    insert into public.affiliate_commissions(affiliate_user_id,referred_user_id,order_id,order_item_id,rule_id,currency,eligible_amount,commission_amount,commission_rate_snapshot,status,eligible_at,idempotency_key,metadata)
    values(v_attribution.affiliate_user_id,new.user_id,new.id,v_item.item_id,v_rule.id,v_item.currency,greatest(v_item.line_total,0),v_amount,v_rule.commission_value,'pending',now(),'affiliate-order-item:'||v_item.item_id::text,jsonb_build_object('rule_type',v_rule.commission_type,'rule_name',v_rule.name))
    on conflict(order_item_id) do nothing;
  end loop;
  return new;
end;
$$;
create trigger create_affiliate_commissions_after_fulfillment after update of status on public.orders for each row execute function app_private.create_affiliate_commissions_for_fulfilled_order();

create or replace function app_private.notify_order_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_title text; v_body text;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status='paid' then v_title:='تم تأكيد الدفع'; v_body:='تم تأكيد دفع طلبك رقم '||new.order_number||'.';
  elsif new.status='fulfilled' then v_title:='طلبك جاهز'; v_body:='اكتمل تجهيز طلبك رقم '||new.order_number||'. يمكنك مراجعة تفاصيل الطلب.';
  elsif new.status='cancelled' then v_title:='تم إلغاء الطلب'; v_body:='تم إلغاء طلبك رقم '||new.order_number||'.';
  else return new; end if;
  if not exists(select 1 from public.notification_preferences p where p.user_id=new.user_id and p.in_app_enabled=false) then
    insert into public.notifications(user_id,event_key,category,title,body,action_url,payload)
    values(new.user_id,'order:'||new.id::text||':'||new.status,'order',v_title,v_body,'/account/orders/'||new.id::text,jsonb_build_object('order_id',new.id,'status',new.status))
    on conflict(user_id,event_key) do nothing;
  end if;
  return new;
end;
$$;
create trigger notify_order_status_after_update after update of status on public.orders for each row execute function app_private.notify_order_status_change();

create or replace function app_private.notify_affiliate_commission_created()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists(select 1 from public.notification_preferences p where p.user_id=new.affiliate_user_id and p.in_app_enabled=false) then
    insert into public.notifications(user_id,event_key,category,title,body,action_url,payload)
    values(new.affiliate_user_id,'affiliate:commission:'||new.id::text,'affiliate','عمولة جديدة قيد المراجعة','تم تسجيل عمولة جديدة من عملية بيع، وستُعتمد بعد استيفاء شروط البرنامج.','/affiliates',jsonb_build_object('commission_id',new.id,'amount',new.commission_amount,'currency',new.currency))
    on conflict(user_id,event_key) do nothing;
  end if;
  return new;
end;
$$;
create trigger notify_affiliate_commission_insert after insert on public.affiliate_commissions for each row execute function app_private.notify_affiliate_commission_created();

revoke all on function app_private.create_affiliate_commissions_for_fulfilled_order() from public,anon,authenticated;
revoke all on function app_private.notify_order_status_change() from public,anon,authenticated;
revoke all on function app_private.notify_affiliate_commission_created() from public,anon,authenticated;
grant select on public.affiliate_commission_rules to authenticated;
