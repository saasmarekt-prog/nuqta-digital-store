import { requireAdmin, localized } from '@/lib/admin'

export const dynamic = 'force-dynamic'

type Supplier = { id: string; name: string; status: string }
type Variant = { id: string; sku: string; name: unknown }
type Cost = { id: string; supplier_id: string; variant_id: string; cost_amount: number | string; currency: string; status: string }
type Price = { id: string; variant_id: string; market_code: string; currency: string; sale_price: number | string; status: string; valid_from: string | null; valid_until: string | null }

const money = (amount: number, currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)

export default async function PricingPage() {
  const { supabase } = await requireAdmin()
  const [supplierResult, variantResult, costResult, priceResult] = await Promise.all([
    supabase.from('suppliers').select('id,name,status'),
    supabase.from('product_variants').select('id,sku,name'),
    supabase.from('supplier_products').select('id,supplier_id,variant_id,cost_amount,currency,status'),
    supabase.from('product_variant_prices').select('id,variant_id,market_code,currency,sale_price,status,valid_from,valid_until'),
  ])
  const error = supplierResult.error || variantResult.error || costResult.error || priceResult.error
  const suppliers = (supplierResult.data ?? []) as Supplier[]
  const variants = (variantResult.data ?? []) as Variant[]
  const costs = (costResult.data ?? []) as Cost[]
  const prices = (priceResult.data ?? []) as Price[]
  const now = Date.now()
  const rows = costs.map(cost => {
    const supplier = suppliers.find(item => item.id === cost.supplier_id)
    const variant = variants.find(item => item.id === cost.variant_id)
    const price = prices.find(item => item.variant_id === cost.variant_id && item.currency === cost.currency && item.market_code === 'GLOBAL' && item.status === 'active' && (!item.valid_from || new Date(item.valid_from).getTime() <= now) && (!item.valid_until || new Date(item.valid_until).getTime() > now))
    const comparable = Boolean(price && cost.status === 'active' && supplier?.status === 'active')
    const costAmount = Number(cost.cost_amount)
    const saleAmount = price ? Number(price.sale_price) : null
    const margin = comparable && saleAmount !== null ? saleAmount - costAmount : null
    return { cost, supplier, variant, price, costAmount, saleAmount, margin, marginRate: margin !== null && saleAmount ? (margin / saleAmount) * 100 : null }
  })
  return <>
    <div className="page-heading"><div><span className="eyebrow">PRICING & PROFITABILITY</span><h1>الأسعار وهوامش الربح</h1><p>مقارنة تكلفة المورد بسعر البيع في العملة والسوق نفسيهما.</p></div></div>
    <section className="panel"><h2>قواعد احتساب الهامش</h2><p className="muted">هامش الربح الإجمالي = سعر البيع − تكلفة المورد. نسبة الهامش = الربح الإجمالي ÷ سعر البيع × 100. لا يُحتسب الهامش إلا إذا كان المورد وعرض التكلفة نشطين، وكان سعر GLOBAL نشطاً وسارياً وبالعملة نفسها.</p><p className="muted">لا تشمل النتيجة رسوم الدفع أو الضرائب أو فروق الصرف أو تكاليف التشغيل؛ لذلك فهي ليست صافي الربح.</p></section>
    <section className="panel table-panel"><h2>تحليل تكلفة المورد ({rows.length})</h2>{error ? <p className="muted">تعذر تحميل بيانات التسعير. راجع صلاحيات قاعدة البيانات ثم أعد المحاولة.</p> : <div className="table-scroll"><table><thead><tr><th>النسخة</th><th>المورد</th><th>حالة التكلفة</th><th>التكلفة</th><th>سعر البيع</th><th>الهامش</th><th>نسبة الهامش</th></tr></thead><tbody>{rows.map(({cost,supplier,variant,price,costAmount,saleAmount,margin,marginRate}) => <tr key={cost.id}><td><b>{variant?.sku ?? 'نسخة غير معروفة'}</b><small className="block-muted">{variant ? localized(variant.name) : ''}</small></td><td>{supplier?.name ?? 'مورد غير معروف'}<small className="block-muted">{supplier?.status ?? '—'}</small></td><td><span className="tag">{cost.status}</span></td><td>{Number.isFinite(costAmount) ? money(costAmount,cost.currency) : '—'}</td><td>{price && saleAmount !== null ? money(saleAmount,price.currency) : 'لا يوجد سعر نشط مطابق'}</td><td>{margin !== null ? money(margin,cost.currency) : 'غير قابل للاحتساب'}</td><td>{marginRate !== null ? marginRate.toFixed(2)+'%' : '—'}</td></tr>)}</tbody></table>{!rows.length && <p className="muted pad">لا توجد تكاليف مورد مسجلة بعد. أضف نسخة منتج ومورداً نشطاً ثم اربط تكلفة المورد بالنسخة لتظهر المقارنة هنا.</p>}</div>}</section>
    <section className="panel"><h2>ملخص الجاهزية</h2><div className="stats-grid"><div className="stat-card"><span>عروض تكلفة المورد</span><strong>{costs.length}</strong></div><div className="stat-card"><span>عروض سعر البيع</span><strong>{prices.length}</strong></div><div className="stat-card"><span>الموردون النشطون</span><strong>{suppliers.filter(item=>item.status==='active').length}</strong></div><div className="stat-card"><span>النسخ المسجلة</span><strong>{variants.length}</strong></div></div></section>
  </>
}
