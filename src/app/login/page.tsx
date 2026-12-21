'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
export default function LoginPage() {
 const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [error,setError]=useState(''); const [busy,setBusy]=useState(false)
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');const supabase=createClient();const {error}=await supabase.auth.signInWithPassword({email,password});if(error){setError(error.message);setBusy(false);return}window.location.href='/admin'}
 return <main className="auth-wrap" dir="rtl"><form className="auth-card" onSubmit={submit}><Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link><span className="eyebrow">WELCOME BACK</span><h1>تسجيل الدخول</h1><p>ادخل إلى حسابك للمتابعة.</p><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p className="error-text">{error}</p>}<button className="primary-btn" disabled={busy}>{busy?'جارٍ الدخول…':'دخول'}</button><small>ليس لديك حساب؟ <Link href="/signup">إنشاء حساب</Link></small></form></main>
}
