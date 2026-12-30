import Link from 'next/link'

const links = [
  { href: '/about', label: 'من نحن' },
  { href: '/contact', label: 'الدعم والتواصل' },
  { href: '/terms', label: 'الشروط والأحكام' },
  { href: '/refund-policy', label: 'سياسة الاسترجاع' },
  { href: '/privacy', label: 'سياسة الخصوصية' },
]

export default function LegalPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="store-page" dir="rtl">
      <header className="customer-header">
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <nav className="customer-desktop-tabs" aria-label="روابط المتجر">
          <Link className="customer-tab" href="/">المتجر</Link>
          <Link className="customer-tab" href="/cart">السلة</Link>
          <Link className="customer-tab" href="/account">حسابي</Link>
        </nav>
      </header>
      <article className="legal-page">
        <span className="eyebrow">NUQTA · CUSTOMER INFORMATION</span>
        <aside role="note" aria-label="تنبيه استكمال بيانات النشر" style={{ border: '1px solid #d69e36', background: '#fff8e8', color: '#684b12', borderRadius: 12, padding: '12px 16px', marginBottom: 20 }}>
          <strong>نسخة مراجعة قبل النشر النهائي</strong>
          <p style={{ margin: '6px 0 0' }}>أُدرجت بيانات المنشأة والعنوان التي زودتنا بها. يجب مطابقتها مع مستند العنوان الوطني الرسمي، ومراجعة النصوص ومطابقتها مع ممارسات المنصة الفعلية قبل اعتماد هذه الصفحات أو تفعيل الدفع الحي.</p>
        </aside>
        <h1>{title}</h1>
        <p className="legal-intro">{intro}</p>
        <div className="legal-content">{children}</div>
        <p className="legal-contact">للاستفسارات أو الشكاوى: <a href="mailto:mtjrnqth@gmail.com">mtjrnqth@gmail.com</a></p>
      </article>
      <footer className="store-footer">
        <span className="brand"><span className="brand-mark">ن</span><b>نقطة</b></span>
        <nav className="legal-footer-links" aria-label="السياسات والدعم">
          {links.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
        </nav>
        <small>© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</small>
      </footer>
    </main>
  )
}
