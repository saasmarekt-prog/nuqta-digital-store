import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) return json({ ok: false, error: 'invalid_origin' }, 403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false, error: 'invalid_origin' }, 403)

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const parsed = await readJsonLimited<{ points?: unknown; requestId?: unknown }>(request, 8 * 1024)
  if (!parsed.ok) return json({ ok: false, error: parsed.reason === 'payload_too_large' ? 'payload_too_large' : 'invalid_request' }, parsed.reason === 'payload_too_large' ? 413 : 400)
  const body = parsed.data

  if (typeof body.points !== 'number' || !Number.isSafeInteger(body.points) ||
      body.points < 500 || body.points > 2147483647 ||
      typeof body.requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.requestId)) {
    return json({ ok: false, error: 'invalid_redemption_request' }, 400)
  }

  const { data, error } = await supabase.rpc('redeem_my_reward_points', {
    p_points: body.points,
    p_request_id: body.requestId,
  })

  if (error || !data?.ok) {
    const message = error?.message ?? ''
    if (message.includes('authentication_required')) return json({ ok: false, error: 'unauthorized' }, 401)
    if (message.includes('minimum_redemption_is_500_points')) return json({ ok: false, error: 'minimum_redemption_is_500_points' }, 400)
    if (message.includes('insufficient_reward_points')) return json({ ok: false, error: 'insufficient_reward_points' }, 409)
    if (message.includes('idempotency_key_reused_with_different_request')) return json({ ok: false, error: 'idempotency_key_reused_with_different_request' }, 409)
    return json({ ok: false, error: 'redemption_failed' }, 400)
  }

  return json({
    ok: true,
    status: data.status,
    pointsRedeemed: data.points_redeemed,
    amount: data.amount,
    currency: data.currency,
    reused: data.reused === true,
  })
}
