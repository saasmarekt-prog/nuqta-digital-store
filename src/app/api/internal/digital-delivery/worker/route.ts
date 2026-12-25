import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { decryptWalletCardCode } from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function response(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' },
  })
}

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 32) return false
  const authorization = request.headers.get('authorization') || ''
  const expected = `Bearer ${secret}`
  if (authorization.length !== expected.length) return false
  // Constant-time comparison without exposing the configured secret.
  const a = Buffer.from(authorization)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return response({ ok: false, error: 'unauthorized' }, 401)

  const service = createServiceClient()

  // Release expired inventory holds on the same protected five-minute worker schedule.
  // This RPC is executable only by service_role; no reservation or customer data is returned.
  const { data: expiredReservations, error: expirationError } = await service.rpc('expire_inventory_reservations', {
    p_limit: 100,
  })

  const { data: jobs, error: claimError } = await service.rpc('claim_digital_delivery_jobs', {
    p_limit: 10,
    p_lease_seconds: 120,
  })
  if (claimError) return response({ ok: false, error: 'worker_claim_failed' }, 503)

  const summary = {
    claimed: Array.isArray(jobs) ? jobs.length : 0,
    completed: 0,
    retried: 0,
    failed: 0,
    expiredReservations: expirationError ? 0 : Number(expiredReservations ?? 0),
    reservationExpirationFailed: Boolean(expirationError),
  }
  for (const job of Array.isArray(jobs) ? jobs : []) {
    let rows: Array<Record<string, unknown>> = []
    let failure: 'delivery_not_ready' | 'decryption_failed' | 'completion_failed' | 'worker_error' | null = null
    try {
      const { data, error } = await service.rpc('prepare_order_gift_card_deliveries', {
        p_order_id: job.order_id,
        p_user_id: job.user_id,
      })
      if (error || !Array.isArray(data) || data.length === 0) {
        failure = 'delivery_not_ready'
      } else {
        rows = data
        const decrypted: Array<{ deliveryId: string; attemptNumber: number }> = []
        try {
          for (const row of rows) {
            // Plaintext is held only in memory for validation; it is never logged or returned.
            const code = decryptWalletCardCode({
              ciphertext: row.ciphertext as string,
              nonce: row.nonce as string,
              keyVersion: row.key_version as string,
            })
            if (typeof code !== 'string' || code.length === 0 || code.length > 4096) throw new Error('invalid_decrypted_code')
            decrypted.push({
              deliveryId: String(row.delivery_id),
              attemptNumber: Number(row.attempt_number),
            })
          }
        } catch {
          failure = 'decryption_failed'
        }

        if (!failure) {
          for (const item of decrypted) {
            const { data: completed, error: completeError } = await service.rpc('complete_order_gift_card_delivery', {
              p_delivery_id: item.deliveryId,
              p_attempt_number: item.attemptNumber,
            })
            if (completeError || completed !== true) {
              failure = 'completion_failed'
              break
            }
          }
        }
      }
    } catch {
      failure = 'worker_error'
    }

    if (failure) {
      // Only the matching in-flight attempt can be failed; already-delivered rows remain immutable.
      await Promise.all(rows.map((row) => service.rpc('fail_order_gift_card_delivery', {
        p_delivery_id: String(row.delivery_id),
        p_attempt_number: Number(row.attempt_number),
        p_error_code: failure === 'decryption_failed' ? 'decryption_failed' : 'completion_failed',
      })))
      const { data: retried, error: finishError } = await service.rpc('finish_digital_delivery_job', {
        p_order_id: job.order_id,
        p_success: false,
        p_error_code: failure,
      })
      if (finishError || retried !== true) summary.failed++
      else summary.retried++
      continue
    }

    const { data: finished, error: finishError } = await service.rpc('finish_digital_delivery_job', {
      p_order_id: job.order_id,
      p_success: true,
      p_error_code: null,
    })
    if (finishError || finished !== true) summary.failed++
    else summary.completed++
  }

  return response({ ok: true, ...summary })
}
