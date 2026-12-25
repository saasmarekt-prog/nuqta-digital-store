import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import NotificationBadge from '@/components/NotificationBadge'

type CustomerNavigationProps = {
  active: 'store' | 'orders' | 'wallet' | 'cart' | 'account' | 'notifications'
  authenticated?: boolean
  isAdmin?: boolean
}

const customerTabs = [
  { id: 'store', href: '/', label: 'المتجر', icon: '⌂' },
  { id: 'orders', href: '/account?tab=orders', label: 'طلباتي', icon: '▤' },
  { id: 'wallet', href: '/wallet', label: 'المحفظة', icon: '◈' },
  { id: 'cart', href: '/cart', label: 'السلة', icon: '🛒' },
  { id: 'account', href: '/account', label: 'حسابي', icon: '◎' },
  { id: 'notifications', href: '/notifications', label: 'الإشعارات', icon: '♧' },
] as const

export default async function CustomerNavigation({
  active,
  authenticated = false,
  isAdmin = false,
}: CustomerNavigationProps) {
  let userId: string | null = null
  let unreadCount = 0
  if (authenticated) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    userId = user?.id ?? null
    if (userId) {
      const { count } = await supabase.from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId).is('read_at', null)
      unreadCount = count ?? 0
    }
  }

  return (
    <>
      <header className="customer-header">
        <Link href="/" className="brand" aria-label="نقطة - الرئيسية">
          <span className="brand-mark">ن</span><b>نقطة</b>
        </Link>
        {authenticated ? (
          <nav className="customer-desktop-tabs" aria-label="التنقل الرئيسي">
            {customerTabs.map(tab => (
              <Link key={tab.id} href={tab.href} className={active === tab.id ? 'customer-tab active' : 'customer-tab'} aria-current={active === tab.id ? 'page' : undefined}>
                <span aria-hidden="true">{tab.icon}</span>{tab.label}
                {tab.id === 'notifications' && userId ? <NotificationBadge userId={userId} initialCount={unreadCount} /> : null}
              </Link>
            ))}
          </nav>
        ) : (
          <nav className="customer-desktop-tabs" aria-label="التنقل الرئيسي">
            <Link href="/" className="customer-tab active">المتجر</Link>
            <Link href="/nuqta-cards" className="customer-tab">بطاقات نقطة</Link>
            <Link href="/cart" className="customer-tab">السلة</Link>
            <Link href="/login" className="customer-tab">تسجيل الدخول</Link>
            <Link href="/signup" className="customer-signup">إنشاء حساب</Link>
          </nav>
        )}
        {authenticated && isAdmin ? <Link href="/admin" className="customer-admin-link">لوحة الإدارة</Link> : null}
      </header>
      {authenticated ? (
        <nav className="customer-mobile-tabs" aria-label="التنقل السريع">
          {customerTabs.map(tab => (
            <Link key={tab.id} href={tab.href} className={active === tab.id ? 'customer-mobile-tab active' : 'customer-mobile-tab'} aria-current={active === tab.id ? 'page' : undefined}>
              <span aria-hidden="true">{tab.icon}</span><small>{tab.label}</small>
              {tab.id === 'notifications' && userId ? <NotificationBadge userId={userId} initialCount={unreadCount} /> : null}
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  )
}
