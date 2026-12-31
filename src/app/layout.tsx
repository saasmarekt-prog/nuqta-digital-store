import type { Metadata } from 'next'
import './globals.css'
import './nuqta-premium.css'
export const metadata: Metadata = { title: 'نقطة | متجر المنتجات الرقمية', description: 'منصة نقطة للمنتجات والبطاقات الرقمية' }
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="ar" dir="rtl"><body>{children}</body></html> }
