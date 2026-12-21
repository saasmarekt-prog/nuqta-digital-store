'use client'

import { useState } from 'react'

type IssuedCard = {
  reference: string
  code: string
  amount: string
  currency: string
  expiresAt: string | null
}

export default function WalletCardIssuer() {
  const [amount, setAmount] = useState('10')
  const [currency, setCurrency] = useState('SAR')
  const [quantity, setQuantity] = useState('1')
  const [expiresAt, setExpiresAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [issued, setIssued] = useState<IssuedCard[]>([])
  const [copied, setCopied] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setIssued([])
    setCopied(false)
    try {
      const response = await fetch('/api/admin/wallet-cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          currency,
          quantity: Number(quantity),
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      })
      const data = await response.json()
      if (!response.ok || data.ok !== true) {
        setIssued(Array.isArray(data.issued) ? data.issued : [])
        throw new Error(data.error || 'تعذر إصدار البطاقات.')
      }
      setIssued(data.issued ?? [])
    } catch (issueError) {
      setError(issueError instanceof Error ? issueError.message : 'حدث خطأ غير متوقع.')
    } finally {
      setLoading(false)
    }
  }

  async function copyAll() {
    const text = issued.map((card) => `${card.reference}\t${card.code}\t${card.amount} ${card.currency}`).join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
  }

  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <span className="eyebrow">ADMIN · DRAFT ONLY</span>
      <h2>إصدار بطاقات داخلية</h2>
      <p className="muted">تُنشأ البطاقات كمسودات غير قابلة للبيع أو الاسترداد. يظهر الرمز الكامل مرة واحدة بعد الإصدار.</p>
      <form onSubmit={submit} className="form-grid" style={{ maxWidth: 720 }}>
        <label>قيمة البطاقة
          <input required inputMode="decimal" pattern="(?:0|[1-9][0-9]{0,6})(?:\\.[0-9]{1,2})?" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>العملة
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="SAR">SAR</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="AED">AED</option>
            <option value="YER">YER</option>
          </select>
        </label>
        <label>عدد البطاقات (1–20)
          <input required type="number" min="1" max="20" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label>تاريخ الانتهاء (اختياري)
          <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </label>
        <button type="submit" className="primary-btn" disabled={loading}>
          {loading ? 'جارٍ الإصدار…' : 'إنشاء بطاقات مسودة'}
        </button>
      </form>
      {error && <p className="error-text" role="alert">{error}</p>}
      {issued.length > 0 && (
        <div className="panel" style={{ marginTop: 16, borderColor: "var(--gold)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <strong>الرموز التي أُنشئت — احفظها الآن</strong>
            <button type="button" className="primary-btn" onClick={copyAll}> {copied ? 'تم النسخ' : 'نسخ الكل'} </button>
          </div>
          <p className="muted">لن نعرض هذه الرموز كاملة مرة أخرى. الحالة: مسودة.</p>
          <div className="table-scroll">
            <table><thead><tr><th>المرجع</th><th>رمز البطاقة</th><th>القيمة</th></tr></thead>
              <tbody>{issued.map((card) => (
                <tr key={card.reference}>
                  <td dir="ltr">{card.reference}</td>
                  <td dir="ltr"><code>{card.code}</code></td>
                  <td>{card.amount} {card.currency}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
