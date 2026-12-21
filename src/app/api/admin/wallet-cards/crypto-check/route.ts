import { NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import {
  encryptWalletCardCode,
  decryptWalletCardCode,
  hashWalletCardCode,
  verifyWalletCardCode,
} from '@/lib/security/wallet-card-crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function keyStatus(name: 'WALLET_CARD_HMAC_SECRET' | 'WALLET_CARD_ENCRYPTION_KEY') {
  const value = process.env[name]?.trim() || ''
  return {
    configured: value.length > 0,
    validFormat: /^[0-9a-fA-F]{64}$/.test(value),
    length: value.length,
  }
}

export async function GET() {
  const sessionClient = await createSessionClient()
  const { data: { user }, error: authError } = await sessionClient.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const { data: isAdmin, error: adminError } = await sessionClient.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) {
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 })
  }

  const diagnostics = {
    hmacKey: keyStatus('WALLET_CARD_HMAC_SECRET'),
    encryptionKey: keyStatus('WALLET_CARD_ENCRYPTION_KEY'),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  }

  let stage = 'encrypt'
  try {
    const probeCode = 'NUQTA-CRYPTO-CHECK-2026'
    const encrypted = encryptWalletCardCode(probeCode)

    stage = 'decrypt'
    const decrypted = decryptWalletCardCode(encrypted)
    if (decrypted !== probeCode) {
      return NextResponse.json({ ok: false, error: 'crypto_round_trip_mismatch', ...diagnostics }, { status: 500 })
    }

    stage = 'hmac'
    const digest = hashWalletCardCode(probeCode)

    stage = 'verify'
    const valid = verifyWalletCardCode(probeCode, digest)
    if (!valid) {
      return NextResponse.json({ ok: false, error: 'crypto_hmac_verification_failed', ...diagnostics }, { status: 500 })
    }

    return NextResponse.json({
      ok: true,
      algorithm: 'AES-256-GCM',
      fingerprint: 'HMAC-SHA-256',
      roundTrip: true,
      constantTimeVerification: true,
      keyVersion: encrypted.keyVersion,
      ...diagnostics,
    })
  } catch {
    return NextResponse.json({
      ok: false,
      error: 'crypto_self_test_failed',
      failedStage: stage,
      ...diagnostics,
    }, { status: 503 })
  }
}
