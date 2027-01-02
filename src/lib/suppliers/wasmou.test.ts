import assert from 'node:assert/strict'
import test from 'node:test'
import {
  purchaseWasmouVariant,
  retrieveWasmouOrder,
} from './wasmou'

const originalBase = process.env.WASMOU_BASE_URL
const originalKey = process.env.WASMOU_API_KEY
const originalFetch = globalThis.fetch

function sandboxConfig() {
  process.env.WASMOU_BASE_URL = 'https://myapp.wasmou.net/api/sandbox/v1/client'
  process.env.WASMOU_API_KEY = 'sbx_test_key'
}

function restoreConfig() {
  if (originalBase === undefined) delete process.env.WASMOU_BASE_URL
  else process.env.WASMOU_BASE_URL = originalBase
  if (originalKey === undefined) delete process.env.WASMOU_API_KEY
  else process.env.WASMOU_API_KEY = originalKey
  globalThis.fetch = originalFetch
}

test.afterEach(restoreConfig)

test('purchase sends a stable reference and idempotency key exactly once', async () => {
  sandboxConfig()
  let calls = 0
  let capturedUrl = ''
  let capturedInit: RequestInit | undefined
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1
    capturedUrl = String(input)
    capturedInit = init
    return new Response(JSON.stringify({
      status: 'success',
      sandbox: true,
      data: { order_ids: ['sbx-order-123'], reference: 'nuqta_ref_123456' },
    }), { status: 200, headers: { 'content-type': 'application/json', 'x-sandbox': 'true' } })
  }) as typeof fetch

  const result = await purchaseWasmouVariant({
    variantId: '12345',
    quantity: 1,
    reference: 'nuqta_ref_123456',
  })

  assert.equal(calls, 1)
  assert.equal(capturedUrl, 'https://myapp.wasmou.net/api/sandbox/v1/client/products/purchase/12345')
  assert.equal(new Headers(capturedInit?.headers).get('Idempotency-Key'), 'nuqta_ref_123456')
  assert.equal(JSON.parse(String(capturedInit?.body)).reference, 'nuqta_ref_123456')
  assert.deepEqual(result.orderIds, ['sbx-order-123'])
  assert.equal(result.sandbox, true)
})

test('rejects sandbox key paired with production endpoint before making a request', async () => {
  process.env.WASMOU_BASE_URL = 'https://api.wasmou.net/api'
  process.env.WASMOU_API_KEY = 'sbx_test_key'
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    return new Response('{}')
  }) as typeof fetch

  await assert.rejects(
    purchaseWasmouVariant({ variantId: '12345', quantity: 1, reference: 'nuqta_ref_123456' }),
    /wasmou_environment_mismatch/,
  )
  assert.equal(calls, 0)
})

test('does not retry an ambiguous supplier purchase failure', async () => {
  sandboxConfig()
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error('simulated network timeout')
  }) as typeof fetch

  await assert.rejects(
    purchaseWasmouVariant({ variantId: '12345', quantity: 1, reference: 'nuqta_ref_123456' }),
    /simulated network timeout/,
  )
  assert.equal(calls, 1)
})

test('does not expose a supplier key while order is processing', async () => {
  sandboxConfig()
  globalThis.fetch = (async () => new Response(JSON.stringify({
    status: 'success',
    sandbox: true,
    data: { order_id: 'sbx-order-123', status: 'processing', has_key: true, key: 'SECRET-CODE' },
  }), { status: 200, headers: { 'content-type': 'application/json', 'x-sandbox': 'true' } })) as typeof fetch

  const result = await retrieveWasmouOrder('sbx-order-123')
  assert.equal(result.status, 'processing')
  assert.equal(result.hasKey, false)
  assert.equal(result.key, null)
})

test('returns a supplier key only for completed orders with has_key true', async () => {
  sandboxConfig()
  globalThis.fetch = (async () => new Response(JSON.stringify({
    status: 'success',
    sandbox: true,
    data: { order_id: 'sbx-order-123', status: 'completed', has_key: true, key: 'SECRET-CODE' },
  }), { status: 200, headers: { 'content-type': 'application/json', 'x-sandbox': 'true' } })) as typeof fetch

  const result = await retrieveWasmouOrder('sbx-order-123')
  assert.equal(result.status, 'completed')
  assert.equal(result.hasKey, true)
  assert.equal(result.key, 'SECRET-CODE')
})

test('rejects sandbox responses that do not explicitly confirm sandbox mode', async () => {
  sandboxConfig()
  globalThis.fetch = (async () => new Response(JSON.stringify({
    status: 'success',
    data: { order_ids: ['sbx-order-123'], reference: 'nuqta_ref_123456' },
  }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch

  await assert.rejects(
    purchaseWasmouVariant({ variantId: '12345', quantity: 1, reference: 'nuqta_ref_123456' }),
    /wasmou_sandbox_not_confirmed/,
  )
})
