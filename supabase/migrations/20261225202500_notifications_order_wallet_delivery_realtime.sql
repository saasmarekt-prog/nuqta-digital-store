-- In-app notifications for order lifecycle, wallet top-ups and digital delivery.
-- User data remains private under notifications RLS; only the recipient can read it.
-- Realtime publishes rows only to authenticated clients whose RLS permits SELECT.

create or replace function app_private.create_user_notification(
  p_user_id uuid,p_event_key text,p_category text,p_title text,p_body text,
  p_action_url text default null,p_payload jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path=''
as $$
begin
  if p_user_id is null or p_event_key is null or length(p_event_key)>200
    or p_category not in ('order','wallet','affiliate','security','system','marketing')
    or p_title is null or length(p_title) not between 1 and 160
    or p_body is null or length(p_body) not between 1 and 1000
    or (p_action_url is not null and p_action_url not like '/%')
    or p_payload is null or jsonb_typeof(p_payload)<>'object' then
    raise exception 'invalid_notification_payload' using errcode='22023';
  end if;
  if exists(select 1 from public.notification_preferences p where p.user_id=p_user_id and p.in_app_enabled=false) then
    return;
  end if;
  insert into public.notifications(user_id,event_key,category,title,body,action_url,payload)
  values(p_user_id,p_event_key,p_category,p_title,p_body,p_action_url,p_payload)
  on conflict(user_id,event_key) do nothing;
end;
$$;
revoke all on function app_private.create_user_notification(uuid,text,text,text,text,text,jsonb) from public,anon,authenticated;

create or replace function app_private.notify_order_status_change()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_title text; v_body text; v_event text;
begin
  if tg_op='INSERT' then
    if new.status not in ('pending','awaiting_payment') then return new; end if;
    v_event := 'order:'||new.id::text||':created';
    v_title := 'استلمنا طلبك في نقطة';
    v_body := 'تم إنشاء طلبك رقم '||new.order_number||' بنجاح. سنوافيك بالتحديثات هنا.';
  else
    if new.status is not distinct from old.status then return new; end if;
    v_event := 'order:'||new.id::text||':'||new.status;
    if new.status='awaiting_payment' then
      v_title := 'طلبك بانتظار الدفع'; v_body := 'طلبك رقم '||new.order_number||' بانتظار إتمام الدفع.';
    elsif new.status='paid' then
      v_title := 'تم تأكيد الدفع'; v_body := 'تم تأكيد دفع طلبك رقم '||new.order_number||'.';
    elsif new.status='processing' then
      v_title := 'بدأ تجهيز طلبك'; v_body := 'بدأ فريق نقطة تجهيز طلبك رقم '||new.order_number||'.';
    elsif new.status='fulfilled' then
      v_title := 'طلبك جاهز'; v_body := 'اكتمل تجهيز طلبك رقم '||new.order_number||'. يمكنك مراجعة تفاصيل الطلب.';
    elsif new.status='cancelled' then
      v_title := 'تم إلغاء الطلب'; v_body := 'تم إلغاء طلبك رقم '||new.order_number||'.';
    elsif new.status='refunded' then
      v_title := 'تم استرداد الطلب'; v_body := 'تم تسجيل استرداد طلبك رقم '||new.order_number||'. راجع المحفظة أو وسيلة الدفع لمعرفة تفاصيل العملية.';
    elsif new.status='failed' then
      v_title := 'تعذر إكمال الطلب'; v_body := 'لم نتمكن من إكمال طلبك رقم '||new.order_number||'. يرجى مراجعة تفاصيل الطلب أو التواصل مع الدعم.';
    else return new;
    end if;
  end if;
  perform app_private.create_user_notification(
    new.user_id,v_event,'order',v_title,v_body,
    '/account/orders/'||new.id::text,
    jsonb_build_object('order_id',new.id,'order_number',new.order_number,'status',new.status)
  );
  return new;
end;
$$;
drop trigger if exists notify_order_status_after_update on public.orders;
create trigger notify_order_status_after_update after insert or update of status on public.orders
for each row execute function app_private.notify_order_status_change();

create or replace function app_private.notify_wallet_topup_redemption()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_title text; v_body text;
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
  if new.status='succeeded' then
    v_title := 'تم شحن محفظتك بنجاح';
    v_body := 'تمت إضافة '||to_char(new.amount,'FM999999990.00')||' '||new.currency||' إلى محفظة نقطة.';
  elsif new.status='failed' then
    v_title := 'تعذر شحن المحفظة';
    v_body := 'لم تكتمل عملية شحن المحفظة. إذا تم خصم المبلغ، يرجى التواصل مع الدعم.';
  elsif new.status='reversed' then
    v_title := 'تم عكس عملية شحن';
    v_body := 'تم عكس عملية شحن المحفظة بقيمة '||to_char(new.amount,'FM999999990.00')||' '||new.currency||'.';
  else return new;
  end if;
  perform app_private.create_user_notification(
    new.user_id,'wallet:topup-redemption:'||new.id::text||':'||new.status,
    'wallet',v_title,v_body,'/wallet',
    jsonb_build_object('redemption_id',new.id,'amount',new.amount,'currency',new.currency,'status',new.status)
  );
  return new;
end;
$$;
drop trigger if exists notify_wallet_topup_redemption_change on public.wallet_topup_card_redemptions;
create trigger notify_wallet_topup_redemption_change after insert or update of status on public.wallet_topup_card_redemptions
for each row execute function app_private.notify_wallet_topup_redemption();

create or replace function app_private.notify_digital_delivery_success()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.outcome<>'delivered' then return new; end if;
  perform app_private.create_user_notification(
    new.user_id,'delivery:'||new.delivery_id::text||':delivered',
    'order','تم تسليم منتجك الرقمي بنجاح',
    'أصبح منتجك الرقمي جاهزاً. افتح تفاصيل الطلب للوصول إلى المنتج بأمان.',
    '/account/orders/'||new.order_id::text,
    jsonb_build_object('delivery_id',new.delivery_id,'order_id',new.order_id,'attempt_id',new.id)
  );
  return new;
end;
$$;
drop trigger if exists notify_digital_delivery_success on public.gift_card_delivery_attempts;
create trigger notify_digital_delivery_success after insert on public.gift_card_delivery_attempts
for each row execute function app_private.notify_digital_delivery_success();

revoke all on function app_private.notify_order_status_change() from public,anon,authenticated;
revoke all on function app_private.notify_wallet_topup_redemption() from public,anon,authenticated;
revoke all on function app_private.notify_digital_delivery_success() from public,anon,authenticated;

do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
