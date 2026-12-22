import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { encryptGiftCardCode } from '@/lib/security/gift-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function readJsonLimited(request: NextRequest, limit: number): Promise<unknown> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel()
      throw new Error('payload_too_large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return JSON.parse(new TextDecoder().decode(bytes))
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  if (process.env.GIFT_CARD_IMPORT_ENABLED !== 'true') {
    return json({ ok: false, error: 'gift_card_import_not_enabled' }, 503)
  }

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 131072) return json({ ok: false, error: 'payload_too_large' }, 413)

  const session = await createClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'admin_required' }, 403)

  const body = await readJsonLimited(request, 131072).catch(() => null) as { batchId?: unknown; codes?: unknown } | null
  if (typeof body?.batchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batchId) ||
      !Array.isArray(body.codes) || body.codes.length < 1 || body.codes.length > 100 ||
      body.codes.some(code => typeof code !== 'string')) {
    return json({ ok: false, error: 'invalid_inventory_import' }, 400)
  }

  const service = createServiceClient()
  const { data: batch, error: batchError } = await service.from('gift_card_batches')
    .select('id,status')
    .eq('id', body.batchId)
    .maybeSingle()

  if (batchError || !batch) return json({ ok: false, error: 'batch_not_found' }, 404)
  if (!['approved', 'active'].includes(batch.status)) {
    return json({ ok: false, error: 'batch_not_approved' }, 409)
  }

  try {
    const seen = new Set<string>()
    const encrypted = body.codes.map((rawCode: string) => {
      const item = encryptGiftCardCode(rawCode)
      if (seen.has(item.codeHmac)) throw new Error('duplicate_code_in_request')
      seen.add(item.codeHmac)
      return {
        codeHmac: item.codeHmac,
        codeLast4: item.codeLast4,
        ciphertextHex: item.ciphertext.toString('hex'),
        nonceHex: item.nonce.toString('hex'),
        keyVersion: item.keyVersion,
      }
    })

    const { data: inserted, error: insertError } = await service.rpc('ingest_gift_card_inventory', {
      p_batch_id: body.batchId,
      p_cards: encrypted,
    })

    if (insertError) {
      const message = insertError.message || ''
      if (message.includes('duplicate key') || message.includes('gift_cards_code_hmac_key')) {
        return json({ ok: false, error: 'duplicate_card_code' }, 409)
      }
      if (message.includes('gift_card_batch_not_approved')) {
        return json({ ok: false, error: 'batch_not_approved' }, 409)
      }
      return json({ ok: false, error: 'inventory_import_failed' }, 500)
    }

    return json({ ok: true, imported: Number(inserted), status: 'quarantined' }, 201)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'duplicate_code_in_request') {
      return json({ ok: false, error: 'duplicate_code_in_request' }, 409)
    }
    if (message.includes('GIFT_CARD_')) {
      return json({ ok: false, error: 'gift_card_encryption_not_configured' }, 503)
    }
    return json({ ok: false, error: 'invalid_gift_card_code' }, 400)
  }
}
