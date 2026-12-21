import { requireAdmin } from '@/lib/admin'
import { saveRewardRule } from '@/app/admin/actions'

export const dynamic = 'force-dynamic'

export default async function AdminRewardsPage() {
  const { supabase } = await requireAdmin()
  const [{ data: rules }, { count: ledgerCount }] = await Promise.all([
    supabase.from('reward_earning_rules').select('*').order('currency'),
    supabase.from('rewards_ledger').select('id', { count: 'exact', head: true }),
  ])
  const sar = rules?.find((rule) => rule.currency === 'SAR')
  return <div dir="rtl">
    <div className="page-heading"><div><span className="eyebrow">LOYALTY / REWARDS</span><h1>نظام المكافآت</h1><p>قواعد كسب النقاط وسجل الحركات. لا يتم تفعيل أي قاعدة قبل اعتمادها.</p></div></div>
    <div className="stats-grid">
      <div className="stat-card"><span>قواعد العملات</span><strong>{rules?.length ?? 0}</strong></div>
      <div className="stat-card"><span>حركات المكافآت</span><strong>{ledgerCount ?? 0}</strong></div>
      <div className="stat-card"><span>العملات المفعلة</span><strong>{rules?.filter((r) => r.active).length ?? 0}</strong></div>
    </div>
    <section className="panel" style={{marginTop:24}}>
      <div className="section-head"><div><span className="eyebrow">EARNING RULE</span><h2>إعداد قاعدة كسب النقاط</h2></div></div>
      <p className="muted">مثال: إذا كانت قيمة الإنفاق 10 SAR والنقاط 1، يحصل العميل على نقطة واحدة لكل 10 ريالات من قيمة الطلب المؤهل بعد الخصم. لا تُحتسب الضريبة.</p>
      <form action={saveRewardRule} className="form-grid">
        <label>العملة<input name="currency" defaultValue={sar?.currency ?? 'SAR'} maxLength={3} required /></label>
        <label>قيمة الإنفاق<input name="spend_unit" type="number" min="0.01" step="0.01" defaultValue={sar?.spend_unit ?? '10'} required /></label>
        <label>النقاط الممنوحة<input name="points_awarded" type="number" min="1" step="1" defaultValue={sar?.points_awarded ?? 1} required /></label>
        <label>الحد الأدنى للطلب<input name="min_order_amount" type="number" min="0" step="0.01" defaultValue={sar?.min_order_amount ?? 0} required /></label>
        <label className="check-row"><input name="active" type="checkbox" defaultChecked={sar?.active ?? false} /> تفعيل هذه القاعدة</label>
        <button className="primary-btn" type="submit">حفظ القاعدة</button>
      </form>
    </section>
    <section className="panel" style={{marginTop:24}}>
      <div className="section-head"><div><span className="eyebrow">CURRENCY RULES</span><h2>القواعد الحالية</h2></div></div>
      {!rules?.length ? <p className="muted">لا توجد قواعد بعد.</p> : <div className="table-wrap"><table><thead><tr><th>العملة</th><th>الإنفاق المطلوب</th><th>النقاط</th><th>الحد الأدنى</th><th>الحالة</th></tr></thead><tbody>{rules.map((rule) => <tr key={rule.id}><td>{rule.currency}</td><td>{Number(rule.spend_unit).toFixed(2)}</td><td>{rule.points_awarded}</td><td>{Number(rule.min_order_amount).toFixed(2)}</td><td>{rule.active ? 'مفعّلة' : 'متوقفة'}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="panel" style={{marginTop:24}}>
      <h2>سياسة الاحتساب الحالية</h2>
      <ul><li>تُحتسب النقاط بعد اكتمال الطلب (fulfilled) فقط.</li><li>يُخصم الخصم من أساس الاحتساب، ولا تدخل الضرائب.</li><li>كل طلب يُحتسب مرة واحدة فقط حتى مع إعادة المحاولة.</li><li>الاستبدال والسحب غير مفعّلين في هذه المرحلة.</li></ul>
    </section>
  </div>
}
