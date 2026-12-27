import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CustomerNavigation from '@/components/CustomerNavigation'
import NotificationLiveRefresh from '@/components/NotificationLiveRefresh'
import { markAllNotificationsRead, markNotificationRead } from './actions'

export const dynamic = 'force-dynamic'

const categoryLabels: Record<string,string> = {
  order: 'الطلبات', wallet: 'المحفظة', security: 'الأمان',
  system: 'النظام', marketing: 'العروض',
}

export default async function NotificationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/notifications')

  const { data: notifications, error } = await supabase.from('notifications')
    .select('id,category,title,body,action_url,read_at,created_at')
    .eq('user_id', user.id).order('created_at',{ascending:false}).limit(50)
  const unread = (notifications ?? []).filter(n => !n.read_at).length

  return <main className="store-page" dir="rtl">
    <CustomerNavigation active="notifications" authenticated />
    <NotificationLiveRefresh userId={user.id} />
    <section className="store-section notification-page">
      <div className="section-head">
        <div><span className="eyebrow">YOUR NOTIFICATION CENTER</span><h1>مركز الإشعارات</h1><p className="muted">كل تحديثات طلباتك ومحفظتك وتسليم منتجاتك في مكان واحد.</p></div>
        {unread > 0 ? <form action={markAllNotificationsRead}><button className="secondary-btn" type="submit">تحديد الكل كمقروء</button></form> : null}
      </div>
      <div className="notification-summary"><strong>{unread}</strong><span>إشعارات غير مقروءة</span></div>
      {error ? <div className="panel"><p className="error-text">تعذر تحميل الإشعارات حالياً. حاول مرة أخرى لاحقاً.</p></div> : !notifications?.length ?
        <div className="empty-state"><span>♧</span><h3>لا توجد إشعارات بعد</h3><p>ستظهر هنا تحديثات طلباتك وشحن محفظتك وتسليم منتجاتك الرقمية.</p><Link className="primary-btn" href="/">العودة إلى المتجر</Link></div> :
        <div className="notification-list">{notifications.map(n => <article className={n.read_at ? 'notification-card read' : 'notification-card unread'} key={n.id}>
          <div className="notification-icon" aria-hidden="true">{n.category === 'order' ? '▤' : n.category === 'wallet' ? '◈' : n.category === 'security' ? '⌑' : '✦'}</div>
          <div className="notification-content"><div className="notification-meta"><span>{categoryLabels[n.category] ?? 'نقطة'}</span><time>{new Date(n.created_at).toLocaleString('ar-SA')}</time></div>
            <h2>{n.title}</h2><p>{n.body}</p>
            <div className="notification-actions">{n.action_url ? <Link href={n.action_url}>عرض التفاصيل ←</Link> : null}{!n.read_at ? <form action={markNotificationRead}><input type="hidden" name="notification_id" value={n.id}/><button type="submit">تحديد كمقروء</button></form> : <small>مقروء</small>}</div>
          </div><span className="notification-dot" aria-hidden="true"/>
        </article>)}</div>}
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
