import Link from 'next/link'
import { requireAdmin } from '@/lib/admin'
export default async function AdminHome() {
 const {supabase}=await requireAdmin()
 const names=['products','categories','orders','profiles','suppliers','gift_cards','wallet_topup_cards'] as const
 const results=await Promise.all(names.map(t=>supabase.from(t).select('id',{count:'exact',head:true})))
 const counts=Object.fromEntries(names.map((n,i)=>[n,results[i].count ?? 0]))
 const cards=[['المنتجات',counts.products,'/admin/products'],['التصنيفات',counts.categories,'/admin/categories'],['الطلبات',counts.orders,'/admin/orders'],['العملاء',counts.profiles,'/admin/customers'],['الموردون',counts.suppliers,'/admin/suppliers'],['سجلات البطاقات',counts.gift_cards,'/admin/inventory'],['بطاقات شحن المحفظة',counts.wallet_topup_cards,'/admin/wallet-cards']]
 return <><div className="page-heading"><div><span className="eyebrow">CONTROL CENTER</span><h1>نظرة عامة</h1><p>مؤشرات مباشرة من قاعدة بيانات نقطة.</p></div><span className="status-pill"><i/> النظام متصل</span></div><div className="stats-grid">{cards.map(([label,count,href])=><Link className="stat-card" href={String(href)} key={String(label)}><span>{label}</span><strong>{count}</strong><small>عرض التفاصيل ←</small></Link>)}</div><div className="panel-grid"><section className="panel"><span className="eyebrow">WORKSPACE</span><h2>إدارة الكتالوج</h2><p>أضف المنتجات والتصنيفات والنسخ السعرية، ثم جهّز مخزون البطاقات بعد تفعيل مسار التشفير الآمن.</p><Link className="text-link" href="/admin/products">فتح المنتجات ←</Link></section><section className="panel warning-panel"><span className="eyebrow">SECURITY STATUS</span><h2>العمليات الحساسة غير مفعّلة</h2><p>لا يوجد دفع إلكتروني أو تسليم أكواد أو شحن محفظة في هذه النسخة. أسرار البطاقات لا تُعرض في لوحة المتصفح.</p></section></div></>
}
