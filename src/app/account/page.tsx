import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { claimReferralCode, signOutUser } from '@/app/account/actions'
import ReferralShare from '@/components/ReferralShare'
import CustomerNavigation from '@/components/CustomerNavigation'
import WelcomePushPrompt from '@/components/WelcomePushPrompt'

const statusLabels: Record<string, string> = {
  pending: 'قيد الانتظار', awaiting_payment: 'بانتظار الدفع', paid: 'مدفوع',
  processing: 'قيد المعالجة', fulfilled: 'مكتمل', cancelled: 'ملغي',
  refunded: 'مسترد', failed: 'فشل',
}

const accountTabs = [
  { id: 'overview', label: 'نظرة عامة', icon: '◫' },
  { id: 'orders', label: 'طلباتي', icon: '▤' },
  { id: 'rewards', label: 'المكافآت والإحالات', icon: '✦' },
  { id: 'profile', label: 'بيانات الحساب', icon: '◎' },
] as const

type AccountTab = typeof accountTabs[number]['id']

export const dynamic = 'force-dynamic'

export default async function AccountPage({ searchParams }: { searchParams?: Promise<{ referral?: string; referral_error?: string; tab?: string; pushPrompt?: string }> }) {
  const params = searchParams ? await searchParams : {}
  const activeTab: AccountTab = accountTabs.some(tab => tab.id === params.tab) ? params.tab as AccountTab : 'overview'
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/account')

  const [{ data: profile }, { data: orders, error }, { data: rewardBalance }, { data: rewardHistory }, { data: referralCode }, { data: rewardTier }] = await Promise.all([
    supabase.from('profiles').select('display_name,locale,account_status').eq('id', user.id).maybeSingle(),
    supabase.from('orders').select('id,order_number,status,currency,total,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
    supabase.rpc('get_my_reward_balance'),
    supabase.from('rewards_ledger').select('id,event_type,points,description,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
    supabase.rpc('get_my_referral_code'),
    supabase.rpc('get_my_reward_tier'),
  ])

  return <main className="store-page" dir="rtl">
    <CustomerNavigation active={activeTab === 'orders' ? 'orders' : 'account'} authenticated />
    {params.pushPrompt === '1' ? <WelcomePushPrompt userId={user.id} /> : null}
    <section className="store-section account-workspace">
      <div className="account-welcome">
        <div><span className="eyebrow">YOUR NUQTA SPACE</span><h1>أهلاً بك، {profile?.display_name || 'في نقطة'}</h1><p>كل ما تحتاجه لحسابك وطلباتك ومكافآتك في مكان واحد.</p></div>
        <span className="account-email">{user.email}</span>
      </div>

      <nav className="account-tabs" aria-label="أقسام الحساب">
        {accountTabs.map(tab => <Link key={tab.id} href={'/account?tab=' + tab.id} className={activeTab === tab.id ? 'account-tab active' : 'account-tab'} aria-current={activeTab === tab.id ? 'page' : undefined}>
          <span aria-hidden="true">{tab.icon}</span>{tab.label}
        </Link>)}
      </nav>

      {activeTab === 'overview' ? <div className="account-tab-content">
        <div className="account-summary-grid">
          <Link href="/wallet" className="account-summary-card"><span>◈</span><small>المحفظة</small><strong>عرض الرصيد والحركات</strong><i>افتح المحفظة ←</i></Link>
          <Link href="/account?tab=orders" className="account-summary-card"><span>▤</span><small>الطلبات</small><strong>{Number(orders?.length ?? 0)} طلبات مسجلة</strong><i>تابع مشترياتك ←</i></Link>
          <Link href="/account?tab=rewards" className="account-summary-card"><span>✦</span><small>نقاط المكافآت</small><strong>{Number(rewardBalance ?? 0).toLocaleString('ar-SA')} نقطة</strong><i>المكافآت والإحالات ←</i></Link>
          <div className="account-summary-card"><span>♛</span><small>مستوى العضوية</small><strong>{rewardTier?.[0]?.tier_name ?? 'برونزي'}</strong><i>{Number(rewardTier?.[0]?.completed_orders ?? 0)} طلب مكتمل</i></div>
        </div>
        <section className="panel account-quick-panel">
          <div><span className="eyebrow">QUICK ACCESS</span><h2>ابدأ من حيث تريد</h2><p>اختر القسم المطلوب مباشرة دون التنقل بين صفحات كثيرة.</p></div>
          <div className="account-quick-links"><Link href="/">تصفح المتجر</Link><Link href="/cart">سلة المشتريات</Link><Link href="/wallet">المحفظة</Link><Link href="/settings">إعدادات الحساب</Link><Link href="/notifications">مركز الإشعارات</Link></div>
        </section>
      </div> : null}

      {activeTab === 'orders' ? <section className="panel account-tab-content">
        <div className="section-head"><div><span className="eyebrow">ORDER HISTORY</span><h2>طلباتي</h2><p>تابع حالة مشترياتك وافتح تفاصيل أي طلب.</p></div><span className="muted">آخر 20 طلباً</span></div>
        {error ? <p className="error-text">تعذر تحميل الطلبات حالياً. حاول مرة أخرى لاحقاً.</p> : !orders?.length ? <div className="empty-state"><span>✦</span><h3>لا توجد طلبات بعد</h3><p>ستظهر مشترياتك هنا بعد إتمام الطلب.</p><Link className="primary-btn" href="/">اكتشف المتجر</Link></div> :
          <div className="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>الحالة</th><th>الإجمالي</th><th>التاريخ</th></tr></thead><tbody>{orders.map(order => <tr key={order.id}><td><Link className="text-link" href={'/account/orders/' + order.id}>{order.order_number}</Link></td><td>{statusLabels[order.status] || order.status}</td><td>{Number(order.total).toFixed(2)} {order.currency}</td><td>{new Date(order.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
      </section> : null}

      {activeTab === 'rewards' ? <div className="account-tab-content account-rewards-stack">
        <section className="panel">
          <div className="section-head"><div><span className="eyebrow">INVITE & EARN</span><h2>ادعُ أصدقاءك واكسب نقاطاً</h2><p>شارك رابطك. تسجل الدعوة بعد إنشاء الحساب، وتُمنح المكافآت بعد أول طلب مؤهل مكتمل.</p></div></div>
          <div className="referral-code-display"><small>رمز دعوتك</small><strong>{referralCode || 'غير متاح حالياً'}</strong></div>
          {referralCode ? <ReferralShare code={referralCode} /> : null}
          {params.referral === 'claimed' ? <div className="referral-success-toast" role="status"><span aria-hidden="true">✓</span><div><strong>تم تسجيل الدعوة بنجاح!</strong><small>شكراً لمشاركتك نقطة. ستُحتسب المكافأة بعد أول طلب مؤهل مكتمل.</small></div></div> : null}
          {params.referral_error === 'invalid' ? <p className="error-text" role="alert">صيغة رمز الدعوة غير صحيحة.</p> : null}
          {params.referral_error === 'disabled' ? <p className="error-text" role="alert">برنامج الإحالات غير مفعّل حالياً.</p> : null}
          {params.referral_error === 'self' ? <p className="error-text" role="alert">لا يمكنك استخدام رمز الدعوة الخاص بك.</p> : null}
          {params.referral_error === 'claimed' ? <p className="error-text" role="alert">سبق تسجيل رمز دعوة لهذا الحساب.</p> : null}
          {params.referral_error === 'notfound' ? <p className="error-text" role="alert">رمز الدعوة غير موجود أو غير صالح.</p> : null}
          <form action={claimReferralCode} className="form-grid referral-claim-form">
            <label>هل لديك رمز دعوة من صديق؟<input name="referral_code" minLength={12} maxLength={12} pattern="[A-Fa-f0-9]{12}" placeholder="أدخل رمز الدعوة المكوّن من 12 خانة" required /></label>
            <button className="primary-btn" type="submit">تأكيد رمز الدعوة</button>
          </form>
        </section>
        <section className="panel">
          <div className="section-head"><div><span className="eyebrow">REWARD ACTIVITY</span><h2>سجل النقاط</h2></div><strong className="account-points-total">{Number(rewardBalance ?? 0).toLocaleString('ar-SA')} نقطة</strong></div>
          {!rewardHistory?.length ? <p className="muted">لا توجد حركات نقاط مسجلة حتى الآن.</p> : <div className="table-wrap"><table><thead><tr><th>الحركة</th><th>النقاط</th><th>التاريخ</th></tr></thead><tbody>{rewardHistory.map(entry => <tr key={entry.id}><td>{entry.description || (entry.event_type === 'award' ? 'مكافأة' : 'حركة نقاط')}</td><td>{entry.points > 0 ? '+' : ''}{entry.points}</td><td>{new Date(entry.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
        </section>
      </div> : null}

      {activeTab === 'profile' ? <div className="account-tab-content">
        <section className="panel">
          <span className="eyebrow">PROFILE & SECURITY</span><h2>بيانات الحساب</h2>
          <div className="account-profile-list"><div><small>الاسم</small><strong>{profile?.display_name || 'لم يُحدد بعد'}</strong></div><div><small>البريد الإلكتروني</small><strong>{user.email}</strong></div><div><small>حالة الحساب</small><strong>{profile?.account_status === 'active' ? 'نشط' : (profile?.account_status || 'غير محدد')}</strong></div><div><small>اللغة</small><strong>{profile?.locale === 'en' ? 'English' : 'العربية'}</strong></div></div>
          <div className="account-quick-links"><Link href="/settings">إدارة الإعدادات</Link><Link href="/wallet">إدارة المحفظة</Link></div>
          <form action={signOutUser} className="account-signout"><button type="submit" className="secondary-btn">تسجيل الخروج</button></form>
        </section>
      </div> : null}
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
