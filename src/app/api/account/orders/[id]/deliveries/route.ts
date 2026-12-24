import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { decryptWalletCardCode } from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' },
  })
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  const { id: orderId } = await params
  if (!isUuid(orderId)) return json({ ok: false, error: 'order_not_found' }, 404)

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  // Confirm ownership and eligible order state with the user's session before using service privileges.
  const { data: order, error: orderError } = await session.from('orders')
    .select('id,status')
    .eq('id', orderId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (orderError || !order) return json({ ok: false, error: 'order_not_found' }, 404)
  if (!['paid', 'processing', 'fulfilled'].includes(order.status)) {
    return json({ ok: false, error: 'order_not_eligible_for_delivery' }, 409)
  }

  const service = createServiceClient()
  const { data: rows, error: prepareError } = await service.rpc('prepare_order_gift_card_deliveries', {
    p_order_id: orderId,
    p_user_id: user.id,
  })

  if (prepareError || !Array.isArray(rows) || rows.length === 0) {
    const message = prepareError?.message ?? ''
    const limited = message.includes('delivery_replay_rate_limited') || message.includes('delivery_attempt_in_progress')
    return json({ ok: false, error: limited ? 'delivery_temporarily_limited' : 'delivery_not_ready' }, limited ? 429 : 409)
  }

  const decrypted: Array<{ deliveryId: string; attemptNumber: number; codeLast4: string; code: string }> = []
  try {
    for (const row of rows) {
      decrypted.push({
        deliveryId: row.delivery_id,
        attemptNumber: Number(row.attempt_number),
        codeLast4: String(row.code_last4 ?? ''),
        code: decryptWalletCardCode({ ciphertext: row.ciphertext, nonce: row.nonce, keyVersion: row.key_version }),
      })
    }
  } catch {
    await Promise.all(rows.map((row: { delivery_id: string; attempt_number: number }) =>
      service.rpc('fail_order_gift_card_delivery', {
        p_delivery_id: row.delivery_id,
        p_attempt_number: Number(row.attempt_number),
        p_error_code: 'decryption_failed',
      }),
    ))
    return json({ ok: false, error: 'delivery_temporarily_unavailable' }, 503)
  }

  // Only mark delivery complete after every code has decrypted successfully.
  let completionFailed = false
  // Complete sequentially so the final completion observes all prior committed rows
  // before transitioning the order to fulfilled.
  for (const item of decrypted) {
    const result = await service.rpc('complete_order_gift_card_delivery', {
      p_delivery_id: item.deliveryId,
      p_attempt_number: item.attemptNumber,
    })
    if (result.error || result.data !== true) {
      completionFailed = true
      break
    }
  }

  if (completionFailed) {
    await Promise.all(decrypted.map(item =>
      service.rpc('fail_order_gift_card_delivery', {
        p_delivery_id: item.deliveryId,
        p_attempt_number: item.attemptNumber,
        p_error_code: 'completion_failed',
      }),
    ))
    return json({ ok: false, error: 'delivery_temporarily_unavailable' }, 503)
  }

  return json({
    ok: true,
    orderId,
    deliveries: decrypted.map(({ codeLast4, code }) => ({ codeLast4, code })),
  })
}
