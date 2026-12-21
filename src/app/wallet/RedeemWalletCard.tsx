'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

const errors: Record<string,string> = {
  invalid_card_code: 'رمز البطاقة غير صحيح.',
  test_card_wrong_account: 'هذه بطاقة اختبار مخصصة لحساب آخر. سجّل الدخول بالحساب المحدد لها.',
  card_not_active: 'هذه البطاقة لم تُفعّل للبيع بعد أو سبق استخدامها.',
  card_expired: 'انتهت صلاحية البطاقة.',
  wallet_card_security_not_configured: 'خدمة شحن البطاقات غير مهيأة حالياً.',
  redemption_failed: 'تعذر شحن المحفظة. حاول لاحقاً.',
}

export default function RedeemWalletCard() {
  const [code,setCode] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [success,setSuccess] = useState(false)
  const idempotencyKey = useRef<string | null>(null)
  const router = useRouter()

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setMessage(''); setSuccess(false)
    try {
      const response = await fetch('/api/wallet/redeem-card',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code,idempotencyKey:idempotencyKey.current ?? (idempotencyKey.current = crypto.randomUUID())}),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) {
        setMessage(errors[data.error] || 'تعذر تنفيذ طلب الشحن.')
      } else {
        setSuccess(true)
        setMessage(data.testMode
          ? `تم شحن رصيد تجريبي بمبلغ ${Number(data.amount).toLocaleString('ar-SA',{minimumFractionDigits:2})} ${data.currency}. ستجده ضمن الرصيد الترويجي.`
          : `تم شحن محفظتك بمبلغ ${Number(data.amount).toLocaleString('ar-SA',{minimumFractionDigits:2})} ${data.currency} بنجاح.`)
        setCode('')
        idempotencyKey.current = null
        router.refresh()
      }
    } catch {
      setMessage('تعذر الاتصال بالخدمة. تحقق من اتصالك ثم حاول مجدداً.')
    } finally { setBusy(false) }
  }

  return <section className="panel" style={{marginBottom:20}}>
    <span className="eyebrow">NUQTA WALLET TOP-UP</span>
    <h2>اشحن محفظتك ببطاقة نقطة</h2>
    <p className="muted">أدخل رمز البطاقة الموجود على الكرت، وسيُضاف الرصيد إلى محفظتك بعد التحقق منه.</p>
    <form onSubmit={submit} className="form-grid" style={{maxWidth:560}}>
      <label>رمز البطاقة
        <input required autoComplete="off" dir="ltr" value={code} onChange={e=>{setCode(e.target.value.toUpperCase()); idempotencyKey.current = null}} placeholder="NQ-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" maxLength={48}/>
      </label>
      <button className="primary-btn" type="submit" disabled={busy || !code.trim()}>{busy ? 'جارٍ التحقق والشحن…' : 'شحن المحفظة الآن'}</button>
    </form>
    {message && <p role="status" className={success ? 'success-text' : 'error-text'} style={{marginTop:14}}>{message}</p>}
    <p className="block-muted">كل بطاقة صالحة للاستخدام مرة واحدة فقط. بطاقات الاختبار تضيف رصيداً ترويجياً تجريبياً، والبطاقات العادية تضيف الرصيد المشترى.</p>
  </section>
}
