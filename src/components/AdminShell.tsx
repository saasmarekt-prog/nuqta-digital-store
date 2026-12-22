import Link from 'next/link'
import { LayoutDashboard, Package, Tags, Truck, Boxes, ShoppingBag, Users, Store, LogOut, CreditCard, TrendingUp, Gift } from 'lucide-react'
import { signOutAdmin } from '@/app/admin/actions'
import { BrandMark } from '@/components/BrandMark'

const links = [
  ['/admin','نظرة عامة',LayoutDashboard], ['/admin/products','المنتجات',Package],
  ['/admin/pricing','الأسعار وهوامش الربح',TrendingUp], ['/admin/categories','التصنيفات',Tags], ['/admin/suppliers','الموردون',Truck],
  ['/admin/inventory','مخزون البطاقات',Boxes], ['/admin/orders','الطلبات',ShoppingBag],
  ['/admin/customers','العملاء',Users], ['/admin/rewards','المكافآت',Gift], ['/admin/wallet-cards','بطاقات شحن المحفظة',CreditCard],
] as const
export function AdminShell({ children, email }: { children: React.ReactNode; email: string }) {
  return <div className="admin-frame" dir="rtl">
    <aside className="sidebar">
      <Link href="/admin" className="brand"><span className="brand-mark"><BrandMark className="nuqta-brand-symbol" /></span><span><b>نقطة</b><small>لوحة التحكم</small></span></Link>
      <div className="side-label">الإدارة</div>
      <nav>{links.map(([href,label,Icon]) => <Link key={href} href={href} className="nav-link"><Icon size={18}/><span>{label}</span></Link>)}</nav>
      <div className="side-bottom"><span className="live-dot"/> متصل بقاعدة البيانات<br/><small>{email}</small><Link href="/" className="store-link"><Store size={16}/> العودة للمتجر</Link><form action={signOutAdmin}><button className="signout-link"><LogOut size={15}/> تسجيل الخروج</button></form></div>
    </aside>
    <main className="admin-main"><header className="topbar"><div><span className="eyebrow">NUQTA / ADMIN</span><strong>إدارة المتجر</strong></div><Link href="/" className="top-link">عرض المتجر ↗</Link></header><div className="admin-content">{children}</div></main>
  </div>
}
