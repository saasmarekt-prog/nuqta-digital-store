import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'نقطة | متجر المنتجات الرقمية',
  description: 'منصة نقطة للمنتجات والبطاقات الرقمية',
  applicationName: 'نقطة NUQTA',
  icons: { icon: '/icon.svg', shortcut: '/icon.svg', apple: '/icon.svg' },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>
}
