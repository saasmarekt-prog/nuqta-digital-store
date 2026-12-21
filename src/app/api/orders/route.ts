import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  // Fail closed until a real payment provider and its verified webhook are configured.
  if (process.env.CHECKOUT_ENABLED !== 'true' || !process.env.PAYMENT_PROVIDER) {
    return json({ ok: false, error: 'checkout_not_configured' }, 503)
  }

  const idempotencyKey = request.headers.get('idempotency-key')
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return json({ ok: false, error: 'idempotency_key_required' }, 400)
  }

  const service = createServiceClient()
  const { data, error } = await service.rpc('create_order_from_cart', {
    p_user_id: user.id,
    p_idempotency_key: idempotencyKey,
    p_market_code: 'SA',
    p_currency: 'SAR',
  })
  if (error) {
    const message = error.message.includes('cart_empty') ? 'cart_empty'
      : error.message.includes('insufficient_inventory') ? 'insufficient_inventory'
      : error.message.includes('cart_item_unavailable') ? 'cart_item_unavailable'
      : 'order_creation_failed'
    return json({ ok: false, error: message }, message === 'order_creation_failed' ? 500 : 409)
  }

  return json({ ok: true, order: Array.isArray(data) ? data[0] : data }, 201)
}
