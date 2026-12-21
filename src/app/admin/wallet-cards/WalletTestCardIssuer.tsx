'use client'

import { useState } from 'react'

type TestAccount = { id: string; display_name: string | null }
type TestCard = { reference: string; code: string; amount: string; currency: string; targetName: string; targetUserId: string }

export default function WalletTestCardIssuer({ accounts }: { accounts: TestAccount[] }) {
  const [targetUserId, setTargetUserId] = useState(accounts[0]?.id ?? '')
  const [amount, setAmount] = useState('10')
  const [currency, setCurrency] = useState('SAR')
  const [quantity, setQuantity] = useState('1')
  const [cards, setCards] = useState<TestCard[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activated, setActivated] = useState<string[]>([])

  async function issue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setCards([]); setActivated([])
    try {
      const response = await fetch('/api/admin/wallet-cards/test-issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, currency, quantity: Number(quantity), testUserId: targetUserId }),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) throw new Error(data.error || 'تعذر إصدار بطاقة الاختبار.')
      setCards(data.issued ?? [])
    } catch (e) { setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع.') }
    finally { setBusy(false) }
  }

  async function activate(card: TestCard) {
    const response = await fetch('/api/admin/wallet-cards/activate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: card.reference }),
    })
    const data = await response.json()
    if (!response.ok || !data.ok) { setError('تعذر تفعيل بطاقة الاختبار.'); return }
    setActivated(old => [...old, card.reference])
  }

  return <section className="panel" style={{ marginTop: 16, border: '1px solid #b99a5b66' }}>
    <span className="eyebrow">ISOLATED TEST MODE</span>
    <h2>إنشاء بطاقات اختبار للمحافظ</h2>
    <p className="muted">بطاقات الاختبار لا تُعرض في المتجر ولا تمثل أموالاً حقيقية. عند استردادها تضاف إلى فئة الرصيد الترويجي فقط، وتكون مرتبطة بحساب محدد.</p>
    <form onSubmit={issue} className="form-grid" style={{ maxWidth: 720 }}>
      <label>حساب المستخدم المستهدف
        <select required value={targetUserId} onChange={e => setTargetUserId(e.target.value)}>
          <option value="">اختر حساباً</option>
          {accounts.map(account => <option key={account.id} value={account.id}>{account.display_name || 'مستخدم'} · {account.id.slice(0, 8)}</option>)}
        </select>
      </label>
      <label>قيمة البطاقة
        <input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} pattern="(?:0|[1-9][0-9]{0,6})(?:\\.[0-9]{1,2})?" />
      </label>
      <label>العملة
        <select value={currency} onChange={e => setCurrency(e.target.value)}>
          <option value="SAR">SAR</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="AED">AED</option><option value="YER">YER</option>
        </select>
      </label>
      <label>عدد البطاقات (1–10)
        <input required type="number" min="1" max="10" step="1" value={quantity} onChange={e => setQuantity(e.target.value)} />
      </label>
      <button className="primary-btn" type="submit" disabled={busy || !targetUserId}>{busy ? 'جارٍ إنشاء بطاقات الاختبار…' : 'إنشاء بطاقة اختبار'}</button>
    </form>
    {error && <p role="alert" className="error-text">{error}</p>}
    {cards.length > 0 && <div className="product-grid" style={{ marginTop: 18 }}>
      {cards.map(card => <article className="product-tile" key={card.reference} style={{ border: '1px dashed #b99a5b', background: 'linear-gradient(145deg,#f6f0e3,#e7ddc8)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#073f3b' }}><b>نقطة · NUQTA</b><strong>TEST</strong></div>
        <h3 style={{ color: '#073f3b', fontSize: 26 }}>{Number(card.amount).toLocaleString('en-US')} {card.currency}</h3>
        <p style={{ color: '#53615d' }}>مخصص للحساب: {card.targetName} · {card.targetUserId.slice(0, 8)}</p>
        <code dir="ltr" style={{ display: 'block', padding: 10, background: '#fff', color: '#123', overflowWrap: 'anywhere' }}>{card.code}</code>
        <p style={{ color: '#53615d', fontSize: 12 }}>المرجع: {card.reference}</p>
        <button className="primary-btn" type="button" disabled={activated.includes(card.reference)} onClick={() => activate(card)}>
          {activated.includes(card.reference) ? 'مفعّلة للاختبار' : 'تفعيل للاختبار'}
        </button>
        <p style={{ color: '#53615d', fontSize: 11 }}>بعد التفعيل سجّل الدخول بالحساب المستهدف وافتح المحفظة وأدخل الرمز.</p>
      </article>)}
    </div>}
  </section>
}
