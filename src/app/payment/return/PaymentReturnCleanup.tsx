'use client'

import { useEffect } from 'react'

export default function PaymentReturnCleanup({ settled }: { settled: boolean }) {
  useEffect(() => {
    if (settled) {
      sessionStorage.removeItem('nuqta_checkout_order_key')
      sessionStorage.removeItem('nuqta_tap_attempt_key')
      sessionStorage.removeItem('nuqta_mock_attempt_key')
    }
  }, [settled])
  return null
}
