import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CustomerNavigation from '@/components/CustomerNavigation'

export const dynamic = 'force-dynamic'

const statusLabels: Record<string,string> = {pending:'معلقة',approved:'معتمدة',rejected:'مرفوضة',reversed:'معكوسة',credited:'أضيفت للمحفظة',reversal_pending:'تحتاج مراجعة تسوية'}

export default async function AffiliatesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/affiliates')
  const [{data: profile,error: profileError},{data: commissions},{count: referralCount}] = await Promise.all([
    supabase.rpc('get_my_affiliate_profile').maybeSingle(),
    supabase.from('affiliate_commissions').select('id,commission_amount,currency,status,created_at').eq('affiliate_user_id',user.id).order('created_at',{ascending:false}).limit(30),
    supabase.from('affiliate_attributions').select('id',{count:'exact',head:true}).eq('affiliate_user_id',user.id),
  ])
  const affiliateProfile = profile as { referral_code: string; status: string; created_at: string } | null
  const code = affiliateProfile?.referral_code
  const referralUrl = code ? '/signup?aff='+encodeURIComponent(code) : ''
  const siteOrigin = process.env.VERCEL_ENV === 'production' ? 'https://nuqta-digital-store.vercel.app' : process.env.VERCEL_URL ? 'https://'+process.env.VERCEL_URL : 'http://localhost:3000'
  const total = (commissions ?? []).filter(c=>c.status==='approved'||c.status==='credited').reduce((sum,c)=>sum+Number(c.commission_amount),0)
  const pending = (commissions ?? []).filter(c=>c.status==='pending').reduce((sum,c)=>sum+Number(c.commission_amount),0)

  return <main className="store-page" dir="rtl">
    <CustomerNavigation active="account" authenticated />
    <section className="store-section affiliate-page">
      <div className="section-head"><div><span className="eyebrow">NUQTA AFFILIATES</span><h1>اربح مع نقطة</h1><p className="muted">شارك منتجات نقطة واكسب عمولة عن المبيعات المؤهلة.</p></div><span className="tag">برنامج مفتوح</span></div>
      {profileError || !affiliateProfile ? <div className="panel"><p className="error-text">تعذر تفعيل ملف التسويق بالعمولة حالياً. حاول مرة أخرى لاحقاً.</p></div> : <>
        <div className="affiliate-stats">
          <article className="affiliate-stat"><small>العملاء المحالون</small><strong>{referralCount ?? 0}</strong></article>
          <article className="affiliate-stat"><small>العمولات المعلقة</small><strong>{pending.toFixed(2)}</strong></article>
          <article className="affiliate-stat"><small>العمولات المعتمدة</small><strong>{total.toFixed(2)}</strong></article>
        </div>
        <section className="panel affiliate-link-panel">
          <span className="eyebrow">YOUR REFERRAL LINK</span><h2>رابطك التسويقي الخاص</h2>
          <p>شارك الرابط مباشرة. تُسجل الإحالة للحساب الجديد مرة واحدة، ولا تُحتسب العمولة إلا بعد إتمام الطلب المؤهل.</p>
          <div className="affiliate-code"><small>رمز المسوق</small><strong>{code}</strong></div>
          <label className="affiliate-url-label">رابط التسجيل<textarea readOnly rows={2} value={siteOrigin+referralUrl}/></label>
          <div className="affiliate-disclaimer">العمولات تخضع لقواعد المنتجات وشروط البرنامج. لا يوجد صرف نقدي تلقائي حالياً؛ التحويل إلى المحفظة سيُتاح بعد اكتمال واعتماد دورة التسوية.</div>
        </section>
        <section className="panel">
          <div className="section-head"><div><span className="eyebrow">COMMISSION ACTIVITY</span><h2>سجل العمولات</h2></div></div>
          {!commissions?.length ? <p className="muted">لم تسجل عمولات بعد. ابدأ بمشاركة رابطك.</p> :
          <div className="table-wrap"><table><thead><tr><th>العمولة</th><th>الحالة</th><th>التاريخ</th></tr></thead><tbody>{commissions.map(c=><tr key={c.id}><td>{Number(c.commission_amount).toFixed(2)} {c.currency}</td><td>{statusLabels[c.status]??c.status}</td><td>{new Date(c.created_at).toLocaleDateString('ar-SA')}</td></tr>)}</tbody></table></div>}
        </section>
      </>}
      <p className="muted"><Link href="/account">العودة إلى حسابي ←</Link></p>
    </section>
  </main>
}
