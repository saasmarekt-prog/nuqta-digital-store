import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'نقطة NUQTA',
    short_name: 'نقطة',
    description: 'كل نقطة توصلك لأكثر',
    start_url: '/',
    display: 'standalone',
    background_color: '#111923',
    theme_color: '#111923',
    lang: 'ar',
    dir: 'rtl',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
  }
}
