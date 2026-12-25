import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { claimReferralCode, signOutUser } from '@/app/account/actions'
import ReferralShare from '@/components/ReferralShare'

const statusLabels: Record<string,string> = {
  pending: 'قيد الانتظار', awaiting_payment: 'بانتظار الدفع', paid: 'مدفوع',
  processing: 'قيد المعالجة', fulfilled: 'مكتمل', cancelled: 'ملغي',
  refunded: 'مسترد', failed: 'فشل',
}

export const dynamic = 'force-dynamic'

export default async function AccountPage({ searchParams }: { searchParams?: Promise<{ referral?: string; referral_error?: string }> }) {
  const params = searchParams ? await searchParams : {}
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/account')

  const [{ data: profile }, { data: orders, error }, { data: rewardBalance }, { data: rewardHistory }, { data: referralCode }, { data: rewardTier }] = await Promise.all([
    supabase.from('profiles').select('display_name,locale,account_status').eq('id', user.id).maybeSingle(),
    supabase.from('orders').select('id,order_number,status,currency,total,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
    supabase.rpc('get_my_reward_balance'),
    supabase.from('rewards_ledger').select('id,event_type,points,description,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(5),
    supabase.rpc('get_my_referral_code'),
    supabase.rpc('get_my_reward_tier'),
  ])

  return <main className="store-page" dir="rtl">
    <nav className="store-nav">
      <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
      <div><Link href="/">المتجر</Link><Link href="/wallet">المحفظة</Link><Link href="/settings">الإعدادات</Link><form action={signOutUser} style={{display:"inline"}}><button type="submit" className="text-link" style={{background:"none",border:0,cursor:"pointer"}}>تسجيل الخروج</button></form></div>
    </nav>
    <section className="store-section">
      <div className="section-head"><div><span className="eyebrow">CUSTOMER ACCOUNT</span><h1>حسابي</h1></div><span className="muted">{user.email}</span></div>
      <div className="panel-grid">
        <section className="panel"><span className="eyebrow">PROFILE</span><h2>{profile?.display_name || 'مرحباً بك في نقطة'}</h2><p>حالة الحساب: {profile?.account_status === 'active' ? 'نشط' : (profile?.account_status || 'غير محدد')}</p><p>اللغة المفضلة: {profile?.locale === 'en' ? 'English' : 'العربية'}</p></section>
        <section className="panel"><span className="eyebrow">WALLET</span><h2>المحفظة</h2><p>تابع أنواع الرصيد وسجل القيود المحاسبية من صفحة المحفظة.</p><Link className="text-link" href="/wallet">عرض المحفظة ←</Link><span className="block-muted">استخدام رصيد المحفظة في المشتريات يعتمد على تفعيل مسار الدفع من إعدادات المنصة.</span></section>
        <section className="panel"><span className="eyebrow">REWARDS</span><h2>{Number(rewardBalance ?? 0).toLocaleString('ar-SA')} نقطة</h2><p>رصيد نقاط المكافآت منفصل عن رصيدك النقدي في المحفظة.</p><span className="block-muted">100 نقطة = 1 ريال. الحد الأدنى 500 نقطة، ويصبح الرصيد الترويجي قابلاً للإنفاق عند تفعيل الدفع من المحفظة.</span><Link className="text-link" href="/wallet">استبدال نقاطي ←</Link></section>
        <section className="panel"><span className="eyebrow">LOYALTY TIER</span><h2>{rewardTier?.[0]?.tier_name ?? 'برونزي'}</h2><p>الطلبات المكتملة: {Number(rewardTier?.[0]?.completed_orders ?? 0)}</p>{rewardTier?.[0]?.next_tier_name ? <span className="block-muted">باقي {rewardTier[0].remaining_orders} طلب للوصول إلى {rewardTier[0].next_tier_name}.</span> : <span className="block-muted">وصلت إلى أعلى مستوى متاح حالياً.</span>}</section>
      </div>

      <section className="panel" style={{marginTop:24}}>
        <div className="section-head"><div><span className="eyebrow">INVITE & EARN</span><h2>ادعُ أصدقاءك واكسب نقاطاً</h2></div></div>
        <p>رمز دعوتك الخاص:</p>
        <p><code style={{fontSize:22,letterSpacing:3,fontWeight:700}}>{referralCode || 'غير متاح حالياً'}</code></p>
        {referralCode ? <ReferralShare code={referralCode} /> : null}
        <p className="block-muted">شارك الرمز مع صديقك. بعد تسجيله، يدخل الرمز في حسابه. تُمنح المكافأتان بعد إتمام أول طلب مؤهل، إذا كان البرنامج مفعّلاً.</p>
        {params.referral === 'claimed' ? <p className="success-text">تم تسجيل رمز الدعوة بنجاح. ستُحتسب المكافأة بعد أول طلب مؤهل.</p> : null}
        {params.referral_error === 'invalid' ? <p className="error-text">صيغة رمز الدعوة غير صحيحة.</p> : null}
        {params.referral_error === 'disabled' ? <p className="error-text">برنامج الإحالات غير مفعّل حالياً.</p> : null}
        {params.referral_error === 'self' ? <p className="error-text">لا يمكنك استخدام رمز الدعوة الخاص بك.</p> : null}
        {params.referral_error === 'claimed' ? <p className="error-text">سبق تسجيل رمز دعوة لهذا الحساب.</p> : null}
        {params.referral_error === 'notfound' ? <p className="error-text">رمز الدعوة غير موجود أو غير صالح.</p> : null}
        <form action={claimReferralCode} className="form-grid" style={{marginTop:16}}>
          <label>لديك رمز دعوة؟ أدخله هنا<input name="referral_code" minLength={12} maxLength={12} pattern="[A-Fa-f0-9]{12}" placeholder="مثال: A1B2C3D4E5F6" required /></label>
          <button className="primary-btn" type="submit">تسجيل رمز الدعوة</button>
        </form>
      </section>
      <section className="panel" style={{marginTop:24}}>
        <div className="section-head"><div><span className="eyebrow">REWARD ACTIVITY</span><h2>آخر حركات المكافآت</h2></div></div>
        {!rewardHistory?.length ? <p className="muted">لا توجد مكافآت مسجلة حتى الآن.</p> : <div className="table-wrap"><table><thead><tr><th>الحركة</th><th>النقاط</th><th>التاريخ</th></tr></thead><tbody>{rewardHistory.map((entry) => <tr key={entry.id}><td>{entry.description || (entry.event_type === 'award' ? 'مكافأة' : 'حركة نقاط')}</td><td>{entry.points > 0 ? '+' : ''}{entry.points}</td><td>{new Date(entry.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
      </section>
      <section className="panel" style={{marginTop:24}}>
        <div className="section-head"><div><span className="eyebrow">ORDER HISTORY</span><h2>طلباتي</h2></div><span className="muted">آخر 20 طلباً</span></div>
        {error ? <p className="error-text">تعذر تحميل الطلبات حالياً. حاول مرة أخرى لاحقاً.</p> : !orders?.length ? <div className="empty-state"><span>✦</span><h3>لا توجد طلبات بعد</h3><p>ستظهر طلباتك هنا بعد إتمام عمليات الشراء.</p><Link className="primary-btn" href="/">العودة إلى المتجر</Link></div> :
          <div className="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>الحالة</th><th>الإجمالي</th><th>التاريخ</th></tr></thead><tbody>{orders.map(order=><tr key={order.id}><td><Link className="text-link" href={`/account/orders/${order.id}`}>{order.order_number}</Link></td><td>{statusLabels[order.status] || order.status}</td><td>{Number(order.total).toFixed(2)} {order.currency}</td><td>{new Date(order.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
      </section>
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
