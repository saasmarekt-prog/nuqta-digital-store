import Link from 'next/link'
import { createServiceClient } from '@/lib/supabase/service'
import { createClient } from '@/lib/supabase/server'
import UnavailableAction from '@/components/UnavailableAction'
import CustomerNavigation from '@/components/CustomerNavigation'

export const dynamic = 'force-dynamic'

type SaleCard = { amount: number | string; currency: string; expires_at: string | null; status: string; metadata?: Record<string, unknown> | null }

export default async function NuqtaCardsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  let cards: SaleCard[] = []
  let unavailable = false
  try {
    const service = createServiceClient()
    const { data, error } = await service.from('wallet_topup_cards')
      .select('amount,currency,expires_at,status,metadata')
      .in('status', ['sold', 'draft'])
      .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString())
      .order('amount', { ascending: true })
    if (error) unavailable = true
    else cards = ((data ?? []) as SaleCard[]).filter((card) => card.metadata?.test_mode !== true)
  } catch { unavailable = true }

  const groups = new Map<string, { amount: number; currency: string; quantity: number; available: number }>()
  for (const card of cards) {
    const amount = Number(card.amount)
    const key = amount + ':' + card.currency
    const current = groups.get(key)
    if (current) {
      current.quantity += 1
      if (card.status === 'sold') current.available += 1
    } else {
      groups.set(key, { amount, currency: card.currency, quantity: 1, available: card.status === 'sold' ? 1 : 0 })
    }
  }
  const availableCount = cards.filter((card) => card.status === 'sold').length

  return <main className="store-page nuqta-cards-page" dir="rtl">
    <CustomerNavigation active="store" authenticated={!!user} />
    <section className="nuqta-cards-hero">
      <div className="nuqta-cards-hero-copy">
        <span className="eyebrow">NUQTA EXCLUSIVE · DIGITAL GIFT CARDS</span>
        <h1>بطاقات نقطة،<br/><em>قيمة تليق بك.</em></h1>
        <p>بطاقات شحن رقمية حصرية من نقطة، صُممت لتمنحك تجربة أنيقة وسهلة لإضافة الرصيد إلى محفظتك.</p>
        <div className="nuqta-card-benefits"><span>تسليم رقمي</span><span>استخدام مرة واحدة</span><span>رصيد مباشر للمحفظة</span></div>
      </div>
      <div className="nuqta-premium-card" aria-label="معاينة تصميم بطاقة نقطة">
        <div className="nuqta-premium-card-orbit" />
        <div className="nuqta-premium-card-head"><div><b>نقطة</b><small>NUQTA</small></div><span>EXCLUSIVE</span></div>
        <div className="nuqta-premium-chip" />
        <div className="nuqta-premium-card-title">بطاقة شحن المحفظة</div>
        <div className="nuqta-premium-card-bottom"><span>YOUR DIGITAL VALUE</span><b>✦</b></div>
      </div>
    </section>

    <section className="store-section nuqta-card-catalog">
      <div className="section-head">
        <div><span className="eyebrow">THE NUQTA COLLECTION</span><h2>اختر بطاقة نقطة</h2><p className="muted">تظهر هنا الفئات المتاحة أو التي يجري تجهيزها، بعد استبعاد بطاقات الاختبار.</p></div>
        <span className="nuqta-card-count">{availableCount} بطاقة جاهزة للبيع</span>
      </div>
      <div className="nuqta-card-categories">
        <UnavailableAction className="nuqta-card-category active" label="كل البطاقات" message="عرض الفئات التفاعلي قيد التجهيز." />
        <UnavailableAction className="nuqta-card-category" label="شحن المحفظة" message="فلترة الفئات ستتوفر عند اكتمال الكتالوج." />
        <UnavailableAction className="nuqta-card-category" label="بطاقات رقمية حصرية" message="فلترة الفئات ستتوفر عند اكتمال الكتالوج." />
      </div>
      {unavailable ? <div className="empty-state"><span>✦</span><h3>تعذر تحميل البطاقات</h3><p>حاول تحديث الصفحة بعد قليل.</p></div> :
      groups.size ? <><div className="nuqta-denomination-grid">{[...groups.values()].map((item) =>
        <article className="nuqta-denomination" key={item.amount + item.currency}>
          <div className="nuqta-denomination-card">
            <span className="nuqta-denomination-brand">نقطة <small>NUQTA</small></span>
            <span className="nuqta-denomination-mark">✦</span>
            <strong>{item.amount.toLocaleString('en-US')} <small>{item.currency}</small></strong>
            <span className="nuqta-denomination-caption">WALLET TOP-UP CARD</span>
          </div>
          <div className="nuqta-denomination-meta"><div><b>بطاقة شحن نقطة</b><small>{item.available > 0 ? `${item.available} بطاقة جاهزة` : "نعمل على تجهيز هذه الفئة"}</small></div><span className={item.available > 0 ? "nuqta-stock-pill" : "nuqta-stock-pill nuqta-stock-soon"}>{item.available > 0 ? "متوفر" : "قريباً"}</span></div>
          <p className="nuqta-denomination-note">تُضاف قيمة البطاقة إلى محفظة نقطة بعد استرداد الرمز.</p>
          <UnavailableAction className="nuqta-buy-disabled" label={item.available > 0 ? "اعرف حالة الشراء" : "أبلغني عند التوفر"} message={item.available > 0 ? "البطاقة موجودة، لكن الشراء والتسليم لم يُفعّلا بعد. لن يتم خصم أي مبلغ." : "هذه الفئة قيد التجهيز. لم يتم فتح البيع لها بعد."} />
        </article>
      )}</div><p className="nuqta-card-sales-note">نعرض الفئات الحقيقية التي أُنشئت في النظام. تفعيل الشراء سيتم بعد تشغيل الدفع وتسليم البطاقة الآمن.</p></> :
      <div className="nuqta-card-empty">
        <div className="nuqta-empty-art"><span>ن</span><i>✦</i></div>
        <span className="eyebrow">COMING TO YOU SOON</span>
        <h3>نجهّز أول مجموعة من بطاقات نقطة</h3>
        <p>نعمل على تجهيز فئات الشحن وتفعيل مخزون البطاقات. ستظهر هنا فئات نقطة مع زر الشراء فور اعتماد مخزون صالح وتشغيل الدفع والتسليم الآمن.</p>
        <Link href="/wallet" className="nuqta-card-wallet-link">لديك بطاقة بالفعل؟ اشحن محفظتك ←</Link>
      </div>}
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — بطاقات رقمية حصرية</footer>
  </main>
}
