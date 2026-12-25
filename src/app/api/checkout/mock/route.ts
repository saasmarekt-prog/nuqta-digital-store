import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

export async function POST(request: NextRequest) {
  // A second, server-side gate prevents this simulator from ever running on production.
  if (process.env.VERCEL_ENV !== 'preview' || process.env.MOCK_PAYMENT_ENABLED !== 'true') {
    return json({ ok: false, error: 'mock_payment_not_available' }, 404)
  }

  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const idempotencyKey = request.headers.get('idempotency-key')
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return json({ ok: false, error: 'idempotency_key_required' }, 400)
  }

  const parsed = await readJsonLimited<{ attemptKey?: unknown; outcome?: unknown }>(request, 4096)
  if (!parsed.ok) {
    return parsed.reason === 'payload_too_large'
      ? json({ ok: false, error: 'request_payload_too_large' }, 413)
      : json({ ok: false, error: 'invalid_request' }, 400)
  }

  const body = parsed.data
  if (typeof body?.attemptKey !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.attemptKey)) {
    return json({ ok: false, error: 'payment_attempt_key_required' }, 400)
  }
  const outcome = body.outcome
  if (outcome !== 'succeeded' && outcome !== 'failed' && outcome !== 'cancelled') {
    return json({ ok: false, error: 'invalid_mock_outcome' }, 400)
  }

  const service = createServiceClient()
  const orderKey = idempotencyKey
  const { data: orderData, error: orderError } = await service.rpc('create_order_from_cart', {
    p_user_id: user.id,
    p_idempotency_key: orderKey,
    p_market_code: 'SA',
    p_currency: 'SAR',
  })

  if (orderError) {
    const message = orderError.message ?? ''
    const code = message.includes('cart_empty') ? 'cart_empty'
      : message.includes('insufficient_inventory') ? 'insufficient_inventory'
      : message.includes('cart_item_unavailable') ? 'cart_item_unavailable'
      : 'order_creation_failed'
    return json({ ok: false, error: code }, code === 'order_creation_failed' ? 500 : 409)
  }

  const order = Array.isArray(orderData) ? orderData[0] : orderData
  if (!order?.order_id || !order?.reservation_id || Number(order.total) <= 0) {
    return json({ ok: false, error: 'order_reservation_missing' }, 409)
  }

  const paymentKey = `mock:${user.id}:${orderKey}:${body.attemptKey}`
  const { data: existing, error: existingError } = await service
    .from('payment_intents')
    .select('id,user_id,order_id,amount,currency,status,provider_code')
    .eq('idempotency_key', paymentKey)
    .maybeSingle()

  if (existingError) return json({ ok: false, error: 'mock_payment_lookup_failed' }, 500)

  let paymentIntentId = existing?.id as string | undefined
  if (existing) {
    if (existing.user_id !== user.id || existing.order_id !== order.order_id ||
        Number(existing.amount) !== Number(order.total) || existing.currency !== order.currency ||
        existing.provider_code !== 'mock') {
      return json({ ok: false, error: 'payment_idempotency_conflict' }, 409)
    }
    if (['succeeded', 'failed', 'cancelled'].includes(existing.status)) {
      return json({ ok: true, paymentIntentId: existing.id, status: existing.status, replayed: true })
    }
  } else {
    const { data: inserted, error: insertError } = await service
      .from('payment_intents')
      .insert({
        user_id: user.id,
        order_id: order.order_id,
        provider_code: 'mock',
        amount: Number(order.total),
        currency: order.currency,
        status: 'processing',
        idempotency_key: paymentKey,
        provider_reference: `mock_${body.attemptKey}`,
      })
      .select('id')
      .single()

    if (insertError || !inserted?.id) {
      return json({ ok: false, error: 'mock_payment_intent_creation_failed' }, 500)
    }
    paymentIntentId = inserted.id
  }

  if (!paymentIntentId) return json({ ok: false, error: 'mock_payment_intent_creation_failed' }, 500)

  const eventId = `mock_${paymentIntentId.replaceAll('-', '')}_${outcome}`
  const { data: result, error: processError } = await service.rpc('process_mock_payment', {
    p_payment_intent_id: paymentIntentId,
    p_outcome: outcome,
    p_event_id: eventId,
  })

  if (processError || !result?.ok) {
    return json({ ok: false, error: processError?.message?.includes('active_inventory_reservation_not_found')
      ? 'reservation_expired'
      : 'mock_payment_processing_failed' }, 409)
  }

  return json({ ok: true, paymentIntentId, status: result.status, orderId: result.order_id })
}
