'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

type Props = { pointsBalance: number }
type SuccessInfo = { points: number; amount: number }

const errors: Record<string,string> = {
  insufficient_reward_points: 'رصيد نقاطك لا يكفي لإتمام هذا الاستبدال.',
  minimum_redemption_is_500_points: 'الحد الأدنى للاستبدال هو 500 نقطة.',
  authentication_required: 'انتهت جلستك. سجّل الدخول ثم حاول مرة أخرى.',
  redemption_temporarily_unavailable: 'خدمة الاستبدال غير متاحة مؤقتاً. حاول بعد قليل.',
  idempotency_key_reused_with_different_request: 'تعذر التحقق من الطلب. حدّث الصفحة وحاول مجدداً.',
}

export default function RedeemRewardPoints({ pointsBalance }: Props) {
  const [points,setPoints] = useState('500')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [success,setSuccess] = useState<SuccessInfo | null>(null)
  const requestId = useRef<string | null>(null)
  const router = useRouter()
  const amount = useMemo(() => {
    const value = Number(points)
    return Number.isSafeInteger(value) && value >= 0 ? value / 100 : 0
  },[points])
  const selected = Number(points)
  const valid = Number.isSafeInteger(selected) && selected >= 500 && selected <= pointsBalance

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !valid) return
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/wallet/redeem-rewards',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({points:selected,requestId:requestId.current ?? (requestId.current = crypto.randomUUID())}),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) {
        setMessage(errors[data.error] || 'تعذر إتمام الاستبدال. حدّث الصفحة للتحقق من رصيدك قبل إعادة المحاولة.')
      } else {
        setSuccess({points:Number(data.pointsRedeemed),amount:Number(data.amount)})
        requestId.current = null
        router.refresh()
      }
    } catch {
      setMessage('تعذر الاتصال بالخدمة. لم نؤكد الاستبدال؛ حدّث الصفحة للتحقق من رصيدك.')
    } finally { setBusy(false) }
  }

  return <>
    <section className="panel reward-redeem-panel" style={{marginBottom:20}}>
      <div className="wallet-redeem-heading">
        <span className="wallet-redeem-icon" aria-hidden="true">✧</span>
        <div><span className="eyebrow">NUQTA REWARDS</span><h2>حوّل نقاطك إلى رصيد</h2></div>
      </div>
      <p className="muted">استبدل نقاط الولاء برصيد ترويجي داخل محفظة نقطة. يظهر الرصيد في محفظتك، ويُتاح إنفاقه عند اعتماد وتفعيل الدفع من المحفظة.</p>
      <div className="reward-rate-row">
        <div><small>رصيد نقاطك</small><strong>{pointsBalance.toLocaleString('ar-SA')} نقطة</strong></div>
        <div><small>سعر التحويل</small><strong>100 نقطة = 1.00 SAR</strong></div>
      </div>
      <form onSubmit={submit} className="wallet-redeem-form">
        <label>عدد النقاط المراد استبدالها
          <input type="number" min="500" max={Math.max(500,pointsBalance)} step="1" inputMode="numeric" value={points} onChange={e=>{setPoints(e.target.value);requestId.current=null}} aria-label="عدد النقاط المراد استبدالها"/>
        </label>
        <div className="reward-estimate"><span>الرصيد الذي سيضاف إلى محفظتك</span><strong>{amount.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} SAR</strong></div>
        <button className="primary-btn" type="submit" disabled={busy || !valid}>{busy ? 'جارٍ تنفيذ الاستبدال…' : 'استبدل النقاط الآن'}</button>
      </form>
      {!valid && pointsBalance >= 500 ? <p className="block-muted">أدخل 500 نقطة على الأقل، وبحد أقصى رصيدك المتاح.</p> : null}
      {pointsBalance < 500 ? <p className="block-muted">تحتاج إلى 500 نقطة على الأقل لبدء الاستبدال.</p> : null}
      {message ? <div role="alert" className="wallet-error-alert"><span>!</span><div>{message}</div></div> : null}
      <div className="wallet-redeem-hint"><span>◈</span> الحد الأدنى 500 نقطة · يضاف الرصيد ترويجياً · إنفاقه يتطلب تفعيل الدفع من المحفظة</div>
    </section>
    {success ? <div className="wallet-success-overlay" role="presentation">
      <section className="wallet-success-dialog" role="dialog" aria-modal="true" aria-labelledby="reward-success-title">
        <div className="wallet-success-check" aria-hidden="true">✓</div>
        <div className="wallet-success-kicker">NUQTA REWARDS · SUCCESS</div>
        <h2 id="reward-success-title">تم استبدال نقاطك بنجاح</h2>
        <p className="wallet-success-subtitle">تم خصم {success.points.toLocaleString('ar-SA')} نقطة وإضافة قيمتها إلى رصيدك الترويجي. يعتمد استخدامه في المشتريات على تفعيل مسار الدفع من المحفظة.</p>
        <div className="wallet-success-amount"><small>الرصيد المضاف إلى المحفظة</small><strong>+{success.amount.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} SAR</strong></div>
        <div className="wallet-success-actions"><button type="button" className="wallet-success-primary" onClick={()=>setSuccess(null)}>رائع، شكراً</button></div>
      </section>
    </div> : null}
  </>
}
