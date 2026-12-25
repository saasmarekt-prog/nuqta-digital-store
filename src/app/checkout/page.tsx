import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'
import CheckoutActions from './CheckoutActions'

export const dynamic = 'force-dynamic'

type CartRow = {
  cart_item_id: string
  quantity: number
  product_name: Record<string, unknown> | null
  variant_name: Record<string, unknown> | null
  sale_price: number | null
  sale_currency: string | null
  available_quantity: number
}

export default async function CheckoutPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/checkout')

  const { data, error } = await supabase.rpc('get_my_cart', { p_market_code: 'SA', p_currency: 'SAR' })
  if (error) throw new Error('تعذر تحميل سلة المشتريات')
  const items = (data ?? []) as CartRow[]
  if (!items.length) redirect('/cart')

  const total = items.reduce((sum, item) => sum + (item.sale_price == null ? 0 : Number(item.sale_price) * item.quantity), 0)
  const unavailable = items.some(item => item.sale_price == null || item.available_quantity < item.quantity)
  const tapConfigured = process.env.CHECKOUT_ENABLED === 'true' &&
    process.env.PAYMENT_PROVIDER === 'tap' &&
    Boolean(process.env.TAP_SECRET_KEY && process.env.TAP_MERCHANT_ID)
  const walletConfigured = process.env.WALLET_CHECKOUT_ENABLED === 'true'
  const mockConfigured = process.env.VERCEL_ENV === 'preview' && process.env.MOCK_PAYMENT_ENABLED === 'true'

  return <main className="store-page" dir="rtl">
    <nav className="store-nav">
      <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
      <div><Link href="/">المتجر</Link><Link href="/cart">السلة</Link><Link href="/account">حسابي</Link></div>
    </nav>
    <section className="store-section cart-section">
      <div className="section-head"><div><span className="eyebrow">SECURE CHECKOUT</span><h1>إتمام الطلب</h1></div><span className="muted">الدفع الآمن</span></div>
      <div className="cart-layout">
        <section className="panel">
          <h2>مراجعة المنتجات</h2>
          {items.map(item => <div className="cart-line" key={item.cart_item_id}>
            <div className="cart-line-info"><span className="product-symbol">✦</span><div>
              <b>{localized(item.product_name, 'منتج رقمي')}</b>
              <p>{localized(item.variant_name, 'فئة رقمية')} · الكمية {item.quantity}</p>
            </div></div>
            <strong>{item.sale_price == null ? 'غير متاح' : `${(Number(item.sale_price) * item.quantity).toFixed(2)} ${item.sale_currency}`}</strong>
          </div>)}
          <div className="cart-summary-total"><span>الإجمالي</span><strong>{total.toFixed(2)} SAR</strong></div>
        </section>
        <aside className="cart-summary">
          <span className="eyebrow">PAYMENT METHOD</span><h2>طريقة الدفع</h2>
          <div className="payment-method-option selected">
            <b>الدفع الإلكتروني عبر Tap Payments</b>
            <p>مدى والبطاقات ووسائل الدفع التي يفعّلها حساب نقطة لدى Tap.</p>
          </div>
          <div className={`payment-method-option ${walletConfigured ? 'selected' : 'disabled'}`}>
            <b>محفظة نقطة</b>
            <p>{walletConfigured ? 'يُخصم الرصيد الترويجي أولاً ثم الرصيد المشترى، مع تسجيل الحركة في دفتر القيود.' : 'تم تجهيز خصم الرصيد وربطه بدفتر القيود. خيار الدفع بالمحفظة ينتظر اعتماد التشغيل.'}</p>
          </div>
          {unavailable ? <p className="error-text">يوجد منتج غير متاح أو كمية غير متوفرة. ارجع إلى السلة لتعديل الطلب.</p> :
            <CheckoutActions tapEnabled={tapConfigured} walletEnabled={walletConfigured} mockEnabled={mockConfigured} />}
          <p className="muted">لا يتم اعتبار الطلب مدفوعاً إلا بعد التحقق من مزود الدفع أو من محاكي الدفع المحمي في المعاينة فقط.</p>
          <Link href="/cart" className="cart-continue">العودة إلى السلة ←</Link>
        </aside>
      </div>
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
