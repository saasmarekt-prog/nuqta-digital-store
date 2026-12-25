import { NextRequest, NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) return json({ ok: false, error: 'invalid_origin' }, 403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false, error: 'invalid_origin' }, 403)

  const session = await createSessionClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)
  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const parsed = await readJsonLimited<{ reference?: unknown }>(request, 8 * 1024)
  if (!parsed.ok) return json({ ok: false, error: parsed.reason === 'payload_too_large' ? 'payload_too_large' : 'invalid_request' }, parsed.reason === 'payload_too_large' ? 413 : 400)
  const body = parsed.data
  if (typeof body.reference !== 'string' || !/^NQW-(?:[A-F0-9]{16}|T-[A-F0-9]{12})$/i.test(body.reference)) {
    return json({ ok: false, error: 'invalid_reference' }, 400)
  }

  const service = createServiceClient()
  const { data, error } = await service.from('wallet_topup_cards')
    .update({ status: 'sold', sold_at: new Date().toISOString() })
    .eq('card_reference', body.reference)
    .eq('status', 'draft')
    .select('card_reference,status')
    .maybeSingle()
  if (error) return json({ ok: false, error: 'activation_failed' }, 500)
  if (!data) return json({ ok: false, error: 'card_not_draft' }, 409)
  return json({ ok: true, status: data.status, reference: data.card_reference })
}
