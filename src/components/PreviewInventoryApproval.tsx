'use client'

import { useState } from 'react'

type CardOption = { id: string; code_last4: string; status: string }

export function PreviewInventoryApproval({ batchId, cards }: { batchId: string; cards: CardOption[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  function toggle(id: string, checked: boolean) {
    setSelected((current) => checked ? [...current, id] : current.filter((item) => item !== id))
  }

  async function approve() {
    if (busy || selected.length === 0) return
    const confirmed = window.confirm('سيتم نقل البطاقات التجريبية المحددة من الحجر إلى المخزون المتاح في Preview فقط. يجب أن تكون مشفّرة ولها سجل سرّي. هل تؤكد؟')
    if (!confirmed) return
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/admin/digital-delivery/approve-preview-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ batchId, cardIds: selected, confirm: true }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.ok !== true) {
        setMessage('لم تتم الموافقة. تحقق من أن البطاقات في الحجر ولها سجلات تشفير سليمة.')
        return
      }
      setSelected([])
      setMessage(`تم اعتماد ${result.approvedCount} بطاقة تجريبية. حالتها الآن متاحة في Preview فقط.`)
      window.location.reload()
    } catch {
      setMessage('تعذر الاتصال بالخادم. لم يتم تأكيد تغيير الحالة.')
    } finally {
      setBusy(false)
    }
  }

  if (!batchId || cards.length === 0) return null

  return (
    <section className="panel">
      <span className="eyebrow">PREVIEW QA ONLY</span>
      <h2>اعتماد البطاقات التجريبية</h2>
      <p>هذا الإجراء ينقل البطاقة المحددة من الحجر إلى المخزون المتاح في بيئة Preview فقط. يتحقق الخادم من وجود التشفير ويسجل العملية في سجل التدقيق. لا يعرض الأكواد السرية.</p>
      <div className="stack-list">
        {cards.map((card) => (
          <label key={card.id} className="checkbox-row">
            <input
              type="checkbox"
              checked={selected.includes(card.id)}
              onChange={(event) => toggle(card.id, event.target.checked)}
              disabled={busy || card.status !== 'quarantined'}
            />
            <span dir="ltr">•••• {card.code_last4}</span>
            <span className="tag">{card.status}</span>
          </label>
        ))}
      </div>
      <button type="button" className="button button-primary" onClick={approve} disabled={busy || selected.length === 0}>
        {busy ? 'جارٍ التحقق والاعتماد…' : `اعتماد المحدد (${selected.length})`}
      </button>
      {message && <p role="status" aria-live="polite" className="muted">{message}</p>}
    </section>
  )
}
