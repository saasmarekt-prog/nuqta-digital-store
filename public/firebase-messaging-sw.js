/* Firebase Cloud Messaging service worker for Nuqta web push. */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyA54lV9_1gBxBqwl_LbN5xFEXlEEbq_8go',
  authDomain: 'sai-project-354bf.firebaseapp.com',
  projectId: 'sai-project-354bf',
  storageBucket: 'sai-project-354bf.firebasestorage.app',
  messagingSenderId: '674432597028',
  appId: '1:674432597028:web:1277a0ad5600d934d2acb1'
});

const messaging = firebase.messaging();
messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || 'إشعار جديد من نقطة';
  const options = {
    body: payload?.notification?.body || 'لديك تحديث جديد.',
    icon: '/favicon.ico',
    data: { url: payload?.data?.url || '/notifications' },
    tag: payload?.data?.tag || 'nuqta-notification'
  };
  self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification?.data?.url || '/notifications', self.location.origin).href;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(target);
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
