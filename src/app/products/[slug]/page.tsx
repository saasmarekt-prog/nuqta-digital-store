import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { localized } from '@/lib/admin'
import CartAddButton from '../CartAddButton'
import CustomerNavigation from '@/components/CustomerNavigation'

export const dynamic = 'force-dynamic'

type CatalogItem = {
  product_id: string
  product_slug: string
  product_name: Record<string, unknown>
  product_description: Record<string, unknown> | null
  product_type: string
  category_name: Record<string, unknown> | null
  variant_id: string
  variant_name: Record<string, unknown>
  denomination: number | null
  denomination_currency: string | null
  sale_price: number
  sale_currency: string
  available_quantity: number
}

export default async function ProductDetails({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound()

  const supabase = await createClient()
  const [{ data, error }, { data: { user } }] = await Promise.all([supabase.rpc('get_public_store_catalog', {
    p_market_code: 'SA',
    p_currency: 'SAR',
  }), supabase.auth.getUser()])
  if (error) throw new Error('تعذر تحميل كتالوج المنتجات')
  const items = ((data ?? []) as CatalogItem[]).filter(item => item.product_slug === slug)
  if (!items.length) notFound()

  const product = items[0]
  return (
    <main className="store-page" dir="rtl">
      <CustomerNavigation active="store" authenticated={!!user} />
      <section className="store-section product-detail">
        <Link href="/" className="muted">← العودة إلى الكتالوج</Link>
        <div className="product-detail-card">
          <span className="eyebrow">{localized(product.category_name, 'متجر نقطة')}</span>
          <h1>{localized(product.product_name)}</h1>
          <p>{localized(product.product_description, 'منتج رقمي متاح للشراء من متجر نقطة.')}</p>
          <div className="product-detail-options">
            {items.map(item => (
              <article className="product-detail-option" key={item.variant_id}>
                <div>
                  <b>{localized(item.variant_name, 'الفئة')}</b>
                  <small>{item.denomination ? `${Number(item.denomination).toLocaleString('ar-SA')} ${item.denomination_currency ?? ''}` : 'فئة رقمية'}</small>
                </div>
                <div className="product-detail-price">
                  <strong>{Number(item.sale_price).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {item.sale_currency}</strong>
                  <small>المتاح حالياً: {Number(item.available_quantity).toLocaleString('ar-SA')}</small>
                  <CartAddButton variantId={item.variant_id} />
                </div>
              </article>
            ))}
          </div>
          <p className="muted">الشراء الإلكتروني سيُتاح بعد اكتمال ربط الدفع والتحقق النهائي من المخزون.</p>
        </div>
      </section>
      <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
    </main>
  )
}
