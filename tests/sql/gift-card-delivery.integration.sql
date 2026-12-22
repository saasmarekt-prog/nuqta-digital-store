-- Behavioral regression tests for the gift-card delivery SQL migrations.
set request.jwt.claims = '{"role":"service_role","sub":"30000000-0000-4000-8000-000000000001"}';

insert into public.gift_card_batches(id, variant_id, status) values
('90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','approved'),
('90000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002','active'),
('90000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000003','active');

-- Inventory ingest is atomic and quarantines newly imported stock.
do $$
declare v_count integer;
begin
  v_count := public.ingest_gift_card_inventory(
    '90000000-0000-4000-8000-000000000001',
    '[{"codeHmac":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","codeLast4":"1234","ciphertextHex":"aabbccdd","nonceHex":"00112233445566778899aabb","keyVersion":"v1"}]'::jsonb
  );
  if v_count <> 1 then raise exception 'expected one imported card'; end if;
  if not exists (
    select 1 from public.gift_cards gc
    join app_private.gift_card_secrets s on s.gift_card_id=gc.id
    where gc.code_hmac='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
      and gc.status='quarantined' and octet_length(s.ciphertext)=4 and octet_length(s.nonce)=12
  ) then raise exception 'ingested card must be quarantined with encrypted secret'; end if;
end $$;

-- A duplicate HMAC must fail without leaving a partial insert.
do $$
declare v_before integer; v_after integer;
begin
  select count(*) into v_before from public.gift_cards;
  begin
    perform public.ingest_gift_card_inventory(
      '90000000-0000-4000-8000-000000000001',
      '[{"codeHmac":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","codeLast4":"1111","ciphertextHex":"aabb","nonceHex":"00112233445566778899aabb","keyVersion":"v1"},{"codeHmac":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","codeLast4":"1234","ciphertextHex":"ccdd","nonceHex":"00112233445566778899aabb","keyVersion":"v1"}]'::jsonb
    );
    raise exception 'duplicate HMAC should have failed';
  exception when unique_violation then null;
  end;
  select count(*) into v_after from public.gift_cards;
  if v_after <> v_before then raise exception 'failed ingest left partial inventory rows'; end if;
  if exists (select 1 from public.gift_cards where code_hmac='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') then
    raise exception 'failed ingest left first card behind';
  end if;
end $$;

-- Seed a paid order with one confirmed, consumed, encrypted card.
insert into public.orders(id,user_id,status) values
('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','paid'),
('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','paid'),
('20000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003','paid'),
('20000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000004','pending');

insert into public.order_items(id,order_id,variant_id,quantity) values
('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',1),
('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002',1),
('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000003',2);

insert into public.gift_cards(id,batch_id,variant_id,code_hmac,code_last4,status) values
('50000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc','1111','sold'),
('50000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002','dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd','2222','sold'),
('50000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000003','eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee','3333','sold');
insert into app_private.gift_card_secrets(gift_card_id,ciphertext,nonce,key_version) values
('50000000-0000-4000-8000-000000000001',decode('aabbccdd','hex'),decode('00112233445566778899aabb','hex'),'v1'),
('50000000-0000-4000-8000-000000000002',decode('aabbccdd','hex'),decode('00112233445566778899aabb','hex'),'v1'),
('50000000-0000-4000-8000-000000000003',decode('aabbccdd','hex'),decode('00112233445566778899aabb','hex'),'v1');

insert into public.inventory_reservations(id,order_id,user_id,status) values
('60000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','confirmed'),
('60000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','confirmed'),
('60000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003','confirmed');
insert into public.inventory_reservation_items(id,reservation_id,order_item_id,gift_card_id,status) values
('70000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','consumed'),
('70000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002','consumed'),
('70000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000003','consumed');

-- First delivery, successful completion, then safe replay.
do $$
declare v_row record; v_count integer;
begin
  select * into v_row from public.prepare_order_gift_card_deliveries(
    '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'
  );
  if v_row.attempt_number <> 1 or v_row.already_delivered then raise exception 'first delivery should be attempt 1'; end if;
  if not public.complete_order_gift_card_delivery(v_row.delivery_id,1) then raise exception 'completion returned false'; end if;
  if not exists (select 1 from public.gift_card_deliveries where id=v_row.delivery_id and status='delivered') then
    raise exception 'delivery not marked delivered';
  end if;
  -- An immediate repeat reveal is blocked without incrementing counters or audit rows.
  begin
    perform * from public.prepare_order_gift_card_deliveries(
      '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'
    );
    raise exception 'immediate replay unexpectedly accepted';
  exception when sqlstate '55P03' then
    if sqlerrm <> 'delivery_replay_rate_limited' then raise; end if;
  end;
  if (select attempt_count from public.gift_card_deliveries where id=v_row.delivery_id) <> 1 then
    raise exception 'rate-limited replay changed attempt count';
  end if;
  if exists (select 1 from public.gift_card_delivery_attempts where delivery_id=v_row.delivery_id and outcome='replayed') then
    raise exception 'rate-limited replay wrote an audit row';
  end if;

  -- Simulate the cooldown elapsing, then allow exactly one audited replay.
  update public.gift_card_deliveries
  set last_attempt_at = now() - interval '11 seconds'
  where id = v_row.delivery_id;
  select * into v_row from public.prepare_order_gift_card_deliveries(
    '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'
  );
  if v_row.attempt_number <> 2 or not v_row.already_delivered then raise exception 'replay must return delivered card'; end if;
  select count(*) into v_count from public.gift_card_delivery_attempts where delivery_id=v_row.delivery_id and outcome='replayed';
  if v_count <> 1 then raise exception 'replay audit row missing'; end if;

  -- The next immediate replay is blocked again.
  begin
    perform * from public.prepare_order_gift_card_deliveries(
      '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'
    );
    raise exception 'second immediate replay unexpectedly accepted';
  exception when sqlstate '55P03' then
    if sqlerrm <> 'delivery_replay_rate_limited' then raise; end if;
  end;
end $$;

-- Failed delivery can be retried; stale attempts cannot complete.
do $$
declare v_row record; v_failed boolean; v_completed boolean;
begin
  select * into v_row from public.prepare_order_gift_card_deliveries(
    '20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002'
  );
  begin
    perform public.fail_order_gift_card_delivery(v_row.delivery_id,v_row.attempt_number,null);
    raise exception 'null failure reason unexpectedly accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.fail_order_gift_card_delivery(v_row.delivery_id,v_row.attempt_number,'arbitrary_error');
    raise exception 'unapproved failure reason unexpectedly accepted';
  exception when sqlstate '22023' then null;
  end;
  v_failed := public.fail_order_gift_card_delivery(v_row.delivery_id,v_row.attempt_number,'completion_failed');
  if not v_failed then raise exception 'failure transition returned false'; end if;
  if not exists (
    select 1 from public.gift_card_deliveries
    where id=v_row.delivery_id and status='failed' and last_error_code='completion_failed'
  ) then raise exception 'delivery failure reason was not preserved'; end if;
  if not exists (
    select 1 from public.gift_card_delivery_attempts
    where delivery_id=v_row.delivery_id and attempt_number=1
      and outcome='failed' and error_code='completion_failed'
  ) then raise exception 'attempt audit failure reason was not preserved'; end if;
  select * into v_row from public.prepare_order_gift_card_deliveries(
    '20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002'
  );
  if v_row.attempt_number <> 2 or v_row.already_delivered then raise exception 'retry did not advance attempt'; end if;
  begin
    perform public.complete_order_gift_card_delivery(v_row.delivery_id,1);
    raise exception 'stale attempt unexpectedly completed';
  exception when sqlstate '40001' then null;
  end;
  v_completed := public.complete_order_gift_card_delivery(v_row.delivery_id,2);
  if not v_completed then raise exception 'retry completion returned false'; end if;
end $$;

-- Reject unpaid orders, wrong owners, and under-reserved paid orders.
do $$
begin
  begin
    perform * from public.prepare_order_gift_card_deliveries(
      '20000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000004'
    );
    raise exception 'unpaid order unexpectedly accepted';
  exception when sqlstate '55000' then null;
  end;
  begin
    perform * from public.prepare_order_gift_card_deliveries(
      '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000099'
    );
    raise exception 'wrong owner unexpectedly accepted';
  exception when no_data_found then null;
  end;
  begin
    perform * from public.prepare_order_gift_card_deliveries(
      '20000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003'
    );
    raise exception 'under-reserved order unexpectedly accepted';
  exception when sqlstate '40001' then null;
  end;
end $$;

-- Public API permissions must not expose delivery rows or privileged RPCs.
do $$
begin
  if has_table_privilege('anon','public.gift_card_deliveries','select')
     or has_table_privilege('authenticated','public.gift_card_deliveries','select') then
    raise exception 'delivery table exposed to customer roles';
  end if;
  if has_table_privilege('anon','public.gift_card_delivery_attempts','select')
     or has_table_privilege('authenticated','public.gift_card_delivery_attempts','select') then
    raise exception 'attempt table exposed to customer roles';
  end if;
  if has_table_privilege('service_role','public.gift_card_deliveries','update') is false then
    raise exception 'service role missing delivery update permission';
  end if;
  if has_table_privilege('service_role','public.gift_card_delivery_attempts','update')
     or has_table_privilege('service_role','public.gift_card_delivery_attempts','delete') then
    raise exception 'attempt ledger is not append-only';
  end if;
  if has_function_privilege('authenticated','public.prepare_order_gift_card_deliveries(uuid,uuid)','execute')
     or has_function_privilege('anon','public.prepare_order_gift_card_deliveries(uuid,uuid)','execute') then
    raise exception 'privileged delivery RPC exposed to customer roles';
  end if;
end $$;

-- Non-service JWT claims must be rejected by inventory ingestion.
set request.jwt.claims = '{"role":"authenticated","sub":"30000000-0000-4000-8000-000000000001"}';
do $$
begin
  begin
    perform public.ingest_gift_card_inventory(
      '90000000-0000-4000-8000-000000000001',
      '[{"codeHmac":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","codeLast4":"9999","ciphertextHex":"aabb","nonceHex":"00112233445566778899aabb","keyVersion":"v1"}]'::jsonb
    );
    raise exception 'authenticated role unexpectedly ingested inventory';
  exception when insufficient_privilege then null;
  end;
end $$;

select 'gift-card SQL integration tests passed' as result;
