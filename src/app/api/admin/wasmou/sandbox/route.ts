import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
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

export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview') return json({ ok: false, error: 'preview_only' }, 404)

  const cookieStore = await cookies()
  const authCookieNames = cookieStore.getAll().map(cookie => cookie.name).filter(name => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
  const sessionClient = await createSessionClient()
  const { data: { user }, error: authError } = await sessionClient.auth.getUser()
  if (authError || !user) {
    // Diagnostic metadata only: never return cookie values, tokens, or user identifiers.
    return json({
      ok: false,
      error: 'unauthorized',
      authDiagnostic: {
        authCookiePresent: authCookieNames.length > 0,
        authCookieCount: authCookieNames.length,
        authError: authError?.name ?? 'NoUserReturned',
        authErrorCode: authError && 'code' in authError ? String(authError.code) : null,
      },
    }, 401)
  }

  const { data: isAdmin, error: adminError } = await sessionClient.rpc('current_user_is_admin')
  if (adminError || isAdmin !== true) return json({ ok: false, error: 'forbidden' }, 403)

  let baseUrl = process.env.WASMOU_BASE_URL?.trim() ?? ''
  while (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1)
  const apiKey = process.env.WASMOU_API_KEY?.trim()
  if (baseUrl !== ALLOWED_BASE || !apiKey || !apiKey.startsWith('sbx_')) {
    return json({ ok: false, error: 'wasmou_sandbox_not_configured' }, 503)
  }

  try {
    const [account, balance, products] = await Promise.all([
      wasmouGet('/account', apiKey),
      wasmouGet('/balance', apiKey),
      wasmouGet('/products?page=1', apiKey),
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

    const accountPayload = isRecord(account.payload) ? account.payload : {}
    const balancePayload = isRecord(balance.payload) ? balance.payload : {}
    const productsPayload = isRecord(products.payload) ? products.payload : {}
    const accountData = isRecord(accountPayload.data) ? accountPayload.data : {}
    const balanceData = isRecord(balancePayload.data) ? balancePayload.data : {}

    // Wasmou sandbox /products returns data as an array; tolerate the
    // data.products envelope too for forward compatibility.
    const productsData = productsPayload.data
    const rawProducts = Array.isArray(productsData)
      ? productsData
      : isRecord(productsData) && Array.isArray(productsData.products)
        ? productsData.products
        : []

    const safeProducts = rawProducts.slice(0, 200).map((item) => {
      if (!isRecord(item)) return null
      const variants = Array.isArray(item.variants) ? item.variants : []
      return {
        id: item.id ?? null,
        name: typeof item.name === 'string' ? item.name : '',
        description: typeof item.description === 'string' ? item.description : null,
        image_product: typeof item.image_product === 'string' ? item.image_product : null,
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
            available: variant.available ?? variant.is_available ?? null,
            orderable: variant.orderable ?? null,
          }]
        }),
      }
    }).filter(Boolean)

    const currency = accountPayload.currency ?? balancePayload.currency ??
      accountData.currency ?? balanceData.currency ?? null

    const productIds = safeProducts.map(product => String(product?.id ?? '')).filter(Boolean)
    const variantIds = safeProducts.flatMap(product => product?.variants.map(variant => String(variant.id ?? '')).filter(Boolean) ?? [])
    const duplicateCount = (ids: string[]) => ids.length - new Set(ids).size
    const quality = {
      productsMissingCategory: safeProducts.filter(product => product?.category_id === null || product?.category_id === undefined || product?.category_id === '').length,
      productsMissingName: safeProducts.filter(product => !product?.name?.trim()).length,
      variantsMissingPrice: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => variant.price === null || variant.price === undefined || variant.price === '').length ?? 0), 0),
      variantsMissingCurrency: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => !variant.currency?.trim()).length ?? 0), 0),
      variantsMissingOrderability: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => variant.orderable === null || variant.orderable === undefined).length ?? 0), 0),
      variantsMissingDelivery: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => !variant.delivery?.trim()).length ?? 0), 0),
      duplicateProductIds: duplicateCount(productIds),
      duplicateVariantIds: duplicateCount(variantIds),
    }

    return json({
      ok: true,
      sandbox: true,
      readOnly: true,
      account: {
        username: accountData.username ?? accountData.name ?? null,
        currency,
      },
      balance: {
        balance: balanceData.balance ?? accountData.balance ?? null,
        spendable_balance: balanceData.spendable_balance ?? balanceData.available_balance ??
          accountData.spendable_balance ?? accountData.available_balance ?? null,
        currency,
      },
      catalog: {
        count: rawProducts.length,
        returned: safeProducts.length,
        products: safeProducts,
      },
      quality,
    })
  } catch {
    return json({ ok: false, error: 'wasmou_connection_failed' }, 502)
  }
}
