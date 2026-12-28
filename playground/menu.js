// The menu: the mode, the character for each seat of that mode, and the button that starts it. No 3D here, so it shows at once.
import { choice, part } from './choice.js';
import { chosen, choose } from './chosen.js';

const PAGE = `
<section class="mn-mode"><h2 id="mn-mode">Mode</h2><div id="modes" role="radiogroup" aria-labelledby="mn-mode"></div></section>
<div class="mn-seats" id="seats"></div>
<button type="button" id="start">Start simulation</button>`;

export function menu(el, modes, all, { changed, start }) {
  el.innerHTML = PAGE; const seats = el.querySelector('#seats'); let mode = null;
  const face = p => { if (!p.ready) return part('small', 'Not modelled yet'); const i = new Image(); i.src = new URL(`fighters/${p.look ?? p.id}/portrait.jpg`, import.meta.url); i.alt = ''; i.draggable = false; return i; };
  function seat({ id, name, kind }) {      // `kind`: only Jaegers or only Kaiju can sit here
    const people = all.filter(p => !kind || p.kind === kind), ready = people.filter(p => p.ready), box = document.createElement('section'), row = document.createElement('div'), title = part('h2', name); title.id = 'mn-' + id; row.className = 'mn-people'; row.dataset.seat = id; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-labelledby', title.id); box.append(title, row);
    if (!ready.some(p => p.id === chosen()[id])) choose({ [id]: ready[0].id });
    const mark = choice(row, people.map(p => ({ id: p.id, off: !p.ready, parts: [face(p), part('strong', p.name)] })), v => { choose({ [id]: v }); mark(v); }); mark(chosen()[id]); return box;
  }
  const mark = choice(el.querySelector('#modes'), modes.map(m => ({ id: m.id, parts: [part('strong', m.name), part('small', m.about)] })), v => pick(v));
  function pick(id) { const m = modes.find(m => m.id === id) || modes[0]; if (m === mode) return; if (m.seats !== mode?.seats) { seats.replaceChildren(...m.seats.map(seat)); seats.dataset.many = m.seats.length; } mode = m; mark(m.id); choose({ mode: m.id }); changed?.(m); }
  el.querySelector('#start').onclick = () => start(mode); pick(chosen().mode);
  return { pick, get mode() { return mode; }, focus: () => el.querySelector('#start').focus({ preventScroll: true }) };
}
