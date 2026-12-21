import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'

export const dynamic = 'force-dynamic'

type JsonLocale = Record<string, unknown> | null
type CatalogItem = {
  product_slug: string
  product_type: string
  category_name: JsonLocale
  product_name: JsonLocale
  variant_id: string
  variant_name: JsonLocale
  denomination: number | null
  denomination_currency: string | null
  sale_price: number
  sale_currency: string
  available_quantity: number
}
type CategoryItem = { id: string; name: JsonLocale; slug: string }

const typeLabels: Record<string, string> = {
  gift_card: 'بطاقة رقمية',
  mobile_topup: 'شحن رصيد',
  digital_code: 'كود رقمي',
  service: 'خدمة رقمية',
}

export default async function Home() {
  const supabase = await createClient()
  const [{ data: rawProducts }, { data: rawCats }, { data: { user } }] = await Promise.all([
    supabase.rpc('get_public_store_catalog', { p_market_code: 'SA', p_currency: 'SAR' }),
    supabase.from('categories').select('id,name,slug').eq('status', 'active').order('sort_order'),
    supabase.auth.getUser(),
  ])
  const products = (rawProducts ?? []) as CatalogItem[]
  const cats = (rawCats ?? []) as CategoryItem[]
  let isAdmin = false
  if (user) {
    const { data } = await supabase.rpc('current_user_is_admin')
    isAdmin = data === true
  }

  return (
    <main className="store-page" dir="rtl">
      <nav className="store-nav">
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <div><Link href="/nuqta-cards">بطاقات نقطة</Link><Link href="/cart">السلة</Link>{user ? <><Link href="/account">حسابي</Link><Link href="/settings">الإعدادات</Link>{isAdmin ? <Link href="/admin">الإدارة</Link> : null}</> : <><Link href="/login">دخول</Link><Link href="/signup" className="nav-cta">إنشاء حساب</Link></>}</div>
      </nav>
      <section className="hero">
        <span className="eyebrow">DIGITAL GOODS · SAUDI MARKET</span>
        <h1>كل ما تحتاجه رقمياً،<br/><em>في نقطة واحدة.</em></h1>
        <p>بطاقات رقمية وخدمات شحن، مع أسعار ومخزون متاحين فعلياً.</p>
        <Link className="primary-btn" href="#catalog">اكتشف الكتالوج <span>←</span></Link>
        <div className="hero-orbit">ن</div>
      </section>
      <section className="nuqta-home-promo" aria-label="بطاقات نقطة">
        <div className="nuqta-home-promo-copy">
          <span className="eyebrow">NUQTA WALLET CARDS</span>
          <h2>بطاقات نقطة، <em>رصيدك بطريقتك.</em></h2>
          <p>اكتشف بطاقات شحن محفظة نقطة الرقمية بتصميم حصري. اختر الفئة المناسبة واسترد البطاقة في محفظتك عند توفرها.</p>
          <Link href="/nuqta-cards" className="nuqta-home-promo-link">استعرض بطاقات نقطة <span>←</span></Link>
        </div>
        <div className="nuqta-home-promo-art" aria-hidden="true">
          <div className="nuqta-home-mini-card"><span>نقطة <small>NUQTA</small></span><i>✦</i><b>WALLET TOP-UP</b><strong>رصيدك يبدأ هنا</strong><small>EXCLUSIVE DIGITAL CARD</small></div>
        </div>
      </section>
      {user ? (
        <section className="wallet-entry-wrap" aria-label="المحفظة">
          <div className="wallet-entry-card">
            <div className="wallet-entry-art" aria-hidden="true"><span>◈</span><i>ن</i></div>
            <div className="wallet-entry-copy">
              <span className="eyebrow">NUQTA DIGITAL WALLET</span>
              <h2>محفظتك الرقمية، أقرب إليك</h2>
              <p>اشحن رصيدك ببطاقة نقطة، وتابع أرصدتك وحركات محفظتك من مكان واحد.</p>
              <Link href="/wallet" className="wallet-entry-button">اشحن محفظتك <span>←</span></Link>
            </div>
            <div className="wallet-entry-glow" aria-hidden="true" />
          </div>
        </section>
      ) : null}
      <section className="store-section" id="catalog">
        <div className="section-head">
          <div><span className="eyebrow">OUR CATALOG</span><h2>تصفح المنتجات</h2></div>
          <span className="muted">السوق السعودي · الريال السعودي</span>
        </div>
        <div className="category-row">{cats.map((c) => <span className="category-chip" key={c.id}>{localized(c.name)}</span>)}</div>
        {products?.length ? (
          <div className="product-grid">
            {products.map((p) => (
              <Link href={`/products/${p.product_slug}`} className="product-tile" key={p.variant_id}>
                <div className="product-symbol">✦</div>
                <small>{typeLabels[p.product_type] ?? 'منتج رقمي'} · {localized(p.category_name, 'متجر نقطة')}</small>
                <h3>{localized(p.product_name)}</h3>
                <p>{localized(p.variant_name, 'الفئة المتاحة')}{p.denomination ? ` · ${Number(p.denomination).toLocaleString('ar-SA')} ${p.denomination_currency ?? ''}` : ''}</p>
                <div className="catalog-price">{Number(p.sale_price).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {p.sale_currency}</div>
                <span className="muted">متاح: {Number(p.available_quantity)} فقط</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span>✦</span><h3>الكتالوج قيد التجهيز</h3>
            <p>لا توجد حالياً منتجات تجمع بين سعر بيع معتمد ومخزون متاح. سنعرض المنتج تلقائياً بعد اعتماد السعر وتوفر البطاقات الصالحة.</p>
          </div>
        )}
      </section>
      <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
    </main>
  )
}
