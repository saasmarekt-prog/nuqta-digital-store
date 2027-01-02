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

function safeText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function safeId(value: unknown): string | number | null {
  if (typeof value === 'string' && value.trim()) return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return null
}

function safePrice(value: unknown): string | number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

function safeStatus(value: unknown): string | number | boolean | null {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) return value
  return null
}

export async function GET(request: Request) {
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

  const requestedPage = Number(new URL(request.url).searchParams.get('page') ?? '1')
  if (!Number.isInteger(requestedPage) || requestedPage < 1 || requestedPage > 20) {
    return json({ ok: false, error: 'invalid_catalog_page' }, 400)
  }

  try {
    const [account, balance, products] = await Promise.all([
      wasmouGet('/account', apiKey),
      wasmouGet('/balance', apiKey),
      wasmouGet(`/products?page=${requestedPage}`, apiKey),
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

    const accountPayload = isRecord(account.payload) ? account.payload : null
    const balancePayload = isRecord(balance.payload) ? balance.payload : null
    const productsPayload = isRecord(products.payload) ? products.payload : null
    const accountData = accountPayload && isRecord(accountPayload.data) ? accountPayload.data : null
    const balanceData = balancePayload && isRecord(balancePayload.data) ? balancePayload.data : null

    // Wasmou sandbox /products returns data as an array; tolerate the
    // data.products envelope too for forward compatibility.
    const productsData = productsPayload?.data
    const rawProducts = Array.isArray(productsData)
      ? productsData
      : isRecord(productsData) && Array.isArray(productsData.products)
        ? productsData.products
        : null

    if (!accountData || !balanceData || !rawProducts) {
      return json({ ok: false, error: 'wasmou_response_invalid' }, 502)
    }

    const safeProducts = rawProducts.slice(0, 200).flatMap((item) => {
      if (!isRecord(item)) return []
      const variants = Array.isArray(item.variants) ? item.variants : []
      return [{
        id: safeId(item.id),
        name: safeText(item.name) ?? '',
        description: safeText(item.description),
        image_product: safeText(item.image_product),
        category_id: safeId(item.category_id),
        kind: safeText(item.kind),
        requires_input: item.requires_input === true,
        variants: variants.slice(0, 100).flatMap((variant) => {
          if (!isRecord(variant)) return []
          return [{
            id: safeId(variant.id),
            name: safeText(variant.name) ?? '',
            price: safePrice(variant.price),
            currency: safeText(variant.currency) ?? 'USD',
            currency_is_sandbox_default: safeText(variant.currency) === null,
            delivery_configured: safeText(variant.delivery) !== null,
            in_stock: safeStatus(variant.in_stock),
            available: safeStatus(variant.available) ?? safeStatus(variant.is_available),
            orderable: safeStatus(variant.orderable),
          }]
        }),
      }]
    })

    const responseCurrency = safeText(accountPayload?.currency) ?? safeText(balancePayload?.currency) ??
      safeText(accountData.currency) ?? safeText(balanceData.currency)
    // Wasmou documents its API sandbox wallet and indicative product prices in USD.
    const currency = responseCurrency ?? 'USD'
    const currencyIsSandboxDefault = responseCurrency === null

    const productIds = safeProducts.map(product => String(product?.id ?? '')).filter(Boolean)
    const variantIds = safeProducts.flatMap(product => product?.variants.map(variant => String(variant.id ?? '')).filter(Boolean) ?? [])
    const duplicateCount = (ids: string[]) => ids.length - new Set(ids).size
    const quality = {
      productsMissingCategory: safeProducts.filter(product => product?.category_id === null || product?.category_id === undefined || product?.category_id === '').length,
      productsMissingName: safeProducts.filter(product => !product?.name?.trim()).length,
      variantsMissingPrice: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => variant.price === null || variant.price === undefined || variant.price === '').length ?? 0), 0),
      variantsUsingSandboxUsdDefault: safeProducts.reduce((total, product) => total + product.variants.filter(variant => variant.currency_is_sandbox_default).length, 0),
      variantsMissingOrderability: safeProducts.reduce((total, product) => total + (product?.variants.filter(variant => variant.orderable === null || variant.orderable === undefined).length ?? 0), 0),
      variantsMissingDelivery: safeProducts.reduce((total, product) => total + product.variants.filter(variant => !variant.delivery_configured).length, 0),
      variantsMissingAvailability: safeProducts.reduce((total, product) => total + product.variants.filter(variant => variant.available === null && variant.in_stock === null).length, 0),
      variantsInvalidPrice: safeProducts.reduce((total, product) => total + product.variants.filter(variant => variant.price !== null && !Number.isFinite(Number(variant.price))).length, 0),
      variantsNonPositivePrice: safeProducts.reduce((total, product) => total + product.variants.filter(variant => variant.price !== null && Number.isFinite(Number(variant.price)) && Number(variant.price) <= 0).length, 0),
      duplicateProductIds: duplicateCount(productIds),
      duplicateVariantIds: duplicateCount(variantIds),
    }

    return json({
      ok: true,
      sandbox: true,
      readOnly: true,
      account: {
        username: safeText(accountData.username) ?? safeText(accountData.name),
        currency,
        currencyIsSandboxDefault,
      },
      balance: {
        balance: safePrice(balanceData.balance ?? accountData.balance),
        spendable_balance: safePrice(balanceData.spendable_balance ?? balanceData.available_balance ??
          accountData.spendable_balance ?? accountData.available_balance),
        currency,
        currencyIsSandboxDefault,
      },
      catalog: {
        page: requestedPage,
        pageSize: 200,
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
