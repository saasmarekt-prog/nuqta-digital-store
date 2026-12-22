import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { decryptGiftCardCode } from '@/lib/security/gift-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
      Pragma: 'no-cache',
      Vary: 'Cookie',
    },
  })
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> },
) {
  const origin = request.headers.get('origin')
  if (!origin || origin !== request.nextUrl.origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return response({ ok: false, error: 'invalid_origin' }, 403)
  }

  const { orderId } = await context.params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
    return response({ ok: false, error: 'invalid_order_id' }, 400)
  }

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return response({ ok: false, error: 'unauthorized' }, 401)

  const service = createServiceClient()
  const { data: rows, error } = await service.rpc('prepare_order_gift_card_deliveries', {
    p_order_id: orderId,
    p_user_id: user.id,
  })

  if (error || !Array.isArray(rows) || rows.length === 0) {
    const message = error?.message ?? ''
    if (message.includes('order_not_found')) return response({ ok: false, error: 'order_not_found' }, 404)
    if (message.includes('order_not_paid')) return response({ ok: false, error: 'order_not_paid' }, 409)
    if (message.includes('delivery_attempt_in_progress')) return response({ ok: false, error: 'delivery_in_progress' }, 409)
    if (message.includes('delivery_replay_rate_limited')) return response({ ok: false, error: 'delivery_replay_rate_limited' }, 429)
    return response({ ok: false, error: 'delivery_not_available' }, 409)
  }

  // Decrypt every card before marking any new delivery complete.
  const prepared: Array<{
    row: (typeof rows)[number]
    code: string
  }> = []
  try {
    for (const row of rows) {
      prepared.push({
        row,
        code: decryptGiftCardCode({
          ciphertext: row.ciphertext,
          nonce: row.nonce,
          keyVersion: row.key_version,
        }),
      })
    }
  } catch {
    await Promise.all(rows.filter(row => !row.already_delivered).map(row =>
      service.rpc('fail_order_gift_card_delivery', {
        p_delivery_id: row.delivery_id,
        p_attempt_number: row.attempt_number,
        p_error_code: 'decryption_failed',
      }),
    ))
    return response({ ok: false, error: 'delivery_decryption_failed' }, 503)
  }

  const delivered: Array<{ deliveryId: string; orderItemId: string; code: string; last4: string }> = []
  for (let index = 0; index < prepared.length; index++) {
    const { row, code } = prepared[index]
    if (!row.already_delivered) {
      const { data: completed, error: completionError } = await service.rpc('complete_order_gift_card_delivery', {
        p_delivery_id: row.delivery_id,
        p_attempt_number: row.attempt_number,
      })
      if (completionError || completed !== true) {
        await Promise.all(prepared.slice(index).filter(item => !item.row.already_delivered).map(item =>
          service.rpc('fail_order_gift_card_delivery', {
            p_delivery_id: item.row.delivery_id,
            p_attempt_number: item.row.attempt_number,
            p_error_code: 'completion_failed',
          }),
        ))
        return response({ ok: false, error: 'delivery_completion_failed' }, 503)
      }
    }

    delivered.push({
      deliveryId: row.delivery_id,
      orderItemId: row.order_item_id,
      code,
      last4: row.code_last4,
    })
  }

  return response({ ok: true, orderId, cards: delivered })
}
