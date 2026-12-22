-- Atomic server-side ingestion for encrypted gift-card inventory.
-- Plaintext card codes are accepted only by the trusted Next.js route and never reach PostgreSQL.

create or replace function app_private.ingest_gift_card_inventory(
  p_batch_id uuid,
  p_cards jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_batch public.gift_card_batches%rowtype;
  v_card jsonb;
  v_card_id uuid;
  v_count integer := 0;
  v_hmac text;
  v_last4 text;
  v_ciphertext text;
  v_nonce text;
  v_key_version text;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  if p_batch_id is null or p_cards is null or jsonb_typeof(p_cards) <> 'array'
     or jsonb_array_length(p_cards) < 1 or jsonb_array_length(p_cards) > 100 then
    raise exception 'invalid_gift_card_ingest_request' using errcode = '22023';
  end if;

  select b.* into v_batch
  from public.gift_card_batches b
  where b.id = p_batch_id
  for update;

  if not found then
    raise exception 'gift_card_batch_not_found' using errcode = 'P0002';
  end if;
  if v_batch.status not in ('approved','active') then
    raise exception 'gift_card_batch_not_approved' using errcode = '55000';
  end if;

  for v_card in select value from jsonb_array_elements(p_cards)
  loop
    v_hmac := v_card->>'codeHmac';
    v_last4 := v_card->>'codeLast4';
    v_ciphertext := v_card->>'ciphertextHex';
    v_nonce := v_card->>'nonceHex';
    v_key_version := v_card->>'keyVersion';

    if v_hmac is null or v_hmac !~ '^[0-9a-f]{64}$'
       or v_last4 is null or length(v_last4) < 1 or length(v_last4) > 16
       or v_ciphertext is null or v_ciphertext !~ '^([0-9a-f]{2})+$'
       or v_nonce is null or v_nonce !~ '^[0-9a-f]{24}$'
       or v_key_version is null or v_key_version !~ '^v[1-9][0-9]*$' then
      raise exception 'invalid_encrypted_gift_card_payload' using errcode = '22023';
    end if;

    insert into public.gift_cards(batch_id, variant_id, code_hmac, code_last4, status)
    values (v_batch.id, v_batch.variant_id, v_hmac, v_last4, 'quarantined')
    returning id into v_card_id;

    insert into app_private.gift_card_secrets(gift_card_id, ciphertext, nonce, key_version)
    values (v_card_id, decode(v_ciphertext, 'hex'), decode(v_nonce, 'hex'), v_key_version);

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function app_private.ingest_gift_card_inventory(uuid,jsonb) from public, anon, authenticated;
grant execute on function app_private.ingest_gift_card_inventory(uuid,jsonb) to service_role;

create or replace function public.ingest_gift_card_inventory(p_batch_id uuid, p_cards jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $function$
  select app_private.ingest_gift_card_inventory(p_batch_id, p_cards);
$function$;

revoke all on function public.ingest_gift_card_inventory(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.ingest_gift_card_inventory(uuid,jsonb) to service_role;
