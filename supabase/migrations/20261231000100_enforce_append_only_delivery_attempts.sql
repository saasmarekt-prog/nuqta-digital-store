-- Keep delivery attempt history append-only for application roles.
-- RLS is enabled on this table and there are intentionally no client policies.
-- The worker needs only SELECT/INSERT; it must not rewrite or erase audit history.

REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.gift_card_delivery_attempts
  FROM anon, authenticated, service_role;

GRANT SELECT, INSERT
  ON TABLE public.gift_card_delivery_attempts
  TO service_role;

-- Explicitly keep client roles without table access.
REVOKE ALL
  ON TABLE public.gift_card_delivery_attempts
  FROM anon, authenticated;
