'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { getSiteUrl } from '@/lib/site-url'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const supabase = createClient()
    const redirectTo = `${getSiteUrl()}/auth/callback?next=/reset-password`
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
    if (error) setError('تعذر إرسال رابط الاستعادة. تحقق من البريد وحاول مرة أخرى.')
    else setMessage('إذا كان البريد مسجلاً، فسيصلك رابط آمن لإعادة تعيين كلمة المرور. تحقق أيضاً من مجلد الرسائل غير المرغوب فيها.')
    setBusy(false)
  }

  return (
    <main className="auth-wrap" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <span className="eyebrow">ACCOUNT RECOVERY</span>
        <h1>استعادة كلمة المرور</h1>
        <p>أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لتعيين كلمة مرور جديدة.</p>
        <label>البريد الإلكتروني<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        {message && <p className="notice-text" role="status">{message}</p>}
        <button className="primary-btn" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط الاستعادة'}</button>
        <small><Link href="/login">العودة إلى تسجيل الدخول</Link></small>
      </form>
    </main>
  )
}
