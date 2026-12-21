'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

const errors: Record<string,string> = {
  invalid_card_code: 'رمز البطاقة غير صحيح. راجع الرمز وحاول مرة أخرى.',
  test_card_wrong_account: 'هذه بطاقة اختبار مخصصة لحساب آخر. سجّل الدخول بالحساب المحدد لها.',
  card_not_active: 'هذه البطاقة غير مفعّلة أو سبق استخدامها.',
  card_expired: 'انتهت صلاحية البطاقة.',
  wallet_card_security_not_configured: 'خدمة شحن البطاقات غير مهيأة حالياً.',
  redemption_failed: 'تعذر شحن المحفظة. لم يتم تأكيد العملية؛ تحقق من سجل المحفظة قبل إعادة المحاولة.',
  too_many_attempts: 'تم تجاوز عدد المحاولات المسموح. انتظر قليلاً ثم حاول مجدداً.',
  redemption_temporarily_unavailable: 'خدمة الشحن غير متاحة مؤقتاً. حاول بعد قليل.',
  request_already_processed: 'تمت معالجة هذا الطلب مسبقاً. حدّث صفحة المحفظة للتحقق من الرصيد.',
}

type SuccessInfo = { amount: number; currency: string; testMode: boolean }

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) + ' ' + currency
}

export default function RedeemWalletCard() {
  const [code,setCode] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [successInfo,setSuccessInfo] = useState<SuccessInfo | null>(null)
  const idempotencyKey = useRef<string | null>(null)
  const router = useRouter()

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setMessage(''); setSuccessInfo(null)
    try {
      const response = await fetch('/api/wallet/redeem-card',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code:code.trim().toUpperCase(),idempotencyKey:idempotencyKey.current ?? (idempotencyKey.current = crypto.randomUUID())}),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) {
        setMessage(errors[data.error] || 'تعذر تنفيذ طلب الشحن. تحقق من الرمز وحاول مجدداً.')
      } else {
        setSuccessInfo({amount:Number(data.amount),currency:String(data.currency),testMode:data.testMode === true})
        setCode('')
        idempotencyKey.current = null
        router.refresh()
      }
    } catch {
      setMessage('تعذر الاتصال بالخدمة. لم نتمكن من تأكيد العملية. حدّث المحفظة قبل إعادة المحاولة.')
    } finally { setBusy(false) }
  }

  return <>
    <section className="panel wallet-redeem-panel" style={{marginBottom:20}}>
      <div className="wallet-redeem-heading">
        <span className="wallet-redeem-icon" aria-hidden="true">✦</span>
        <div><span className="eyebrow">NUQTA WALLET TOP-UP</span><h2>أضف رصيدك بلمسة واحدة</h2></div>
      </div>
      <p className="muted">أدخل رمز بطاقة نقطة، وسنتحقق منها بأمان ثم نضيف قيمتها إلى محفظتك فور نجاح العملية.</p>
      <form onSubmit={submit} className="wallet-redeem-form">
        <label>رمز بطاقة نقطة
          <input required autoComplete="off" spellCheck={false} dir="ltr" value={code} onChange={e=>{setCode(e.target.value.toUpperCase());idempotencyKey.current=null}} placeholder="NQ-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" maxLength={48} aria-label="رمز بطاقة نقطة"/>
        </label>
        <button className="primary-btn" type="submit" disabled={busy || !code.trim()}>{busy ? 'جارٍ التحقق والشحن…' : 'اشحن محفظتي الآن'}</button>
      </form>
      {message ? <div role="alert" className="wallet-error-alert"><span>!</span><div>{message}</div></div> : null}
      <div className="wallet-redeem-hint"><span>◈</span> حماية آمنة · كل بطاقة تستخدم مرة واحدة فقط · يظهر الرصيد بعد تأكيد العملية</div>
    </section>

    {successInfo ? (
      <div className="wallet-success-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setSuccessInfo(null)}}>
        <section className="wallet-success-dialog" role="dialog" aria-modal="true" aria-labelledby="wallet-success-title">
          <button type="button" className="wallet-success-close" onClick={()=>setSuccessInfo(null)} aria-label="إغلاق">×</button>
          <div className="wallet-confetti" aria-hidden="true">{Array.from({length:6},(_,i)=><i key={i}/>)}</div>
          <div className="wallet-success-check" aria-hidden="true"><svg viewBox="0 0 48 48" width="42" height="42" fill="none"><path d="m12 25 8 8 17-19" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
          {successInfo.testMode ? <div className="wallet-test-label">بطاقة اختبار · رصيد ترويجي</div> : <div className="wallet-success-kicker">NUQTA WALLET · SUCCESS</div>}
          <h2 id="wallet-success-title">مبروك! تم الشحن بنجاح</h2>
          <p className="wallet-success-subtitle">{successInfo.testMode ? 'تمت إضافة الرصيد التجريبي إلى محفظتك الترويجية.' : 'تمت إضافة قيمة البطاقة إلى محفظتك بنجاح. استمتع بتجربة نقطة!'}</p>
          <div className="wallet-success-amount"><small>{successInfo.testMode ? 'قيمة الرصيد التجريبي المضاف' : 'قيمة الرصيد المضاف'}</small><strong>+{money(successInfo.amount,successInfo.currency)}</strong></div>
          <p className="wallet-success-note">تم تسجيل العملية في سجل المحفظة وتحديث رصيدك.</p>
          <div className="wallet-success-actions">
            <button type="button" className="wallet-success-primary" onClick={()=>setSuccessInfo(null)}>رائع، شكراً</button>
            <Link href="/wallet" className="wallet-success-secondary" onClick={()=>setSuccessInfo(null)}>عرض المحفظة</Link>
          </div>
        </section>
      </div>
    ) : null}
  </>
}
