import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'
export const dynamic = 'force-dynamic'
export default async function Home() {
  const supabase = await createClient()
  const { data: products } = await supabase.from('products').select('id,name,slug,product_type').eq('status','active').limit(8)
  const { data: cats } = await supabase.from('categories').select('id,name,slug').eq('status','active').order('sort_order')
  return <main className="store-page" dir="rtl"><nav className="store-nav"><Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link><div><Link href="/account">حسابي</Link><Link href="/admin">الإدارة</Link><Link href="/login">دخول</Link><Link href="/signup" className="nav-cta">إنشاء حساب</Link></div></nav>
    <section className="hero"><span className="eyebrow">DIGITAL GOODS · GLOBAL MARKET</span><h1>كل ما تحتاجه رقمياً،<br/><em>في نقطة واحدة.</em></h1><p>منصة موحدة للبطاقات الرقمية وخدمات الشحن والمنتجات الإلكترونية.</p><Link className="primary-btn" href="#catalog">اكتشف المنتجات <span>←</span></Link><div className="hero-orbit">ن</div></section>
    <section className="store-section" id="catalog"><div className="section-head"><div><span className="eyebrow">OUR CATALOG</span><h2>تصفح المنتجات</h2></div><span className="muted">منتجات منشورة من قاعدة البيانات</span></div>
      <div className="category-row">{(cats ?? []).map(c=><span className="category-chip" key={c.id}>{localized(c.name)}</span>)}</div>
      <div className="product-grid">{(products ?? []).map(p=><article className="product-tile" key={p.id}><div className="product-symbol">✦</div><small>{p.product_type}</small><h3>{localized(p.name)}</h3><span className="muted">التفاصيل والأسعار ستظهر حسب الفئات المتاحة.</span></article>)}</div>
      {(!products || products.length===0) && <div className="empty-state"><span>✦</span><h3>الكتالوج قيد التجهيز</h3><p>لا توجد منتجات منشورة حالياً. أضف المنتجات من لوحة الإدارة بعد تسجيل الدخول بصلاحية مدير.</p></div>}
    </section><footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer></main>
}
