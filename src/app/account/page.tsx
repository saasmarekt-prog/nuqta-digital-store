import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'

const statusLabels: Record<string,string> = {
  pending: 'قيد الانتظار', awaiting_payment: 'بانتظار الدفع', paid: 'مدفوع',
  processing: 'قيد المعالجة', fulfilled: 'مكتمل', cancelled: 'ملغي',
  refunded: 'مسترد', failed: 'فشل',
}

export const dynamic = 'force-dynamic'

export default async function AccountPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/account')

  const [{ data: profile }, { data: orders, error }] = await Promise.all([
    supabase.from('profiles').select('display_name,locale,account_status').eq('id', user.id).maybeSingle(),
    supabase.from('orders').select('id,order_number,status,currency,total,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
  ])

  return <main className="store-page" dir="rtl">
    <nav className="store-nav">
      <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
      <div><Link href="/">المتجر</Link><Link href="/wallet">المحفظة</Link><Link href="/admin">الإدارة</Link></div>
    </nav>
    <section className="store-section">
      <div className="section-head"><div><span className="eyebrow">CUSTOMER ACCOUNT</span><h1>حسابي</h1></div><span className="muted">{user.email}</span></div>
      <div className="panel-grid">
        <section className="panel"><span className="eyebrow">PROFILE</span><h2>{profile?.display_name || 'مرحباً بك في نقطة'}</h2><p>حالة الحساب: {profile?.account_status === 'active' ? 'نشط' : (profile?.account_status || 'غير محدد')}</p><p>اللغة المفضلة: {profile?.locale === 'en' ? 'English' : 'العربية'}</p></section>
        <section className="panel"><span className="eyebrow">WALLET</span><h2>المحفظة</h2><p>تابع أنواع الرصيد وسجل القيود المحاسبية من صفحة المحفظة.</p><Link className="text-link" href="/wallet">عرض المحفظة ←</Link><span className="block-muted">عمليات الشحن والخصم غير مفعّلة حالياً.</span></section>
      </div>
      <section className="panel" style={{marginTop:24}}>
        <div className="section-head"><div><span className="eyebrow">ORDER HISTORY</span><h2>طلباتي</h2></div><span className="muted">آخر 20 طلباً</span></div>
        {error ? <p className="error-text">تعذر تحميل الطلبات حالياً. حاول مرة أخرى لاحقاً.</p> : !orders?.length ? <div className="empty-state"><span>✦</span><h3>لا توجد طلبات بعد</h3><p>ستظهر طلباتك هنا بعد إتمام عمليات الشراء.</p><Link className="primary-btn" href="/">العودة إلى المتجر</Link></div> :
          <div className="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>الحالة</th><th>الإجمالي</th><th>التاريخ</th></tr></thead><tbody>{orders.map(order=><tr key={order.id}><td>{order.order_number}</td><td>{statusLabels[order.status] || order.status}</td><td>{Number(order.total).toFixed(2)} {order.currency}</td><td>{new Date(order.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
      </section>
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
