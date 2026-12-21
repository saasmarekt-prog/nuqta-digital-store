import { requireAdmin } from '@/lib/admin'
import WalletCardIssuer from './WalletCardIssuer'
import WalletTestCardIssuer from './WalletTestCardIssuer'

const statusLabels: Record<string,string> = {
  draft: 'مسودة', available: 'متاحة', sold: 'مباعة',
  redeemed: 'مستردة', expired: 'منتهية', blocked: 'محظورة',
}

export default async function WalletCardsPage() {
  const { supabase } = await requireAdmin()
  const [{ data: cards, error }, { data: redemptions }, { data: testAccounts }] = await Promise.all([
    supabase.from('wallet_topup_cards')
      .select('id,card_reference,code_last4,amount,currency,status,expires_at,created_at,sold_at,redeemed_at,metadata')
      .order('created_at', { ascending: false }).limit(100),
    supabase.from('wallet_topup_card_redemptions')
      .select('id,card_id,user_id,status,amount,currency,created_at,redeemed_at')
      .order('created_at', { ascending: false }).limit(30),
    supabase.from('profiles').select('id,display_name').eq('account_status','active').order('created_at',{ascending:false}).limit(100),
  ])

  const rows = cards ?? []
  const counts = {
    total: rows.length,
    available: rows.filter((x) => x.status === 'available').length,
    sold: rows.filter((x) => x.status === 'sold').length,
    redeemed: rows.filter((x) => x.status === 'redeemed').length,
  }

  return <>
    <div className="page-heading">
      <div><span className="eyebrow">WALLET FUNDING CARDS</span><h1>بطاقات شحن محفظة نقطة</h1>
      <p>إدارة بطاقات المتجر الداخلية، وهي منفصلة عن مخزون بطاقات الموردين.</p></div>
    </div>
    <div className="stats-grid">
      <div className="stat-card"><span>البطاقات المعروضة</span><strong>{counts.total}</strong><small>آخر 100 بطاقة</small></div>
      <div className="stat-card"><span>متاحة</span><strong>{counts.available}</strong><small>غير مفعّلة للبيع حالياً</small></div>
      <div className="stat-card"><span>مباعة</span><strong>{counts.sold}</strong><small>بانتظار الاسترداد</small></div>
      <div className="stat-card"><span>مستردة</span><strong>{counts.redeemed}</strong><small>تمت معالجتها</small></div>
    </div>
    <WalletCardIssuer />
    <WalletTestCardIssuer accounts={testAccounts ?? []} />
    <section className="panel warning-panel" style={{marginTop:16}}>
      <span className="eyebrow">LIVE SALES SAFE MODE</span><h2>البيع الحقيقي ما زال مغلقاً</h2>
      <p>بطاقات الاختبار تعمل في بيئة معزولة: تُربط بحساب مستهدف وتضيف رصيداً ترويجياً تجريبياً فقط. أما البطاقات العادية فتبقى مسودات حتى تشغيل الدفع والتسليم الآمن.</p>
    </section>
    <section className="panel table-panel">
      <h2>سجل البطاقات <small>({rows.length})</small></h2>
      {error ? <p className="error-text">تعذر تحميل سجل البطاقات. تحقق من صلاحيات قاعدة البيانات.</p> :
      <div className="table-scroll"><table><thead><tr><th>المرجع</th><th>آخر 4</th><th>القيمة</th><th>الحالة</th><th>الانتهاء</th><th>تاريخ الإنشاء</th></tr></thead>
      <tbody>{rows.map((card) => <tr key={card.id}>
        <td dir="ltr">{card.card_reference}</td><td dir="ltr">•••• {card.code_last4}</td>
        <td>{Number(card.amount).toLocaleString('en-US')} {card.currency}</td>
        <td><span className="tag">{card.metadata?.test_mode === true ? 'اختبار · ' : ''}{statusLabels[card.status] ?? card.status}</span></td>
        <td>{card.expires_at ? new Date(card.expires_at).toLocaleDateString('ar') : '—'}</td>
        <td>{new Date(card.created_at).toLocaleDateString('ar')}</td>
      </tr>)}</tbody></table>{rows.length===0&&<p className="muted pad">لا توجد بطاقات شحن داخلية بعد.</p>}</div>}
    </section>
    <section className="panel table-panel">
      <h2>آخر عمليات الاسترداد <small>({redemptions?.length ?? 0})</small></h2>
      <div className="table-scroll"><table><thead><tr><th>رقم العملية</th><th>المستخدم</th><th>القيمة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
      <tbody>{(redemptions ?? []).map((item) => <tr key={item.id}>
        <td dir="ltr">{item.id.slice(0,8)}</td><td dir="ltr">{item.user_id.slice(0,8)}…</td>
        <td>{Number(item.amount).toLocaleString('en-US')} {item.currency}</td>
        <td><span className="tag">{item.status}</span></td>
        <td>{new Date(item.created_at).toLocaleDateString('ar')}</td>
      </tr>)}</tbody></table>{(!redemptions || redemptions.length===0)&&<p className="muted pad">لا توجد عمليات استرداد.</p>}</div>
    </section>
  </>
}
