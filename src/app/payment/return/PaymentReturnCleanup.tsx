'use client'

import { useEffect } from 'react'

export default function PaymentReturnCleanup({ paid }: { paid: boolean }) {
  useEffect(() => {
    if (paid) sessionStorage.removeItem('nuqta_checkout_order_key')
  }, [paid])
  return null
}
