// The message in the middle of the picture while a mode gets ready, and the thin bar under it that shows how far it is (Tal, 1 January 2027). The same for every mode.
//   say(text, bad)                 only words, without a bar. No words: the message goes
//   prepare(text, counted, rest)   words and the bar. `counted` and `rest`: what there is to do, in this order, and about how long each of it takes, in milliseconds. Returns
//     done(part, share)              so much of a part is done, from 0 to 1, or all of it
// Of a `counted` part, a download, somebody says all the time how much is done. Of the `rest` nobody knows, because the page stands still meanwhile or the browser does not tell. So when everything before such a part is done, the bar glides most of the way to its end by itself, and waits there.
// The bar never goes back. The next message ends it: whoever still tells something about the one before is not heard.
const GLIDE = { way: .9, slow: 2 };      // how much of such a part it glides through, and in how many times the usual time
export function waiting(main) {
  const box = main.querySelector('#wait'), words = document.createElement('span'), bar = document.createElement('span'); let now = null; words.textContent = box.textContent; bar.className = 'bar'; bar.hidden = true; box.replaceChildren(words, bar);
  for (const [k, v] of Object.entries({ role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 0, 'aria-valuemax': 100 })) bar.setAttribute(k, v);
  const put = (text, bad) => { words.textContent = text || ''; box.hidden = !text; box.classList.toggle('bad', !!bad); };
  return {
    say(text, bad) { now = null; bar.hidden = true; put(text, bad); },
    prepare(text, counted, rest = {}) {
      const fill = document.createElement('i'), parts = { ...counted, ...rest }, all = Object.values(parts).reduce((s, n) => s + n, 0), did = {}, mine = now = {}; let share = 0, shown = 0;
      const to = (x, ms) => { if (x <= shown) return; shown = x; fill.style.transition = ms ? `transform ${ms}ms cubic-bezier(.3, .6, .6, 1)` : ''; fill.style.transform = `scaleX(${x.toFixed(4)})`; };
      // With the next picture: after a long standstill the browser's clock for movements is still the old one, and the bar would jump.
      const next = () => { const k = Object.keys(parts).find(k => did[k] !== 1); if (rest[k]) requestAnimationFrame(() => { if (now === mine && did[k] !== 1) to(share + rest[k] / all * GLIDE.way, rest[k] * GLIDE.slow); }); };
      const done = (k, d = 1) => { if (now !== mine || !parts[k] || did[k] === 1) return; did[k] = Math.min(1, Math.max(did[k] ?? 0, d)); share = Object.entries(did).reduce((s, [k, d]) => s + d * parts[k], 0) / all; bar.setAttribute('aria-valuenow', Math.round(share * 100)); to(share); if (did[k] === 1) next(); };
      bar.replaceChildren(fill); bar.setAttribute('aria-valuenow', 0); bar.hidden = false; put(text); next(); return { done };
    },
  };
}
// Until the message is on the screen. After that the page may stand still. A covered window gets no frames, so it does not wait for long.
export const painted = () => new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); });
