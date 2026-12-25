'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Props = { userId: string; initialCount: number }

export default function NotificationBadge({ userId, initialCount }: Props) {
  const [count, setCount] = useState(initialCount)

  useEffect(() => {
    const supabase = createClient()
    let active = true
    const refreshCount = async () => {
      const { count: unread, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null)
      if (active && !error) setCount(unread ?? 0)
    }

    const channel = supabase
      .channel('notification-count:' + userId)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: 'user_id=eq.' + userId,
      }, refreshCount)
      .subscribe()

    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [userId])

  if (count < 1) return null
  return <span className="notification-count-badge" aria-label={count + ' إشعارات غير مقروءة'}>{count > 99 ? '99+' : count}</span>
}
