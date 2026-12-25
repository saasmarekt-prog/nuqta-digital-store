import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { encryptWalletCardCode, hashWalletCardCode } from '@/lib/security/wallet-card-crypto'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

function makeCardCode() {
  const raw = randomBytes(16).toString('hex').toUpperCase()
  return `NQ-${(raw.match(/.{1,4}/g) ?? []).join('-')}`
}

export async function POST(request: NextRequest) {
  // Test wallet-card issuance is restricted to explicitly enabled Preview deployments.
  if (process.env.VERCEL_ENV !== 'preview' || process.env.MOCK_PAYMENT_ENABLED !== 'true') {
    return json({ ok: false, error: 'preview_only' }, 404)
  }
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) return json({ ok: false, error: 'invalid_origin' }, 403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false, error: 'invalid_origin' }, 403)

  const session = await createSessionClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)
  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const hmacKey = process.env.WALLET_CARD_HMAC_SECRET?.trim() ?? ''
  const encryptionKey = process.env.WALLET_CARD_ENCRYPTION_KEY?.trim() ?? ''
  if (!/^[0-9a-fA-F]{64}$/.test(hmacKey) || !/^[0-9a-fA-F]{64}$/.test(encryptionKey) || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ok: false, error: 'wallet_card_security_not_configured' }, 503)
  }

  const parsed = await readJsonLimited<{ amount?: unknown; currency?: unknown; quantity?: unknown; expiresAt?: unknown; testUserId?: unknown }>(request, 16 * 1024)
  if (!parsed.ok) return json({ ok: false, error: parsed.reason === 'payload_too_large' ? 'payload_too_large' : 'invalid_request' }, parsed.reason === 'payload_too_large' ? 413 : 400)
  const body = parsed.data

  const amountText = typeof body.amount === 'string' || typeof body.amount === 'number' ? String(body.amount).trim() : ''
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(amountText) || Number(amountText) <= 0) return json({ ok: false, error: 'invalid_amount' }, 400)
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : ''
  if (!/^[A-Z]{3}$/.test(currency)) return json({ ok: false, error: 'invalid_currency' }, 400)
  const quantity = Number(body.quantity ?? 1)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) return json({ ok: false, error: 'invalid_quantity' }, 400)
  if (typeof body.testUserId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.testUserId)) return json({ ok: false, error: 'test_account_required' }, 400)

  let expiresAt: string | null = null
  if (body.expiresAt) {
    if (typeof body.expiresAt !== 'string') return json({ ok: false, error: 'invalid_expiry' }, 400)
    const expiry = new Date(body.expiresAt)
    if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now()) return json({ ok: false, error: 'invalid_expiry' }, 400)
    expiresAt = expiry.toISOString()
  }

  const service = createServiceClient()
  const { data: target, error: targetError } = await service.from('profiles')
    .select('id,display_name,account_status').eq('id', body.testUserId).eq('account_status', 'active').maybeSingle()
  if (targetError || !target) return json({ ok: false, error: 'test_account_not_found' }, 404)

  const amount = Number(amountText).toFixed(2)
  const issued: Array<{ reference: string; code: string; amount: string; currency: string; expiresAt: string | null; targetUserId: string; targetName: string }> = []
  const batch: Array<Record<string, string | null>> = []
  for (let index = 0; index < quantity; index += 1) {
    const code = makeCardCode()
    const encrypted = encryptWalletCardCode(code)
    const reference = `NQW-T-${randomBytes(6).toString('hex').toUpperCase()}`
    batch.push({
      reference, code_hmac: hashWalletCardCode(code),
      code_last4: code.replace(/[\s-]/g, '').slice(-4),
      amount, currency, expires_at: expiresAt,
      ciphertext: encrypted.ciphertext, nonce: encrypted.nonce, key_version: encrypted.keyVersion,
    })
    issued.push({ reference, code, amount, currency, expiresAt, targetUserId: target.id, targetName: target.display_name || target.id.slice(0, 8) })
  }

  const { data: ids, error: issueError } = await service.rpc('create_wallet_topup_cards_batch', { p_cards: batch, p_created_by: user.id })
  if (issueError || !Array.isArray(ids) || ids.length !== quantity) return json({ ok: false, error: 'issuance_failed' }, 500)

  const { error: tagError } = await service.from('wallet_topup_cards')
    .update({ metadata: { test_mode: true, test_user_id: target.id, issued_by: user.id } })
    .in('id', ids)
  if (tagError) {
    await service.from('wallet_topup_cards').update({ status: 'blocked' }).in('id', ids)
    return json({ ok: false, error: 'test_card_tagging_failed_cards_blocked' }, 500)
  }

  return json({ ok: true, status: 'draft', mode: 'test', issued }, 201)
}
