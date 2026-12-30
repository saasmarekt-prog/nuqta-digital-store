import { NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SANDBOX_BASE = 'https://myapp.wasmou.net/api/sandbox/v1/client'

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } })
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
async function callSandbox(path: string, apiKey: string, init: RequestInit = {}) {
  const response = await fetch(`${SANDBOX_BASE}${path}`, {
    ...init,
    headers: { 'X-Api-Key': apiKey, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })
  const payload: unknown = await response.json().catch(() => null)
  const sandbox = response.headers.get('x-sandbox')?.toLowerCase() === 'true' || (isRecord(payload) && payload.sandbox === true)
  return { response, payload, sandbox }
}
async function authorize() {
  if (process.env.VERCEL_ENV !== 'preview') return { error: reply({ ok: false, error: 'preview_only' }, 404) }
  const session = await createSessionClient()
  const { data: { user }, error } = await session.auth.getUser()
  if (error || !user) return { error: reply({ ok: false, error: 'unauthorized' }, 401) }
  const { data: admin, error: adminError } = await session.rpc('current_user_is_admin')
  if (adminError || admin !== true) return { error: reply({ ok: false, error: 'forbidden' }, 403) }
  const base = (process.env.WASMOU_BASE_URL ?? '').replace(/\/+$/, '')
  const key = process.env.WASMOU_API_KEY?.trim() ?? ''
  if (base !== SANDBOX_BASE || !key.startsWith('sbx_')) return { error: reply({ ok: false, error: 'sandbox_not_configured' }, 503) }
  return { key }
}
function orderIdFrom(result: Awaited<ReturnType<typeof callSandbox>>) {
  if (!result.sandbox || !result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' || !isRecord(result.payload.data)) return null
  const ids = result.payload.data.order_ids
  return Array.isArray(ids) && ids.length === 1 && typeof ids[0] === 'string' ? ids[0] : null
}
export async function POST(request: Request) {
  const auth = await authorize()
  if ('error' in auth) return auth.error
  let body: unknown
  try { body = await request.json() } catch { return reply({ ok: false, error: 'invalid_json' }, 400) }
  if (!isRecord(body)) return reply({ ok: false, error: 'invalid_body' }, 400)

  if (body.action === 'purchase' || body.action === 'idempotency') {
    const variantId = body.variantId
    const scenario = body.action === 'idempotency' ? 'success' : body.scenario
    if (!(typeof variantId === 'string' && /^\d{1,20}$/.test(variantId)) && !(typeof variantId === 'number' && Number.isSafeInteger(variantId) && variantId > 0)) return reply({ ok: false, error: 'invalid_variant' }, 400)
    if (!['success', 'out_of_stock', 'invalid_player', 'timeout'].includes(String(scenario))) return reply({ ok: false, error: 'invalid_scenario' }, 400)
    try {
      const [account, balance] = await Promise.all([callSandbox('/account', auth.key), callSandbox('/balance', auth.key)])
      if (!account.response.ok || !balance.response.ok || !account.sandbox || !balance.sandbox) return reply({ ok: false, error: 'sandbox_preflight_failed' }, 502)
      const reference = `NUQTA-SBX-${crypto.randomUUID()}`
      const payload: Record<string, unknown> = { quantity: 1, reference }
      if (scenario === 'out_of_stock') payload['0'] = 'FAIL'
      if (scenario === 'invalid_player') payload['0'] = '0000'
      if (scenario === 'timeout') payload['0'] = 'TIMEOUT'
      const send = () => callSandbox(`/products/purchase/${variantId}`, auth.key, { method: 'POST', headers: { 'Idempotency-Key': reference }, body: JSON.stringify(payload) })
      const first = await send()
      const firstId = orderIdFrom(first)
      if (!firstId) return reply({ ok: false, error: first.sandbox ? 'sandbox_purchase_rejected' : 'purchase_sandbox_not_confirmed', httpStatus: first.response.status }, 502)
      if (body.action === 'idempotency') {
        const second = await send()
        const secondId = orderIdFrom(second)
        if (!secondId) return reply({ ok: false, error: second.sandbox ? 'sandbox_duplicate_request_rejected' : 'duplicate_sandbox_not_confirmed', httpStatus: second.response.status }, 502)
        return reply({ ok: true, sandbox: true, reference, orderId: firstId, secondOrderId: secondId, sameOrder: firstId === secondId, duplicate: isRecord(second.payload) && isRecord(second.payload.data) && second.payload.data.duplicate === true })
      }
      const data = isRecord(first.payload) && isRecord(first.payload.data) ? first.payload.data : null
      return reply({ ok: true, sandbox: true, reference, orderId: firstId, duplicate: data?.duplicate === true, scenario: String(scenario) })
    } catch {
      return reply({ ok: false, error: 'sandbox_request_failed' }, 502)
    }
  }

  if (body.action === 'check') {
    const orderId = body.orderId
    if (typeof orderId !== 'string' || !/^sbx[\w-]{5,80}$/i.test(orderId)) return reply({ ok: false, error: 'invalid_order_id' }, 400)
    try {
      const result = await callSandbox(`/products/order/${encodeURIComponent(orderId)}`, auth.key)
      if (!result.sandbox) return reply({ ok: false, error: 'order_sandbox_not_confirmed' }, 502)
      if (!result.response.ok || !isRecord(result.payload) || !isRecord(result.payload.data)) return reply({ ok: false, error: 'sandbox_order_read_failed' }, 502)
      const order = result.payload.data
      const failure = isRecord(order.failure) ? order.failure : null
      return reply({ ok: true, sandbox: true, order: {
        orderId: typeof order.order_id === 'string' ? order.order_id : orderId,
        status: typeof order.status === 'string' ? order.status : 'unknown',
        hasKey: order.has_key === true,
        price: typeof order.price === 'number' || typeof order.price === 'string' ? order.price : null,
        currency: typeof order.currency === 'string' ? order.currency : 'USD',
        failureCode: typeof failure?.code === 'string' ? failure.code : null,
        failureMessage: typeof failure?.message === 'string' ? failure.message : null,
        reference: typeof order.reference === 'string' ? order.reference : null,
      } })
    } catch {
      return reply({ ok: false, error: 'sandbox_order_check_failed' }, 502)
    }
  }
  return reply({ ok: false, error: 'unsupported_action' }, 400)
}
