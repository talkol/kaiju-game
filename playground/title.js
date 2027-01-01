// The title screen, the first thing anybody sees (Tal, 1 January 2027). It stands in index.html with one picture and the name, so it is there before any code. Behind it the playground comes in.
//   Downloading   every file in manifest.json, which every mode needs. The percentage counts bytes that have really arrived. Fighters are not in it, because nobody knows yet which ones are wanted: their mode downloads them, with a bar of its own (waiting.js).
//   Preparing     the code starts, and on the first visit the benchmark runs (first.js).
//   Ready         a tap, a click or Enter leads to the menu. It is also the tap without which browsers allow no sound.
//   Failed        Retry goes on where it stopped, or, if the whole game is kept on the device (offline.js), opens the page again, which then plays from there. What has arrived completely is not downloaded or counted again.
// Whoever goes back from a simulation to the menu does not come past here. `?menu` leaves the title out, and so does `?start`, which goes straight into a simulation: then index.html has removed it. This file imports nothing before the download, so that it can begin at once.
const el = document.getElementById('title'), $ = id => document.getElementById('tt-' + id), here = p => new URL(p, import.meta.url), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AT_ONCE = 10, TRIES = 3, QUIET = 20000;      // downloads at the same time. How often one file is tried before the player is asked. After how many ms in which nothing at all arrives the connection counts as lost

// Where the player came from is for the counter alone (playlog.js, which has run by now and takes it out of the address). Without a connection, or if the browser blocks it, this does.
if (/[?&]from=/.test(location.search)) history.replaceState(history.state, '', location.pathname + location.search.replace(/([?&])from=[^&]*(&|$)/, (_, a, z) => (z ? a : '')) + location.hash);

const got = new Map(); let list = null, sum = 0;      // how many bytes of each file are there, and of all of them
const count = (file, n) => { sum += n - (got.get(file) ?? 0); got.set(file, n); };
async function download(told) {
  if (!list) { const r = await fetch(here('manifest.json')); if (r.status === 404) return; if (!r.ok) throw new Error(`manifest.json: ${r.status}`); list = (await r.json()).files; }      // without the list nobody knows how much there is: the code then comes in by itself, under "Preparing"
  const stop = new AbortController(), all = list.reduce((s, [, n]) => s + n, 0), left = list.filter(([f, n]) => got.get(f) !== n); let quiet = 0;
  const watch = () => { const t = performance.now(); clearTimeout(quiet); quiet = setTimeout(() => (performance.now() - t > QUIET + 2000 ? watch() : stop.abort(new Error('nothing arrives any more'))), QUIET); };      // far too late means that the browser had put the page to sleep: then it gets another chance
  const tell = () => { watch(); told(sum / all); };
  const one = async ([file, size]) => {
    for (let n = 1; ; n++) try {
      const r = await fetch(here(file), { signal: stop.signal }); if (r.status === 404) { console.warn(`${file} is in manifest.json, but does not exist. Run tools/manifest.mjs.`); break; } if (!r.ok) throw new Error(`${file}: ${r.status}`);
      const from = r.body?.getReader(); if (!from) { await r.arrayBuffer(); break; } let come = 0; for (let c; !(c = await from.read()).done;) { come += c.value.length; count(file, Math.min(come, size - 1)); tell(); } break;
    } catch (e) { count(file, 0); if (stop.signal.aborted || n === TRIES) throw e; await new Promise(r => setTimeout(r, 500 * n)); }
    count(file, size); tell();
  };
  const jobs = Array.from({ length: AT_ONCE }, async () => { for (let next; (next = left.shift());) await one(next); }); tell();
  try { await Promise.all(jobs); } catch (e) { stop.abort(); await Promise.allSettled(jobs); throw e; } finally { clearTimeout(quiet); }
}

const show = (state, words, button, press) => { el.dataset.state = state; el.querySelector('[role=status]').textContent = words; $('go').textContent = button ?? ''; $('go').hidden = !button; el.onclick = press ? e => { if (state === 'ready' || e.target === $('go')) press(e); } : null; };
const share = x => { const now = Math.floor(x * 100); el.dataset.sizes = 'known'; $('share').textContent = `${now}%`; $('bar').setAttribute('aria-valuenow', now); $('bar').firstChild.style.transform = `scaleX(${x.toFixed(4)})`; };
async function run() {
  show('downloading', 'Downloading'); try { await download(share); } catch (e) { console.warn(`The download stopped. ${e.message}`); return show('failed', 'The download stopped. Check your connection.', 'Retry', async () => (await globalThis.caches?.match(here('whole').href).catch(() => null) ? location.reload() : run())); }
  show('preparing', 'Preparing…'); try { await (await import('./waiting.js')).painted(); const app = await import('./app.js'); await app.ready; ready(app); } catch (e) { console.error(e); show('failed', 'The game did not open.', 'Retry', () => location.reload()); }      // code that failed once stays failed in some browsers, until the page is loaded again. The download is still there
}
function ready({ welcome }) {
  let done = false; const enter = () => { if (done || !el.isConnected) return; done = true; el.classList.add('gone'); setTimeout(() => el.remove(), calm ? 0 : 400); welcome(); };      // until it has faded it still catches every tap, so a double tap presses nothing in the menu
  show('ready', '', matchMedia('(pointer: coarse)').matches ? 'Tap to start' : 'Click to start', enter);
  addEventListener('keydown', e => { if (done || e.key !== 'Enter' || e.repeat || !el.isConnected) return; e.preventDefault(); enter(); addEventListener('keyup', () => document.getElementById('start').focus({ preventScroll: true }), { once: true }); });      // the menu gets the keys when Enter is let go, or the same Enter would start a simulation
}

if (!el) import('./app.js').then(a => a.welcome()); else {
  if (!calm) for (let i = 0; i < 16; i++) { const e = document.createElement('i'), r = Math.random, time = 10 + 9 * r(); for (const [k, v] of Object.entries({ x: `${(4 + 92 * r()).toFixed(1)}%`, y: `${(9 + 20 * r()).toFixed(1)}%`, size: `${(1.6 + 1.7 * r()).toFixed(1)}px`, glow: (.45 + .45 * r()).toFixed(2), way: `${(-9 + 18 * r()).toFixed(1)}vw`, time: `${time.toFixed(1)}s`, late: `${(-time * r()).toFixed(1)}s` })) e.style.setProperty('--' + k, v); $('embers').append(e); }
  run();
}
