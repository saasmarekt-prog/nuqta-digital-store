export function getSiteUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  const base = configured || window.location.origin
  return base.replace(/\/+$/, '')
}
