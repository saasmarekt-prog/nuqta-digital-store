'use client'

import { useState } from 'react'
import Link from 'next/link'

export default function CartAddButton({ variantId }: { variantId: string }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)

  async function add() {
    setBusy(true)
    setMessage('')
    setNeedsLogin(false)
    try {
      const response = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId, quantity: 1 }),
      })
      const result = await response.json()
      if (response.status === 401) {
        setNeedsLogin(true)
        setMessage('سجّل الدخول أولاً لإضافة المنتج.')
      } else if (!response.ok) {
        setMessage(result.error === 'variant_not_sellable'
          ? 'هذا الخيار غير متاح للبيع حالياً.'
          : 'تعذرت الإضافة. حاول مرة أخرى.')
      } else {
        setMessage('أُضيف المنتج إلى سلتك.')
      }
    } catch {
      setMessage('تعذر الاتصال. تحقق من الإنترنت.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cart-add-wrap">
      <button type="button" className="primary-btn" onClick={add} disabled={busy}>
        {busy ? 'جارٍ الإضافة…' : 'أضف إلى السلة'}
      </button>
      {message ? <p className="cart-feedback" role="status">{message} {needsLogin ? <Link href="/login?next=/cart">تسجيل الدخول</Link> : null}</p> : null}
    </div>
  )
}
