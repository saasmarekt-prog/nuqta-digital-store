import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'
import CartLineActions from './CartLineActions'\nimport UnavailableAction from '@/components/UnavailableAction'

export const dynamic = 'force-dynamic'

type CartRow = {
  cart_item_id: string
  variant_id: string
  quantity: number
  product_slug: string | null
  product_name: Record<string, unknown> | null
  variant_name: Record<string, unknown> | null
  denomination: number | null
  denomination_currency: string | null
  sale_price: number | null
  sale_currency: string | null
  available_quantity: number
}

export default async function CartPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/cart')

  const { data, error } = await supabase.rpc('get_my_cart', { p_market_code: 'SA', p_currency: 'SAR' })
  if (error) throw new Error('تعذر تحميل سلة المشتريات')
  const items = (data ?? []) as CartRow[]
  const total = items.reduce((sum, item) => sum + (item.sale_price == null ? 0 : Number(item.sale_price) * item.quantity), 0)
  const hasUnavailable = items.some(item => item.sale_price == null || !item.product_name || item.available_quantity < item.quantity)

  return <main className="store-page" dir="rtl">
    <nav className="store-nav">
      <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
      <div><Link href="/">المتجر</Link><Link href="/account">حسابي</Link></div>
    </nav>
    <section className="store-section cart-section">
      <div className="section-head"><div><span className="eyebrow">YOUR CART</span><h1>سلة المشتريات</h1></div><span className="muted">{items.length} منتج</span></div>
      {error ? <p className="error-text">تعذر تحميل السلة. أعد المحاولة.</p> : !items.length ? (
        <div className="empty-state"><span>✦</span><h3>سلتك فارغة</h3><p>أضف المنتجات الرقمية المتاحة لتظهر هنا.</p><Link className="primary-btn" href="/">تصفح المتجر</Link></div>
      ) : <>
        <div className="cart-layout">
          <div className="cart-lines">
            {items.map(item => {
              const unavailable = item.sale_price == null || !item.product_name || item.available_quantity < item.quantity
              return <article className="cart-line" key={item.cart_item_id}>
                <div className="cart-line-info">
                  <span className="product-symbol">✦</span>
                  <div>
                    <b>{localized(item.product_name, 'منتج غير متاح')}</b>
                    <p>{localized(item.variant_name, 'فئة رقمية')}{item.denomination ? ` · ${Number(item.denomination).toLocaleString('ar-SA')} ${item.denomination_currency ?? ''}` : ''}</p>
                    {unavailable ? <small className="error-text">{item.sale_price == null ? 'السعر أو المنتج غير متاح حالياً.' : `المخزون المتاح: ${item.available_quantity}`}</small> : <small className="muted">متاح: {item.available_quantity}</small>}
                  </div>
                </div>
                <div className="cart-line-end">
                  <strong>{item.sale_price == null ? '—' : `${(Number(item.sale_price) * item.quantity).toFixed(2)} ${item.sale_currency}`}</strong>
                  <CartLineActions id={item.cart_item_id} initialQuantity={item.quantity} />
                </div>
              </article>
            })}
          </div>
          <aside className="cart-summary">
            <span className="eyebrow">ORDER SUMMARY</span><h2>ملخص الطلب</h2>
            <div className="cart-summary-row"><span>الإجمالي الفرعي</span><b>{total.toFixed(2)} SAR</b></div>
            <div className="cart-summary-row"><span>الضريبة</span><b>تُحدد عند إعداد الدفع</b></div>
            <div className="cart-summary-total"><span>الإجمالي الحالي</span><strong>{total.toFixed(2)} SAR</strong></div>
            {hasUnavailable
              ? <UnavailableAction className="primary-btn cart-checkout" label="لماذا لا يمكن إتمام الطلب؟" message="يوجد منتج بسعر أو مخزون غير معتمد. أزل المنتج غير المتاح أو انتظر تحديث المخزون. لم يتم إنشاء طلب أو خصم أي مبلغ." />
              : <Link className="primary-btn cart-checkout" href="/checkout">متابعة إلى إتمام الطلب</Link>}
            <p className="muted">{hasUnavailable ? 'أزل المنتجات غير المتاحة أو انتظر تحديث السعر والمخزون.' : 'راجع خيارات الدفع المتاحة في صفحة إتمام الطلب.'}</p>
            <Link href="/" className="cart-continue">متابعة التسوق ←</Link>
          </aside>
        </div>
      </>}
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
