import { notFound } from 'next/navigation'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin'

export const dynamic = 'force-dynamic'

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound()
  const { supabase } = await requireAdmin()
  const { data: order, error } = await supabase.from('orders')
    .select('id,order_number,user_id,status,currency,subtotal,discount_total,tax_total,total,created_at,updated_at')
    .eq('id', id).maybeSingle()
  if (error || !order) notFound()
  const [{ data: items, error: itemsError }, { data: payments, error: paymentsError }] = await Promise.all([
    supabase.from('order_items').select('id,product_name_snapshot,sku_snapshot,quantity,unit_price,currency,line_total').eq('order_id', id).order('created_at'),
    supabase.from('payment_intents').select('id,provider_code,amount,currency,status,created_at').eq('order_id', id).order('created_at', { ascending: false }),
  ])
  const nameOf = (value: unknown) => {
    if (typeof value === 'string') return value
    if (value && typeof value === 'object') { const v = value as Record<string, unknown>; return String(v.ar ?? v.en ?? 'منتج رقمي') }
    return 'منتج رقمي'
  }
  const money = (amount: number | string, currency: string) => `${Number(amount).toFixed(2)} ${currency}`
  return <>
    <div className="page-heading"><div><span className="eyebrow">ORDER DETAILS</span><h1 dir="ltr">{order.order_number}</h1><p>تفاصيل قراءة فقط؛ لا يتم تعديل حالة الطلب أو الدفع من هذه الصفحة.</p></div><Link className="button button-secondary" href="/admin/orders">العودة للطلبات</Link></div>
    <section className="panel pad"><div className="stats-grid">
      <div><span className="muted">الحالة</span><p><span className="tag">{order.status}</span></p></div>
      <div><span className="muted">معرّف العميل</span><p dir="ltr">{order.user_id}</p></div>
      <div><span className="muted">تاريخ الإنشاء</span><p>{new Date(order.created_at).toLocaleString('ar')}</p></div>
      <div><span className="muted">آخر تحديث</span><p>{new Date(order.updated_at).toLocaleString('ar')}</p></div>
    </div></section>
    <section className="panel table-panel"><div className="panel-heading"><h2>عناصر الطلب</h2></div>{itemsError ? <p className="error-text" role="alert">تعذر تحميل عناصر الطلب. أعد المحاولة أو تحقق من صلاحيات قاعدة البيانات.</p> : null}<div className="table-scroll"><table><thead><tr><th>المنتج</th><th>SKU</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>
      {(items ?? []).map(item => <tr key={item.id}><td>{nameOf(item.product_name_snapshot)}</td><td dir="ltr">{item.sku_snapshot || '—'}</td><td>{item.quantity}</td><td>{money(item.unit_price, item.currency)}</td><td>{money(item.line_total, item.currency)}</td></tr>)}
    </tbody></table>{!itemsError&&(!items || !items.length) && <p className="muted pad">لا توجد عناصر مسجلة لهذا الطلب.</p>}</div></section>
    <section className="panel table-panel"><div className="panel-heading"><h2>محاولات الدفع</h2></div>{paymentsError ? <p className="error-text" role="alert">تعذر تحميل محاولات الدفع. لا يمكن اعتبار غياب السجلات دليلاً على عدم وجود دفعات.</p> : null}<div className="table-scroll"><table><thead><tr><th>المزوّد</th><th>الحالة</th><th>المبلغ</th><th>تاريخ الإنشاء</th></tr></thead><tbody>
      {(payments ?? []).map(payment => <tr key={payment.id}><td dir="ltr">{payment.provider_code}</td><td><span className="tag">{payment.status}</span></td><td>{money(payment.amount, payment.currency)}</td><td>{new Date(payment.created_at).toLocaleString('ar')}</td></tr>)}
    </tbody></table>{!paymentsError&&(!payments || !payments.length) && <p className="muted pad">لا توجد محاولات دفع مرتبطة.</p>}</div></section>
    <section className="panel pad"><h2>ملخص المبالغ</h2><div className="summary-list">
      <p>المجموع الفرعي: <strong>{money(order.subtotal, order.currency)}</strong></p><p>الخصم: <strong>{money(order.discount_total, order.currency)}</strong></p><p>الضريبة: <strong>{money(order.tax_total, order.currency)}</strong></p><p>الإجمالي: <strong>{money(order.total, order.currency)}</strong></p>
    </div></section>
  </>
}
