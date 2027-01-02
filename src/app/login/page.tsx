'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'

function safeNextPath() {
  const value = new URLSearchParams(window.location.search).get('next')
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\\\')) return '/account'
  return value
}

function authCallbackUrl() {
  const params = new URLSearchParams({ next: safeNextPath() })
  const referralCode = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
  if (referralCode && /^[A-F0-9]{12}$/.test(referralCode)) params.set('ref', referralCode)
  return window.location.origin + '/auth/callback?' + params.toString()
}

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setError('تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.')
      setBusy(false)
      return
    }

    // Admin access is determined only by the database authorization function.
    const { data: isAdmin, error: roleError } = await supabase.rpc('current_user_is_admin')
    if (!roleError && isAdmin === true) {
      window.location.replace('/admin')
      return
    }

    const referralCode = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
    if (referralCode && /^[A-F0-9]{12}$/.test(referralCode)) {
      const { error: referralError } = await supabase.rpc('claim_referral_code', { p_code: referralCode })
      if (referralError) {
        const message = referralError.message || ''
        const reason = message.includes('referral_program_disabled') ? 'disabled'
          : message.includes('self_referral_not_allowed') ? 'self'
          : message.includes('referral_already_claimed') ? 'claimed'
          : message.includes('invalid_referral_code') ? 'invalid' : 'notfound'
        window.location.replace(safeNextPath() + (safeNextPath().includes('?') ? '&' : '?') + 'tab=rewards&referral_error=' + reason)
        return
      }
      window.location.replace(safeNextPath() + (safeNextPath().includes('?') ? '&' : '?') + 'tab=rewards&referral=claimed')
      return
    }
    window.location.replace(new URL(safeNextPath(), window.location.origin).toString())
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
      setError('تعذر بدء تسجيل الدخول عبر Google. تحقق من تفعيل مزود Google في إعدادات المنصة.')
      setGoogleBusy(false)
    }
  }

  return (
    <main className="auth-wrap" dir="rtl">
      <form className="auth-card" onSubmit={submit}>
        <Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link>
        <span className="eyebrow">WELCOME BACK</span>
        <h1>تسجيل الدخول</h1>
        <p>ادخل إلى حسابك للمتابعة.</p>
        <label>البريد الإلكتروني<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>كلمة المرور<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <div className="auth-forgot"><Link href="/forgot-password">هل نسيت كلمة المرور؟</Link></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy || googleBusy}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
        <div className="auth-divider"><span>أو</span></div>
        <button type="button" className="google-btn" onClick={signInWithGoogle} disabled={busy || googleBusy}>
          <span className="google-g" aria-hidden="true">G</span>{googleBusy ? 'جارٍ التحويل إلى Google…' : 'المتابعة باستخدام Google'}
        </button>
        <small>ليس لديك حساب؟ <Link href="/signup">إنشاء حساب</Link></small>
      </form>
    </main>
  )
}
