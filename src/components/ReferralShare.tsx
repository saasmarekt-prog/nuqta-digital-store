'use client'

import { useState } from 'react'

export default function ReferralShare({ code }: { code: string }) {
  const [message, setMessage] = useState('')
  const referralUrl = () => new URL('/signup?ref=' + encodeURIComponent(code), window.location.origin).toString()

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(referralUrl())
      setMessage('تم نسخ رابط الدعوة.')
    } catch {
      setMessage('تعذر النسخ التلقائي. انسخ الرابط الظاهر يدوياً.')
    }
  }

  async function shareLink() {
    const url = referralUrl()
    if (navigator.share) {
      try {
        await navigator.share({ title: 'دعوة إلى نقطة', text: 'انضم إلى نقطة عبر رابط الدعوة الخاص بي', url })
        setMessage('تم فتح مشاركة رابط الدعوة.')
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') setMessage('تعذرت المشاركة حالياً.')
      }
      return
    }
    await copyLink()
  }

  return <div className="form-grid" style={{marginTop:12}}>
    <label>رابط دعوتك<input readOnly value={'/signup?ref=' + code} aria-label="رابط الدعوة" /></label>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      <button type="button" className="primary-btn" onClick={shareLink}>مشاركة رابط الدعوة</button>
      <button type="button" className="google-btn" onClick={copyLink}>نسخ الرابط</button>
    </div>
    {message ? <p className="notice-text" role="status">{message}</p> : null}
  </div>
}
