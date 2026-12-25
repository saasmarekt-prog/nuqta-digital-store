-- Trigger-only function: it must not be callable through PostgREST RPC.
-- PostgreSQL trigger execution continues to work after revoking direct EXECUTE.
revoke execute on function app_private.enqueue_paid_digital_order()
  from public, anon, authenticated;
