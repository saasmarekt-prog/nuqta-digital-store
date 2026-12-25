import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import OrderDigitalDelivery from './OrderDigitalDelivery'
import CustomerNavigation from '@/components/CustomerNavigation'

export const dynamic = 'force-dynamic'

const labels: Record<string,string> = {
  pending:'قيد الانتظار', awaiting_payment:'بانتظار الدفع', paid:'مدفوع',
  processing:'قيد المعالجة', fulfilled:'مكتمل', cancelled:'ملغي',
  refunded:'مسترد', failed:'فشل',
}

export default async function OrderDetailsPage({params}:{params:Promise<{id:string}>}) {
  const {id}=await params
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) notFound()
  const supabase=await createClient()
  const {data:{user}}=await supabase.auth.getUser()
  if(!user) redirect('/login?next='+encodeURIComponent('/account/orders/'+id))
  const {data:order,error}=await supabase.from('orders')
    .select('id,order_number,status,currency,subtotal,discount_total,tax_total,total,created_at')
    .eq('id',id).eq('user_id',user.id).maybeSingle()
  if(error||!order) notFound()
  const {data:items}=await supabase.from('order_items')
    .select('id,product_name_snapshot,sku_snapshot,quantity,unit_price,currency,line_total')
    .eq('order_id',order.id).order('created_at',{ascending:true})
  const money=(n:number)=>Number(n).toFixed(2)+' '+order.currency
  const deliveryEligible=['paid','processing','fulfilled'].includes(order.status)
  return <main className="store-page" dir="rtl">
    <CustomerNavigation active="orders" authenticated />
    <section className="store-section">
      <Link href="/account" className="text-link">← العودة إلى طلباتي</Link>
      <div className="section-head" style={{marginTop:20}}><div><span className="eyebrow">ORDER DETAILS</span><h1>تفاصيل الطلب</h1><p dir="ltr">{order.order_number}</p></div><span className="tag">{labels[order.status]||order.status}</span></div>
      <section className="panel">
        <div className="section-head"><h2>المنتجات</h2><span className="muted">{new Date(order.created_at).toLocaleString('ar')}</span></div>
        {!items?.length?<p className="muted">لا توجد عناصر مسجلة لهذا الطلب.</p>:<div className="table-wrap"><table><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>{items.map(item=>{const n=item.product_name_snapshot as {ar?:string;en?:string};return <tr key={item.id}><td>{n?.ar||n?.en||'منتج رقمي'}{item.sku_snapshot&&<small className="block-muted" dir="ltr">{item.sku_snapshot}</small>}</td><td>{item.quantity}</td><td>{money(item.unit_price)}</td><td>{money(item.line_total)}</td></tr>})}</tbody></table></div>}
      </section>
      <section className="panel" style={{marginTop:20}}><h2>ملخص المبلغ</h2><div className="summary-row"><span>المجموع الفرعي</span><b>{money(order.subtotal)}</b></div><div className="summary-row"><span>الخصم</span><b>{money(order.discount_total)}</b></div><div className="summary-row"><span>الضريبة</span><b>{money(order.tax_total)}</b></div><div className="summary-row"><strong>الإجمالي</strong><strong>{money(order.total)}</strong></div><p className="block-muted">هذه الصفحة للعرض فقط. لا يمكن تغيير حالة الدفع أو إصدار تسليم من هنا.</p></section>
      {deliveryEligible ? <OrderDigitalDelivery orderId={order.id} productTitle={items?.length === 1 ? ((items[0].product_name_snapshot as {ar?:string;en?:string})?.ar || (items[0].product_name_snapshot as {ar?:string;en?:string})?.en) : undefined} productSku={items?.length === 1 ? items[0].sku_snapshot || undefined : undefined} orderNumber={order.order_number} /> : <section className="panel" style={{marginTop:20}}><h2>التسليم الرقمي</h2><p className="block-muted">ستظهر المنتجات الرقمية هنا بعد تأكيد الدفع.</p></section>}
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
