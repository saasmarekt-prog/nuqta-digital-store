import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ payment_intent_id?: string }> }) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return <main className="store-page" dir="rtl"><section className="store-section"><h1>تم استلام نتيجة الدفع</h1><p>سجّل الدخول لمراجعة حالة طلبك.</p><Link href="/login">تسجيل الدخول</Link></section></main>

  const { data } = await supabase.from('payment_intents')
    .select('id,status,order_id')
    .eq('id', params.payment_intent_id || '')
    .eq('user_id', user.id)
    .maybeSingle()

  const paid = data?.status === 'succeeded'
  return <main className="store-page" dir="rtl">
    <section className="store-section">
      <div className="panel">
        <span className="eyebrow">PAYMENT STATUS</span>
        <h1>{paid ? 'تم تأكيد الدفع' : 'جارٍ التحقق من الدفع'}</h1>
        <p>{paid
          ? 'تم التحقق من العملية وتأكيد طلبك. ستظهر تفاصيل الطلب في حسابك.'
          : 'لم يصل تأكيد نهائي بعد. لا تغلق صفحة الطلب من حسابك؛ حدّث الصفحة بعد قليل لمراجعة الحالة. لا تعتمد هذه الصفحة وحدها كإثبات للدفع.'}</p>
        <div className="checkout-actions">
          <Link className="primary-btn" href="/account">الذهاب إلى حسابي</Link>
          <Link className="cart-continue" href="/">العودة للمتجر</Link>
        </div>
      </div>
    </section>
  </main>
}
