import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  if (process.env.CHECKOUT_ENABLED !== 'true' ||
      process.env.PAYMENT_PROVIDER !== 'tap' ||
      !process.env.TAP_SECRET_KEY ||
      !process.env.TAP_MERCHANT_ID) {
    return json({ ok: false, error: 'tap_checkout_not_configured' }, 503)
  }

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)
  if (!user.email) return json({ ok: false, error: 'customer_email_required' }, 400)

  const idempotencyKey = request.headers.get('idempotency-key')
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return json({ ok: false, error: 'idempotency_key_required' }, 400)
  }
  const parsed = await readJsonLimited<{ attemptKey?: unknown }>(request, 16384)
  if (!parsed.ok) {
    return parsed.reason === 'payload_too_large'
      ? json({ ok: false, error: 'request_payload_too_large' }, 413)
      : json({ ok: false, error: 'invalid_request' }, 400)
  }
  const body = parsed.data
  if (typeof body?.attemptKey !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.attemptKey)) {
    return json({ ok: false, error: 'payment_attempt_key_required' }, 400)
  }

  const service = createServiceClient()
  const paymentKey = `tap:${user.id}:${idempotencyKey}:${body.attemptKey}`
  const { data: existing } = await service.from('payment_intents')
    .select('id,status,provider_reference,provider_checkout_url')
    .eq('idempotency_key', paymentKey)
    .maybeSingle()

  if (existing?.status === 'succeeded') {
    return json({ ok: false, error: 'order_already_paid' }, 409)
  }
  if (existing?.provider_checkout_url && ['created', 'requires_action', 'processing'].includes(existing.status)) {
    return json({ ok: true, paymentUrl: existing.provider_checkout_url, paymentIntentId: existing.id, reused: true })
  }
  if (existing) {
    // A provider request may have reached Tap before a network failure. Never create a second charge blindly.
    return json({ ok: false, error: 'payment_attempt_requires_reconciliation' }, 409)
  }

  const { data: orderData, error: orderError } = await service.rpc('create_order_from_cart', {
    p_user_id: user.id,
    p_idempotency_key: idempotencyKey,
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

  const { data: intent, error: intentError } = await service.rpc('create_tap_payment_intent', {
    p_user_id: user.id,
    p_order_id: order.order_id,
    p_amount: Number(order.total),
    p_currency: order.currency,
    p_idempotency_key: paymentKey,
  })

  if (intentError || !intent?.id) {
    const message = intentError?.message ?? ''
    if (message.includes('tap_payment_in_progress')) {
      return json({ ok: false, error: 'tap_payment_in_progress' }, 409)
    }
    if (message.includes('order_already_paid_from_wallet') || message.includes('order_not_payable')) {
      return json({ ok: false, error: 'order_already_paid_or_payment_in_progress' }, 409)
    }
    return json({ ok: false, error: 'payment_intent_creation_failed' }, 500)
  }

  const baseUrl = process.env.APP_BASE_URL || request.nextUrl.origin
  const redirectUrl = new URL('/payment/return', baseUrl)
  redirectUrl.searchParams.set('payment_intent_id', intent.id)

  const firstName = String(user.user_metadata?.first_name || user.user_metadata?.full_name || 'Nuqta Customer').slice(0, 80)
  const lastName = String(user.user_metadata?.last_name || '').slice(0, 80)

  let tapResponse: Response
  try {
    tapResponse = await fetch('https://api.tap.company/v2/charges/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.TAP_SECRET_KEY}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
        lang_code: 'ar',
      },
      body: JSON.stringify({
        amount: Number(order.total),
        currency: order.currency,
        customer_initiated: true,
        threeDSecure: true,
        save_card: false,
        description: `Nuqta order ${order.order_number}`,
        reference: { transaction: intent.id, order: order.order_number },
        order: { id: order.order_id },
        customer: { first_name: firstName, last_name: lastName, email: user.email },
        merchant: { id: process.env.TAP_MERCHANT_ID },
        source: { id: 'src_all' },
        post: { url: `${baseUrl}/api/webhooks/tap` },
        redirect: { url: redirectUrl.toString() },
        metadata: {
          nuqta_payment_intent_id: intent.id,
          nuqta_order_id: order.order_id,
          nuqta_reservation_id: order.reservation_id,
        },
      }),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    return json({ ok: false, error: 'tap_request_uncertain_reconcile_before_retry' }, 502)
  }

  const tapData = await tapResponse.json().catch(() => null) as {
    id?: string
    status?: string
    transaction?: { url?: string }
  } | null

  if (!tapResponse.ok || !tapData?.id || !tapData.transaction?.url) {
    await service.from('payment_intents').update({ status: 'failed' }).eq('id', intent.id)
    await service.rpc('release_order_inventory', { p_reservation_id: order.reservation_id, p_expired: false })
    return json({ ok: false, error: 'tap_charge_creation_failed' }, 502)
  }

  const { error: updateError } = await service.from('payment_intents')
    .update({
      provider_reference: tapData.id,
      provider_checkout_url: tapData.transaction.url,
      status: tapData.status === 'INITIATED' ? 'requires_action' : 'processing',
    })
    .eq('id', intent.id)

  if (updateError) {
    // Do not create another charge. The provider charge may already exist and must be reconciled by its ID.
    return json({ ok: false, error: 'tap_charge_created_reconciliation_required', chargeId: tapData.id }, 502)
  }

  return json({ ok: true, paymentUrl: tapData.transaction.url, paymentIntentId: intent.id })
}
