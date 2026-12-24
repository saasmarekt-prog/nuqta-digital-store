import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

function validOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  return (!origin || origin === request.nextUrl.origin)
    && request.headers.get('sec-fetch-site') !== 'cross-site'
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return json({ ok: false, error: 'invalid_origin' }, 403)

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const parsed = await readJsonLimited<{ variantId?: unknown; quantity?: unknown }>(request, 8 * 1024)
  if (!parsed.ok) return json({ ok: false, error: parsed.reason === 'payload_too_large' ? 'payload_too_large' : 'invalid_request' }, parsed.reason === 'payload_too_large' ? 413 : 400)
  const body = parsed.data

  if (typeof body.variantId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.variantId)
    || !Number.isInteger(body.quantity ?? 1)
    || Number(body.quantity ?? 1) < 1
    || Number(body.quantity ?? 1) > 20) {
    return json({ ok: false, error: 'invalid_cart_request' }, 400)
  }

  const { data, error } = await supabase.rpc('add_to_cart', {
    p_variant_id: body.variantId,
    p_quantity: Number(body.quantity ?? 1),
    p_market_code: 'SA',
    p_currency: 'SAR',
  })
  if (error) {
    const message = error.message.includes('variant_not_sellable') ? 'variant_not_sellable'
      : error.message.includes('cart_quantity_limit_exceeded') ? 'cart_quantity_limit_exceeded'
      : 'cart_update_failed'
    return json({ ok: false, error: message }, message === 'cart_update_failed' ? 500 : 409)
  }

  return json({ ok: true, item: Array.isArray(data) ? data[0] : data }, 201)
}
