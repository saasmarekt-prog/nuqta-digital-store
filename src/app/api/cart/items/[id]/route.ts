import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { readJsonLimited } from '@/lib/security/read-json-limited'

export const dynamic = 'force-dynamic'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}

function validOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  return (!origin || origin === request.nextUrl.origin)
    && request.headers.get('sec-fetch-site') !== 'cross-site'
}

async function getSession() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { supabase, user: null }
  return { supabase, user }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!validOrigin(request)) return json({ ok: false, error: 'invalid_origin' }, 403)
  const { id } = await context.params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return json({ ok: false, error: 'invalid_id' }, 400)
  const { supabase, user } = await getSession()
  if (!user) return json({ ok: false, error: 'unauthorized' }, 401)

  const parsed = await readJsonLimited<{ quantity?: unknown }>(request, 4 * 1024)
  if (!parsed.ok) return json({ ok: false, error: parsed.reason === 'payload_too_large' ? 'payload_too_large' : 'invalid_request' }, parsed.reason === 'payload_too_large' ? 413 : 400)
  const body = parsed.data
  if (!Number.isInteger(body.quantity) || Number(body.quantity) < 1 || Number(body.quantity) > 20) return json({ ok: false, error: 'invalid_quantity' }, 400)

  const { data, error } = await supabase.from('cart_items')
    .update({ quantity: Number(body.quantity), updated_at: new Date().toISOString() })
    .eq('id', id).eq('user_id', user.id)
    .select('id,quantity').maybeSingle()
  if (error) return json({ ok: false, error: 'cart_update_failed' }, 500)
  if (!data) return json({ ok: false, error: 'item_not_found' }, 404)
  return json({ ok: true, item: data })
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!validOrigin(request)) return json({ ok: false, error: 'invalid_origin' }, 403)
  const { id } = await context.params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return json({ ok: false, error: 'invalid_id' }, 400)
  const { supabase, user } = await getSession()
  if (!user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data, error } = await supabase.from('cart_items')
    .delete().eq('id', id).eq('user_id', user.id).select('id').maybeSingle()
  if (error) return json({ ok: false, error: 'cart_delete_failed' }, 500)
  if (!data) return json({ ok: false, error: 'item_not_found' }, 404)
  return json({ ok: true })
}
