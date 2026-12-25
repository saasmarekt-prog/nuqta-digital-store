create or replace function public.approve_preview_qa_gift_cards(
  p_batch_id uuid,
  p_card_ids uuid[],
  p_actor_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_batch public.gift_card_batches%rowtype;
  v_count integer;
  v_updated integer;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_batch_id is null or p_actor_user_id is null
     or p_card_ids is null
     or cardinality(p_card_ids) < 1
     or cardinality(p_card_ids) > 50
     or cardinality(p_card_ids) <> (select count(distinct x) from unnest(p_card_ids) x)
     or exists (select 1 from unnest(p_card_ids) x where x is null) then
    raise exception 'invalid_approval_request' using errcode = '22023';
  end if;

  select b.* into v_batch
  from public.gift_card_batches b
  where b.id = p_batch_id
  for update;
  if not found
     or v_batch.status <> 'approved'
     or v_batch.variant_id <> 'fd51852f-a4f1-4283-ba18-472d6b041f0f'::uuid
     or coalesce(v_batch.metadata->>'preview_only','false') <> 'true'
     or coalesce(v_batch.metadata->>'contains_real_codes','true') <> 'false'
     or coalesce(v_batch.metadata->>'purpose','') <> 'QA_ONLY' then
    raise exception 'approved_preview_qa_batch_required' using errcode = '55000';
  end if;

  select count(*) into v_count
  from public.gift_cards gc
  join app_private.gift_card_secrets s on s.gift_card_id = gc.id
  where gc.id = any(p_card_ids)
    and gc.batch_id = p_batch_id
    and gc.status = 'quarantined';
  if v_count <> cardinality(p_card_ids) then
    raise exception 'cards_not_quarantined_or_secret_missing' using errcode = '55000';
  end if;

  update public.gift_cards gc
  set status = 'available', updated_at = now()
  where gc.id = any(p_card_ids)
    and gc.batch_id = p_batch_id
    and gc.status = 'quarantined'
    and exists (select 1 from app_private.gift_card_secrets s where s.gift_card_id = gc.id);
  get diagnostics v_updated = row_count;
  if v_updated <> cardinality(p_card_ids) then
    raise exception 'inventory_approval_race' using errcode = '40001';
  end if;

  insert into public.audit_logs(actor_user_id, action, entity_type, entity_id, metadata)
  values (
    p_actor_user_id,
    'preview_qa_inventory_approved',
    'gift_card_batch',
    p_batch_id::text,
    jsonb_build_object('card_count', v_updated, 'batch_reference', v_batch.batch_reference, 'environment', 'preview')
  );
  return v_updated;
end;
$function$;

revoke all on function public.approve_preview_qa_gift_cards(uuid, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.approve_preview_qa_gift_cards(uuid, uuid[], uuid) to service_role;
