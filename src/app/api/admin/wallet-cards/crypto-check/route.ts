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

  try {
    const probeCode = 'NUQTA-CRYPTO-CHECK-2026'
    const encrypted = encryptWalletCardCode(probeCode)
    const decrypted = decryptWalletCardCode(encrypted)
    const digest = hashWalletCardCode(probeCode)
    const valid = verifyWalletCardCode(probeCode, digest)

    if (decrypted !== probeCode || !valid) {
      return NextResponse.json({ ok: false, error: 'crypto_self_test_failed' }, { status: 500 })
    }

    return NextResponse.json({
      ok: true,
      algorithm: 'AES-256-GCM',
      fingerprint: 'HMAC-SHA-256',
      roundTrip: true,
      constantTimeVerification: true,
      keyVersion: encrypted.keyVersion,
      serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    })
  } catch {
    return NextResponse.json({
      ok: false,
      error: 'crypto_configuration_or_self_test_failed',
      serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    }, { status: 503 })
  }
}
