'use client'

import { useState } from 'react'

export default function UnavailableAction({ label, message, className = 'primary-btn' }: {
  label: string
  message: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return <div className="nuqta-unavailable-action">
    <button type="button" className={className} aria-disabled="true" aria-expanded={open} onClick={() => setOpen(true)}>
      {label}
    </button>
    {open ? <div className="nuqta-unavailable-note" role="status">
      <span aria-hidden="true">ⓘ</span><span>{message}</span>
      <button type="button" aria-label="إغلاق التنبيه" onClick={() => setOpen(false)}>×</button>
    </div> : null}
  </div>
}
