-- Affiliate earnings are held in a dedicated, non-purchase wallet bucket.
-- Credits are posted only after an owner/admin approves a commission.
-- Refunded orders reverse unspent affiliate credits; insufficient balances are flagged for review.

alter table public.ledger_accounts drop constraint ledger_accounts_wallet_bucket_check;
alter table public.ledger_accounts add constraint ledger_accounts_wallet_bucket_check
  check (wallet_bucket = any (array['purchased','refund','promotional','reserved','affiliate']::text[]));

alter table public.ledger_transactions drop constraint ledger_transactions_transaction_type_check;
alter table public.ledger_transactions add constraint ledger_transactions_transaction_type_check
  check (transaction_type = any (array['wallet_funding','purchase','refund','redemption','adjustment','supplier_settlement','fee','affiliate_commission','affiliate_commission_reversal']::text[]));

alter table public.affiliate_commissions
  add column if not exists reversal_transaction_id uuid references public.ledger_transactions(id) on delete restrict;
alter table public.affiliate_commissions drop constraint affiliate_commissions_status_check;
alter table public.affiliate_commissions add constraint affiliate_commissions_status_check
  check (status = any (array['pending','approved','rejected','reversed','credited','reversal_pending']::text[]));

create or replace function public.ensure_wallet_currency(p_user_id uuid, p_currency text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare created_count integer := 0;
begin
  if p_user_id is null or p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_wallet_arguments' using errcode='22023';
  end if;
  insert into public.wallet_accounts(user_id,currency,status)
  values(p_user_id,p_currency,'active') on conflict(user_id,currency) do nothing;
  insert into public.ledger_accounts(owner_user_id,account_code,account_type,wallet_bucket,currency,is_system)
  select p_user_id,'WALLET:'||p_user_id::text||':'||p_currency||':'||b.bucket,
         'liability',b.bucket,p_currency,false
  from unnest(array['purchased','refund','promotional','reserved','affiliate']::text[]) as b(bucket)
  on conflict do nothing;
  get diagnostics created_count = row_count;
  return created_count;
end;
$$;
revoke all on function public.ensure_wallet_currency(uuid,text) from public,anon,authenticated;
grant execute on function public.ensure_wallet_currency(uuid,text) to service_role;

create or replace function public.post_wallet_ledger_transaction(
  p_reference text,p_transaction_type text,p_currency text,p_idempotency_key text,
  p_entries jsonb,p_metadata jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_fingerprint text; v_transaction_id uuid; v_existing_fingerprint text;
  v_entry_count integer; v_distinct_account_count integer; v_total numeric(30,6);
  v_inserted_count integer;
begin
  if p_reference is null or length(btrim(p_reference)) < 3 or length(p_reference) > 180 then
    raise exception 'Invalid transaction reference' using errcode='22023';
  end if;
  if p_transaction_type is null or p_transaction_type not in
    ('wallet_funding','purchase','refund','redemption','adjustment','supplier_settlement','fee','affiliate_commission','affiliate_commission_reversal') then
    raise exception 'Unsupported transaction type' using errcode='22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a three-letter uppercase code' using errcode='22023';
  end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) < 8 or length(p_idempotency_key) > 200 then
    raise exception 'Invalid idempotency key' using errcode='22023';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'At least two ledger entries are required' using errcode='22023';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Metadata must be a JSON object' using errcode='22023';
  end if;
  select count(*),count(distinct x.account_code),coalesce(sum(x.amount),0)
    into v_entry_count,v_distinct_account_count,v_total
  from jsonb_to_recordset(p_entries) as x(account_code text,amount numeric);
  if v_entry_count < 2 or v_entry_count <> jsonb_array_length(p_entries)
     or v_entry_count <> v_distinct_account_count then
    raise exception 'Each entry must contain one unique account_code and amount' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_entries) as x(account_code text,amount numeric)
            where x.account_code is null or btrim(x.account_code)='' or x.amount is null or x.amount=0) then
    raise exception 'Ledger entries require a non-empty account and non-zero amount' using errcode='22023';
  end if;
  if v_total <> 0 then raise exception 'Ledger entries must balance to zero' using errcode='23514'; end if;
  v_fingerprint := encode(extensions.digest(jsonb_build_object(
    'reference',p_reference,'transaction_type',p_transaction_type,'currency',p_currency,
    'entries',p_entries,'metadata',p_metadata)::text,'sha256'),'hex');
  insert into public.ledger_accounts(owner_user_id,account_code,account_type,wallet_bucket,currency,is_system)
  values
    (null,'SYS:CASH_CLEARING:'||p_currency,'asset',null,p_currency,true),
    (null,'SYS:SALES_REVENUE:'||p_currency,'revenue',null,p_currency,true),
    (null,'SYS:REFUND_EXPENSE:'||p_currency,'expense',null,p_currency,true),
    (null,'SYS:SUPPLIER_PAYABLE:'||p_currency,'liability',null,p_currency,true),
    (null,'SYS:PROMO_EXPENSE:'||p_currency,'expense',null,p_currency,true),
    (null,'SYS:AFFILIATE_COMMISSION_EXPENSE:'||p_currency,'expense',null,p_currency,true)
  on conflict do nothing;
  perform la.id from public.ledger_accounts la
  join (select distinct x.account_code from jsonb_to_recordset(p_entries) as x(account_code text,amount numeric)) requested
    on requested.account_code=la.account_code
  where la.currency=p_currency order by la.id for update of la;
  select count(*) into v_inserted_count from public.ledger_accounts la
  join (select distinct x.account_code from jsonb_to_recordset(p_entries) as x(account_code text,amount numeric)) requested
    on requested.account_code=la.account_code
  where la.currency=p_currency;
  if v_inserted_count <> v_distinct_account_count then
    raise exception 'One or more ledger accounts do not exist for the requested currency' using errcode='22023';
  end if;
  insert into public.ledger_transactions(reference,transaction_type,status,currency,idempotency_key,metadata,request_fingerprint)
  values(p_reference,p_transaction_type,'draft',p_currency,p_idempotency_key,p_metadata,v_fingerprint)
  on conflict(idempotency_key) do nothing returning id into v_transaction_id;
  if v_transaction_id is null then
    select id,request_fingerprint into v_transaction_id,v_existing_fingerprint
    from public.ledger_transactions where idempotency_key=p_idempotency_key for update;
    if v_existing_fingerprint is distinct from v_fingerprint then
      raise exception 'Idempotency key was already used with a different payload' using errcode='23505';
    end if;
    return v_transaction_id;
  end if;
  insert into public.ledger_entries(transaction_id,ledger_account_id,currency,amount)
  select v_transaction_id,la.id,p_currency,x.amount::numeric(30,6)
  from jsonb_to_recordset(p_entries) as x(account_code text,amount numeric)
  join public.ledger_accounts la on la.account_code=x.account_code and la.currency=p_currency;
  update public.ledger_transactions set status='posted',posted_at=now() where id=v_transaction_id;
  return v_transaction_id;
end;
$$;
revoke all on function public.post_wallet_ledger_transaction(text,text,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.post_wallet_ledger_transaction(text,text,text,text,jsonb,jsonb) to service_role;

create or replace function app_private.is_finance_admin()
returns boolean language sql stable security definer set search_path='pg_catalog','app_private'
as $$
  select exists(select 1 from app_private.admin_members m
    where m.user_id=(select auth.uid()) and m.is_active=true and m.role in ('owner','admin'));
$$;
revoke all on function app_private.is_finance_admin() from public,anon,authenticated;

create or replace function public.admin_upsert_affiliate_commission_rule(
  p_rule_id uuid,p_name text,p_product_id uuid,p_category_id uuid,p_commission_type text,
  p_commission_value numeric,p_currency text,p_active boolean,p_starts_at timestamptz,p_ends_at timestamptz
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_admin uuid := auth.uid();
begin
  if v_admin is null or not app_private.is_finance_admin() then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_name is null or length(btrim(p_name)) not between 2 and 120
    or p_commission_type not in ('percentage','fixed') or p_commission_value is null or p_commission_value<=0
    or (p_commission_type='percentage' and p_commission_value>100)
    or (p_currency is not null and p_currency !~ '^[A-Z]{3}$')
    or p_starts_at is null or (p_ends_at is not null and p_ends_at<=p_starts_at) then
    raise exception 'invalid_affiliate_rule' using errcode='22023';
  end if;
  if p_rule_id is null then
    insert into public.affiliate_commission_rules(name,product_id,category_id,commission_type,commission_value,currency,active,starts_at,ends_at,created_by)
    values(btrim(p_name),p_product_id,p_category_id,p_commission_type,p_commission_value,p_currency,coalesce(p_active,false),p_starts_at,p_ends_at,v_admin)
    returning id into v_id;
  else
    update public.affiliate_commission_rules set name=btrim(p_name),product_id=p_product_id,category_id=p_category_id,
      commission_type=p_commission_type,commission_value=p_commission_value,currency=p_currency,
      active=coalesce(p_active,false),starts_at=p_starts_at,ends_at=p_ends_at
    where id=p_rule_id returning id into v_id;
    if v_id is null then raise exception 'affiliate_rule_not_found' using errcode='P0002'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.admin_upsert_affiliate_commission_rule(uuid,text,uuid,uuid,text,numeric,text,boolean,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_upsert_affiliate_commission_rule(uuid,text,uuid,uuid,text,numeric,text,boolean,timestamptz,timestamptz) to authenticated;

create or replace function public.admin_review_affiliate_commission(p_commission_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_comm public.affiliate_commissions%rowtype; v_tx uuid; v_order_status text;
  v_wallet_code text; v_expense_code text;
begin
  if auth.uid() is null or not app_private.is_finance_admin() then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject','credit') then raise exception 'invalid_decision' using errcode='22023'; end if;
  select * into v_comm from public.affiliate_commissions where id=p_commission_id for update;
  if not found then raise exception 'commission_not_found' using errcode='P0002'; end if;
  select status into v_order_status from public.orders where id=v_comm.order_id for update;
  if v_order_status is distinct from 'fulfilled' then
    raise exception 'order_not_fulfilled_or_already_refunded' using errcode='23514';
  end if;
  if p_decision='reject' then
    if v_comm.status<>'pending' then raise exception 'commission_not_pending' using errcode='23514'; end if;
    update public.affiliate_commissions set status='rejected',approved_at=null,updated_at=now() where id=p_commission_id;
    return jsonb_build_object('status','rejected');
  elsif p_decision='approve' then
    if v_comm.status<>'pending' then raise exception 'commission_not_pending' using errcode='23514'; end if;
    update public.affiliate_commissions set status='approved',approved_at=now(),updated_at=now() where id=p_commission_id;
    return jsonb_build_object('status','approved');
  end if;
  if v_comm.status not in ('approved','credited') then raise exception 'commission_not_approved' using errcode='23514'; end if;
  if v_comm.status='credited' then return jsonb_build_object('status','credited','transaction_id',v_comm.wallet_transaction_id); end if;
  if v_comm.commission_amount<=0 then raise exception 'invalid_commission_amount' using errcode='22023'; end if;
  perform public.ensure_wallet_currency(v_comm.affiliate_user_id,v_comm.currency);
  v_wallet_code := 'WALLET:'||v_comm.affiliate_user_id::text||':'||v_comm.currency||':affiliate';
  v_expense_code := 'SYS:AFFILIATE_COMMISSION_EXPENSE:'||v_comm.currency;
  v_tx := public.post_wallet_ledger_transaction(
    'NUQTA-AFFILIATE-COMMISSION-'||v_comm.id::text,'affiliate_commission',v_comm.currency,
    'affiliate-commission-credit:'||v_comm.id::text,
    jsonb_build_array(
      jsonb_build_object('account_code',v_expense_code,'amount',v_comm.commission_amount),
      jsonb_build_object('account_code',v_wallet_code,'amount',-v_comm.commission_amount)
    ),
    jsonb_build_object('commission_id',v_comm.id,'affiliate_user_id',v_comm.affiliate_user_id,'order_id',v_comm.order_id)
  );
  update public.affiliate_commissions set status='credited',approved_at=coalesce(approved_at,now()),
    credited_at=now(),wallet_transaction_id=v_tx,updated_at=now() where id=v_comm.id;
  insert into public.notifications(user_id,event_key,category,title,body,action_url,payload)
  values(v_comm.affiliate_user_id,'affiliate:credited:'||v_comm.id::text,'affiliate','تمت إضافة عمولتك إلى المحفظة',
    'تم اعتماد العمولة وإضافتها إلى رصيد عمولات المسوقين في محفظة نقطة.','/wallet',
    jsonb_build_object('commission_id',v_comm.id,'amount',v_comm.commission_amount,'currency',v_comm.currency))
  on conflict(user_id,event_key) do nothing;
  return jsonb_build_object('status','credited','transaction_id',v_tx);
end;
$$;
revoke all on function public.admin_review_affiliate_commission(uuid,text) from public,anon;
grant execute on function public.admin_review_affiliate_commission(uuid,text) to authenticated;

create or replace function app_private.reverse_affiliate_commissions_for_refunded_order()
returns trigger language plpgsql security definer set search_path=''
as $$
declare c record; v_wallet_code text; v_expense_code text; v_balance numeric; v_tx uuid;
begin
  if new.status<>'refunded' or old.status is not distinct from new.status then return new; end if;
  for c in select * from public.affiliate_commissions where order_id=new.id and status in ('pending','approved','credited') for update
  loop
    if c.status in ('pending','approved') then
      update public.affiliate_commissions set status='reversed',updated_at=now() where id=c.id;
    else
      v_wallet_code := 'WALLET:'||c.affiliate_user_id::text||':'||c.currency||':affiliate';
      v_expense_code := 'SYS:AFFILIATE_COMMISSION_EXPENSE:'||c.currency;
      select coalesce(sum(-le.amount) filter(where lt.status='posted'),0) into v_balance
      from public.ledger_accounts la left join public.ledger_entries le on le.ledger_account_id=la.id
      left join public.ledger_transactions lt on lt.id=le.transaction_id
      where la.account_code=v_wallet_code and la.currency=c.currency;
      if v_balance >= c.commission_amount then
        v_tx := public.post_wallet_ledger_transaction(
          'NUQTA-AFFILIATE-REVERSAL-'||c.id::text,'affiliate_commission_reversal',c.currency,
          'affiliate-commission-reversal:'||c.id::text,
          jsonb_build_array(
            jsonb_build_object('account_code',v_wallet_code,'amount',c.commission_amount),
            jsonb_build_object('account_code',v_expense_code,'amount',-c.commission_amount)
          ),jsonb_build_object('commission_id',c.id,'order_id',new.id,'reason','order_refunded')
        );
        update public.affiliate_commissions set status='reversed',reversal_transaction_id=v_tx,updated_at=now() where id=c.id;
      else
        update public.affiliate_commissions set status='reversal_pending',updated_at=now() where id=c.id;
      end if;
    end if;
    insert into public.notifications(user_id,event_key,category,title,body,action_url,payload)
    values(c.affiliate_user_id,'affiliate:reversal:'||c.id::text,'affiliate','تحديث عمولة مرتبطة بطلب مسترد',
      'تمت مراجعة العمولة بسبب استرداد الطلب المرتبط بها.','/affiliates',
      jsonb_build_object('commission_id',c.id,'order_id',new.id))
    on conflict(user_id,event_key) do nothing;
  end loop;
  return new;
end;
$$;
drop trigger if exists reverse_affiliate_commissions_after_refund on public.orders;
create trigger reverse_affiliate_commissions_after_refund after update of status on public.orders
for each row execute function app_private.reverse_affiliate_commissions_for_refunded_order();
revoke all on function app_private.reverse_affiliate_commissions_for_refunded_order() from public,anon,authenticated;
grant select on public.affiliate_commission_rules to authenticated;
