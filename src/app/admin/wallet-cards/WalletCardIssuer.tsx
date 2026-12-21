'use client'

import { useState } from 'react'

type IssuedCard = {
  reference: string
  code: string
  amount: string
  currency: string
  expiresAt: string | null
}

function safeSvg(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char] ?? char))
}

function downloadCard(card: IssuedCard) {
  const ref = safeSvg(card.reference)
  const amount = safeSvg(`${Number(card.amount).toLocaleString('en-US')} ${card.currency}`)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="620" viewBox="0 0 1000 620">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f7f3eb"/><stop offset="1" stop-color="#e8e1d3"/></linearGradient><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#073f3b"/><stop offset="1" stop-color="#b99a5b"/></linearGradient></defs>
  <rect width="1000" height="620" rx="42" fill="url(#bg)"/><rect x="22" y="22" width="956" height="576" rx="30" fill="none" stroke="#d8b46a" stroke-opacity=".55" stroke-width="2"/>
  <circle cx="850" cy="120" r="220" fill="none" stroke="#d8b46a" stroke-opacity=".12" stroke-width="2"/><circle cx="850" cy="120" r="165" fill="none" stroke="#d8b46a" stroke-opacity=".12" stroke-width="2"/>
  <text x="70" y="105" fill="#073f3b" font-family="Arial,sans-serif" font-size="44" font-weight="700">NUQTA</text><text x="72" y="145" fill="#62716e" font-family="Arial,sans-serif" font-size="17" letter-spacing="5">DIGITAL WALLET</text>
  <text x="70" y="260" fill="#62716e" font-family="Arial,sans-serif" font-size="22">WALLET TOP-UP CARD</text><text x="70" y="365" fill="url(#gold)" font-family="Arial,sans-serif" font-size="76" font-weight="700">${amount}</text>
  <text x="70" y="475" fill="#687773" font-family="Arial,sans-serif" font-size="18">CARD REFERENCE</text><text x="70" y="515" fill="#173d39" font-family="monospace" font-size="25">${ref}</text>
  <text x="70" y="565" fill="#d8b46a" font-family="Arial,sans-serif" font-size="15" letter-spacing="3">A BETTER WAY TO TOP UP</text>
  </svg>`
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `nuqta-card-${card.reference}.svg`
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function WalletCardIssuer() {
  const [amount, setAmount] = useState('10')
  const [currency, setCurrency] = useState('SAR')
  const [quantity, setQuantity] = useState('1')
  const [expiresAt, setExpiresAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [issued, setIssued] = useState<IssuedCard[]>([])
  const [copied, setCopied] = useState<string | null>(null)
  const [visibleCodes, setVisibleCodes] = useState<string[]>([])
  const [activated, setActivated] = useState<string[]>([])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setIssued([])
    setCopied(null)
    setVisibleCodes([])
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

  async function activateCard(card: IssuedCard) {
    const response = await fetch('/api/admin/wallet-cards/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reference: card.reference }) })
    const data = await response.json()
    if (!response.ok || !data.ok) { setError(data.error === 'card_not_draft' ? 'هذه البطاقة لم تعد مسودة.' : 'تعذر تفعيل البطاقة.'); return }
    setActivated((old) => [...old, card.reference])
  }

  async function copyCode(card: IssuedCard) {
    await navigator.clipboard.writeText(card.code)
    setCopied(card.reference)
  }

  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <style jsx global>{`
        .nuqta-issued-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:18px;margin-top:22px}
        .nuqta-gift-card{position:relative;overflow:hidden;min-height:245px;padding:24px;border:1px solid #b99a5b99;border-radius:22px;background:radial-gradient(circle at 88% 12%,#b99a5b20,transparent 34%),linear-gradient(135deg,#f5f0e6,#e8e1d3 78%);box-shadow:0 18px 40px #0004}
        .nuqta-gift-card:before{content:'';position:absolute;width:220px;height:220px;border:1px solid #b99a5b20;border-radius:50%;right:-75px;top:-105px;box-shadow:0 0 0 24px #b99a5b08,0 0 0 48px #b99a5b06}
        .nuqta-card-top,.nuqta-card-bottom{position:relative;display:flex;justify-content:space-between;align-items:center;gap:12px}
        .nuqta-card-brand{font-weight:800;letter-spacing:3px;color:#073f3b;font-size:19px}
        .nuqta-card-type{font-size:9px;letter-spacing:2px;color:#62716e}
        .nuqta-card-amount{position:relative;margin:30px 0 22px;color:#073f3b;font-size:34px;font-weight:800;direction:ltr;text-align:left}
        .nuqta-card-ref{color:#173d39;font-family:monospace;font-size:12px;direction:ltr}
        .nuqta-card-caption{display:block;color:#687773;font-size:9px;letter-spacing:1.5px;margin-bottom:5px}
        .nuqta-card-status{border:1px solid #b99a5b66;border-radius:99px;padding:5px 10px;color:#073f3b;font-size:10px;white-space:nowrap}
        .nuqta-card-code{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;padding:12px 14px;background:#ffffff;border:1px solid #ffffff16;border-radius:12px}
        .nuqta-card-code code{font-size:12px;color:#173d39;direction:ltr;overflow-wrap:anywhere}
        .nuqta-card-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
        .nuqta-card-actions button,.nuqta-card-code button{border:1px solid #b99a5b55;border-radius:9px;background:#b99a5b12;color:#073f3b;padding:8px 11px;font-size:11px;cursor:pointer}
        .nuqta-card-note{color:#8294a9;font-size:10px;line-height:1.8;margin-top:12px}
        @media print{body *{visibility:hidden!important}.nuqta-print-area,.nuqta-print-area *{visibility:visible!important}.nuqta-print-area{position:absolute!important;inset:0!important;width:100%!important;background:#fff!important;padding:20px!important}.nuqta-gift-card{break-inside:avoid;box-shadow:none!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.nuqta-card-actions,.nuqta-card-code{display:none!important}.nuqta-card-note{color:#667!important}}
      `}</style>
      <span className="eyebrow">ADMIN · DRAFT ONLY</span>
      <h2>إصدار بطاقات داخلية</h2>
      <p className="muted">أصدر بطاقات شحن بتصميم نقطة. تُنشأ كمسودات غير قابلة للبيع أو الاسترداد، ويظهر الرمز الكامل مرة واحدة فقط.</p>
      <form onSubmit={submit} className="form-grid" style={{ maxWidth: 720 }}>
        <label>قيمة البطاقة
          <input required inputMode="decimal" pattern="(?:0|[1-9][0-9]{0,6})(?:\\.[0-9]{1,2})?" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>العملة
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="SAR">SAR</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="AED">AED</option><option value="YER">YER</option>
          </select>
        </label>
        <label>عدد البطاقات (1–20)
          <input required type="number" min="1" max="20" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label>تاريخ الانتهاء (اختياري)
          <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </label>
        <button type="submit" className="primary-btn" disabled={loading}>{loading ? 'جارٍ الإصدار…' : 'إصدار بطاقات بتصميم نقطة'}</button>
      </form>
      {error && <p className="error-text" role="alert">{error}</p>}
      {issued.length > 0 && (
        <div className="nuqta-print-area" style={{ marginTop: 20 }}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
            <div><strong>تم إنشاء البطاقات</strong><p className="muted" style={{margin:'4px 0'}}>احفظ رموز الشحن في مكان آمن؛ لن تظهر كاملة مرة أخرى.</p></div>
            <button type="button" className="primary-btn" onClick={() => window.print()}>طباعة البطاقات</button>
          </div>
          <div className="nuqta-issued-grid">
            {issued.map((card) => {
              const isVisible = visibleCodes.includes(card.reference)
              return <article className="nuqta-gift-card" key={card.reference}>
                <div className="nuqta-card-top"><div><div className="nuqta-card-brand">نقطة <span style={{color:'#62716e',fontSize:10,letterSpacing:2}}>NUQTA</span></div><div className="nuqta-card-type">DIGITAL WALLET</div></div><span className="nuqta-card-status">{activated.includes(card.reference) ? 'مفعّلة للبيع' : 'مسودة · غير مفعّلة'}</span></div>
                <div className="nuqta-card-amount">{Number(card.amount).toLocaleString('en-US')} <small style={{fontSize:13}}>{card.currency}</small></div>
                <div className="nuqta-card-bottom"><div><span className="nuqta-card-caption">CARD REFERENCE</span><span className="nuqta-card-ref">{card.reference}</span></div><span style={{color:'#d8b46a',fontSize:22}}>✦</span></div>
                <div className="nuqta-card-code"><code>{isVisible ? card.code : '•••• •••• •••• ••••'}</code><button type="button" onClick={() => setVisibleCodes((old) => isVisible ? old.filter((x) => x !== card.reference) : [...old, card.reference])}>{isVisible ? 'إخفاء' : 'إظهار الرمز'}</button></div>
                <div className="nuqta-card-actions"><button type="button" disabled={activated.includes(card.reference)} onClick={() => activateCard(card)}>{activated.includes(card.reference) ? 'مفعّلة للبيع' : 'تفعيل البطاقة للبيع'}</button><button type="button" onClick={() => copyCode(card)}>{copied === card.reference ? 'تم النسخ' : 'نسخ الرمز'}</button><button type="button" onClick={() => downloadCard(card)}>تنزيل صورة البطاقة</button></div>
                <p className="nuqta-card-note">لا تسلّم الرمز إلا بعد استلام قيمة البطاقة. بعد تفعيلها للبيع يمكن للعميل شحن محفظته بها مرة واحدة.</p>
              </article>
            })}
          </div>
        </div>
      )}
    </section>
  )
}
