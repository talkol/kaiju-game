// A dialog over everything, one at a time. `rows`: [name, value, class]. `parts`: elements of its own. Answers true for the first button, false for the second one or Esc, and null if something else took its place.
import { part } from './choice.js';
let open = null;
export function dismiss() { open?.(); }
// A page over the whole window, which waits in the document as a <dialog>. Esc closes it, and so does the function that this returns. `gone`: called when it is closed, in whatever way.
export function cover(d, gone) { dismiss(); const shut = () => { if (open !== shut) return; open = null; d.close(); gone?.(); }; open = shut; d.oncancel = e => { e.preventDefault(); shut(); }; d.showModal(); return shut; }
export const talking = () => !!open;      // a simulation rests meanwhile
export function ask({ id, title, rows = [], text = [], parts = [], yes = 'OK', no }) {
  dismiss(); return new Promise(done => {
    const d = document.createElement('dialog'), box = document.createElement('div'), list = document.createElement('dl'), row = document.createElement('div'), head = part('h2', title), button = (name, text, value) => { const b = part('button', text); b.type = 'button'; b.id = `${id}-${name}`; b.onclick = () => end(value); return b; };
    d.id = id; head.id = id + '-title'; d.setAttribute('aria-labelledby', head.id); row.className = 'dg-buttons'; list.append(...rows.map(([k, v, c]) => { const r = document.createElement('div'); r.append(part('dt', k), part('dd', v)); if (c) r.className = c; return r; }));
    const end = value => { if (open !== shut) return; open = null; d.close(); d.remove(); done(value); }, shut = open = () => end(null); d.oncancel = e => { e.preventDefault(); end(!no); };      // Esc on a dialog with one button is that button
    const first = button('ok', yes, true); row.append(...no ? [button('no', no, false)] : [], first); box.append(head, ...text.map(t => part('p', t)), ...rows.length ? [list] : [], ...parts, row); d.append(box); document.body.append(d); d.showModal(); first.focus({ preventScroll: true });
  });
}
