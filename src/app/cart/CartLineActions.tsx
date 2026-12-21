'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function CartLineActions({ id, initialQuantity }: { id: string; initialQuantity: number }) {
  const router = useRouter()
  const [quantity, setQuantity] = useState(initialQuantity)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function update(next: number) {
    if (next < 1 || next > 20 || busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/cart/items/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: next }),
      })
      if (!response.ok) throw new Error('update')
      setQuantity(next)
      router.refresh()
    } catch { setError('تعذر تحديث الكمية.') }
    finally { setBusy(false) }
  }

  async function remove() {
    if (busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/cart/items/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('delete')
      router.refresh()
    } catch { setError('تعذر حذف المنتج.') }
    finally { setBusy(false) }
  }

  return <div className="cart-line-actions">
    <div className="quantity-control">
      <button type="button" onClick={() => update(quantity - 1)} disabled={busy || quantity <= 1} aria-label="تقليل الكمية">−</button>
      <span>{quantity}</span>
      <button type="button" onClick={() => update(quantity + 1)} disabled={busy || quantity >= 20} aria-label="زيادة الكمية">+</button>
    </div>
    <button type="button" className="remove-cart-item" onClick={remove} disabled={busy}>حذف</button>
    {error ? <small className="error-text">{error}</small> : null}
  </div>
}
