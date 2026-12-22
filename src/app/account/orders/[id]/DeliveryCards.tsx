'use client'

import { useState } from 'react'

type DeliveredCard = {
  deliveryId: string
  orderItemId: string
  code: string
  last4: string
}

export function DeliveryCards({ orderId }: { orderId: string }) {
  const [cards, setCards] = useState<DeliveredCard[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [revealed, setRevealed] = useState(false)

  async function loadCards() {
    setBusy(true)
    setMessage('')
    try {
      const result = await fetch(`/api/orders/${orderId}/deliveries`, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
      })
      const payload = await result.json().catch(() => null) as {
        ok?: boolean
        cards?: DeliveredCard[]
        error?: string
      } | null

      if (!result.ok || !payload?.ok || !Array.isArray(payload.cards)) {
        const errors: Record<string, string> = {
          order_not_paid: 'لم يكتمل تأكيد الدفع لهذا الطلب بعد.',
          delivery_in_progress: 'يجري تجهيز البطاقات الآن. انتظر قليلاً ثم أعد المحاولة.',
          delivery_replay_rate_limited: 'لحماية أكوادك، انتظر 10 ثوانٍ قبل إعادة عرض البطاقات.',
          delivery_decryption_failed: 'تعذر فك تشفير إحدى البطاقات. تم تسجيل المحاولة للمراجعة.',
          delivery_completion_failed: 'تعذر إكمال التسليم بأمان. لم نعرض الأكواد؛ حاول مرة أخرى لاحقاً.',
        }
        setMessage(errors[payload?.error ?? ''] ?? 'تعذر استلام البطاقات الآن. حاول مرة أخرى لاحقاً.')
        return
      }

      setCards(payload.cards)
      setRevealed(true)
    } catch {
      setMessage('تعذر الاتصال بالخادم. حاول مرة أخرى.')
    } finally {
      setBusy(false)
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setMessage('تم نسخ الكود.')
    } catch {
      setMessage('تعذر النسخ التلقائي. اضغط مطولاً على الكود لنسخه.')
    }
  }

  return (
    <section className="panel nuqta-delivery-panel">
      <div className="section-head">
        <div>
          <span className="eyebrow">SECURE DIGITAL DELIVERY</span>
          <h2>بطاقاتك الرقمية</h2>
        </div>
        <span className="tag">تسليم آمن</span>
      </div>
      {!revealed ? (
        <>
          <p>بعد تأكيد الدفع، اضغط لعرض أكواد البطاقات المخصصة لهذا الطلب. لا يمكن لأي حساب آخر الوصول إليها.</p>
          <button className="primary-btn" type="button" onClick={loadCards} disabled={busy}>
            {busy ? 'جارٍ تجهيز البطاقات…' : 'عرض بطاقاتي الرقمية'}
          </button>
        </>
      ) : (
        <div className="nuqta-delivery-list">
          {cards.map((card, index) => (
            <article className="nuqta-delivery-card" key={card.deliveryId}>
              <div><span>البطاقة {index + 1}</span><small>ينتهي الكود بـ {card.last4}</small></div>
              <code dir="ltr">{card.code}</code>
              <button type="button" className="primary-btn" onClick={() => copyCode(card.code)}>نسخ الكود</button>
            </article>
          ))}
          <button className="primary-btn" type="button" onClick={loadCards} disabled={busy}>
            {busy ? 'جارٍ التحديث…' : 'إعادة عرض الأكواد'}
          </button>
        </div>
      )}
      {message ? <p className="notice-text" role="status" aria-live="polite">{message}</p> : null}
    </section>
  )
}
