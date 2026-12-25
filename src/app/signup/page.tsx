'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'

function authCallbackUrl() {
  const params = new URLSearchParams({ next: '/account' })
  const referralCode = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
  if (referralCode && /^[A-F0-9]{12}$/.test(referralCode)) params.set('ref', referralCode)
  const affiliateCode = new URLSearchParams(window.location.search).get('aff')?.trim().toUpperCase()
  if (affiliateCode && /^[A-F0-9]{10}$/.test(affiliateCode)) params.set('aff', affiliateCode)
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
  const [affiliateCode, setAffiliateCode] = useState('')

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase() || ''
    if (/^[A-F0-9]{12}$/.test(value)) setReferralCode(value)
    const affiliate = new URLSearchParams(window.location.search).get('aff')?.trim().toUpperCase() || ''
    if (/^[A-F0-9]{10}$/.test(affiliate)) setAffiliateCode(affiliate)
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
    } else if (data.session && (referralCode || affiliateCode)) {
      let feedback = 'تم إنشاء الحساب بنجاح.'
      if (referralCode) {
        const { error: referralError } = await supabase.rpc('claim_referral_code', { p_code: referralCode })
        if (referralError) feedback += ' تعذر تسجيل دعوة النقاط.'
      }
      if (affiliateCode) {
        const { error: affiliateError } = await supabase.rpc('claim_affiliate_referral', { p_code: affiliateCode })
        if (affiliateError) feedback += ' تعذر تسجيل إحالة المسوق.'
      }
      setMessage(feedback)
      window.location.assign('/account')
    } else {
      setMessage('تم إرسال رسالة تأكيد إلى بريدك الإلكتروني إذا كان تأكيد البريد مفعلاً.')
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
        {referralCode ? <p className="notice-text" role="status">وصلت عبر دعوة نقاط صديق.</p> : null}
        {affiliateCode ? <p className="notice-text" role="status">وصلت عبر رابط مسوق نقطة. ستُسجل الإحالة بعد إنشاء الحساب.</p> : null}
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
