'use client'

import { useState } from 'react'

type Delivery = { codeLast4: string; code: string }
type Props = { orderId: string; productTitle?: string; productSku?: string; orderNumber?: string }

function themeFor(title: string) {
  const value = title.toLowerCase()
  if (/steam|playstation|play station|xbox|gaming|game|بلايستيشن|إكس بوكس|ستيم|العاب|ألعاب/.test(value)) return 'gaming'
  if (/netflix|spotify|shahid|شاهد|نتفلكس|سبوتيفاي|disney|ديزني|youtube|يوتيوب/.test(value)) return 'streaming'
  if (/mobile|جوال|اتصالات|رصيد|شحن|كريديت|credit|telecom/.test(value)) return 'mobile'
  return 'premium'
}

export default function OrderDigitalDelivery({ orderId, productTitle, productSku, orderNumber }: Props) {
  const [loading, setLoading] = useState(false)
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null)
  const [error, setError] = useState('')
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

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

  async function copyCode(code: string, index: number) {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedIndex(index)
      window.setTimeout(() => setCopiedIndex(current => current === index ? null : current), 2200)
    } catch {
      setError('تعذر النسخ التلقائي. اضغط مطولاً على الرمز لنسخه يدوياً.')
    }
  }

  const theme = themeFor(productTitle || '')

  return (
    <section className="delivery-experience" aria-live="polite">
      {!deliveries ? (
        <div className="panel delivery-intro">
          <div className="delivery-intro-icon" aria-hidden="true">✦</div>
          <span className="eyebrow">YOUR DIGITAL REWARD</span>
          <h2>منتجاتك الرقمية بانتظارك</h2>
          <p>أكمل الاستلام الآمن لتظهر بطاقاتك الرقمية بتفاصيلها. شكراً لاختيارك نقطة.</p>
          <button className="primary-btn" type="button" onClick={reveal} disabled={loading}>
            {loading ? 'جارٍ التحقق وتجهيز بطاقاتك…' : 'استلام منتجاتي الآن'}
          </button>
          <small>تسليم آمن مرتبط بحسابك وطلبك فقط</small>
        </div>
      ) : (
        <>
          <div className="delivery-celebration">
            <span className="delivery-celebration-spark" aria-hidden="true">✦</span>
            <span className="eyebrow">NUQTA · DELIVERY COMPLETE</span>
            <h2>وصلت مكافأتك الرقمية!</h2>
            <p>شكراً لثقتك بنا. نتمنى لك تجربة رائعة، وبطاقاتك جاهزة للاستخدام.</p>
            {orderNumber ? <small dir="ltr">ORDER {orderNumber}</small> : null}
          </div>
          <div className="delivery-card-list">
            {deliveries.map((item, index) => (
              <article className={`digital-product-card theme-${theme}`} key={`${item.codeLast4}-${index}`}>
                <div className="digital-card-shine" aria-hidden="true" />
                <div className="digital-card-top">
                  <span className="digital-card-brand"><i>ن</i> NUQTA</span>
                  <span className="digital-card-status"><b /> تم التسليم</span>
                </div>
                <div className="digital-card-art" aria-hidden="true">
                  <span>{theme === 'gaming' ? '◈' : theme === 'streaming' ? '♫' : theme === 'mobile' ? '⌁' : '✦'}</span>
                </div>
                <div className="digital-card-copy">
                  <small>{deliveries.length > 1 ? `DIGITAL PRODUCT · ${index + 1}` : 'YOUR DIGITAL PRODUCT'}</small>
                  <h3>{productTitle || (deliveries.length > 1 ? `بطاقتك الرقمية ${index + 1}` : 'بطاقتك الرقمية')}</h3>
                  {productSku ? <span className="digital-card-sku" dir="ltr">{productSku}</span> : null}
                </div>
                <div className="digital-card-code-wrap">
                  <div><small>رمز المنتج الخاص بك</small><span className="digital-card-last4" dir="ltr">•••• •••• •••• {item.codeLast4}</span></div>
                  <code dir="ltr">{item.code}</code>
                  <button type="button" onClick={() => copyCode(item.code, index)} className="digital-card-copy-btn">
                    {copiedIndex === index ? '✓ تم النسخ' : 'نسخ الرمز'}
                  </button>
                </div>
                <div className="digital-card-footer"><span>NUQTA DIGITAL STORE</span><span>احتفظ بها بأمان</span></div>
              </article>
            ))}
          </div>
          <p className="delivery-security-note">🔒 هذه الأكواد خاصة بك. لا تشاركها مع أي شخص، ويمكنك الرجوع إليها من تفاصيل طلبك.</p>
        </>
      )}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </section>
  )
}
