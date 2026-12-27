import { createSign, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string }

function safeInternalPath(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/notifications'
  try {
    const parsed = new URL(value, 'https://nuqta.invalid')
    if (parsed.origin !== 'https://nuqta.invalid') return '/notifications'
    return parsed.pathname + parsed.search + parsed.hash
  } catch { return '/notifications' }
}

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

async function getAccessToken(account: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000)
  const unsigned = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: account.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })
  const signer = createSign('RSA-SHA256')
  signer.update(unsigned)
  const assertion = unsigned + '.' + signer.sign(account.private_key, 'base64url')
  const response = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('firebase_oauth_failed')
  const result = await response.json() as { access_token?: string }
  if (!result.access_token) throw new Error('firebase_oauth_token_missing')
  return result.access_token
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.SUPABASE_PUSH_WEBHOOK_SECRET
  const suppliedSecret = request.headers.get('x-nuqta-push-secret') || ''
  if (!expectedSecret || suppliedSecret.length !== expectedSecret.length ||
      !timingSafeEqual(Buffer.from(suppliedSecret), Buffer.from(expectedSecret))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  let payload: { type?: string; table?: string; record?: { id?: string; user_id?: string } }
  try { payload = await request.json() as typeof payload } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  if (payload.type !== 'INSERT' || payload.table !== 'notifications' ||
      !payload.record?.id || !/^[0-9a-f-]{36}$/i.test(payload.record.id)) {
    return NextResponse.json({ error: 'invalid_webhook_payload' }, { status: 400 })
  }

  const service = createServiceClient()
  const { data: notice } = await service.from('notifications')
    .select('id,user_id,title,body,action_url')
    .eq('id', payload.record.id)
    .eq('user_id', payload.record.user_id || '')
    .maybeSingle()
  if (!notice) return NextResponse.json({ error: 'notification_not_found' }, { status: 404 })
  const { data: devices, error: devicesError } = await service.from('push_devices')
    .select('fcm_token').eq('user_id', notice.user_id)
  if (devicesError) return NextResponse.json({ error: 'device_lookup_failed' }, { status: 500 })
  if (!devices?.length) return NextResponse.json({ ok: true, sent: 0 })

  const { error: claimError } = await service.from('push_delivery_events')
    .insert({ notification_id: notice.id, user_id: notice.user_id, status: 'processing' })
  if (claimError) {
    if (claimError.code === '23505') return NextResponse.json({ ok: true, sent: 0, duplicate: true })
    return NextResponse.json({ error: 'push_delivery_claim_failed' }, { status: 500 })
  }

  const rawAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!rawAccount) {
    await service.from('push_delivery_events').delete().eq('notification_id', notice.id)
    return NextResponse.json({ error: 'push_not_configured' }, { status: 503 })
  }

  try {
    const account = JSON.parse(rawAccount) as ServiceAccount
    if (!account.project_id || !account.client_email || !account.private_key) throw new Error('invalid_service_account')
    const accessToken = await getAccessToken(account)
    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`
    const data = { url: safeInternalPath(notice.action_url), tag: notice.id }
    let sent = 0
    let failed = 0
    const invalidTokens: string[] = []
    for (const device of devices) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: device.fcm_token,
            notification: { title: notice.title, body: notice.body },
            data,
            webpush: { fcmOptions: { link: new URL(data.url, request.nextUrl.origin).toString() } },
          },
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      })
      if (response.ok) sent++
      else {
        failed++;
        const failure = await response.json().catch(() => ({})) as { error?: { details?: Array<{ errorCode?: string }> } }
        if (failure.error?.details?.some(item => item.errorCode === 'UNREGISTERED')) invalidTokens.push(device.fcm_token)
      }
    }
    if (invalidTokens.length) {
      await service.from('push_devices').delete().in('fcm_token', invalidTokens)
    }
    await service.from('push_delivery_events').update({
      status: sent > 0 ? (failed > 0 ? 'partial' : 'sent') : 'failed', sent_count: sent, failed_count: failed, updated_at: new Date().toISOString(),
    }).eq('notification_id', notice.id)
    return NextResponse.json({ ok: sent > 0, sent, failed, removedInvalidTokens: invalidTokens.length }, { status: sent > 0 ? 200 : 502 })
  } catch {
    await service.from('push_delivery_events').delete().eq('notification_id', notice.id)
    return NextResponse.json({ error: 'push_delivery_failed' }, { status: 502 })
  }
}
