'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function markNotificationRead(form: FormData) {
  const id = String(form.get('notification_id') ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/notifications')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/notifications')
  const { error } = await supabase.from('notifications').update({read_at:new Date().toISOString()})
    .eq('id',id).eq('user_id',user.id).is('read_at',null)
  if (error) redirect('/notifications?error=read_failed')
  revalidatePath('/notifications')
  revalidatePath('/account')
}

export async function markAllNotificationsRead() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/notifications')
  const { error } = await supabase.from('notifications').update({read_at:new Date().toISOString()})
    .eq('user_id',user.id).is('read_at',null)
  if (error) redirect('/notifications?error=read_failed')
  revalidatePath('/notifications')
  revalidatePath('/account')
}
