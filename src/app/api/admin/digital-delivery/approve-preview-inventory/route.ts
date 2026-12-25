import { NextRequest, NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' },
  })
}

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== 'preview') return json({ ok: false, error: 'preview_only' }, 404)

  const origin = request.headers.get('origin')
  if (!origin || origin !== request.nextUrl.origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ ok: false, error: 'invalid_origin' }, 403)
  }

  let body: unknown
  try {
    const raw = await request.text()
    if (raw.length > 8_000) return json({ ok: false, error: 'invalid_request' }, 413)
    body = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ ok: false, error: 'invalid_request' }, 400)
  const input = body as { batchId?: unknown; cardIds?: unknown; confirm?: unknown }
  if (typeof input.batchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.batchId) ||
      !Array.isArray(input.cardIds) || input.cardIds.length < 1 || input.cardIds.length > 50 ||
      !input.cardIds.every((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) ||
      input.confirm !== true) {
    return json({ ok: false, error: 'invalid_request' }, 400)
  }
  if (new Set(input.cardIds).size !== input.cardIds.length) return json({ ok: false, error: 'duplicate_cards' }, 400)

  const session = await createSessionClient()
  const { data: { user }, error: authError } = await session.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)
  const { data: isAdmin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const service = createServiceClient()
  const { data: approved, error } = await service.rpc('approve_preview_qa_gift_cards', {
    p_batch_id: input.batchId,
    p_card_ids: input.cardIds,
    p_actor_user_id: user.id,
  })
  if (error || approved !== input.cardIds.length) {
    return json({ ok: false, error: 'approval_rejected' }, 409)
  }

  return json({ ok: true, approvedCount: approved, status: 'available', plaintextCodesReturned: false }, 200)
}
