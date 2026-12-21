'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'

const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
const jsonName = (ar: string, en: string) => ({ ar, en: en || ar })

export async function signOutAdmin() {
  const { supabase } = await requireAdmin()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function saveCategory(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const payload = {
    name: jsonName(value(form, 'name_ar'), value(form, 'name_en')),
    description: jsonName(value(form, 'description_ar'), value(form, 'description_en')),
    slug: value(form, 'slug'),
    sort_order: Number(value(form, 'sort_order') || 0),
    status: value(form, 'status') || 'draft',
  }
  if (!payload.slug || !payload.name.ar) throw new Error('اسم التصنيف والرابط المختصر مطلوبان')
  const result = id ? await supabase.from('categories').update(payload).eq('id', id) : await supabase.from('categories').insert(payload)
  if (result.error) throw new Error(result.error.message)
  revalidatePath('/admin/categories'); revalidatePath('/'); redirect('/admin/categories?saved=1')
}

export async function saveProduct(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const categoryId = value(form, 'category_id')
  const payload = {
    category_id: categoryId || null,
    slug: value(form, 'slug'),
    name: jsonName(value(form, 'name_ar'), value(form, 'name_en')),
    description: jsonName(value(form, 'description_ar'), value(form, 'description_en')),
    product_type: value(form, 'product_type'),
    status: value(form, 'status') || 'draft',
  }
  if (!payload.slug || !payload.name.ar || !payload.product_type) throw new Error('أكمل الحقول المطلوبة')
  const result = id ? await supabase.from('products').update(payload).eq('id', id) : await supabase.from('products').insert(payload)
  if (result.error) throw new Error(result.error.message)
  revalidatePath('/admin/products'); revalidatePath('/'); redirect('/admin/products?saved=1')
}

export async function saveVariant(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const payload = {
    product_id: value(form, 'product_id'), sku: value(form, 'sku'),
    name: jsonName(value(form, 'name_ar'), value(form, 'name_en')),
    region_code: value(form, 'region_code') || null,
    delivery_mode: value(form, 'delivery_mode') || 'digital',
    denomination: value(form, 'denomination') ? Number(value(form, 'denomination')) : null,
    currency: value(form, 'currency') || null,
    status: value(form, 'status') || 'draft',
  }
  if (!payload.product_id || !payload.sku || !payload.name.ar) throw new Error('المنتج وSKU والاسم مطلوبة')
  const result = id ? await supabase.from('product_variants').update(payload).eq('id', id) : await supabase.from('product_variants').insert(payload)
  if (result.error) throw new Error(result.error.message)
  revalidatePath('/admin/products'); revalidatePath('/admin/inventory'); redirect('/admin/products?saved=1')
}

export async function saveSupplier(form: FormData) {
  const { supabase } = await requireAdmin()
  const id = value(form, 'id')
  const payload = { name: value(form, 'name'), code: value(form, 'code').toUpperCase(), support_email: value(form, 'support_email') || null, status: value(form, 'status') || 'pending' }
  if (!payload.name || !payload.code) throw new Error('اسم المورد ورمزه مطلوبان')
  const result = id ? await supabase.from('suppliers').update(payload).eq('id', id) : await supabase.from('suppliers').insert(payload)
  if (result.error) throw new Error(result.error.message)
  revalidatePath('/admin/suppliers'); redirect('/admin/suppliers?saved=1')
}

export async function saveBatch(form: FormData) {
  const { supabase } = await requireAdmin()
  const payload = { variant_id: value(form, 'variant_id'), supplier_id: value(form, 'supplier_id') || null, batch_reference: value(form, 'batch_reference'), status: value(form, 'status') || 'quarantined', metadata: { source: value(form, 'source') || 'manual', note: value(form, 'note') } }
  if (!payload.variant_id || !payload.batch_reference) throw new Error('حدد النسخة ورقم الدفعة')
  const { error } = await supabase.from('gift_card_batches').insert(payload)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/inventory'); redirect('/admin/inventory?saved=1')
}
