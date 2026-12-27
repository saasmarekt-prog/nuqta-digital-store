'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import PushNotificationToggle from '@/components/PushNotificationToggle'

type Notice = {
  id: string
  category: string
  title: string
  body: string
  action_url: string | null
  read_at: string | null
  created_at: string
}

export default function NotificationBell({ userId, initialCount }: { userId: string; initialCount: number }) {
  const [count, setCount] = useState(initialCount)
  const [items, setItems] = useState<Notice[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    const supabase = createClient()
    let active = true
    const refresh = async () => {
      const [{ count: unread }, { data }] = await Promise.all([
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null),
        supabase.from('notifications').select('id,category,title,body,action_url,read_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(8),
      ])
      if (active) {
        setCount(unread ?? 0)
        if (data) setItems(data as Notice[])
      }
    }
    const channel = supabase.channel('notification-bell:' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId }, (payload) => {
        void refresh()
        if (payload.eventType === 'INSERT' && payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
          void fetch('/api/notifications/push', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ notificationId: payload.new.id }),
          }).catch(() => undefined)
        }
      })
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [userId])

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const load = async () => {
    setOpen(value => !value)
    if (items.length) return
    setLoading(true)
    const supabase = createClient()
    const { data } = await supabase.from('notifications')
      .select('id,category,title,body,action_url,read_at,created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(8)
    setItems((data ?? []) as Notice[])
    setLoading(false)
  }

  const openNotice = async (event: MouseEvent<HTMLAnchorElement>, notice: Notice) => {
    event.preventDefault()
    if (!notice.read_at) {
      const supabase = createClient()
      const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() })
        .eq('id', notice.id).eq('user_id', userId).is('read_at', null)
      if (!error) {
        setItems(current => current.map(item => item.id === notice.id ? { ...item, read_at: new Date().toISOString() } : item))
        setCount(value => Math.max(0, value - 1))
      }
    }
    setOpen(false)
    router.push(notice.action_url || '/notifications')
  }

  const markAll = async () => {
    const supabase = createClient()
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() })
      .eq('user_id', userId).is('read_at', null)
    if (!error) {
      setItems(current => current.map(item => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })))
      setCount(0)
    }
  }

  return (
    <div className="notification-bell-wrap" ref={rootRef}>
      <button type="button" className="notification-bell-button" aria-label={count ? 'الإشعارات، ' + count + ' غير مقروءة' : 'الإشعارات'}
        aria-expanded={open} aria-haspopup="dialog" onClick={load}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
        {count > 0 ? <span className="notification-bell-count">{count > 99 ? '99+' : count}</span> : null}
      </button>
      {open ? <section className="notification-bell-popover" role="dialog" aria-label="آخر الإشعارات" dir="rtl">
        <PushNotificationToggle userId={userId} />
        <div className="notification-bell-heading">
          <div><strong>الإشعارات</strong><small>{count ? count + ' غير مقروءة' : 'لا توجد إشعارات غير مقروءة'}</small></div>
          {count > 0 ? <button type="button" onClick={markAll}>قراءة الكل</button> : null}
        </div>
        {loading ? <p className="notification-bell-empty">جارٍ تحميل الإشعارات…</p> : items.length ? <div className="notification-bell-list">
          {items.map(item => <Link key={item.id} href={item.action_url || '/notifications'} className={item.read_at ? 'notification-bell-item' : 'notification-bell-item unread'}
            onClick={(event) => { void openNotice(event, item) }}>
            <span className="notification-bell-item-icon">{item.category === 'order' ? '▤' : item.category === 'wallet' ? '◈' : item.category === 'security' ? '⌑' : '✦'}</span>
            <span className="notification-bell-item-copy"><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleString('ar-SA')}</time></span>
            {!item.read_at ? <i aria-label="غير مقروء"/> : null}
          </Link>)}
        </div> : <p className="notification-bell-empty">لا توجد إشعارات بعد. ستظهر هنا تحديثات طلباتك ومحفظتك.</p>}
        <Link href="/notifications" className="notification-bell-all" onClick={() => setOpen(false)}>عرض كل الإشعارات</Link>
      </section> : null}
    </div>
  )
}
