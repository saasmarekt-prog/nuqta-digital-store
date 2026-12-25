import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

function safeNext(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/account'
  return value
}

function referralErrorCode(message: string) {
  if (message.includes('referral_program_disabled')) return 'disabled'
  if (message.includes('self_referral_not_allowed')) return 'self'
  if (message.includes('referral_already_claimed')) return 'claimed'
  if (message.includes('invalid_referral_code')) return 'invalid'
  return 'notfound'
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNext(searchParams.get('next'))
  const referralCode = searchParams.get('ref')?.trim().toUpperCase() ?? ''
  const affiliateCode = searchParams.get('aff')?.trim().toUpperCase() ?? ''

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      if (/^[A-F0-9]{12}$/.test(referralCode)) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { error: referralError } = await supabase.rpc('claim_referral_code', { p_code: referralCode })
          if (referralError) {
            const target = new URL(next, origin)
            target.searchParams.set('tab', 'rewards')
            target.searchParams.set('referral_error', referralErrorCode(referralError.message || ''))
            return NextResponse.redirect(target)
          }
          const target = new URL(next, origin)
          target.searchParams.set('tab', 'rewards')
          target.searchParams.set('referral', 'claimed')
          return NextResponse.redirect(target)
        }
      }
      if (/^[A-F0-9]{10}$/.test(affiliateCode)) {
        const { error: affiliateError } = await supabase.rpc('claim_affiliate_referral', { p_code: affiliateCode })
        if (affiliateError) {
          const target = new URL(next, origin)
          target.searchParams.set('affiliate_error', affiliateError.message.includes('self_referral') ? 'self' : affiliateError.message.includes('already_exists') ? 'claimed' : 'invalid')
          return NextResponse.redirect(target)
        }
      }
      return NextResponse.redirect(new URL(next, origin))
    }
  }

  return NextResponse.redirect(new URL('/login?auth_error=1', origin))
}
