import { NextRequest, NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { encryptWalletCardCode, hashWalletCardCode } from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const QA_VARIANT_ID = 'fd51852f-a4f1-4283-ba18-472d6b041f0f'
const MAX_CODES = 100
const MAX_BODY_CHARS = 24_000

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' },
  })
}

function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().replace(/[\s-]/g, '').toUpperCase()
  if (code.length < 8 || code.length > 128 || !/^[A-Z0-9]+$/.test(code)) return null
  return code
}

export async function POST(request: NextRequest) {
  // A hard environment boundary: this importer cannot execute on Production.
  if (process.env.VERCEL_ENV !== 'preview') return json({ ok: false, error: 'preview_only' }, 404)

  const origin = request.headers.get('origin')
  if (!origin || origin !== request.nextUrl.origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > MAX_BODY_CHARS) return json({ ok: false, error: 'payload_too_large' }, 413)

  let body: unknown
  try {
    const raw = await request.text()
    if (raw.length > MAX_BODY_CHARS) return json({ ok: false, error: 'payload_too_large' }, 413)
    body = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }
  const input = body as { batchId?: unknown; codes?: unknown }
  if (typeof input.batchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.batchId) ||
      typeof input.codes !== 'string' || input.codes.length > 20_000) {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }

  const codes = input.codes.split(/[\r\n,;]+/).map(normalizeCode)
  if (codes.length < 1 || codes.length > MAX_CODES || codes.some((code) => !code)) {
    return json({ ok: false, error: 'invalid_code_list' }, 400)
  }
  const normalizedCodes = codes as string[]
  if (new Set(normalizedCodes).size !== normalizedCodes.length) {
    return json({ ok: false, error: 'duplicate_codes_in_request' }, 400)
  }

  const session = await createSessionClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const encryptionKey = process.env.GIFT_CARD_ENCRYPTION_KEY?.trim() ?? ''
  const hmacKey = process.env.GIFT_CARD_HMAC_SECRET?.trim() ?? ''
  if (!/^[0-9a-fA-F]{64}$/.test(encryptionKey) || !/^[0-9a-fA-F]{64}$/.test(hmacKey)) {
    return json({ ok: false, error: 'crypto_not_configured' }, 503)
  }

  const service = createServiceClient()
  const { data: batch, error: batchError } = await service
    .from('gift_card_batches')
    .select('id,batch_reference,status,metadata,variant_id')
    .eq('id', input.batchId)
    .maybeSingle()

  if (batchError || !batch || batch.status !== 'approved' ||
      batch.variant_id !== QA_VARIANT_ID || batch.metadata?.preview_only !== true ||
      batch.metadata?.contains_real_codes !== false || batch.metadata?.purpose !== 'QA_ONLY') {
    return json({ ok: false, error: 'approved_preview_qa_batch_not_found' }, 409)
  }

  try {
    const payload = normalizedCodes.map((code) => {
      const encrypted = encryptWalletCardCode(code)
      return {
        codeHmac: hashWalletCardCode(code),
        codeLast4: code.slice(-4),
        ciphertextHex: encrypted.ciphertext.slice(2),
        nonceHex: encrypted.nonce.slice(2),
        keyVersion: encrypted.keyVersion,
      }
    })

    const { data: inserted, error: ingestError } = await service.rpc('ingest_gift_card_inventory', {
      p_batch_id: batch.id,
      p_cards: payload,
    })

    if (ingestError || inserted !== payload.length) {
      // Never log or return submitted codes, hashes, ciphertext, or database payloads.
      const duplicate = ingestError?.code === '23505'
      return json({ ok: false, error: duplicate ? 'duplicate_inventory_code' : 'inventory_import_failed' }, duplicate ? 409 : 503)
    }

    // Newly ingested cards intentionally remain quarantined; activation is a separate reviewed action.
    return json({
      ok: true,
      batchReference: batch.batch_reference,
      encryptedCardsCreated: inserted,
      status: 'quarantined',
      plaintextCodesReturned: false,
    }, 201)
  } catch {
    return json({ ok: false, error: 'inventory_import_failed' }, 503)
  }
}
