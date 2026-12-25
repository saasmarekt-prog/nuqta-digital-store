import { requireAdmin, localized } from '@/lib/admin'
import { saveAffiliateRule, reviewAffiliateCommission } from './actions'

export const dynamic = 'force-dynamic'

const statusLabels: Record<string, string> = {
  pending: 'معلقة', approved: 'معتمدة', rejected: 'مرفوضة',
  credited: 'أضيفت للمحفظة', reversed: 'معكوسة', reversal_pending: 'تحتاج مراجعة',
}

export default async function AdminAffiliatesPage({ searchParams }: { searchParams?: Promise<{ saved?: string; error?: string }> }) {
  const params = searchParams ? await searchParams : {}
  const { supabase } = await requireAdmin()
  const [{ data: rules }, { data: commissions }, { data: products }, { data: categories }] = await Promise.all([
    supabase.from('affiliate_commission_rules').select('id,name,product_id,category_id,commission_type,commission_value,currency,active,created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('affiliate_commissions').select('id,affiliate_user_id,order_id,commission_amount,currency,status,created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('products').select('id,name').order('created_at', { ascending: false }).limit(200),
    supabase.from('categories').select('id,name').order('sort_order', { ascending: true }).limit(200),
  ])
  return <div className="admin-stack">
    <div className="page-heading"><div><span className="eyebrow">NUQTA AFFILIATES</span><h1>التسويق بالعمولة</h1><p>إدارة قواعد العمولة ومراجعة الاستحقاقات المالية.</p></div></div>
    {params.saved ? <p className="success-message">تم حفظ العملية بنجاح.</p> : null}
    {params.error ? <p className="error-text">تعذر تنفيذ العملية. تحقق من البيانات والصلاحيات وحالة الطلب.</p> : null}
    <section className="panel">
      <span className="eyebrow">COMMISSION RULES</span><h2>إضافة قاعدة عمولة مرنة</h2>
      <p className="muted">لا توجد نسبة افتراضية. يمكنك تحديد قاعدة عامة أو خاصة بمنتج أو تصنيف.</p>
      <form action={saveAffiliateRule} className="form-grid">
        <label>اسم القاعدة<input name="name" maxLength={120} required placeholder="مثال: عمولة المنتجات الرقمية" /></label>
        <label>نطاق القاعدة<select name="scope" defaultValue="global"><option value="global">جميع المنتجات</option><option value="product">منتج محدد</option><option value="category">تصنيف محدد</option></select></label>
        <label>المنتج (عند اختيار منتج)<select name="product_id" defaultValue=""><option value="">اختر المنتج</option>{(products ?? []).map(p => <option key={p.id} value={p.id}>{localized(p.name, p.id.slice(0, 8))}</option>)}</select></label>
        <label>التصنيف (عند اختيار تصنيف)<select name="category_id" defaultValue=""><option value="">اختر التصنيف</option>{(categories ?? []).map(c => <option key={c.id} value={c.id}>{localized(c.name, c.id.slice(0, 8))}</option>)}</select></label>
        <label>نوع العمولة<select name="commission_type" defaultValue="percentage"><option value="percentage">نسبة مئوية</option><option value="fixed">مبلغ ثابت لكل وحدة</option></select></label>
        <label>قيمة العمولة<input name="commission_value" type="number" min="0.000001" max="1000000" step="0.000001" required placeholder="أدخل القيمة" /></label>
        <label>العملة (اختياري)<input name="currency" maxLength={3} placeholder="SAR" /></label>
        <label className="checkbox-label"><input type="checkbox" name="active" defaultChecked /> تفعيل القاعدة فوراً</label>
        <button className="primary-btn" type="submit">حفظ قاعدة العمولة</button>
      </form>
      <div className="table-wrap"><table><thead><tr><th>القاعدة</th><th>النطاق</th><th>القيمة</th><th>الحالة</th></tr></thead><tbody>
        {(rules ?? []).map(rule => <tr key={rule.id}><td>{rule.name}</td><td>{rule.product_id ? 'منتج محدد' : rule.category_id ? 'تصنيف محدد' : 'عام'}</td><td>{Number(rule.commission_value)} {rule.commission_type === 'percentage' ? '%' : (rule.currency ?? 'لكل وحدة')}</td><td>{rule.active ? 'مفعلة' : 'متوقفة'}</td></tr>)}
        {!rules?.length ? <tr><td colSpan={4}>لا توجد قواعد عمولة بعد.</td></tr> : null}
      </tbody></table></div>
    </section>
    <section className="panel">
      <span className="eyebrow">COMMISSION REVIEW</span><h2>مراجعة العمولات</h2>
      <div className="table-wrap"><table><thead><tr><th>المسوق</th><th>الطلب</th><th>العمولة</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>
        {(commissions ?? []).map(c => <tr key={c.id}>
          <td><small>{c.affiliate_user_id.slice(0, 8)}…</small></td><td><small>{c.order_id.slice(0, 8)}…</small></td>
          <td>{Number(c.commission_amount).toFixed(2)} {c.currency}</td><td>{statusLabels[c.status] ?? c.status}</td>
          <td>{c.status === 'pending' || c.status === 'approved' ? <form action={reviewAffiliateCommission} className="inline-actions">
            <input type="hidden" name="commission_id" value={c.id} />
            {c.status === 'pending' ? <><button className="secondary-btn" name="decision" value="approve">اعتماد</button><button className="secondary-btn" name="decision" value="reject">رفض</button></> : null}
            {c.status === 'approved' ? <button className="primary-btn" name="decision" value="credit">إضافة للمحفظة</button> : null}
          </form> : '—'}</td>
        </tr>)}
        {!commissions?.length ? <tr><td colSpan={5}>لا توجد عمولات مسجلة حتى الآن.</td></tr> : null}
      </tbody></table></div>
    </section>
  </div>
}
