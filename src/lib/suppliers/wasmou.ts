import 'server-only'

const SANDBOX_BASE = 'https://myapp.wasmou.net/api/sandbox/v1/client'
const PRODUCTION_BASE = 'https://api.wasmou.net/api'

export type WasmouOrder = {
  orderId: string
  status: 'processing' | 'completed' | 'delivered' | 'failed' | 'refunded' | 'canceled' | 'unknown'
  hasKey: boolean
  key: string | null
  price: number | null
  currency: string | null
  reference: string | null
  failure: { code: string | null; message: string | null } | null
}

type JsonRecord = Record<string, unknown>
type ApiResult = { response: Response; payload: unknown; sandbox: boolean }

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function configuredTarget() {
  const base = (process.env.WASMOU_BASE_URL ?? '').replace(/\\/+$/, '')
  const key = process.env.WASMOU_API_KEY?.trim() ?? ''
  if (base === SANDBOX_BASE && key.startsWith('sbx_')) return { base, key, sandbox: true }
  if (base === PRODUCTION_BASE && key && !key.startsWith('sbx_')) return { base, key, sandbox: false }
  throw new Error('wasmou_environment_mismatch')
}

async function request(path: string, init: RequestInit = {}): Promise<ApiResult> {
  const target = configuredTarget()
  const response = await fetch(`${target.base}${path}`, {
    ...init,
    headers: {
      'X-Api-Key': target.key,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })
  const payload: unknown = await response.json().catch(() => null)
  const sandbox = response.headers.get('x-sandbox')?.toLowerCase() === 'true' ||
    (isRecord(payload) && payload.sandbox === true)
  if (target.sandbox && !sandbox) throw new Error('wasmou_sandbox_not_confirmed')
  if (!target.sandbox && sandbox) throw new Error('wasmou_environment_mismatch')
  return { response, payload, sandbox }
}

/**
 * A purchase is deliberately never retried here. The caller must persist its
 * idempotency reference before calling and reconcile the same reference after
 * an ambiguous network outcome; issuing a fresh reference could double-buy.
 */
export async function purchaseWasmouVariant(input: {
  variantId: string
  quantity: number
  reference: string
  fields?: Record<string, string>
}) {
  if (!/^\\d{1,20}$/.test(input.variantId) ||
      !Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 5 ||
      !new RegExp('^[A-Za-z0-9_-]{12,100}) {
    throw new Error('invalid_wasmou_purchase_request')
  }
  const body: Record<string, unknown> = {
    ...(input.fields ?? {}),
    quantity: input.quantity,
    reference: input.reference,
  }
  const result = await request(`/products/purchase/${input.variantId}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': input.reference },
    body: JSON.stringify(body),
  })
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_purchase_rejected')
  }
  const ids = result.payload.data.order_ids
  if (!Array.isArray(ids) || ids.length !== input.quantity ||
      !ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) {
    throw new Error('wasmou_purchase_response_invalid')
  }
  return {
    orderIds: ids as string[],
    reference: typeof result.payload.data.reference === 'string' ? result.payload.data.reference : input.reference,
    sandbox: result.sandbox,
  }
}

/** Returns the key only to trusted server callers. Never serialize this object to a browser. */
export async function retrieveWasmouOrder(orderId: string): Promise<WasmouOrder> {
  if (!new RegExp('^[A-Za-z0-9_-]{5,100} throw new Error('invalid_wasmou_order_id')
  const result = await request(`/products/order/${encodeURIComponent(orderId)}`)
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_order_retrieval_failed')
  }
  const data = result.payload.data
  const failure = isRecord(data.failure) ? data.failure : null
  const status = typeof data.status === 'string' &&
    ['processing', 'completed', 'delivered', 'failed', 'refunded', 'canceled'].includes(data.status)
    ? data.status as WasmouOrder['status'] : 'unknown'
  const key = typeof data.key === 'string' && data.key.trim() ? data.key : null
  return {
    orderId: typeof data.order_id === 'string' ? data.order_id : orderId,
    status,
    hasKey: data.has_key === true && key !== null,
    key,
    price: typeof data.price === 'number' && Number.isFinite(data.price)
      ? data.price
      : typeof data.price === 'string' && Number.isFinite(Number(data.price)) ? Number(data.price) : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    reference: typeof data.reference === 'string' ? data.reference : null,
    failure: failure ? {
      code: typeof failure.code === 'string' ? failure.code : null,
      message: typeof failure.message === 'string' ? failure.message.slice(0, 500) : null,
    } : null,
  }
}
).test(input.reference)) {
    throw new Error('invalid_wasmou_purchase_request')
  }
  const body: Record<string, unknown> = {
    ...(input.fields ?? {}),
    quantity: input.quantity,
    reference: input.reference,
  }
  const result = await request(`/products/purchase/${input.variantId}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': input.reference },
    body: JSON.stringify(body),
  })
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_purchase_rejected')
  }
  const ids = result.payload.data.order_ids
  if (!Array.isArray(ids) || ids.length !== input.quantity ||
      !ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) {
    throw new Error('wasmou_purchase_response_invalid')
  }
  return {
    orderIds: ids as string[],
    reference: typeof result.payload.data.reference === 'string' ? result.payload.data.reference : input.reference,
    sandbox: result.sandbox,
  }
}

/** Returns the key only to trusted server callers. Never serialize this object to a browser. */
export async function retrieveWasmouOrder(orderId: string): Promise<WasmouOrder> {
  if (!/^[A-Za-z0-9_-]{5,100}$/.test(orderId)) throw new Error('invalid_wasmou_order_id')
  const result = await request(`/products/order/${encodeURIComponent(orderId)}`)
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_order_retrieval_failed')
  }
  const data = result.payload.data
  const failure = isRecord(data.failure) ? data.failure : null
  const status = typeof data.status === 'string' &&
    ['processing', 'completed', 'delivered', 'failed', 'refunded', 'canceled'].includes(data.status)
    ? data.status as WasmouOrder['status'] : 'unknown'
  const key = typeof data.key === 'string' && data.key.trim() ? data.key : null
  return {
    orderId: typeof data.order_id === 'string' ? data.order_id : orderId,
    status,
    hasKey: data.has_key === true && key !== null,
    key,
    price: typeof data.price === 'number' && Number.isFinite(data.price)
      ? data.price
      : typeof data.price === 'string' && Number.isFinite(Number(data.price)) ? Number(data.price) : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    reference: typeof data.reference === 'string' ? data.reference : null,
    failure: failure ? {
      code: typeof failure.code === 'string' ? failure.code : null,
      message: typeof failure.message === 'string' ? failure.message.slice(0, 500) : null,
    } : null,
  }
}
).test(orderId)) throw new Error('invalid_wasmou_order_id')
  const result = await request(`/products/order/${encodeURIComponent(orderId)}`)
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_order_retrieval_failed')
  }
  const data = result.payload.data
  const failure = isRecord(data.failure) ? data.failure : null
  const status = typeof data.status === 'string' &&
    ['processing', 'completed', 'delivered', 'failed', 'refunded', 'canceled'].includes(data.status)
    ? data.status as WasmouOrder['status'] : 'unknown'
  const key = typeof data.key === 'string' && data.key.trim() ? data.key : null
  return {
    orderId: typeof data.order_id === 'string' ? data.order_id : orderId,
    status,
    hasKey: data.has_key === true && key !== null,
    key,
    price: typeof data.price === 'number' && Number.isFinite(data.price)
      ? data.price
      : typeof data.price === 'string' && Number.isFinite(Number(data.price)) ? Number(data.price) : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    reference: typeof data.reference === 'string' ? data.reference : null,
    failure: failure ? {
      code: typeof failure.code === 'string' ? failure.code : null,
      message: typeof failure.message === 'string' ? failure.message.slice(0, 500) : null,
    } : null,
  }
}
).test(input.reference)) {
    throw new Error('invalid_wasmou_purchase_request')
  }
  const body: Record<string, unknown> = {
    ...(input.fields ?? {}),
    quantity: input.quantity,
    reference: input.reference,
  }
  const result = await request(`/products/purchase/${input.variantId}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': input.reference },
    body: JSON.stringify(body),
  })
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_purchase_rejected')
  }
  const ids = result.payload.data.order_ids
  if (!Array.isArray(ids) || ids.length !== input.quantity ||
      !ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) {
    throw new Error('wasmou_purchase_response_invalid')
  }
  return {
    orderIds: ids as string[],
    reference: typeof result.payload.data.reference === 'string' ? result.payload.data.reference : input.reference,
    sandbox: result.sandbox,
  }
}

/** Returns the key only to trusted server callers. Never serialize this object to a browser. */
export async function retrieveWasmouOrder(orderId: string): Promise<WasmouOrder> {
  if (!/^[A-Za-z0-9_-]{5,100}$/.test(orderId)) throw new Error('invalid_wasmou_order_id')
  const result = await request(`/products/order/${encodeURIComponent(orderId)}`)
  if (!result.response.ok || !isRecord(result.payload) || result.payload.status !== 'success' ||
      !isRecord(result.payload.data)) {
    throw new Error('wasmou_order_retrieval_failed')
  }
  const data = result.payload.data
  const failure = isRecord(data.failure) ? data.failure : null
  const status = typeof data.status === 'string' &&
    ['processing', 'completed', 'delivered', 'failed', 'refunded', 'canceled'].includes(data.status)
    ? data.status as WasmouOrder['status'] : 'unknown'
  const key = typeof data.key === 'string' && data.key.trim() ? data.key : null
  return {
    orderId: typeof data.order_id === 'string' ? data.order_id : orderId,
    status,
    hasKey: data.has_key === true && key !== null,
    key,
    price: typeof data.price === 'number' && Number.isFinite(data.price)
      ? data.price
      : typeof data.price === 'string' && Number.isFinite(Number(data.price)) ? Number(data.price) : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    reference: typeof data.reference === 'string' ? data.reference : null,
    failure: failure ? {
      code: typeof failure.code === 'string' ? failure.code : null,
      message: typeof failure.message === 'string' ? failure.message.slice(0, 500) : null,
    } : null,
  }
}
