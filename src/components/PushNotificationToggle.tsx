'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type FirebaseMessagingApi = { getToken(options: { vapidKey: string; serviceWorkerRegistration: ServiceWorkerRegistration }): Promise<string> }
type FirebaseCompatApi = { apps: unknown[]; initializeApp(config: typeof firebaseConfig): void; messaging(): FirebaseMessagingApi }

declare global {
  interface Window {
    firebase?: FirebaseCompatApi
  }
}

const firebaseConfig = {
  apiKey: 'AIzaSyA54lV9_1gBxBqwl_LbN5xFEXlEEbq_8go',
  authDomain: 'sai-project-354bf.firebaseapp.com',
  projectId: 'sai-project-354bf',
  storageBucket: 'sai-project-354bf.firebasestorage.app',
  messagingSenderId: '674432597028',
  appId: '1:674432597028:web:1277a0ad5600d934d2acb1',
}
const vapidKey = 'BLSNSiQiTloO_a8IudmPn8toCBxDxma2AruTpKviz3gPNhkNVNZsxcI4hWMB0XLYDko6tdyTaG5aADA2Hn0LaPk'

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      if (existing.dataset.loaded === 'true') return resolve()
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('تعذر تحميل Firebase')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => { script.dataset.loaded = 'true'; resolve() }
    script.onerror = () => reject(new Error('تعذر تحميل مكتبة Firebase'))
    document.head.appendChild(script)
  })
}

export default function PushNotificationToggle({ userId, onEnabled }: { userId: string; onEnabled?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const enable = async () => {
    setBusy(true)
    setMessage('')
    try {
      if (!('serviceWorker' in navigator) || !('Notification' in window)) {
        throw new Error('هذا المتصفح لا يدعم إشعارات الويب.')
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('لم يتم منح إذن الإشعارات.')
      await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js')
      await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js')
      const firebase = window.firebase
      if (!firebase) throw new Error('تعذر تهيئة Firebase.')
      if (!firebase.apps.length) firebase.initializeApp(firebaseConfig)
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js')
      const messaging = firebase.messaging()
      const token = await messaging.getToken({ vapidKey, serviceWorkerRegistration: registration })
      if (!token) throw new Error('لم يتمكن Firebase من إنشاء رمز الجهاز.')
      const supabase = createClient()
      const { error } = await supabase.from('push_devices').upsert({
        user_id: userId,
        fcm_token: token,
        platform: 'web',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'fcm_token' })
      if (error) throw new Error('تعذر حفظ الجهاز: ' + error.message)
      setMessage('تم تفعيل الإشعارات لهذا الجهاز بنجاح.')
      onEnabled?.()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ أثناء تفعيل الإشعارات.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="push-notification-toggle" dir="rtl">
      <button type="button" onClick={enable} disabled={busy}>
        {busy ? 'جارٍ التفعيل…' : 'تفعيل إشعارات الهاتف'}
      </button>
      {message ? <small role="status">{message}</small> : null}
    </div>
  )
}
