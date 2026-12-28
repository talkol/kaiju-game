// Turns the browser's cache off for the playground. GitHub Pages tells browsers to keep every file for ten minutes, which
// hides a new version, and that cannot be changed there. This worker asks the server about every file, every time. A file
// that has not changed is not downloaded again: the server only answers that it is the same. Nothing is stored here.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => fetch(e.request)));      // without a connection: what the browser still has
});
