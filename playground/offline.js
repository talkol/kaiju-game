// Brings the whole game onto the device, so that one visit is enough to play without a connection afterwards (Tal, 1 January 2027: "you load it once with Internet and then when you don't have Internet you can continue playing", also "if I enter the URL again").
// It begins when the title screen is done, so that it takes nothing away from the first download or the benchmark. Everything in offline.json comes: all code, arenas, sounds and fighters, but models only in the player's own tier. In the menu several files at a time, during a simulation one at a time, and none while a simulation is loading.
// The worker (fresh.js) answers with it when there is no connection. Only on the public site, where the worker for the address itself lies one folder up: without it the address would not open.
import './kept.js';
import { chosen, hold, holding } from './chosen.js';
import { part } from './choice.js';
import { ask } from './dialog.js';

const HOME = new URL('./', import.meta.url), K = kept(HOME.href), SITE = HOME.pathname !== '/' && location.hostname !== 'localhost', LIVE = SITE && 'serviceWorker' in navigator && 'caches' in self, AT_ONCE = 3, TRIES = 3, nap = ms => new Promise(r => setTimeout(r, ms));
const tierOf = f => f.match(/[/-](low|medium|high|ultra)\.glb$/)?.[1];
// What the line in the menu says. On an iPhone or iPad it also leads to how the game stays: Safari throws away what a site has kept after seven days without a tap on it, but not if it is on the Home Screen. Safari on a Mac knows `standalone` too, but has no Home Screen.
function line(el, { share, ready } = {}) {
  el.dataset.state = ready ? 'ready' : share === undefined ? 'none' : 'saving'; if (share !== undefined && !ready) { if (!el.querySelector('i')) el.replaceChildren('Saving for offline play ', Object.assign(document.createElement('i'), { ariaHidden: 'true' })); el.querySelector('i').textContent = `${Math.floor(share * 100)}%`; return; }
  el.replaceChildren(ready ? 'Ready to play offline' : ''); if (!ready || navigator.standalone !== false || !navigator.maxTouchPoints) return; const b = part('button', 'Keep it'); b.type = 'button'; el.append(b);
  b.onclick = async () => { await ask({ id: 'keep', title: 'Keep it on this device', yes: 'OK', text: ['Safari deletes a saved game after seven days without a visit. On the Home Screen it stays.', 'Tap Share, then Add to Home Screen. Open it there once while you are online, because it saves the game again for itself.'] }); b.focus({ preventScroll: true }); };
}
// Without a connection the tier is the one that is kept. `when`: 'open', the page opens, and the worker knows already whether anybody answered. 'start', before a simulation: the server is only asked if that decides on the tier. 'judge', before the tier may change. navigator.onLine alone is not enough, because it only says that there is some network.
const away = async ask => !navigator.onLine || (ask ? !await Promise.race([fetch(new URL('offline.json', HOME), { cache: 'no-store', method: 'HEAD' }).then(() => true, () => false), nap(4000)]) : !!await K.read('off').catch(() => false));
export async function settle(when) {
  if (!LIVE) return; const whole = await K.read('whole').catch(() => null); if (!whole) return hold(null);
  hold(await away(when === 'judge' || when === 'start' && (holding() || chosen().tier !== whole.tier)) ? whole.tier : null);
}
// The newest worker is at work. One that replaces another waits until that has answered everything.
const active = async r => { for (let w; (w = r.installing ?? r.waiting);) await new Promise(done => { const see = () => ['activated', 'redundant'].includes(w.state) && done(); w.addEventListener('statechange', see); see(); }); return r.active; };
// `state()`: 'menu', 'loading' or 'playing'.
async function bring(el, state) {
  const both = await Promise.all([navigator.serviceWorker.register('fresh.js', { updateViaCache: 'none' }), SITE && navigator.serviceWorker.register('../worker.js', { scope: '../', updateViaCache: 'none' })]); if (!SITE || !(await Promise.all(both.map(active))).every(Boolean)) return;
  const whole = await K.read('whole'), r = await fetch(new URL('offline.json', HOME), { cache: 'no-store' }).catch(() => null); if (!r?.ok) return line(el, { ready: !!whole });
  const { files } = await r.json(), { tier, jaeger, kaiju, fighter } = chosen(), there = await K.has(files), mine = Object.keys(files).filter(f => [undefined, tier].includes(tierOf(f))), size = f => files[f][1], soon = f => [fighter, jaeger, kaiju].some(w => f.startsWith(`fighters/${w}`));
  const left = mine.filter(f => !there(f)).sort((a, b) => !!tierOf(a) - !!tierOf(b) || soon(b) - soon(a) || size(a) - size(b)), all = mine.reduce((s, f) => s + size(f), 0); let have = all - left.reduce((s, f) => s + size(f), 0);      // what every simulation needs first, then the fighters that are chosen
  if (left.length) {
    if (navigator.connection?.saveData) return line(el);      // the player has told the browser to save data: then only what is played is kept
    const one = async f => { for (let n = 1; ; n++) { let r = null; try { r = await fetch(new URL(f, HOME), { mode: 'same-origin', signal: AbortSignal.timeout(30000 + size(f) / 20), ...n > 1 && { cache: 'reload' } }); if (r.ok && await K.put(f, files[f][0], r)) break; } catch { r = null; } if (n === TRIES) throw new Error(r?.ok ? `${f} is not the one in offline.json` : `${f} did not arrive`); await nap(500 * n); } have += size(f); line(el, { share: have / all }); };
    line(el, { share: have / all }); await Promise.all(Array.from({ length: AT_ONCE }, async (_, i) => { while (left.length) { if (state() === 'loading' || i && state() !== 'menu') await nap(300); else await one(left.shift()); } }));
  }
  await K.write('whole', { files, tier }); await K.tidy(files); line(el, { ready: true }); if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.();      // asks the browser not to throw it away. Firefox would show the player a question
}
let busy = null, once = false;
// Again after every simulation, which may have changed the tier, and when the connection is back.
export function save(el, state) {
  if (!('serviceWorker' in navigator && 'caches' in self) || location.hostname === 'localhost') return; if (busy) { once = true; return; }
  busy = bring(el, state).catch(e => { console.warn(`Not everything is kept for playing offline. ${e.message}`); line(el); }).finally(() => { busy = null; if (once) { once = false; save(el, state); } });
}
