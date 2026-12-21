import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect('/login?next=/admin')
  const { data: allowed, error: roleError } = await supabase.rpc('current_user_is_admin')
  if (roleError || allowed !== true) redirect('/?notice=admin_required')
  return { supabase, user }
}

export function localized(value: unknown, fallback = '—') {
  if (!value || typeof value !== 'object') return fallback
  const v = value as Record<string, unknown>
  return String(v.ar ?? v.en ?? fallback)
}
