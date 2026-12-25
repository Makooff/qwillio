/* Notifications du portail, et rien d'autre : ce fichier ne met AUCUNE page en
   cache, donc il ne peut pas servir une ancienne version du site. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { /* corps illisible : titre seul */ }
  event.waitUntil(self.registration.showNotification(message.title || 'Qwillio', {
    body: message.body || '',
    icon: '/icon-192.png',
    data: { url: message.url || '/dashboard' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin);
  /* Jamais hors du site, quoi que dise le message. */
  const url = target.origin === self.location.origin ? target.href : `${self.location.origin}/dashboard`;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => new URL(w.url).pathname.startsWith('/dashboard'));
    if (open) {
      await open.focus();
      try { return await open.navigate(url); } catch { /* onglet non contrôlé : on en ouvre un */ }
    }
    return self.clients.openWindow(url);
  })());
});
