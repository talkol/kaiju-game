// The worker between the page and the server. With a connection everybody has the newest version at once: GitHub Pages tells browsers to keep every file for ten minutes, and that cannot be changed there, so this asks the server about every file, every time. One that has not changed is not downloaded again: the server only answers that it is the same.
// Without a connection, or if nothing comes within PATIENCE, it gives what is kept on the device (kept.js). Then everything is from the last version that is there completely, never a mix of two. What passes through here is kept as well. The rest is brought by offline.js.
importScripts('kept.js');
const HOME = registration.scope, K = kept(HOME), PATIENCE = 4000, pages = new Map(), whole = () => K.read('whole').catch(() => null);
const within = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('nothing comes')), PATIENCE))]);
// The list, or null if there is none or a broken one: that only means that nothing new is kept, and never that an old version shows. It fails only if nobody answers, and that is what tells whether there is a connection: this file never comes from the browser's own cache, as the page itself does now and then although it was asked not to.
const listed = async () => { const r = await within(fetch(HOME + 'offline.json', { cache: 'no-store' })); return r.ok ? r.json().then(l => l.files ?? null, () => null) : null; };

// For every open page, once, with the first thing it asks for: { files: the list that counts for it, off: whether it gets everything from the device }. Not only when it is opened, because Safari can show a page that it still has without asking here.
const put = async (id, v) => { pages.set(id, Promise.resolve(v)); await K.write('off', v.off).catch(() => {}); return v; }, alone = (id, w) => put(id, { files: w.files, off: true });
const page = id => { if (!pages.has(id)) pages.set(id, (async () => { try { return put(id, { files: await listed(), off: false }); } catch { const w = await whole(); return w ? alone(id, w) : put(id, { files: null, off: false }); } })()); return pages.get(id); };
async function opens(request, id) {
  const asked = fetch(request, { cache: 'no-cache' }); asked.catch(() => {}); let v = await page(id);
  if (!v.off) { const w = await whole(); try { const r = await (w ? within(asked) : asked); if (!w || r.status < 400) return r; } catch (e) { if (!w) throw e; } v = await alone(id, w); }
  return await K.get('index.html', v.files['index.html'][0]) ?? asked;
}
// Answers { r, keeps }. What offline.js asks for it keeps itself. Its requests are `same-origin`, all others are not, and with `reload` it wants nothing that is here.
async function gives(f, request, id) {
  const v = await page(id), print = v.files?.[f]?.[0], again = request.cache === 'reload', own = print && !again ? await K.get(f, print).catch(() => null) : null; if (own && v.off) return { r: own };
  try { const asked = fetch(request, again ? {} : { cache: 'no-cache' }), r = await (own ? within(asked) : asked); if (!r.ok && own) return { r: own }; return { r, keeps: r.ok && print && !own && request.mode !== 'same-origin' ? K.put(f, print, r.clone()).catch(() => {}) : null }; }
  catch (e) { if (!own || e.name === 'AbortError') throw e; await put(id, { ...v, off: true }); return { r: own }; }
}

addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(HOME)) return;
  const f = decodeURIComponent(u.pathname.slice(new URL(HOME).pathname.length)) || 'index.html'; if (f === 'offline.json') return;
  if (e.request.mode === 'navigate' && f === 'index.html') return e.respondWith(opens(e.request, e.resultingClientId));
  const job = gives(f, e.request, e.clientId); e.respondWith(job.then(j => j.r)); e.waitUntil(job.then(j => j.keeps, () => {}));
});
