// The frame of the playground: one section at a time. To add a section, add its file here.
// A section is a module with `id`, `title` and `open(element)`, which returns a function that closes it again.
import * as fighters from './sections/fighters.js';
import * as marionette from './sections/marionette.js';
import * as marionette2 from './sections/marionette2.js';
import * as walking from './sections/walking.js';

const SECTIONS = [fighters, marionette, marionette2, walking], nav = document.getElementById('sections'), main = document.getElementById('section');
let close = null;

async function show() {
  const id = location.hash.slice(1).split('?')[0], s = SECTIONS.find(s => s.id === id) || SECTIONS[0];
  if (main.dataset.section === s.id) return; close?.(); close = null; main.dataset.section = s.id; main.replaceChildren(); document.title = `${s.title} · Jaeger vs Kaiju playground`;
  nav.replaceChildren(...SECTIONS.map(x => { const a = document.createElement('a'); a.href = '#' + x.id; a.textContent = x.title; if (x === s) a.setAttribute('aria-current', 'page'); return a; }));
  close = await s.open(main);
}
addEventListener('hashchange', show); show();
if (location.hostname !== 'localhost') navigator.serviceWorker?.register('fresh.js').catch(() => {});      // no caching; tools/serve.mjs already does without
