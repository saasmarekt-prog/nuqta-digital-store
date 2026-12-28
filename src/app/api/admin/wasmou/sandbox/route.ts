import { NextRequest, NextResponse } from 'next/server'
import { createClient as createSessionClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_BASE = 'https://myapp.wasmou.net/api/sandbox/v1/client'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

async function wasmouGet(path: string, apiKey: string) {
  const response = await fetch(`${ALLOWED_BASE}${path}`, {
    method: 'GET',
    headers: { 'X-Api-Key': apiKey, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  const payload: unknown = await response.json().catch(() => null)
  const sandboxHeader = response.headers.get('x-sandbox')
  return { ok: response.ok, status: response.status, sandboxHeader, payload }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) return json({ ok: false, error: 'invalid_origin' }, 403)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false, error: 'invalid_origin' }, 403)
  if (process.env.VERCEL_ENV !== 'preview') return json({ ok: false, error: 'preview_only' }, 404)

  const sessionClient = await createSessionClient()
  const { data: { user }, error: authError } = await sessionClient.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'unauthorized' }, 401)

  const { data: isAdmin, error: adminError } = await sessionClient.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  const baseUrl = process.env.WASMOU_BASE_URL?.replace(/\/+$/, '')
  const apiKey = process.env.WASMOU_API_KEY?.trim()
  if (baseUrl !== ALLOWED_BASE || !apiKey || !apiKey.startsWith('sbx_')) {
    return json({ ok: false, error: 'wasmou_sandbox_not_configured' }, 503)
  }

  try {
    const [account, balance, products] = await Promise.all([
      wasmouGet('/account', apiKey),
      wasmouGet('/balance', apiKey),
      wasmouGet('/products', apiKey),
    ])

    const results = { account, balance, products }
    const failed = Object.entries(results).filter(([, result]) => !result.ok)
    const sandboxConfirmed = Object.values(results).every(
      result => result.sandboxHeader?.toLowerCase() === 'true' ||
        (isRecord(result.payload) && result.payload.sandbox === true),
    )

    if (failed.length || !sandboxConfirmed) {
      return json({
        ok: false,
        error: failed.length ? 'wasmou_read_failed' : 'sandbox_not_confirmed',
        checks: Object.fromEntries(Object.entries(results).map(([name, result]) => [
          name, { httpStatus: result.status, sandboxHeader: result.sandboxHeader },
        ])),
      }, 502)
    }

    const accountData = isRecord(account.payload) && isRecord(account.payload.data) ? account.payload.data : {}
    const balanceData = isRecord(balance.payload) && isRecord(balance.payload.data) ? balance.payload.data : {}
    const productsData = isRecord(products.payload) && isRecord(products.payload.data) ? products.payload.data : {}
    const rawProducts = Array.isArray(productsData.products) ? productsData.products : []

    const safeProducts = rawProducts.slice(0, 200).map((item) => {
      if (!isRecord(item)) return null
      const variants = Array.isArray(item.variants) ? item.variants : []
      return {
        id: item.id ?? null,
        name: typeof item.name === 'string' ? item.name : '',
        category_id: item.category_id ?? null,
        kind: typeof item.kind === 'string' ? item.kind : null,
        requires_input: item.requires_input === true,
        variants: variants.slice(0, 100).flatMap((variant) => {
          if (!isRecord(variant)) return []
          return [{
            id: variant.id ?? null,
            name: typeof variant.name === 'string' ? variant.name : '',
            price: variant.price ?? null,
            currency: typeof variant.currency === 'string' ? variant.currency : null,
            delivery: typeof variant.delivery === 'string' ? variant.delivery : null,
            in_stock: variant.in_stock ?? null,
            available: variant.available ?? null,
            orderable: variant.orderable ?? null,
          }]
        }),
      }
    }).filter(Boolean)

    return json({
      ok: true,
      sandbox: true,
      readOnly: true,
      account: {
        username: accountData.username ?? null,
        currency: accountData.currency ?? balanceData.currency ?? null,
      },
      balance: {
        balance: balanceData.balance ?? accountData.balance ?? null,
        spendable_balance: balanceData.spendable_balance ?? balanceData.available_balance ?? null,
        currency: balanceData.currency ?? accountData.currency ?? null,
      },
      catalog: {
        count: rawProducts.length,
        returned: safeProducts.length,
        products: safeProducts,
      },
    })
  } catch {
    return json({ ok: false, error: 'wasmou_connection_failed' }, 502)
  }
}
