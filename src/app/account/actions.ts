'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function signOutUser() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/login')
}

export async function claimReferralCode(form: FormData) {
  const code = String(form.get('referral_code') ?? '').trim().toUpperCase()
  if (!/^[A-F0-9]{12}$/.test(code)) redirect('/account?tab=rewards&referral_error=invalid')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/account')
  const { error } = await supabase.rpc('claim_referral_code', { p_code: code })
  if (error) {
    const message = error.message || ''
    if (message.includes('referral_program_disabled')) redirect('/account?tab=rewards&referral_error=disabled')
    if (message.includes('self_referral_not_allowed')) redirect('/account?tab=rewards&referral_error=self')
    if (message.includes('referral_already_claimed')) redirect('/account?tab=rewards&referral_error=claimed')
    redirect('/account?tab=rewards&referral_error=notfound')
  }
  revalidatePath('/account')
  redirect('/account?tab=rewards&referral=claimed')
}
