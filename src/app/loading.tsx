export default function Loading() {
  return (
    <main className="route-loading" dir="rtl" aria-live="polite" aria-busy="true">
      <div className="route-loading-brand">
        <span className="route-loading-mark">ن</span>
        <strong>نقطة</strong>
      </div>
      <span className="route-loading-spinner" aria-hidden="true" />
      <p>نجهّز الصفحة لك…</p>
    </main>
  )
}
