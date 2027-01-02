# Wasmou supplier fulfillment integration — implementation contract

## Current scope
This branch adds a server-only Wasmou API adapter. It is not wired into checkout, does not change database state, and does not enable payment or production purchasing.

## Environments
- Sandbox: `https://myapp.wasmou.net/api/sandbox/v1/client`, key must start with `sbx_`, every response must explicitly confirm sandbox.
- Production: `https://api.wasmou.net/api`, sandbox keys are rejected.
- The adapter rejects mismatched base URL/key pairs.

## Purchase invariants
1. Caller must create and persist a stable internal purchase attempt and unique reference before calling the supplier.
2. Pass the same reference as both request `reference` and `Idempotency-Key`.
3. Never retry a purchase with a new reference after an ambiguous timeout. Reconcile the existing reference/order first.
4. Quantity is capped at five by this adapter; order IDs returned must match requested quantity.
5. Never call the supplier directly from browser code.

## Delivery invariants
- Retrieve one supplier order by its returned ID.
- A code is deliverable only when both `status` is `completed` or `delivered`, and `has_key` is true with a non-empty `key`.
- The key is returned only by this server-only module. Callers must encrypt it before persistence and must never include it in logs, API responses, analytics, or admin UI payloads.
- `processing` is not delivered. `failed`, `refunded`, and `canceled` are terminal failures requiring customer-side compensation.
- Top-up products may return a success message rather than a redeemable code; delivery handling must be type-aware and must not assume every `key` is a gift-card code.

## Remaining work before checkout integration
- The schema migration at `supabase/migrations/20270102150000_supplier_purchase_attempts.sql` has been applied to the Preview Supabase project only. It adds provider mapping fields and a private purchase-attempt ledger with one attempt per order item, unique idempotency reference, provider order IDs, typed delivery mode, and encrypted response columns. It has NOT been applied to Production.
- Generic AES-256-GCM supplier response encryption is available in `src/lib/security/supplier-secret-crypto.ts`, using the existing `GIFT_CARD_ENCRYPTION_KEY` and version environment variable. Plaintext must remain in trusted server memory only.
- Security tests are provided in `src/lib/security/supplier-secret-crypto.test.ts` and run with `npm run test:security`; they cover round-trip, nonce uniqueness, payload bounds, ciphertext/nonce tampering, key-version mismatch, and invalid key configuration.
- Preview validation confirmed the ledger table exists, RLS is enabled, service_role has select access, authenticated has no select access, and the supporting unique indexes and constraints exist. Never apply this migration to Production at this stage.
- Add explicit supplier mapping for each NUQTA variant, including provider product/variant IDs, delivery mode, input schema, cost currency, and active/orderable status.
- Extend order orchestration so a paid order reserves internal inventory OR creates a supplier attempt, never both for the same line.
- Encrypt supplier keys using the existing AES-256-GCM key management and store ciphertext/nonce/key version only.
- Extend the delivery worker to reconcile pending supplier orders and fulfil customer delivery records idempotently.
- Test timeout ambiguity, duplicate webhook/poll, provider failure/refund, processing delay, key retrieval, and customer ownership.
- The supplier purchase adapter and end-to-end fulfillment are not yet covered by automated tests and are not enabled.
- Keep all initial tests in Preview with Sandbox keys. Production credentials and checkout remain disabled until explicit approval.
