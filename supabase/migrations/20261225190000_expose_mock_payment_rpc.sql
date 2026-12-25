create or replace function public.process_mock_payment(
  p_payment_intent_id uuid,
  p_outcome text,
  p_event_id text
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select app_private.process_mock_payment(
    p_payment_intent_id,
    p_outcome,
    p_event_id
  );
$function$;

revoke all on function public.process_mock_payment(uuid, text, text) from public, anon, authenticated;
grant execute on function public.process_mock_payment(uuid, text, text) to service_role;
