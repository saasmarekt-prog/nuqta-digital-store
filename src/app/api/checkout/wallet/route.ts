import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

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
  if (process.env.WALLET_CHECKOUT_ENABLED !== 'true') {
    return json({ ok: false, error: 'wallet_checkout_not_approved_or_enabled' }, 503)
  }

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const idempotencyKey = request.headers.get('idempotency-key')
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return json({ ok: false, error: 'idempotency_key_required' }, 400)
  }

  const service = createServiceClient()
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
      : 'order_creation_failed'
    return json({ ok: false, error: code }, code === 'order_creation_failed' ? 500 : 409)
  }

  const order = Array.isArray(orderData) ? orderData[0] : orderData
  if (!order?.order_id || !order?.reservation_id) {
    return json({ ok: false, error: 'order_reservation_missing' }, 409)
  }

  const { data, error } = await service.rpc('pay_order_from_wallet', {
    p_user_id: user.id,
    p_order_id: order.order_id,
    p_reservation_id: order.reservation_id,
    p_idempotency_key: idempotencyKey,
  })

  if (error) {
    const message = error.message ?? ''
    if (message.includes('insufficient_wallet_balance')) {
      return json({ ok: false, error: 'insufficient_wallet_balance' }, 409)
    }
    if (message.includes('tap_payment_in_progress')) {
      return json({ ok: false, error: 'tap_payment_in_progress' }, 409)
    }
    if (message.includes('active_inventory_reservation_required') || message.includes('reservation_not_active')) {
      return json({ ok: false, error: 'reservation_expired' }, 409)
    }
    return json({ ok: false, error: 'wallet_payment_failed' }, 500)
  }
  return json({ ok: true, result: data })
}
