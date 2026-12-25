'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'

const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
const jsonName = (ar: string, en: string) => ({ ar, en: en || ar })

function oneOf<T extends string>(input: string, allowed: readonly T[], field: string): T {
  if (!allowed.includes(input as T)) throw new Error(`قيمة حقل ${field} غير مسموحة`)
  return input as T
}
function slugValue(input: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input) || input.length > 100) throw new Error('الرابط المختصر يجب أن يتكون من أحرف إنجليزية صغيرة وأرقام وشرطات فقط')
  return input
}
function requiredText(input: string, field: string, max = 160) {
  if (!input || input.length > max || /[\u0000-\u001f\u007f]/.test(input)) throw new Error(`تحقق من حقل ${field}`)
  return input
}
function optionalEmail(input: string) {
  if (!input) return null
  if (input.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) throw new Error('بريد الدعم غير صالح')
  return input.toLowerCase()
}
function positiveAmount(input: string) {
  if (!input) return null
  const amount = Number(input)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000 || !/^\d+(?:\.\d{1,2})?$/.test(input)) throw new Error('القيمة الاسمية يجب أن تكون رقماً موجباً وبحد أقصى منزلتين عشريتين')
  return amount
}

export async function signOutAdmin() {
  const { supabase } = await requireAdmin()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function saveCategory(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const sortInput = value(form, 'sort_order') || '0'
  const sortOrder = Number(sortInput)
  if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 1000000) throw new Error('ترتيب العرض غير صالح')
  const payload = {
    name: jsonName(requiredText(value(form, 'name_ar'), 'الاسم العربي'), value(form, 'name_en')),
    description: jsonName(value(form, 'description_ar'), value(form, 'description_en')),
    slug: slugValue(value(form, 'slug')),
    sort_order: sortOrder,
    status: oneOf(value(form, 'status') || 'draft', ['draft', 'active', 'archived'] as const, 'الحالة'),
  }
  const result = id ? await supabase.from('categories').update(payload).eq('id', id) : await supabase.from('categories').insert(payload)
  if (result.error) throw new Error('تعذر حفظ التصنيف. تحقق من عدم تكرار الرابط المختصر.')
  revalidatePath('/admin/categories'); revalidatePath('/'); redirect('/admin/categories?saved=1')
}

export async function saveProduct(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const categoryId = value(form, 'category_id')
  const payload = {
    category_id: categoryId || null,
    slug: slugValue(value(form, 'slug')),
    name: jsonName(requiredText(value(form, 'name_ar'), 'الاسم العربي'), value(form, 'name_en')),
    description: jsonName(value(form, 'description_ar'), value(form, 'description_en')),
    product_type: oneOf(value(form, 'product_type'), ['gift_card', 'mobile_topup', 'digital_code', 'service'] as const, 'نوع المنتج'),
    status: oneOf(value(form, 'status') || 'draft', ['draft', 'active', 'paused', 'archived'] as const, 'الحالة'),
  }
  const result = id ? await supabase.from('products').update(payload).eq('id', id) : await supabase.from('products').insert(payload)
  if (result.error) throw new Error('تعذر حفظ المنتج. تحقق من التصنيف والرابط المختصر.')
  revalidatePath('/admin/products'); revalidatePath('/'); redirect('/admin/products?saved=1')
}

export async function saveVariant(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const currencyInput = value(form, 'currency').toUpperCase()
  if (currencyInput && !/^[A-Z]{3}$/.test(currencyInput)) throw new Error('رمز العملة يجب أن يتكون من ثلاثة أحرف')
  const regionInput = value(form, 'region_code').toUpperCase()
  if (regionInput && !/^[A-Z0-9-]{2,8}$/.test(regionInput)) throw new Error('رمز المنطقة غير صالح')
  const payload = {
    product_id: requiredText(value(form, 'product_id'), 'المنتج', 64),
    sku: requiredText(value(form, 'sku').toUpperCase(), 'SKU', 80),
    name: jsonName(requiredText(value(form, 'name_ar'), 'اسم الفئة'), value(form, 'name_en')),
    region_code: regionInput || null,
    delivery_mode: oneOf(value(form, 'delivery_mode') || 'digital', ['digital', 'physical', 'hybrid'] as const, 'طريقة التسليم'),
    denomination: positiveAmount(value(form, 'denomination')),
    currency: currencyInput || null,
    status: oneOf(value(form, 'status') || 'draft', ['draft', 'active', 'paused'] as const, 'الحالة'),
  }
  const result = id ? await supabase.from('product_variants').update(payload).eq('id', id) : await supabase.from('product_variants').insert(payload)
  if (result.error) throw new Error('تعذر حفظ الفئة السعرية. تحقق من SKU والمنتج.')
  revalidatePath('/admin/products'); revalidatePath('/admin/inventory'); revalidatePath('/'); redirect('/admin/products?saved=1')
}

export async function saveSupplier(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const payload = {
    name: requiredText(value(form, 'name'), 'اسم المورد'),
    code: requiredText(value(form, 'code').toUpperCase(), 'رمز المورد', 80),
    support_email: optionalEmail(value(form, 'support_email')),
    status: oneOf(value(form, 'status') || 'pending', ['pending', 'active', 'suspended', 'closed'] as const, 'الحالة'),
  }
  const result = id ? await supabase.from('suppliers').update(payload).eq('id', id) : await supabase.from('suppliers').insert(payload)
  if (result.error) throw new Error('تعذر حفظ المورد. تحقق من عدم تكرار رمز المورد.')
  revalidatePath('/admin/suppliers'); redirect('/admin/suppliers?saved=1')
}

export async function saveBatch(form: FormData) {
  const { supabase } = await requireAdmin()
  const payload = {
    variant_id: requiredText(value(form, 'variant_id'), 'النسخة', 64),
    supplier_id: value(form, 'supplier_id') || null,
    batch_reference: requiredText(value(form, 'batch_reference'), 'مرجع الدفعة', 80),
    status: oneOf(value(form, 'status') || 'quarantined', ['quarantined', 'received', 'approved'] as const, 'حالة الدفعة'),
    metadata: { source: requiredText(value(form, 'source') || 'manual', 'المصدر', 40), note: value(form, 'note').slice(0, 500) },
  }
  const { data, error } = await supabase
    .from('gift_card_batches')
    .insert(payload)
    .select('id,batch_reference,status')
    .single()

  if (error) {
    // Log only database diagnostics; never log form contents or secrets.
    console.error('[admin.saveBatch] database insert failed', {
      code: error.code,
      constraint: error.code === '23505' ? 'unique_conflict' : undefined,
    })
    if (error.code === '23505') {
      redirect('/admin/inventory?error=batch_reference_conflict')
    }
    if (error.code === '23503') {
      redirect('/admin/inventory?error=batch_variant_invalid')
    }
    if (error.code === '42501') {
      redirect('/admin/inventory?error=batch_permission_denied')
    }
    redirect('/admin/inventory?error=batch_save_failed')
  }

  revalidatePath('/admin/inventory')
  redirect(`/admin/inventory?saved=1&status=${encodeURIComponent(data.status)}&reference=${encodeURIComponent(data.batch_reference)}`)
}

export async function saveVariantPrice(form: FormData) {
  const { supabase, user } = await requireAdmin()
  const variantId = requiredText(value(form, 'variant_id'), 'النسخة', 64)
  const marketCode = (value(form, 'market_code') || 'GLOBAL').toUpperCase()
  const currency = value(form, 'price_currency').toUpperCase()
  const saleInput = value(form, 'sale_price')
  const compareInput = value(form, 'compare_at_price')
  const salePrice = Number(saleInput)
  const compareAtPrice = compareInput ? Number(compareInput) : null
  if (!/^[A-Z0-9_-]{2,12}$/.test(marketCode)) throw new Error('رمز السوق غير صالح')
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('رمز العملة غير صالح')
  if (!Number.isFinite(salePrice) || salePrice <= 0 || salePrice > 100000000 || !/^\d+(?:\.\d{1,2})?$/.test(saleInput)) throw new Error('سعر البيع يجب أن يكون موجباً وبحد أقصى منزلتين عشريتين')
  if (compareAtPrice !== null && (!Number.isFinite(compareAtPrice) || compareAtPrice < salePrice || !/^\d+(?:\.\d{1,2})?$/.test(compareInput))) throw new Error('السعر السابق يجب أن يساوي سعر البيع أو يزيد عليه')
  const status = oneOf(value(form, 'price_status') || 'draft', ['draft', 'active', 'paused', 'archived'] as const, 'حالة السعر')
  const { error } = await supabase.from('product_variant_prices').upsert({
    variant_id: variantId, market_code: marketCode, currency, sale_price: salePrice,
    compare_at_price: compareAtPrice, status, created_by: user.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'variant_id,market_code,currency' })
  if (error) throw new Error('تعذر حفظ سعر البيع. تحقق من النسخة والسوق والعملة.')
  revalidatePath('/admin/products'); revalidatePath('/'); redirect('/admin/products?saved_price=1')
}


export async function saveRewardRule(form: FormData) {
  const { supabase, user } = await requireAdmin()
  const currency = value(form, 'currency').toUpperCase()
  const spendUnitInput = value(form, 'spend_unit')
  const pointsInput = value(form, 'points_awarded')
  const minimumInput = value(form, 'min_order_amount') || '0'
  const spendUnit = Number(spendUnitInput)
  const pointsAwarded = Number(pointsInput)
  const minOrderAmount = Number(minimumInput)
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('رمز العملة يجب أن يتكون من ثلاثة أحرف')
  if (!Number.isFinite(spendUnit) || spendUnit <= 0 || spendUnit > 100000000 || !/^\d+(?:\.\d{1,2})?$/.test(spendUnitInput)) throw new Error('قيمة الإنفاق غير صالحة')
  if (!Number.isSafeInteger(pointsAwarded) || pointsAwarded <= 0 || pointsAwarded > 1000000) throw new Error('عدد النقاط يجب أن يكون عدداً صحيحاً موجباً')
  if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0 || minOrderAmount > 100000000 || !/^\d+(?:\.\d{1,2})?$/.test(minimumInput)) throw new Error('الحد الأدنى للطلب غير صالح')
  const active = value(form, 'active') === 'on'
  const { error } = await supabase.from('reward_earning_rules').upsert({
    currency, spend_unit: spendUnit, points_awarded: pointsAwarded,
    min_order_amount: minOrderAmount, active, created_by: user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'currency' })
  if (error) throw new Error('تعذر حفظ قاعدة المكافآت. تحقق من العملة والقيم.')
  revalidatePath('/admin/rewards'); revalidatePath('/account')
  redirect('/admin/rewards?saved=1')
}


export async function saveReferralSettings(form: FormData) {
  const { supabase, user } = await requireAdmin()
  const inviterPoints = Number(value(form, 'inviter_points'))
  const inviteePoints = Number(value(form, 'invitee_points'))
  if (!Number.isSafeInteger(inviterPoints) || inviterPoints < 1 || inviterPoints > 1000000) throw new Error('مكافأة الداعي غير صالحة')
  if (!Number.isSafeInteger(inviteePoints) || inviteePoints < 1 || inviteePoints > 1000000) throw new Error('مكافأة المدعو غير صالحة')
  const active = value(form, 'referral_active') === 'on'
  const { error } = await supabase.from('reward_referral_settings').upsert({
    id: true, inviter_points: inviterPoints, invitee_points: inviteePoints,
    active, updated_by: user.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'id' })
  if (error) throw new Error('تعذر حفظ إعدادات الإحالة')
  revalidatePath('/admin/rewards'); revalidatePath('/account')
  redirect('/admin/rewards?referral_saved=1')
}
