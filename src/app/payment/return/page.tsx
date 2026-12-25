import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import PaymentReturnCleanup from './PaymentReturnCleanup'

export const dynamic = 'force-dynamic'

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ payment_intent_id?: string }> }) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return <main className="store-page" dir="rtl"><section className="store-section"><h1>تم استلام نتيجة الدفع</h1><p>سجّل الدخول لمراجعة حالة طلبك.</p><Link href={`/login?next=${encodeURIComponent(`/payment/return?payment_intent_id=${params.payment_intent_id || ''}`)}`}>تسجيل الدخول</Link></section></main>

  const { data: statusRows } = await supabase.rpc('get_my_payment_status', {
    p_payment_intent_id: params.payment_intent_id || null,
  })
  const data = Array.isArray(statusRows) ? statusRows[0] : statusRows
  const paid = data?.status === 'succeeded' && data?.order_status === 'paid'
  const manualReview = data?.status === 'succeeded' && data?.order_status !== 'paid'
  const settled = ['succeeded', 'failed', 'cancelled'].includes(data?.status ?? '')
  const rejected = data?.status === 'failed' || data?.status === 'cancelled'
  return <main className="store-page" dir="rtl">
    <PaymentReturnCleanup settled={settled} />
    <section className="store-section">
      <div className={`transaction-result ${paid ? 'transaction-success' : rejected ? 'transaction-failed' : ''}`}>
        <div className="transaction-result-icon" aria-hidden="true">{paid ? '✓' : manualReview ? '◷' : rejected ? '!' : '…'}</div>
        <span className="eyebrow">PAYMENT STATUS</span>
        <h1>{paid ? 'تم تأكيد طلبك' : manualReview ? 'تم استلام الدفع والطلب قيد المراجعة' : rejected ? 'لم تكتمل عملية الدفع' : 'جارٍ التحقق من الدفع'}</h1>
        <p>{paid
          ? 'تم التحقق من العملية وتأكيد طلبك. ستظهر تفاصيل الطلب في حسابك.'
          : manualReview
            ? 'تم تأكيد استلام المبلغ، لكن تعذر تأكيد المخزون تلقائياً. لن يُسلّم المنتج حتى تتم مراجعة الطلب من فريق نقطة.'
            : rejected
              ? 'تم تسجيل نتيجة الاختبار كعملية غير مكتملة، وأُطلق حجز المخزون. يمكنك العودة إلى المتجر وبدء طلب جديد.'
              : 'لم يصل تأكيد نهائي بعد. حدّث الصفحة بعد قليل لمراجعة الحالة. لا تعتمد صفحة الرجوع وحدها كإثبات للدفع.'}</p>
        <div className="checkout-actions">
          <Link className="primary-btn" href="/account">الذهاب إلى حسابي</Link>
          <Link className="cart-continue" href="/">العودة للمتجر</Link>
        </div>
      </div>
    </section>
  </main>
}
