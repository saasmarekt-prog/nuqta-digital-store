'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'

function authCallbackUrl() {
  const params = new URLSearchParams({ next: '/account?pushPrompt=1' })
  const referralCode = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
  if (referralCode && /^[A-F0-9]{12}$/.test(referralCode)) params.set('ref', referralCode)
  return window.location.origin + '/auth/callback?' + params.toString()
}

export default function SignupPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [referralCode, setReferralCode] = useState('')

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase() || ''
    if (/^[A-F0-9]{12}$/.test(value)) setReferralCode(value)
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    setError('')
    const supabase = createClient()
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() }, emailRedirectTo: authCallbackUrl() },
    })
    if (error) {
      setError('تعذر إنشاء الحساب. تحقق من البيانات وحاول مرة أخرى.')
    } else if (data.session && referralCode) {
      const { error: referralError } = await supabase.rpc('claim_referral_code', { p_code: referralCode })
      setMessage(referralError ? 'تم إنشاء الحساب، لكن تعذر تسجيل الدعوة. يمكنك إدخال الرمز من صفحة حسابك.' : 'تم إنشاء الحساب وتسجيل الدعوة بنجاح.')
      if (!referralError) window.location.assign('/account?tab=rewards&referral=claimed&pushPrompt=1')
    } else {
      if (data.session) window.location.assign('/account?pushPrompt=1')
      else setMessage('تم إرسال رسالة تأكيد إلى بريدك الإلكتروني. بعد تأكيد الحساب ستظهر لك دعوة اختيارية لتفعيل إشعارات نقطة.')
    }
    setBusy(false)
  }

  async function signInWithGoogle() {
    setGoogleBusy(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: authCallbackUrl() },
    })
    if (error) {
      setError('تعذر بدء التسجيل عبر Google. تحقق من تفعيل مزود Google في إعدادات المنصة.')
      setGoogleBusy(false)
    }
  }

  return (
    <main className="auth-wrap" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <span className="eyebrow">CREATE ACCOUNT</span>
        <h1>إنشاء حساب</h1>
        {referralCode ? <p className="notice-text" role="status">وصلت عبر دعوة صديق. سنسجل رمز الدعوة بعد إكمال إنشاء الحساب.</p> : null}
        <label>الاسم<input autoComplete="name" value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>البريد الإلكتروني<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>كلمة المرور<input type="password" autoComplete="new-password" minLength={10} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        {message && <p className="notice-text" role="status">{message}</p>}
        <button className="primary-btn" disabled={busy || googleBusy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء الحساب'}</button>
        <div className="auth-divider"><span>أو</span></div>
        <button type="button" className="google-btn" onClick={signInWithGoogle} disabled={busy || googleBusy}>
          <span className="google-g" aria-hidden="true">G</span>{googleBusy ? 'جارٍ التحويل إلى Google…' : 'التسجيل باستخدام Google'}
        </button>
        <small>لديك حساب؟ <Link href={referralCode ? '/login?ref=' + referralCode : '/login'}>تسجيل الدخول</Link></small>
      </form>
    </main>
  )
}
