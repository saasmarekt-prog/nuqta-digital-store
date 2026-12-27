'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import PushNotificationToggle from '@/components/PushNotificationToggle'

export default function WelcomePushPrompt({ userId }: { userId: string }) {
  const params = useSearchParams()
  const [visible, setVisible] = useState(false)
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    if (params.get('pushPrompt') !== '1') return
    const key = 'nuqta-push-prompt-seen:' + userId
    if (window.localStorage.getItem(key) === '1') return
    if ('Notification' in window && Notification.permission === 'granted') {
      window.localStorage.setItem(key, '1')
      return
    }
    setVisible(true)
  }, [params, userId])

  const dismiss = () => {
    window.localStorage.setItem('nuqta-push-prompt-seen:' + userId, '1')
    setVisible(false)
  }

  if (!visible) return null

  return (
    <div className="nuqta-push-overlay" role="presentation">
      <section className="nuqta-push-dialog" role="dialog" aria-modal="true" aria-labelledby="nuqta-push-title" dir="rtl">
        <div className="nuqta-push-icon" aria-hidden="true">♧</div>
        <span className="eyebrow">NUQTA NOTIFICATIONS</span>
        <h2 id="nuqta-push-title">ابقَ على اطلاع مع نقطة</h2>
        <p>لا تفوّت جديدك! فعّل إشعارات نقطة لتصلك تحديثات طلباتك، والتنبيهات المهمة، والعروض التي تختار متابعتها مباشرة على جهازك.</p>
        {!finished ? <PushNotificationToggle userId={userId} onEnabled={() => { setFinished(true); dismiss() }} /> : <p role="status">تم تفعيل الإشعارات لهذا الجهاز.</p>}
        <button type="button" className="nuqta-push-later" onClick={dismiss}>ربما لاحقاً</button>
        <small>يمكنك إدارة تفضيلات الإشعارات لاحقاً من مركز الإشعارات.</small>
      </section>
    </div>
  )
}
