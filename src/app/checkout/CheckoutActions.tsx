'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type MockOutcome = 'succeeded' | 'failed' | 'cancelled'

export default function CheckoutActions({ tapEnabled, walletEnabled, mockEnabled }: {
  tapEnabled: boolean
  walletEnabled: boolean
  mockEnabled: boolean
}) {
  const [busy, setBusy] = useState<'tap' | 'wallet' | 'mock' | null>(null)
  const [message, setMessage] = useState('')
  const router = useRouter()

  function getOrderKey() {
    let key = sessionStorage.getItem('nuqta_checkout_order_key')
    if (!key) {
      key = crypto.randomUUID()
      sessionStorage.setItem('nuqta_checkout_order_key', key)
    }
    return key
  }

  function getTapAttemptKey() {
    let key = sessionStorage.getItem('nuqta_tap_attempt_key')
    if (!key) {
      key = crypto.randomUUID()
      sessionStorage.setItem('nuqta_tap_attempt_key', key)
    }
    return key
  }

  function getMockAttemptKey() {
    let key = sessionStorage.getItem('nuqta_mock_attempt_key')
    if (!key) {
      key = crypto.randomUUID()
      sessionStorage.setItem('nuqta_mock_attempt_key', key)
    }
    return key
  }

  async function startTapPayment() {
    if (busy) return
    if (!tapEnabled) { setMessage('الدفع عبر Tap غير متاح حالياً. سيتم تفعيله بعد اعتماد حساب التاجر وربط مفاتيح الإنتاج. لم يتم إنشاء عملية دفع أو خصم أي مبلغ.'); return }
    setBusy('tap')
    setMessage('')
    try {
      const response = await fetch('/api/checkout/tap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': getOrderKey() },
        body: JSON.stringify({ attemptKey: getTapAttemptKey() }),
      })
      const result = await response.json()
      if (!response.ok || !result.ok || !result.paymentUrl) {
        if (result.error === 'tap_charge_creation_failed') sessionStorage.removeItem('nuqta_tap_attempt_key')
        setMessage(result.error === 'tap_checkout_not_configured'
          ? 'الدفع الإلكتروني لم يُفعّل بعد.'
          : result.error === 'payment_attempt_requires_reconciliation' || result.error === 'tap_request_uncertain_reconcile_before_retry'
            ? 'عملية الدفع السابقة تحتاج إلى التحقق قبل إعادة المحاولة. تواصل مع الدعم ولا تنشئ طلباً جديداً.'
            : result.error === 'tap_payment_in_progress'
              ? 'هناك عملية دفع إلكتروني نشطة لهذا الطلب. أكملها أو انتظر تحديث حالتها.'
              : 'تعذر بدء الدفع. لم يتم تأكيد خصم أي مبلغ.')
        setBusy(null)
        return
      }
      window.location.assign(result.paymentUrl)
    } catch {
      setMessage('تعذر الاتصال بخدمة الدفع. راجع حالة الطلب قبل إعادة المحاولة.')
      setBusy(null)
    }
  }

  async function startMockPayment(outcome: MockOutcome) {
    if (busy || !mockEnabled) return
    setBusy('mock')
    setMessage('')
    try {
      const response = await fetch('/api/checkout/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': getOrderKey() },
        body: JSON.stringify({ attemptKey: getMockAttemptKey(), outcome }),
      })
      const result = await response.json()
      if (!response.ok || !result.ok || !result.paymentIntentId) {
        setMessage(result.error === 'insufficient_inventory' || result.error === 'cart_item_unavailable'
          ? 'المخزون التجريبي غير كافٍ لهذا المنتج. أضف أكواداً تجريبية من لوحة الإدارة ثم أعد المحاولة.'
          : result.error === 'reservation_expired'
            ? 'انتهت مهلة حجز المخزون. أعد تحميل السلة وابدأ طلباً جديداً.'
            : 'تعذر تنفيذ سيناريو الدفع التجريبي. لم يتم اعتماد الطلب.')
        setBusy(null)
        return
      }
      router.push('/payment/return?payment_intent_id=' + encodeURIComponent(result.paymentIntentId))
      router.refresh()
    } catch {
      setMessage('تعذر الاتصال بخدمة الدفع التجريبي. راجع حالة الطلب قبل إعادة المحاولة.')
      setBusy(null)
    }
  }

  async function payFromWallet() {
    if (busy) return
    if (!walletEnabled) { setMessage('الدفع من محفظة نقطة غير متاح حالياً حتى اكتمال الموافقات المالية وتفعيل مسار الدفع. لم يتم خصم أي رصيد.'); return }
    setBusy('wallet')
    setMessage('')
    try {
      const response = await fetch('/api/checkout/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': getOrderKey() },
        body: JSON.stringify({}),
      })
      const result = await response.json()
      if (!response.ok || !result.ok) {
        setMessage(result.error === 'insufficient_wallet_balance'
          ? 'إجمالي الرصيد المتاح (الترويجي والمشتَرى) لا يكفي لإتمام هذا الطلب.'
          : result.error === 'wallet_checkout_not_approved_or_enabled'
            ? 'الدفع من المحفظة غير مفعّل حتى اكتمال الموافقة.'
            : result.error === 'tap_payment_in_progress'
              ? 'لديك عملية دفع إلكتروني قيد التنفيذ. أكملها أو انتظر تحديث حالتها قبل اختيار المحفظة.'
              : 'تعذر إتمام الدفع من المحفظة. لم يتم اعتماد الطلب.')
        setBusy(null)
        return
      }
      sessionStorage.removeItem('nuqta_checkout_order_key')
      sessionStorage.removeItem('nuqta_tap_attempt_key')
      sessionStorage.removeItem('nuqta_mock_attempt_key')
      router.push('/payment/return?payment_intent_id=' + encodeURIComponent(result.result.payment_intent_id))
      router.refresh()
    } catch {
      setMessage('تعذر الاتصال. أعد تحميل الصفحة لمراجعة حالة الطلب قبل تكرار الدفع.')
      setBusy(null)
    }
  }

  return <div className="checkout-actions">
    <button className="primary-btn cart-checkout" type="button" onClick={startTapPayment} disabled={busy !== null} aria-disabled={!tapEnabled || busy !== null}>
      {busy === 'tap' ? 'جارٍ تجهيز الدفع…' : tapEnabled ? 'الدفع الإلكتروني عبر Tap' : 'الدفع الإلكتروني غير مفعّل'}
    </button>
    <button className="secondary-btn cart-checkout" type="button" onClick={payFromWallet} disabled={busy !== null} aria-disabled={!walletEnabled || busy !== null}>
      {busy === 'wallet' ? 'جارٍ خصم الرصيد…' : walletEnabled ? 'الدفع من محفظة نقطة' : 'الدفع من المحفظة غير مفعّل'}
    </button>
    {mockEnabled ? <section className="mock-payment-panel" aria-label="اختبارات الدفع التجريبي">
      <p className="eyebrow">PREVIEW ONLY · MOCK PAYMENT</p>
      <p>اختبارات محصورة ببيئة المعاينة، دون خصم أموال حقيقية.</p>
      <button className="secondary-btn cart-checkout" type="button" onClick={() => startMockPayment('succeeded')} disabled={busy !== null}>
        {busy === 'mock' ? 'جارٍ تنفيذ الاختبار…' : 'اختبار نجاح الدفع'}
      </button>
      <button className="secondary-btn cart-checkout" type="button" onClick={() => startMockPayment('failed')} disabled={busy !== null}>اختبار رفض الدفع</button>
      <button className="secondary-btn cart-checkout" type="button" onClick={() => startMockPayment('cancelled')} disabled={busy !== null}>اختبار إلغاء الدفع</button>
    </section> : null}
    {message ? <p className="error-text" role="alert">{message}</p> : null}
  </div>
}
