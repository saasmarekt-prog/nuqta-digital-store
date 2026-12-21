import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { signOutUser } from '@/app/account/actions'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/settings')
  const [{ data: profile }, { data: adminResult }] = await Promise.all([
    supabase.from('profiles').select('display_name,locale,account_status').eq('id', user.id).maybeSingle(),
    supabase.rpc('current_user_is_admin'),
  ])
  const isAdmin = adminResult === true

  return <main className="store-page" dir="rtl">
    <nav className="store-nav">
      <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
      <div><Link href="/">المتجر</Link><Link href="/account">حسابي</Link><Link href="/wallet">المحفظة</Link>{isAdmin ? <Link href="/admin">الإدارة</Link> : null}</div>
    </nav>
    <section className="store-section">
      <div className="section-head"><div><span className="eyebrow">ACCOUNT PREFERENCES</span><h1>الإعدادات</h1></div></div>
      <div className="panel-grid">
        <section className="panel"><span className="eyebrow">PROFILE</span><h2>بيانات الحساب</h2><p>الاسم: {profile?.display_name || 'لم يُحدد بعد'}</p><p>البريد الإلكتروني: {user.email || '—'}</p><p>اللغة: {profile?.locale === 'en' ? 'English' : 'العربية'}</p><p>حالة الحساب: {profile?.account_status || 'غير محدد'}</p></section>
        <section className="panel"><span className="eyebrow">QUICK LINKS</span><h2>إدارة حسابك</h2><p><Link className="text-link" href="/account">الملف والطلبات والمكافآت ←</Link></p><p><Link className="text-link" href="/wallet">المحفظة ←</Link></p><p><Link className="text-link" href="/forgot-password">تغيير كلمة المرور / استعادتها ←</Link></p></section>
      </div>
      <section className="panel" style={{marginTop:24}}>
        <span className="eyebrow">SESSION</span><h2>تسجيل الخروج</h2><p>إنهاء جلسة الدخول الحالية على هذا الجهاز.</p>
        <form action={signOutUser}><button type="submit" className="primary-btn">تسجيل الخروج</button></form>
      </section>
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
