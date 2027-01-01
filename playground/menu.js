// The menu: the mode, the character for each seat of that mode, the arena if it takes place in one, and the button that starts it. No 3D here, so it shows at once.
// Every list is one row of cards. What does not fit is scrolled sideways: on an upright phone all of them, on a wide screen one that has got long.
import { ARENAS } from './arenas.js';
import { choice, part } from './choice.js';
import { chosen, choose } from './chosen.js';

const PAGE = `
<section class="mn-mode"><h2 id="mn-mode">Mode</h2><div id="modes" class="mn-row" role="radiogroup" aria-labelledby="mn-mode"></div></section>
<div class="mn-seats" id="seats"></div>
<button type="button" id="start">Start simulation</button>
<p id="mn-kept" role="status" data-state="none"></p>`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function menu(el, modes, all, { changed, start }) {
  el.innerHTML = PAGE; const seats = el.querySelector('#seats'); let mode = null;
  const picture = url => { const i = new Image(); i.src = new URL(url, import.meta.url); i.alt = ''; i.draggable = false; return i; }, face = p => { if (!p.ready) return part('small', 'Not modelled yet'); const i = picture(`fighters/${p.look ?? p.id}/portrait.jpg`); if (p.face) i.style.setProperty('--face', `${p.face * 100}%`); return i; };
  // Brings the chosen card into the middle of its row, as far as the row can be scrolled. Only the row moves, never the page. `more`: not all of it fits, as measured without it, because it makes the cards wider.
  const show = (row, smooth) => { const at = row.scrollLeft; row.classList.remove('more'); if (row.scrollWidth > row.clientWidth + 1) { row.classList.add('more'); row.scrollLeft = at; } const b = row.querySelector('[aria-checked=true]'); if (b && row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: smooth && !calm.matches ? 'smooth' : 'instant' }); };
  // A heading and a row of cards of which one is chosen. What is chosen is kept as `id`.
  function list(id, name, items) {
    const box = document.createElement('section'), row = document.createElement('div'), title = part('h2', name); title.id = 'mn-' + id; row.className = 'mn-row mn-cards'; row.dataset.seat = id; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-labelledby', title.id); box.append(title, row);
    if (!items.some(i => !i.off && i.id === chosen()[id])) choose({ [id]: items.find(i => !i.off).id }); const mark = choice(row, items, v => { choose({ [id]: v }); mark(v); show(row, true); }); mark(chosen()[id]); return box;
  }
  const seat = ({ id, name, kind }) => list(id, name, all.filter(p => !kind || p.kind === kind).map(p => ({ id: p.id, off: !p.ready, parts: [face(p), part('strong', p.name)] })));      // `kind`: only Jaegers or only Kaiju can sit here
  const place = () => { const box = list('arena', 'Arena', ARENAS.map(a => ({ id: a.id, parts: [picture(`arenas/${a.id}.jpg`), part('strong', a.name)] }))); box.className = 'mn-arena'; return box; };
  const row = el.querySelector('#modes'), mark = choice(row, modes.map(m => ({ id: m.id, parts: [part('strong', m.name), part('small', m.about)] })), v => pick(v));
  const settle = smooth => { for (const r of el.querySelectorAll('.mn-row')) show(r, smooth); }; addEventListener('resize', () => settle(false));
  function pick(id) {
    const m = modes.find(m => m.id === id) || modes[0]; if (m === mode) return; const first = !mode;
    if (m.seats !== mode?.seats || !!m.arena !== !!mode?.arena) { seats.replaceChildren(...m.seats.map(seat), ...m.arena ? [place()] : []); seats.dataset.many = m.seats.length; seats.toggleAttribute('data-arena', !!m.arena); for (const r of seats.querySelectorAll('.mn-row')) show(r); }
    mode = m; mark(m.id); show(row, !first); choose({ mode: m.id }); changed?.(m);
  }
  el.querySelector('#start').onclick = () => start(mode); pick(chosen().mode); document.fonts?.ready.then(() => settle(false));
  return { pick, get mode() { return mode; }, focus: () => { settle(false); el.querySelector('#start').focus({ preventScroll: true }); } };
}
