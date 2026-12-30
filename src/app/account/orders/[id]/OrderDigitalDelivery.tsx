'use client'

import { useState } from 'react'

type Delivery = { codeLast4: string; code: string }

export default function OrderDigitalDelivery({ orderId }: { orderId: string }) {
  const [loading, setLoading] = useState(false)
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null)
  const [error, setError] = useState('')

  async function reveal() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/account/orders/${orderId}/deliveries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      })
      const result = await response.json()
      if (!response.ok || !result?.ok || !Array.isArray(result.deliveries)) {
        const messages: Record<string, string> = {
          delivery_temporarily_limited: 'يرجى الانتظار قليلاً قبل إعادة المحاولة.',
          delivery_not_ready: 'التسليم غير جاهز بعد. حدّث الصفحة لاحقاً.',
          order_not_eligible_for_delivery: 'لن تظهر الأكواد قبل تأكيد الدفع.',
          delivery_temporarily_unavailable: 'تعذر تجهيز الأكواد الآن. حاول لاحقاً.',
        }
        throw new Error(messages[result?.error] || 'تعذر استرجاع المنتجات الرقمية حالياً.')
      }
      setDeliveries(result.deliveries)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="panel" style={{ marginTop: 20 }}>
      <span className="eyebrow">DIGITAL DELIVERY</span>
      <h2>منتجاتك الرقمية</h2>
      <p className="block-muted">تُتاح الأكواد بعد تأكيد الدفع والتحقق من ملكية الطلب. لا تشارك الأكواد مع أي شخص.</p>
      {!deliveries ? (
        <button className="primary-btn" type="button" onClick={reveal} disabled={loading}>
          {loading ? 'جارٍ التحقق وتجهيز التسليم…' : 'استلام المنتجات الرقمية'}
        </button>
      ) : (
        <div className="form-grid">
          {deliveries.map((item, index) => (
            <div className="summary-row" key={index}>
              <span>المنتج الرقمي {index + 1} <small className="block-muted">•••• {item.codeLast4}</small></span>
              <code dir="ltr" style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{item.code}</code>
            </div>
          ))}
          <p className="block-muted">احتفظ بالأكواد في مكان آمن. إعادة عرضها تخضع لحدود حماية لمنع إساءة الاستخدام.</p>
        </div>
      )}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </section>
  )
}
