-- Preserve the test-mode marker when a successful wallet-card redemption is replayed.
-- The existing idempotency behavior already prevents a second ledger credit; this
-- makes the replay response semantically identical to the original success response.

create or replace function app_private.redeem_wallet_topup_card(
  p_user_id uuid,
  p_code_hmac text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_card public.wallet_topup_cards%rowtype;
  v_existing public.wallet_topup_card_redemptions%rowtype;
  v_redemption_id uuid;
  v_transaction_id uuid;
  v_user_account_code text;
  v_system_account_code text;
  v_reference text;
  v_is_test boolean := false;
begin
  if p_user_id is null or p_code_hmac is null or p_code_hmac !~ '^[0-9a-f]{64}$'
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 8
     or length(p_idempotency_key) > 200 then
    raise exception 'invalid_redemption_request' using errcode = '22023';
  end if;

  select * into v_existing
  from public.wallet_topup_card_redemptions
  where user_id = p_user_id and idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.status = 'succeeded' then
      select coalesce((c.metadata->>'test_mode')::boolean, false)
        into v_is_test
      from public.wallet_topup_cards c
      where c.id = v_existing.card_id;

      return jsonb_build_object(
        'ok', true,
        'status', 'succeeded',
        'amount', v_existing.amount,
        'currency', v_existing.currency,
        'transaction_id', v_existing.ledger_transaction_id,
        'test_mode', v_is_test
      );
    end if;
    raise exception 'redemption_request_already_processed' using errcode = '23505';
  end if;

  select * into v_card
  from public.wallet_topup_cards
  where code_hmac = p_code_hmac
  for update;

  if not found then
    raise exception 'invalid_card_code' using errcode = 'P0002';
  end if;
  if v_card.status <> 'sold' then
    raise exception 'card_not_eligible' using errcode = '55000';
  end if;
  if v_card.expires_at is not null and v_card.expires_at <= pg_catalog.now() then
    raise exception 'card_expired' using errcode = '22023';
  end if;

  v_is_test := coalesce((v_card.metadata->>'test_mode')::boolean, false);
  if v_is_test then
    if v_card.metadata->>'test_user_id' is distinct from p_user_id::text then
      raise exception 'test_card_wrong_account' using errcode = '42501';
    end if;
    v_user_account_code := 'WALLET:' || p_user_id::text || ':' || v_card.currency || ':promotional';
    v_system_account_code := 'SYS:PROMO_EXPENSE:' || v_card.currency;
  else
    v_user_account_code := 'WALLET:' || p_user_id::text || ':' || v_card.currency || ':purchased';
    v_system_account_code := 'SYS:CASH_CLEARING:' || v_card.currency;
  end if;

  perform public.ensure_wallet_currency(p_user_id, v_card.currency);
  v_reference := case when v_is_test then 'WALLET-TEST-CARD-' else 'WALLET-CARD-' end || v_card.id::text;

  insert into public.wallet_topup_card_redemptions(
    card_id, user_id, idempotency_key, status, amount, currency
  ) values (
    v_card.id, p_user_id, p_idempotency_key, 'pending', v_card.amount, v_card.currency
  ) returning id into v_redemption_id;

  v_transaction_id := public.post_wallet_ledger_transaction(
    v_reference,
    'wallet_funding',
    v_card.currency,
    case when v_is_test then 'wallet-test-card:' else 'wallet-card:' end || v_card.id::text,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('account_code', v_system_account_code, 'amount', v_card.amount),
      pg_catalog.jsonb_build_object('account_code', v_user_account_code, 'amount', -v_card.amount)
    ),
    pg_catalog.jsonb_build_object(
      'source', case when v_is_test then 'wallet_topup_card_test' else 'wallet_topup_card' end,
      'test_mode', v_is_test,
      'card_id', v_card.id,
      'redemption_id', v_redemption_id
    )
  );

  update public.wallet_topup_cards
  set status = 'redeemed', redeemed_by = p_user_id,
      redeemed_at = pg_catalog.now(), ledger_transaction_id = v_transaction_id
  where id = v_card.id and status = 'sold';

  if not found then
    raise exception 'card_state_changed' using errcode = '40001';
  end if;

  update public.wallet_topup_card_redemptions
  set status = 'succeeded', ledger_transaction_id = v_transaction_id,
      redeemed_at = pg_catalog.now()
  where id = v_redemption_id;

  return jsonb_build_object(
    'ok', true,
    'status', 'succeeded',
    'amount', v_card.amount,
    'currency', v_card.currency,
    'transaction_id', v_transaction_id,
    'test_mode', v_is_test
  );
end;
$function$;
