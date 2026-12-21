import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import {
  encryptWalletCardCode,
  hashWalletCardCode,
} from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type IssueRequest = {
  amount?: unknown
  currency?: unknown
  quantity?: unknown
  expiresAt?: unknown
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

function makeCardCode() {
  const raw = randomBytes(18).toString('hex').toUpperCase()
  const groups = raw.match(/.{1,6}/g) ?? []
  return `NQ-${groups.join('-')}`
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  const sessionClient = await createSessionClient()
  const { data: { user }, error: authError } = await sessionClient.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data: isAdmin, error: adminError } = await sessionClient.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const hmacKey = process.env.WALLET_CARD_HMAC_SECRET?.trim() ?? ''
  const encryptionKey = process.env.WALLET_CARD_ENCRYPTION_KEY?.trim() ?? ''
  if (!/^[0-9a-fA-F]{64}$/.test(hmacKey) ||
      !/^[0-9a-fA-F]{64}$/.test(encryptionKey) ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ok: false, error: 'wallet_card_security_not_configured' }, 503)
  }

  let body: IssueRequest
  try {
    body = await request.json() as IssueRequest
  } catch {
    return json({ ok: false, error: 'invalid_request_body' }, 400)
  }

  const amountText = typeof body.amount === 'string' || typeof body.amount === 'number'
    ? String(body.amount).trim()
    : ''
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(amountText) || Number(amountText) <= 0) {
    return json({ ok: false, error: 'invalid_amount' }, 400)
  }

  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : ''
  if (!/^[A-Z]{3}$/.test(currency)) return json({ ok: false, error: 'invalid_currency' }, 400)

  const quantity = Number(body.quantity ?? 1)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    return json({ ok: false, error: 'invalid_quantity' }, 400)
  }

  let expiresAt: string | null = null
  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== '') {
    if (typeof body.expiresAt !== 'string') return json({ ok: false, error: 'invalid_expiry' }, 400)
    const expiry = new Date(body.expiresAt)
    const now = Date.now()
    if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= now ||
        expiry.getTime() > now + 5 * 365 * 24 * 60 * 60 * 1000) {
      return json({ ok: false, error: 'invalid_expiry' }, 400)
    }
    expiresAt = expiry.toISOString()
  }

  const amount = Number(amountText).toFixed(2)
  const service = createServiceClient()
  const issued: Array<{ reference: string; code: string; amount: string; currency: string; expiresAt: string | null }> = []

  try {
    for (let index = 0; index < quantity; index += 1) {
      const code = makeCardCode()
      const encrypted = encryptWalletCardCode(code)
      const reference = `NQW-${randomBytes(8).toString('hex').toUpperCase()}`
      const normalizedCode = code.replace(/[\\s-]/g, '').toUpperCase()
      const { error } = await service.rpc('create_wallet_topup_card', {
        p_card_reference: reference,
        p_code_hmac: hashWalletCardCode(code),
        p_code_last4: normalizedCode.slice(-4),
        p_amount: amount,
        p_currency: currency,
        p_created_by: user.id,
        p_expires_at: expiresAt,
        p_ciphertext: encrypted.ciphertext,
        p_nonce: encrypted.nonce,
        p_key_version: encrypted.keyVersion,
      })
      if (error) throw new Error('card_insert_failed')
      issued.push({ reference, code, amount, currency, expiresAt })
    }
  } catch {
    // Codes already returned from successful inserts are intentionally not logged.
    // The response identifies only the successfully committed cards in this batch.
    return json({ ok: false, error: 'issuance_incomplete', issued }, 500)
  }

  return json({ ok: true, status: 'draft', issued }, 201)
}
