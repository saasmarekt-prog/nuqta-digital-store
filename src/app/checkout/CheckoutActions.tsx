'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function CheckoutActions({ enabled }: { enabled: boolean }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()

  async function startPayment() {
    if (!enabled || busy) return
    setBusy(true)
    setMessage('')
    try {
      const idempotencyKey = crypto.randomUUID()
      const response = await fetch('/api/checkout/tap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({}),
      })
      const result = await response.json()
      if (!response.ok || !result.ok || !result.paymentUrl) {
        setMessage(result.error === 'tap_checkout_not_configured'
          ? 'الدفع الإلكتروني لم يُفعّل بعد.'
          : 'تعذر بدء الدفع. لم يتم تأكيد خصم أي مبلغ؛ حاول لاحقاً أو تواصل مع الدعم.')
        setBusy(false)
        return
      }
      window.location.assign(result.paymentUrl)
    } catch {
      setMessage('تعذر الاتصال بخدمة الدفع. لم يتم تأكيد الطلب.')
      setBusy(false)
    }
  }

  return <div className="checkout-actions">
    <button className="primary-btn cart-checkout" type="button" onClick={startPayment} disabled={!enabled || busy}>
      {busy ? 'جارٍ تجهيز الدفع…' : enabled ? 'المتابعة إلى الدفع الآمن' : 'الدفع غير مفعّل حالياً'}
    </button>
    {message ? <p className="error-text" role="alert">{message}</p> : null}
  </div>
}
