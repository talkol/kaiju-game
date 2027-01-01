// The worker for the address itself, https://jaegervskaiju.com/. That page only leads on to playground/, and without a connection this does the same. Everything in playground/ has a worker of its own (playground/fresh.js).
const HOME = new URL(registration.scope), on = search => Response.redirect(new URL('playground/' + search, HOME), 302);
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.mode !== 'navigate' || ![HOME.pathname, HOME.pathname + 'index.html'].includes(u.pathname)) return;
  e.respondWith(Promise.race([fetch(e.request, { cache: 'no-cache' }).then(r => (r.status < 400 ? r : on(u.search)), () => on(u.search)), new Promise(r => setTimeout(() => r(on(u.search)), 4000))]));
});
