'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'

const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

export async function saveAffiliateRule(form: FormData) {
  const { supabase } = await requireAdmin()
  const name = field(form, 'name')
  const type = field(form, 'commission_type')
  const amountText = field(form, 'commission_value')
  const scope = field(form, 'scope')
  const currencyInput = field(form, 'currency').toUpperCase()
  const amount = Number(amountText)
  if (!name || name.length > 120 || !['percentage', 'fixed'].includes(type)
    || !Number.isFinite(amount) || amount <= 0 || amount > 1000000
    || (type === 'percentage' && amount > 100)
    || (currencyInput && !/^[A-Z]{3}$/.test(currencyInput))
    || !['global', 'product', 'category'].includes(scope)) {
    redirect('/admin/affiliates?error=invalid_rule')
  }
  const { error } = await supabase.rpc('admin_upsert_affiliate_commission_rule', {
    p_rule_id: null,
    p_name: name,
    p_product_id: scope === 'product' ? field(form, 'product_id') || null : null,
    p_category_id: scope === 'category' ? field(form, 'category_id') || null : null,
    p_commission_type: type,
    p_commission_value: amount,
    p_currency: currencyInput || null,
    p_active: field(form, 'active') === 'on',
    p_starts_at: new Date().toISOString(),
    p_ends_at: null,
  })
  if (error) redirect('/admin/affiliates?error=save_failed')
  revalidatePath('/admin/affiliates')
  redirect('/admin/affiliates?saved=1')
}

export async function reviewAffiliateCommission(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = field(form, 'commission_id')
  const decision = field(form, 'decision')
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['approve', 'reject', 'credit'].includes(decision)) {
    redirect('/admin/affiliates?error=invalid_action')
  }
  const { error } = await supabase.rpc('admin_review_affiliate_commission', {
    p_commission_id: id,
    p_decision: decision,
  })
  if (error) redirect('/admin/affiliates?error=review_failed')
  revalidatePath('/admin/affiliates')
  revalidatePath('/affiliates')
  revalidatePath('/wallet')
  redirect('/admin/affiliates?saved=1')
}
