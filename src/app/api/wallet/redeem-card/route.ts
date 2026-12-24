import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { hashWalletCardCode } from '@/lib/security/wallet-card-crypto'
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

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const parsed = await readJsonLimited<{ code?: unknown; idempotencyKey?: unknown }>(request, 16384)
  if (!parsed.ok) {
    return parsed.reason === 'payload_too_large'
      ? json({ ok: false, error: 'request_payload_too_large' }, 413)
      : json({ ok: false, error: 'invalid_request' }, 400)
  }
  const body = parsed.data

  if (typeof body.code !== 'string' || body.code.trim().length < 8 || body.code.length > 128 ||
      typeof body.idempotencyKey !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
    return json({ ok: false, error: 'invalid_card_request' }, 400)
  }

  try {
    const service = createServiceClient()
    const { data: limit, error: limitError } = await service.rpc('consume_wallet_card_attempt_limit', {
      p_user_id: user.id,
      p_max_attempts: 8,
      p_window_seconds: 900,
    })
    if (limitError) return json({ ok: false, error: 'redemption_temporarily_unavailable' }, 503)
    if (limit?.allowed !== true) {
      return json({ ok: false, error: 'too_many_attempts' }, 429)
    }

    let codeHmac: string
    try { codeHmac = hashWalletCardCode(body.code) } catch {
      return json({ ok: false, error: 'wallet_card_security_not_configured' }, 503)
    }

    const { data, error } = await service.rpc('redeem_wallet_topup_card', {
      p_user_id: user.id,
      p_code_hmac: codeHmac,
      p_idempotency_key: body.idempotencyKey,
    })
    if (error || !data?.ok) {
      const message = error?.message ?? ''
      if (message.includes('invalid_card_code')) return json({ ok: false, error: 'invalid_card_code' }, 404)
      if (message.includes('card_not_eligible')) return json({ ok: false, error: 'card_not_active' }, 409)
      if (message.includes('card_expired')) return json({ ok: false, error: 'card_expired' }, 410)
      if (message.includes('test_card_wrong_account')) return json({ ok: false, error: 'test_card_wrong_account' }, 403)
      if (message.includes('redemption_request_already_processed')) return json({ ok: false, error: 'request_already_processed' }, 409)
      return json({ ok: false, error: 'redemption_failed' }, 400)
    }
    return json({ ok: true, amount: data.amount, currency: data.currency, status: data.status, testMode: data.test_mode === true })
  } catch {
    return json({ ok: false, error: 'redemption_failed' }, 500)
  }
}
