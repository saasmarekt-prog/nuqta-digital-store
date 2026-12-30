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
function balanceFrom(result: Awaited<ReturnType<typeof callSandbox>>) {
  if (!result.sandbox || !result.response.ok || !isRecord(result.payload) || !isRecord(result.payload.data)) return null
  const value = result.payload.data.balance
  return typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null
}
async function getBalance(key: string) {
  const result = await callSandbox('/balance', key)
  return balanceFrom(result)
}
async function getOrder(orderId: string, key: string) {
  const result = await callSandbox(`/products/order/${encodeURIComponent(orderId)}`, key)
  if (!result.sandbox || !result.response.ok || !isRecord(result.payload) || !isRecord(result.payload.data)) return null
  const data = result.payload.data
  const failure = isRecord(data.failure) ? data.failure : null
  return {
    orderId: typeof data.order_id === 'string' ? data.order_id : orderId,
    status: typeof data.status === 'string' ? data.status : 'unknown',
    hasKey: data.has_key === true,
    price: typeof data.price === 'number' ? data.price : typeof data.price === 'string' ? Number(data.price) : null,
    currency: typeof data.currency === 'string' ? data.currency : 'USD',
    failureCode: typeof failure?.code === 'string' ? failure.code : null,
    failureMessage: typeof failure?.message === 'string' ? failure.message : null,
    reference: typeof data.reference === 'string' ? data.reference : null,
  }
}
export async function POST(request: Request) {
  const auth = await authorize()
  if ('error' in auth) return auth.error
  let body: unknown
  try { body = await request.json() } catch { return reply({ ok: false, error: 'invalid_json' }, 400) }
  if (!isRecord(body)) return reply({ ok: false, error: 'invalid_body' }, 400)

  if (body.action === 'purchase' || body.action === 'idempotency' || body.action === 'refund' || body.action === 'concurrency') {
    const variantId = body.variantId
    const scenario = body.action === 'idempotency' || body.action === 'refund' || body.action === 'concurrency' ? 'success' : body.scenario
    if (!(typeof variantId === 'string' && /^\d{1,20}$/.test(variantId)) && !(typeof variantId === 'number' && Number.isSafeInteger(variantId) && variantId > 0)) return reply({ ok: false, error: 'invalid_variant' }, 400)
    if (!['success', 'out_of_stock', 'invalid_player', 'timeout'].includes(String(scenario))) return reply({ ok: false, error: 'invalid_scenario' }, 400)
    try {
      const [account, balance] = await Promise.all([callSandbox('/account', auth.key), callSandbox('/balance', auth.key)])
      const balanceBefore = balanceFrom(balance)
      if (!account.response.ok || !balance.response.ok || !account.sandbox || !balance.sandbox || balanceBefore === null) return reply({ ok: false, error: 'sandbox_preflight_failed' }, 502)
      if (body.action === 'concurrency') {
        const balanceBefore = balanceFrom(balance)
        if (balanceBefore === null) return reply({ ok: false, error: 'sandbox_balance_unavailable' }, 502)
        const jobs = await Promise.all(Array.from({ length: 3 }, async () => {
          const reference = `NUQTA-SBX-${crypto.randomUUID()}`
          const payload = { quantity: 1, reference, '0': 'FAIL' }
          const result = await callSandbox(`/products/purchase/${variantId}`, auth.key, {
            method: 'POST',
            headers: { 'Idempotency-Key': reference },
            body: JSON.stringify(payload),
          })
          return { reference, orderId: orderIdFrom(result), sandbox: result.sandbox, httpStatus: result.response.status }
        }))
        if (jobs.some(job => !job.orderId || !job.sandbox)) {
          return reply({ ok: false, error: 'sandbox_concurrent_purchase_incomplete', requests: jobs.map(job => ({ reference: job.reference, orderId: job.orderId, sandbox: job.sandbox, httpStatus: job.httpStatus })) }, 502)
        }
        const ids = jobs.map(job => job.orderId as string)
        const references = jobs.map(job => job.reference)
        const uniqueOrderIds = new Set(ids).size === 3
        const uniqueReferences = new Set(references).size === 3
        if (!uniqueOrderIds || !uniqueReferences) {
          return reply({ ok: false, error: 'sandbox_concurrency_not_unique', uniqueOrderIds, uniqueReferences, requests: jobs.map(job => ({ reference: job.reference, orderId: job.orderId })) }, 502)
        }
        await new Promise(resolve => setTimeout(resolve, 4500))
        const firstReads = await Promise.all(ids.map(id => getOrder(id, auth.key)))
        if (firstReads.some(order => !order)) return reply({ ok: false, error: 'sandbox_concurrent_order_read_failed', orderIds: ids }, 502)
        const balanceAfterRefunds = await getBalance(auth.key)
        if (balanceAfterRefunds === null) return reply({ ok: false, error: 'sandbox_concurrent_balance_unavailable', orderIds: ids }, 502)
        const secondReads = await Promise.all(ids.map(id => getOrder(id, auth.key)))
        if (secondReads.some(order => !order)) return reply({ ok: false, error: 'sandbox_concurrent_repeat_read_failed', orderIds: ids }, 502)
        const balanceAfterRepeatReads = await getBalance(auth.key)
        if (balanceAfterRepeatReads === null) return reply({ ok: false, error: 'sandbox_concurrent_repeat_balance_unavailable', orderIds: ids }, 502)
        const allFailedWithoutKeys = firstReads.every(order => order?.status === 'failed' && order.hasKey === false)
        const allReferencesMatch = firstReads.every((order, index) => order?.reference === references[index])
        const allRepeatReadsStable = secondReads.every((order, index) => order?.status === firstReads[index]?.status && order?.hasKey === firstReads[index]?.hasKey)
        const refundDelta = balanceAfterRefunds - balanceBefore
        const balanceStableAfterRepeatReads = Math.abs(balanceAfterRepeatReads - balanceAfterRefunds) < 0.000001
        return reply({
          ok: true, sandbox: true, concurrency: 3, uniqueOrderIds, uniqueReferences,
          allFailedWithoutKeys, allReferencesMatch, allRepeatReadsStable, balanceStableAfterRepeatReads,
          balanceBefore, balanceAfterRefunds, balanceAfterRepeatReads, refundDelta,
          requests: firstReads.map((order, index) => ({
            orderId: order?.orderId, reference: references[index], status: order?.status,
            hasKey: order?.hasKey, failureCode: order?.failureCode, price: order?.price, currency: order?.currency,
            sandbox: jobs[index]?.sandbox === true, httpStatus: jobs[index]?.httpStatus,
          })),
        })
      }
      const reference = `NUQTA-SBX-${crypto.randomUUID()}`
      const payload: Record<string, unknown> = { quantity: 1, reference }
      if (scenario === 'out_of_stock' || body.action === 'refund') payload['0'] = 'FAIL'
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
      if (body.action === 'refund') {
        const balanceAfterPurchase = await getBalance(auth.key)
        if (balanceAfterPurchase === null) return reply({ ok: false, error: 'sandbox_balance_after_purchase_unavailable', orderId: firstId, reference }, 502)
        await new Promise(resolve => setTimeout(resolve, 4000))
        const firstRead = await getOrder(firstId, auth.key)
        if (!firstRead) return reply({ ok: false, error: 'sandbox_refund_order_read_failed', orderId: firstId, reference }, 502)
        const balanceAfterRefund = await getBalance(auth.key)
        if (balanceAfterRefund === null) return reply({ ok: false, error: 'sandbox_balance_after_refund_unavailable', orderId: firstId, reference }, 502)
        const secondRead = await getOrder(firstId, auth.key)
        const balanceAfterRepeatRead = await getBalance(auth.key)
        if (!secondRead || balanceAfterRepeatRead === null) return reply({ ok: false, error: 'sandbox_repeat_read_check_failed', orderId: firstId, reference }, 502)
        const refundDelta = balanceAfterRefund - balanceAfterPurchase
        const refundRestored = firstRead.status === 'failed' && firstRead.hasKey === false && refundDelta > 0 && (firstRead.price === null || Math.abs(refundDelta - firstRead.price) < 0.000001)
        const repeatReadNoExtraRefund = Math.abs(balanceAfterRepeatRead - balanceAfterRefund) < 0.000001
        return reply({ ok: true, sandbox: true, reference, orderId: firstId, orderStatus: firstRead.status, hasKey: firstRead.hasKey, failureCode: firstRead.failureCode, price: firstRead.price, currency: firstRead.currency, balanceBefore, balanceAfterPurchase, balanceAfterRefund, balanceAfterRepeatRead, refundDelta, refundRestored, repeatReadNoExtraRefund, secondReadStatus: secondRead.status })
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
      const order = await getOrder(orderId, auth.key)
      if (!order) return reply({ ok: false, error: 'sandbox_order_check_failed' }, 502)
      return reply({ ok: true, sandbox: true, order })
    } catch {
      return reply({ ok: false, error: 'sandbox_order_check_failed' }, 502)
    }
  }
  return reply({ ok: false, error: 'unsupported_action' }, 400)
}
