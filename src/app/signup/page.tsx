'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
export default function SignupPage() {
 const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [name,setName]=useState(''); const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false)
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setMessage('');const supabase=createClient();const {error}=await supabase.auth.signUp({email,password,options:{data:{display_name:name},emailRedirectTo:`${window.location.origin}/auth/callback?next=/admin`}});setMessage(error?error.message:'تم إنشاء الحساب. تحقق من بريدك الإلكتروني إذا كان تأكيد البريد مفعلاً.');setBusy(false)}
 return <main className="auth-wrap" dir="rtl"><form className="auth-card" onSubmit={submit}><Link href="/" className="brand"><span className="brand-mark">ن</span><b>نقطة</b></Link><span className="eyebrow">CREATE ACCOUNT</span><h1>إنشاء حساب</h1><label>الاسم<input value={name} onChange={e=>setName(e.target.value)} required/></label><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>كلمة المرور<input type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required/></label>{message&&<p className="notice-text">{message}</p>}<button className="primary-btn" disabled={busy}>{busy?'جارٍ الإنشاء…':'إنشاء الحساب'}</button><small>لديك حساب؟ <Link href="/login">تسجيل الدخول</Link></small></form></main>
}
