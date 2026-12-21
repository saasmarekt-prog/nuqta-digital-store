import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'
import { BrandMark } from '@/components/BrandMark'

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
        <Link href="/" className="brand"><span className="brand-mark"><BrandMark className="nuqta-brand-symbol" /></span><b>نقطة</b></Link>
        <div><Link href="/nuqta-cards">بطاقات نقطة</Link><Link href="/cart">السلة</Link>{user ? <><Link href="/wallet">المحفظة</Link><Link href="/account">حسابي</Link><Link href="/settings">الإعدادات</Link>{isAdmin ? <Link href="/admin">الإدارة</Link> : null}</> : <><Link href="/login">دخول</Link><Link href="/signup" className="nav-cta">إنشاء حساب</Link></>}</div>
      </nav>
      <section className="hero">
        <span className="eyebrow">NUQTA · DIGITAL COMMERCE</span>
        <h1>عالمك الرقمي،<br/><em>أصبح أقرب.</em></h1>
        <p>اكتشف البطاقات الرقمية وخدمات الشحن في تجربة موحدة، واضحة، ومصممة لتجعل كل خطوة أسهل.</p>
        <div className="hero-actions">
          <Link className="primary-btn" href="#catalog">اكتشف المتجر <span>←</span></Link>
          <Link className="hero-secondary-link" href="/nuqta-cards">اكتشف بطاقات نقطة</Link>
        </div>
        <div className="hero-orbit"><BrandMark className="nuqta-brand-symbol" /></div>
        <div className="hero-signature"><span className="hero-signature-dot"/> تجربة رقمية بهوية نقطة <i>✦</i></div>
      </section>
      <section className="nuqta-trust-strip" aria-label="مميزات نقطة">
        <article><span>◈</span><div><b>تجربة موحدة</b><small>متجر ومحفظة في مكان واحد</small></div></article>
        <article><span>✧</span><div><b>وضوح في كل خطوة</b><small>تفاصيل المنتج قبل المتابعة</small></div></article>
        <article><span>⌁</span><div><b>حسابك تحت سيطرتك</b><small>تابع رصيدك وسجل حركاتك</small></div></article>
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
            <div className="wallet-entry-art" aria-hidden="true"><span>◈</span><BrandMark className="nuqta-brand-symbol" /></div>
            <div className="wallet-entry-copy">
              <span className="eyebrow">NUQTA DIGITAL WALLET</span>
              <h2>محفظتك الرقمية، أقرب إليك</h2>
              <p>اشحن رصيدك ببطاقة نقطة، وتابع أرصدتك وحركات محفظتك من مكان واحد.</p>
              <Link href="/wallet" className="wallet-entry-button">افتح محفظتك <span>←</span></Link>
            </div>
            <div className="wallet-entry-glow" aria-hidden="true" />
          </div>
        </section>
      ) : null}
      <section className="nuqta-how-section">
        <div className="section-head"><div><span className="eyebrow">A SIMPLE JOURNEY</span><h2>تجربة نقطة في ثلاث خطوات</h2></div><span className="muted">من الاكتشاف إلى الاستخدام</span></div>
        <div className="nuqta-how-grid">
          <article><span className="nuqta-how-number">01</span><i>⌕</i><h3>اكتشف</h3><p>تصفح الفئات والمنتجات الرقمية المتاحة.</p></article>
          <article><span className="nuqta-how-number">02</span><i>◇</i><h3>اختر</h3><p>راجع التفاصيل والسعر والتوفر قبل المتابعة.</p></article>
          <article><span className="nuqta-how-number">03</span><i>✦</i><h3>استخدم</h3><p>تابع طلباتك ورصيدك من حسابك في نقطة.</p></article>
        </div>
      </section>
      <section className="store-section" id="catalog">
        <div className="section-head">
          <div><span className="eyebrow">THE DIGITAL COLLECTION</span><h2>تصفح المنتجات</h2></div>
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
          <div className="empty-state nuqta-catalog-empty">
            <div className="nuqta-empty-orbit"><BrandMark className="nuqta-brand-symbol" /><i>✦</i></div>
            <span className="eyebrow">THE COLLECTION IS IN PREPARATION</span>
            <h3>نجهّز لك تجربة تسوق تليق بك</h3>
            <p>لا توجد حالياً منتجات تجمع بين سعر بيع معتمد ومخزون متاح. ستظهر المنتجات هنا تلقائياً بعد اعتماد الأسعار وتوفر المخزون.</p>
            <Link href="/nuqta-cards" className="text-link">استكشف بطاقات نقطة ←</Link>
          </div>
        )}
      </section>
      <footer className="store-footer"><span className="brand"><span className="brand-mark">ن</span><b>نقطة</b></span><p>تجربة رقمية أكثر وضوحاً وأناقة.</p><small>© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</small></footer>
    </main>
  )
}
