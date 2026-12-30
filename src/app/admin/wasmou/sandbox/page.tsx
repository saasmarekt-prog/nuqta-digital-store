"use client"

import { useCallback, useMemo, useState } from 'react'
import WasmouSandboxTestPanel from './TestPanel'
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Database, Package, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'

type Variant = {
  id: string | number | null
  name: string
  price: string | number | null
  currency: string
  currency_is_sandbox_default: boolean
  delivery_configured: boolean
  in_stock: unknown
  available: unknown
  orderable: unknown
}
type Product = {
  id: string | number | null
  name: string
  description: string | null
  image_product: string | null
  category_id: string | number | null
  kind: string | null
  requires_input: boolean
  variants: Variant[]
}
const EMPTY_PRODUCTS: Product[] = []

type SandboxResult = {
  ok: boolean
  sandbox?: boolean
  readOnly?: boolean
  account?: { username?: string | null; currency?: string | null; currencyIsSandboxDefault?: boolean }
  balance?: { balance?: number | string | null; spendable_balance?: number | string | null; currency?: string | null; currencyIsSandboxDefault?: boolean }
  catalog?: { page?: number; pageSize?: number; count?: number; returned?: number; products?: Product[] }
  quality?: { productsMissingCategory?: number; productsMissingName?: number; variantsMissingPrice?: number; variantsUsingSandboxUsdDefault?: number; variantsMissingOrderability?: number; variantsMissingDelivery?: number; variantsMissingAvailability?: number; variantsInvalidPrice?: number; variantsNonPositivePrice?: number; duplicateProductIds?: number; duplicateVariantIds?: number }
  error?: string
}

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا'
  return String(value)
}

function splitDescriptionLinks(value: string) {
  const clean = cleanDescription(value)
  const matches = clean.match(/https?:\/\/[^\s<>"']+/gi) ?? []
  const links = matches.map(raw => raw.replace(/[),.;]+$/, '')).filter((url, index, all) => all.indexOf(url) === index)
  const text = clean.replace(/https?:\/\/[^\s<>"']+/gi, ' ').replace(/\s+/g, ' ').trim()
  return { text, links }
}

function cleanDescription(value: string) {
  return value
    .replace(/<\/?(?:p|div|br|span|strong|em|b|i)[^>]*>/gi, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '\"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\t\r\n ]+/g, ' ')
    .trim()
}

export default function WasmouSandboxPage() {
  const [result, setResult] = useState<SandboxResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | number | null>(null)
  const [catalogPage, setCatalogPage] = useState(1)

  const runCheck = useCallback(async (page = catalogPage) => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/admin/wasmou/sandbox?page=${page}`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const payload = await response.json() as SandboxResult
      if (!response.ok || payload.ok !== true) {
        const messages: Record<string, string> = {
          unauthorized: 'انتهت جلسة الدخول. سجّل الدخول بحساب المدير ثم أعد المحاولة.',
          forbidden: 'هذا الحساب لا يملك صلاحية المدير.',
          preview_only: 'هذا الفحص متاح على بيئة المعاينة فقط.',
          wasmou_sandbox_not_configured: 'إعدادات Wasmou Sandbox غير مكتملة في بيئة المعاينة.',
          wasmou_read_failed: 'تعذر قراءة أحد موارد Wasmou. راجع حالة الاتصال.',
          wasmou_response_invalid: 'استجابة Wasmou لا تطابق بنية البيانات المتوقعة. أوقفنا عرضها حتى لا تظهر معلومات غير دقيقة.',
          invalid_catalog_page: 'رقم صفحة الكتالوج غير صالح.',
          sandbox_not_confirmed: 'لم يتمكن النظام من تأكيد أن جميع الاستجابات من Sandbox.',
          wasmou_connection_failed: 'تعذر الاتصال بمورد Wasmou. حاول مرة أخرى.',
        }
        throw new Error(messages[payload.error ?? ''] ?? 'فشل الفحص. تحقق من الاتصال ثم أعد المحاولة.')
      }
      setResult(payload)
      setCatalogPage(page)
      setExpanded(null)
    } catch (e) {
      setResult(null)
      setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع أثناء الفحص.')
    } finally {
      setLoading(false)
    }
  }, [catalogPage])

  const products = result?.catalog?.products ?? EMPTY_PRODUCTS
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    if (!q) return products
    return products.filter(p => [p.name, p.description, p.kind, String(p.id ?? '')].some(v => String(v ?? '').toLocaleLowerCase().includes(q)))
  }, [products, query])

  return (
    <div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">SUPPLIER INTEGRATION / WASMOU</span>
          <h1>فحص Wasmou Sandbox</h1>
          <p>مراقبة اتصال المورد وقراءة الرصيد والكتالوج — دون تنفيذ أي عمليات شراء أو تعديل.</p>
        </div>
        <span className="status-pill"><i/> وضع اختبار آمن</span>
      </div>

      <section className="panel wasmou-hero">
        <div className="wasmou-hero-copy">
          <span className="wasmou-kicker"><ShieldCheck size={15}/> READ ONLY · SANDBOX</span>
          <h2>بوابة اختبار المورد</h2>
          <p>يتم جلب معلومات الحساب والرصيد والمنتجات من واجهة Wasmou التجريبية. لا يتم إرسال طلبات شراء أو شحن أو تعديل.</p>
        </div>
        <button className="primary-btn" onClick={() => runCheck()} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'wasmou-spin' : ''}/>
          {loading ? 'جارٍ تنفيذ الفحص…' : result ? 'إعادة الفحص' : 'تشغيل الفحص'}
        </button>
      </section>

      {error && <div className="wasmou-alert"><AlertTriangle size={19}/><div><strong>لم يكتمل الفحص</strong><p>{error}</p></div></div>}

      {result && <>
        <div className="wasmou-checks">
          <div className="wasmou-check"><CheckCircle2/><span><b>الاتصال بالمورد</b><small>تم استلام البيانات</small></span><strong>ناجح</strong></div>
          <div className="wasmou-check"><ShieldCheck/><span><b>بيئة Sandbox</b><small>الاستجابات مؤكدة كتجريبية</small></span><strong>مؤكدة</strong></div>
          <div className="wasmou-check"><Database/><span><b>وضع القراءة فقط</b><small>لا توجد عمليات كتابة</small></span><strong>مفعّل</strong></div>
        </div>

        <div className="wasmou-metrics">
          <article className="wasmou-metric"><span><Wallet size={17}/></span><small>الرصيد</small><strong>{formatValue(result.balance?.balance)}</strong><em>{result.balance?.currency ?? result.account?.currency ?? 'العملة غير محددة'}</em></article>
          <article className="wasmou-metric"><span><Wallet size={17}/></span><small>الرصيد المتاح</small><strong>{formatValue(result.balance?.spendable_balance)}</strong><em>{result.balance?.currency ?? result.account?.currency ?? 'العملة غير محددة'}</em></article>
          <article className="wasmou-metric"><span><Package size={17}/></span><small>منتجات الصفحة المسترجعة</small><strong>{result.catalog?.returned ?? 0}</strong><em>من أصل {result.catalog?.count ?? 0} في الاستجابة</em></article>
        </div>

        {result.quality && <section className="panel wasmou-quality">
          <div><span className="eyebrow">CATALOG DATA QUALITY</span><h2>تدقيق جودة بيانات الكتالوج</h2><p>مؤشرات نقص وتكرار الحقول في الاستجابة الحالية، دون تعديل بيانات المورد.</p></div>
          <div className="wasmou-quality-grid">
            <span>منتجات بلا تصنيف <b>{result.quality.productsMissingCategory ?? 0}</b></span>
            <span>منتجات بلا اسم <b>{result.quality.productsMissingName ?? 0}</b></span>
            <span>متغيرات بلا سعر <b>{result.quality.variantsMissingPrice ?? 0}</b></span>
            <span>متغيرات تستخدم USD الافتراضي <b>{result.quality.variantsUsingSandboxUsdDefault ?? 0}</b></span>
            <span>متغيرات بلا حالة طلب <b>{result.quality.variantsMissingOrderability ?? 0}</b></span>
            <span>متغيرات بلا وصف تسليم <b>{result.quality.variantsMissingDelivery ?? 0}</b></span>
            <span>متغيرات بلا حالة توفر <b>{result.quality.variantsMissingAvailability ?? 0}</b></span>
            <span>أسعار غير رقمية <b>{result.quality.variantsInvalidPrice ?? 0}</b></span>
            <span>أسعار صفرية أو غير موجبة <b>{result.quality.variantsNonPositivePrice ?? 0}</b></span>
            <span>معرّفات منتجات مكررة <b>{result.quality.duplicateProductIds ?? 0}</b></span>
            <span>معرّفات متغيرات مكررة <b>{result.quality.duplicateVariantIds ?? 0}</b></span>
          </div>
        </section>}

        <section className="panel wasmou-account">
          <div><span className="eyebrow">SUPPLIER ACCOUNT</span><h2>بيانات حساب المورد</h2></div>
          <div className="wasmou-account-values"><span>اسم الحساب <b>{result.account?.username || 'غير متاح من الاستجابة'}</b></span><span>العملة <b>{result.account?.currency || result.balance?.currency || 'غير محددة'}{result.account?.currencyIsSandboxDefault ? ' (Sandbox)' : ''}</b></span><span>وضع الاتصال <b className="wasmou-good">متصل</b></span></div>
        </section>

        <WasmouSandboxTestPanel variants={products.flatMap(product => product.variants.filter(variant => variant.id !== null && variant.id !== undefined).map(variant => ({ id: variant.id as string | number, label: product.name + ' — ' + variant.name + ' (ID: ' + String(variant.id) + ')', requiresInput: product.requires_input })))} />

        <section className="panel table-panel">
          <div className="wasmou-products-head">
            <div><span className="eyebrow">LIVE CATALOG</span><h2>كتالوج المنتجات <small>({filtered.length} منتج · صفحة {result.catalog?.page ?? catalogPage})</small></h2></div>
            <input className="wasmou-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث باسم المنتج أو الوصف…" aria-label="البحث في المنتجات"/>
          </div>
          <div className="wasmou-pagination">
            <button type="button" onClick={() => runCheck(Math.max(1, (result.catalog?.page ?? catalogPage) - 1))} disabled={loading || (result.catalog?.page ?? catalogPage) <= 1}>الصفحة السابقة</button>
            <span>صفحة {result.catalog?.page ?? catalogPage} · {result.catalog?.returned ?? 0} منتج</span>
            <button type="button" onClick={() => runCheck((result.catalog?.page ?? catalogPage) + 1)} disabled={loading || (result.catalog?.returned ?? 0) < (result.catalog?.pageSize ?? 200)}>الصفحة التالية</button>
          </div>
          {filtered.length ? <div className="wasmou-product-list">
            {filtered.map((product, index) => {
              const key = product.id ?? product.name + index
              const isOpen = expanded === key
              return <article className="wasmou-product" key={String(key)}>
                <button className="wasmou-product-toggle" onClick={() => setExpanded(isOpen ? null : key)} aria-expanded={isOpen}>
                  <span className="wasmou-product-icon"><Package size={18}/></span>
                  <span className="wasmou-product-title"><b>{product.name || 'منتج بدون اسم'}</b><small>{product.kind || 'منتج رقمي'} · {product.variants.length} متغير · ID: {formatValue(product.id)}</small></span>
                  <span className="wasmou-product-action">{isOpen ? <ChevronUp/> : <ChevronDown/>}</span>
                </button>
                {isOpen && <div className="wasmou-product-details">
                  {product.description && (() => { const description = splitDescriptionLinks(product.description); return <div className="wasmou-description">{description.text && <p>{description.text}</p>}{description.links.length > 0 && <div className="wasmou-description-links"><strong>روابط المنتج والتعليمات</strong>{description.links.map((url, linkIndex) => <a key={url} href={url} target="_blank" rel="noopener noreferrer"><span>{linkIndex === 0 ? 'فتح رابط المنتج' : 'فتح دليل التعليمات'}</span><span dir="ltr">{new URL(url).hostname}</span></a>)}</div>}</div> })()}
                  <div className="wasmou-product-meta"><span>التصنيف: {formatValue(product.category_id)}</span><span>يتطلب إدخال بيانات: {product.requires_input ? 'نعم' : 'لا'}</span></div>
                  {product.variants.length ? <div className="table-scroll"><table><thead><tr><th>المتغير</th><th>السعر</th><th>التوفر</th><th>قابل للطلب</th><th>التسليم</th></tr></thead><tbody>{product.variants.map((v, i) => <tr key={String(v.id ?? i)}><td data-label="المتغير">{v.name || '—'}</td><td data-label="السعر"><span dir="auto">{formatValue(v.price)}{v.price !== null ? ` ${v.currency_is_sandbox_default ? 'USD (Sandbox)' : v.currency}` : ''}</span></td><td data-label="التوفر">{formatValue(v.available ?? v.in_stock)}</td><td data-label="قابل للطلب">{formatValue(v.orderable)}</td><td data-label="التسليم">{v.delivery_configured ? 'محدد' : 'غير محدد'}</td></tr>)}</tbody></table></div> : <p className="muted">لا توجد متغيرات في الاستجابة.</p>}
                </div>}
              </article>
            })}
          </div> : <div className="empty-state"><Package size={28}/><h3>لا توجد نتائج</h3><p>جرّب تغيير عبارة البحث.</p></div>}
        </section>
      </>}

      {!result && !error && <div className="empty-state wasmou-empty"><Activity size={30}/><h3>جاهز لبدء الفحص</h3><p>اضغط على «تشغيل الفحص» لجلب أحدث بيانات المورد التجريبية.</p></div>}

      <p className="wasmou-footnote"><ShieldCheck size={14}/> الفحص للقراءة فقط وعلى بيئة Preview. لا تستخدم هذه الصفحة لتنفيذ عمليات حقيقية.</p>
      <style jsx>{`
        .page-heading h1{color:#17263b}
        .page-heading p{color:#66758a}
        .wasmou-hero h2{color:#17263b}
        .wasmou-account h2,.wasmou-products-head h2{color:#f2f6fc}
        .wasmou-products-head h2 small{color:#b9c8dc}
        .wasmou-product-title b{color:#17263b}
        .wasmou-product-title small,.wasmou-product-details>p,.wasmou-product-meta{color:#586b83}
        .wasmou-metric small{color:#53647a}
        .wasmou-metric strong{color:#17263b}
        .wasmou-metric em{color:#66788f}
        .wasmou-account-values span{color:#b9c8dc}
        .wasmou-account-values b{color:#f2f6fc}
        .wasmou-account-values .wasmou-good{color:#65dfaa}
        .wasmou-product-action{color:#66758a}
        .wasmou-account{background:linear-gradient(135deg,#142642,#1b3454);border-color:#294665}
        .wasmou-products-head .eyebrow{color:#75e5dc}
        .wasmou-account .eyebrow{color:#75e5dc}
        .wasmou-hero{display:flex;align-items:center;justify-content:space-between;gap:22px;background:linear-gradient(120deg,#fffdf8,#fff);border-color:#e8dcc3}
        .wasmou-hero-copy{max-width:650px}.wasmou-kicker{display:flex;align-items:center;gap:7px;color:#98702b;font-size:10px;font-weight:800;letter-spacing:1px}
        .wasmou-hero h2{font-size:21px;margin:10px 0 5px}.wasmou-hero p{margin:0;line-height:1.9}
        .wasmou-hero .primary-btn{white-space:nowrap}.wasmou-spin{animation:wasmouSpin 1s linear infinite}
        .wasmou-checks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:16px 0}
        .wasmou-check{display:flex;align-items:center;gap:10px;padding:15px;border:1px solid #d8eadf;border-radius:13px;background:#f4fbf6;color:#16845b}
        .wasmou-check>svg{width:20px;flex-shrink:0}.wasmou-check span{display:grid;gap:3px;min-width:0}.wasmou-check b{font-size:11px;color:#1c3b2e}.wasmou-check small{font-size:9px;color:#638271}.wasmou-check strong{margin-right:auto;font-size:10px;white-space:nowrap}
        .wasmou-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-bottom:16px}
        .wasmou-metric{display:grid;gap:7px;padding:18px;border:1px solid var(--line);border-radius:15px;background:#fff}
        .wasmou-metric>span{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#f5eddd;color:#9a712a}
        .wasmou-metric small{font-size:11px;color:var(--muted)}.wasmou-metric strong{font-size:27px;color:var(--text);direction:ltr;text-align:right}
        .wasmou-metric em{font-style:normal;color:var(--muted);font-size:10px}
        .wasmou-account{display:flex;justify-content:space-between;align-items:center;gap:18px}
        .wasmou-quality{margin:16px 0}
        .wasmou-quality h2{margin:5px 0;color:var(--text);font-size:17px}
        .wasmou-quality>div>p{margin:5px 0 12px;color:var(--muted);font-size:10px}
        .wasmou-quality-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
        .wasmou-quality-grid span{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px;border:1px solid var(--line);border-radius:9px;background:#f8fafc;color:#596b80;font-size:10px}
        .wasmou-quality-grid b{color:var(--text);font-size:14px}
.wasmou-account h2{margin:5px 0 0}
        .wasmou-account-values{display:flex;gap:20px;flex-wrap:wrap}.wasmou-account-values span{display:grid;gap:5px;font-size:10px;color:var(--muted)}.wasmou-account-values b{font-size:12px;color:var(--text)}.wasmou-account-values .wasmou-good{color:#16845b}
        .wasmou-products-head{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:15px}.wasmou-products-head h2{margin:5px 0 0}
        .wasmou-pagination{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;padding:10px;border:1px solid var(--line);border-radius:10px;background:#f8fafc;color:#52647b;font-size:10px}
        .wasmou-pagination button{padding:8px 12px;border:1px solid #d8e0e9;border-radius:8px;background:#fff;color:#23466b;font:inherit;font-weight:700}
        .wasmou-pagination button:disabled{opacity:.4;cursor:not-allowed}
        .wasmou-search{width:min(100%,300px);padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:#f8fafc;color:var(--text);font:inherit;font-size:11px;outline:none}
        .wasmou-search:focus{border-color:#c7a15a}.wasmou-product-list{display:grid;gap:8px}
        .wasmou-product{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff}
        .wasmou-product-toggle{width:100%;display:flex;align-items:center;gap:12px;padding:13px;border:0;background:transparent;color:var(--text);text-align:right;cursor:pointer}
        .wasmou-product-icon{display:grid;place-items:center;width:37px;height:37px;flex-shrink:0;border-radius:11px;background:#f4f0e7;color:#99712e}
        .wasmou-product-title{display:grid;gap:4px;min-width:0;flex:1}.wasmou-product-title b{font-size:12px}.wasmou-product-title small{font-size:9px;color:var(--muted);white-space:normal}
        .wasmou-product-action{color:var(--muted)}.wasmou-product-action svg{width:17px}
        .wasmou-product-details{padding:0 15px 15px}.wasmou-product-details>p{font-size:11px;line-height:1.9;color:var(--muted);overflow-wrap:anywhere}
        .wasmou-product-meta{display:flex;gap:16px;flex-wrap:wrap;margin:10px 0;color:var(--muted);font-size:10px}
        .wasmou-description-links{display:grid;gap:8px;margin:12px 0;padding:12px;border:1px solid #e4eaf1;border-radius:12px;background:#f8fafc}
        .wasmou-description-links>strong{font-size:10px;color:#52647b}
        .wasmou-description-links a{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid #e1e7ef;border-radius:9px;background:#fff;color:#23466b;text-decoration:none;font-size:11px}
        .wasmou-description-links a span:last-child{max-width:55%;overflow-wrap:anywhere;text-align:left;color:#718096;font-size:9px}
        .wasmou-description-links a:hover{border-color:#c7a15a;background:#fffdf8}

        .wasmou-alert{display:flex;align-items:flex-start;gap:12px;margin:16px 0;padding:16px;border:1px solid #f1d1d1;border-radius:13px;background:#fff7f7;color:#bd4242}
        .wasmou-alert strong{font-size:12px}.wasmou-alert p{margin:5px 0 0;font-size:11px;line-height:1.8}
        .wasmou-empty{margin-top:16px}.wasmou-empty svg{color:#a47c37}.wasmou-footnote{display:flex;align-items:center;gap:7px;justify-content:center;margin:18px 0;color:var(--muted);font-size:10px;text-align:center}
        @media(max-width:600px){
          .table-scroll{overflow:visible}
          .table-scroll table,.table-scroll tbody{display:block;width:100%}
          .table-scroll thead{display:none}
          .table-scroll tbody{display:grid;gap:9px}
          .table-scroll tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:11px;border:1px solid var(--line);border-radius:10px;background:#fbfcfe}
          .table-scroll td{display:flex;flex-direction:column;gap:5px;min-width:0;padding:5px 3px;border:0;text-align:right;font-size:11px;overflow-wrap:anywhere}
          .table-scroll td:before{content:attr(data-label);font-size:9px;font-weight:700;color:#718096}
          .table-scroll td:first-child{grid-column:1/-1}
        }
        @keyframes wasmouSpin{to{transform:rotate(360deg)}}
        @media(max-width:760px){.wasmou-hero,.wasmou-account{align-items:stretch;flex-direction:column}.wasmou-hero .primary-btn{width:100%}.wasmou-checks{grid-template-columns:1fr}.wasmou-metrics{grid-template-columns:1fr 1fr}.wasmou-account-values{gap:13px}.wasmou-products-head{align-items:stretch;flex-direction:column}.wasmou-search{width:100%}}
        @media(max-width:600px){.wasmou-quality-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}\n        @media(max-width:430px){.wasmou-metrics{grid-template-columns:1fr}.wasmou-check{padding:12px}}
      `}</style>
    </div>
  )
}
