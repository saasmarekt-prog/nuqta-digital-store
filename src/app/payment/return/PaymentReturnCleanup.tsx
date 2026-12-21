'use client'

import { useEffect } from 'react'

export default function PaymentReturnCleanup({ paid, completed }: { paid: boolean; completed: boolean }) {
  useEffect(() => {
    if (paid) sessionStorage.removeItem('nuqta_checkout_order_key')
    if (completed) sessionStorage.removeItem('nuqta_tap_attempt_key')
  }, [paid, completed])
  return null
}
