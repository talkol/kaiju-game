// The frame of the playground: the menu, and one simulation at a time over it. The modes are in modes.js.
import { MODES } from './modes.js';
import { menu } from './menu.js';
import { choose, chosen, running as mark, fell, holding } from './chosen.js';
import { ARENAS } from './arenas.js';
import './sound.js';      // from the start, because browsers only allow sound after a tap or a click, and the Start button is one
import './settings.js';
import { meter } from './meter.js';
import { dismiss } from './dialog.js';
import { verdict, fallen } from './verdict.js';
import { first, due } from './first.js';
import { save, settle } from './offline.js';

const el = document.getElementById('menu'), main = document.getElementById('section'), leave = document.getElementById('leave'), name = document.title;
const hash = () => MODES.find(m => m.id === location.hash.slice(1).split('?')[0].replace('marionette2', 'marionette'))?.id;      // Marionette2 was a mode of its own once
const cover = () => document.getElementById('title');      // the title screen, while it is there
let running = null, close = null, turns = Promise.resolve();      // `turns`: opening and closing happen strictly one after the other, however fast the buttons are pressed
const next = f => { turns = turns.then(f).catch(e => { console.error(e); }); };

// What is played, for Tal's own counter (playlog.js, in index.html). A browser may block it, so nothing here may need it.
const count = ({ name, seats, arena }) => { const p = window.playlog, c = chosen(); if (!p) return; p.mode(name); if (arena) p.pick('arena', ARENAS.find(a => a.id === c.arena)?.name); for (const s of seats) p.pick('fighter', people.find(f => f.id === c[s.id])?.name); };

function enter(mode) {
  if (running) return; const mine = running = { mode }; cover()?.remove(); document.body.classList.add('running'); el.inert = true; dismiss(); document.title = `${mode.name} · ${name}`; mark(true); count(mode); if (mode.seats.length > 1 || mode.lowers) meter.begin();
  next(async () => {
    if (running !== mine) return; main.dataset.section = mode.id; main.focus({ preventScroll: true });
    if (due()) { main.innerHTML = '<p id="wait" role="status">Testing the graphics chip</p>'; await first(); if (running !== mine) return; }      // the player was faster than the benchmark in the menu, or came by a link straight into the simulation
    await settle('start'); if (running !== mine) return;
    try { close = await (await mode.load()).open(main); } catch (e) { console.error(e); main.innerHTML = '<p id="wait" class="bad" role="status"></p>'; main.firstChild.textContent = `${mode.name} did not open. ${e.message}`; }
  });
}
function exit() {
  if (!running) return; const { mode } = running; running = null; mark(false); window.playlog?.mode(); const run = meter.end(); dismiss(); document.body.classList.remove('running'); delete main.dataset.section; el.inert = false; document.title = name; list.focus();
  next(() => { const f = close; close = null; try { f?.(); } finally { main.replaceChildren(); } }); if (run) settle('judge').then(() => running || holding() || verdict(run, { onlyDown: mode.seats.length < 2 }));      // two fighters are the measure for what this device can do. Without a connection the tier stays
  keep();
}

// The browser's own back button, and the swipe from the edge on a phone, also lead from the simulation to the menu. After a reload the menu shows.
if (history.state?.running) history.replaceState(null, '');
const start = mode => { if (running) return; history.pushState({ running: true }, ''); enter(mode); };
leave.onclick = () => history.state?.running ? history.back() : exit();
addEventListener('popstate', () => history.state?.running ? enter(list.mode) : exit()); addEventListener('hashchange', () => hash() && list.pick(hash()));

await settle('open'); if (hash()) choose({ mode: hash() });
const people = await (await fetch(new URL('fighters/index.json', import.meta.url))).json();
const tested = new Promise(r => setTimeout(r, due() && !cover() ? 400 : 0)).then(first);      // the first visit: under the title screen, or once the menu is drawn, and before anything else is loaded
const list = menu(el, MODES, people, { start, changed: m => { if (hash() !== m.id) history.replaceState(null, '', '#' + m.id); setTimeout(() => tested.then(() => m.load()).catch(() => {}), 300); } });      // its code comes in while the player still looks at the menu
// For title.js, which loads this file: when the title may go, and what to do once the player sees the menu.
export const ready = tested.then(() => list.mode.load()).catch(() => {}), welcome = () => { el.inert = !!running; if (fell) fallen(fell); };
if (new URLSearchParams(location.search).has('start')) enter(list.mode);      // ?start skips the title and the menu
document.addEventListener('visibilitychange', () => running ? mark(!document.hidden) : first()); addEventListener('pagehide', () => running && mark(false));      // a page closed in the background, or by the player, did nothing wrong
// The whole game comes onto the device, and the line under the Start button says how far that is.
const keep = () => save(document.getElementById('mn-kept'), () => (!running ? 'menu' : close ? 'playing' : 'loading')); ready.then(keep); addEventListener('online', () => settle('judge').then(keep));
