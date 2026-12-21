'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setMessage('')
    if (password.length < 10) {
      setError('استخدم كلمة مرور من 10 أحرف على الأقل.')
      return
    }
    if (password !== confirm) {
      setError('كلمتا المرور غير متطابقتين.')
      return
    }
    setBusy(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setError('انتهت صلاحية الرابط أو تعذر تحديث كلمة المرور. اطلب رابطاً جديداً.')
    else {
      setMessage('تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.')
      setPassword('')
      setConfirm('')
    }
    setBusy(false)
  }

  return (
    <main className="auth-wrap" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <span className="eyebrow">SECURE PASSWORD RESET</span>
        <h1>تعيين كلمة مرور جديدة</h1>
        <p>اختر كلمة مرور قوية لا تستخدمها في مواقع أخرى.</p>
        <label>كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={10} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <label>تأكيد كلمة المرور<input type="password" autoComplete="new-password" minLength={10} value={confirm} onChange={e => setConfirm(e.target.value)} required /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        {message && <p className="notice-text" role="status">{message}</p>}
        {message ? <Link className="primary-btn" href="/login">الانتقال لتسجيل الدخول</Link> : <button className="primary-btn" disabled={busy}>{busy ? 'جارٍ التحديث…' : 'حفظ كلمة المرور الجديدة'}</button>}
      </form>
    </main>
  )
}
