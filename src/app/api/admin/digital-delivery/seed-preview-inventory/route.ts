import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { encryptWalletCardCode, hashWalletCardCode } from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' },
  })
}

function makeSyntheticCode() {
  return 'NQTEST' + randomBytes(16).toString('hex').toUpperCase()
}

export async function POST(request: NextRequest) {
  // This route must never run on Production, even for an administrator.
  if (process.env.VERCEL_ENV !== 'preview') return json({ ok: false, error: 'preview_only' }, 404)

  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) return json({ ok: false, error: 'invalid_origin' }, 403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false, error: 'invalid_origin' }, 403)

  const session = await createSessionClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const encryptionKey = process.env.WALLET_CARD_ENCRYPTION_KEY?.trim() ?? ''
  const hmacKey = process.env.WALLET_CARD_HMAC_SECRET?.trim() ?? ''
  if (!/^[0-9a-fA-F]{64}$/.test(encryptionKey) || !/^[0-9a-fA-F]{64}$/.test(hmacKey)) {
    return json({ ok: false, error: 'digital_card_crypto_not_configured' }, 503)
  }

  const service = createServiceClient()
  const { data: batch, error: batchError } = await service
    .from('gift_card_batches')
    .select('id,batch_reference,status,metadata,variant_id')
    .eq('batch_reference', 'NUQTA-QA-CART-BATCH-2026')
    .eq('status', 'approved')
    .maybeSingle()

  if (batchError || !batch || batch.variant_id !== 'fd51852f-a4f1-4283-ba18-472d6b041f0f' ||
      batch.metadata?.preview_only !== true || batch.metadata?.contains_real_codes !== false ||
      batch.metadata?.purpose !== 'QA_ONLY') {
    return json({ ok: false, error: 'approved_preview_qa_batch_not_found' }, 409)
  }

  // The known QA batch starts with exactly three placeholder cards. Refuse repeat runs.
  const { count: existingCardCount, error: countError } = await service
    .from('gift_cards')
    .select('id', { count: 'exact', head: true })
    .eq('batch_id', batch.id)
  if (countError || existingCardCount !== 3) {
    return json({ ok: false, error: 'qa_batch_already_modified_or_unexpected' }, 409)
  }

  const codes = Array.from({ length: 2 }, makeSyntheticCode)
  const payload = codes.map((code) => {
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
    return json({ ok: false, error: 'synthetic_inventory_ingest_failed' }, 503)
  }

  const hashes = payload.map((item) => item.codeHmac)
  const { data: activated, error: activateError } = await service
    .from('gift_cards')
    .update({ status: 'available' })
    .eq('batch_id', batch.id)
    .eq('status', 'quarantined')
    .in('code_hmac', hashes)
    .select('id')

  if (activateError || !Array.isArray(activated) || activated.length !== payload.length) {
    // Fail closed: any cards that could not be safely activated remain quarantined.
    return json({ ok: false, error: 'synthetic_inventory_activation_failed', ingested: payload.length }, 503)
  }

  return json({
    ok: true,
    mode: 'preview_synthetic_only',
    batchReference: batch.batch_reference,
    encryptedCardsCreated: payload.length,
    cardsActivated: activated.length,
    plaintextCodesReturned: false,
  }, 201)
}
