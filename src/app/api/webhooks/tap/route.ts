import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type TapCharge = {
  id?: string
  status?: string
  amount?: number | string
  currency?: string
  transaction?: { created?: string | number }
  reference?: { gateway?: string; payment?: string; order?: string; transaction?: string }
  metadata?: Record<string, unknown>
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

function verifyHash(charge: TapCharge, provided: string, secret: string) {
  if (!charge.id || charge.amount === undefined || !charge.currency || !charge.status) return false
  const created = String(charge.transaction?.created ?? '')
  const amount = Number(charge.amount).toFixed(2)
  const message =
    'x_id' + charge.id +
    'x_amount' + amount +
    'x_currency' + charge.currency +
    'x_gateway_reference' + (charge.reference?.gateway ?? '') +
    'x_payment_reference' + (charge.reference?.payment ?? '') +
    'x_status' + charge.status +
    'x_created' + created
  const expected = createHmac('sha256', secret).update(message).digest()
  let actual: Buffer
  try { actual = Buffer.from(provided, 'hex') } catch { return false }
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export async function POST(request: NextRequest) {
  const secret = process.env.TAP_SECRET_KEY
  if (!secret) return json({ ok: false, error: 'webhook_not_configured' }, 503)

  const parsed = await readJsonLimited<TapCharge>(request, 65536)
  if (!parsed.ok) {
    return parsed.reason === 'payload_too_large'
      ? json({ ok: false, error: 'webhook_payload_too_large' }, 413)
      : json({ ok: false, error: 'invalid_webhook_payload' }, 400)
  }
  const providedHash = request.headers.get('hashstring') || ''
  const payload = parsed.data
  if (!payload?.id || !verifyHash(payload, providedHash, secret)) {
    return json({ ok: false, error: 'invalid_webhook_signature' }, 401)
  }

  // Independently retrieve the charge from Tap; never trust the webhook body alone.
  let verified: TapCharge
  try {
    const response = await fetch(`https://api.tap.company/v2/charges/${encodeURIComponent(payload.id)}`, {
      headers: { Authorization: `Bearer ${secret}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) return json({ ok: false, error: 'tap_charge_verification_failed' }, 502)
    verified = await response.json() as TapCharge
  } catch {
    return json({ ok: false, error: 'tap_charge_verification_unavailable' }, 503)
  }

  if (verified.id !== payload.id ||
      Number(verified.amount).toFixed(2) !== Number(payload.amount).toFixed(2) ||
      verified.currency !== payload.currency ||
      verified.status !== payload.status) {
    return json({ ok: false, error: 'tap_charge_payload_mismatch' }, 409)
  }

  const paymentIntentId = String(verified.metadata?.nuqta_payment_intent_id || verified.reference?.transaction || '')
  if (!/^[0-9a-f-]{36}$/i.test(paymentIntentId)) {
    return json({ ok: false, error: 'payment_intent_reference_missing' }, 400)
  }

  const service = createServiceClient()
  const { data: intent, error: intentError } = await service.from('payment_intents')
    .select('id,order_id,user_id,amount,currency,provider_reference,provider_code')
    .eq('id', paymentIntentId)
    .maybeSingle()

  if (intentError || !intent || intent.provider_code !== 'tap' ||
      (intent.provider_reference && intent.provider_reference !== verified.id) ||
      Number(intent.amount).toFixed(2) !== Number(verified.amount).toFixed(2) ||
      intent.currency !== verified.currency) {
    return json({ ok: false, error: 'payment_intent_mismatch' }, 409)
  }

  if (!intent.provider_reference) {
    const { error } = await service.from('payment_intents')
      .update({ provider_reference: verified.id })
      .eq('id', intent.id)
      .is('provider_reference', null)
    if (error) return json({ ok: false, error: 'payment_reference_update_failed' }, 500)
  }

  const eventId = `${verified.id}:${verified.status}:${verified.reference?.payment || verified.transaction?.created || 'event'}`
  const { data: result, error } = await service.rpc('process_tap_charge_event', {
    p_charge_id: verified.id,
    p_status: verified.status,
    p_amount: Number(verified.amount),
    p_currency: verified.currency,
    p_event_id: eventId,
    p_payload: verified,
  })

  if (error) return json({ ok: false, error: 'payment_event_processing_failed' }, 500)
  return json({ ok: true, result })
}
