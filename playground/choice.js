// A row of buttons of which one is chosen. `items`: { id, parts (what is on the button), off (cannot be chosen) }. The arrow keys go through them. Returns a function that marks one.
export function choice(box, items, picked) {
  box.replaceChildren(...items.map(i => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.id = i.id; b.append(...i.parts); b.disabled = !!i.off; b.onclick = () => { if (b.getAttribute('aria-checked') !== 'true') picked(i.id); }; return b; }));
  box.onkeydown = e => { const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!k) return; e.preventDefault(); const a = [...box.children].filter(b => !b.disabled), b = a[(a.indexOf(document.activeElement) + k + a.length) % a.length]; b.focus(); b.click(); };
  return id => { for (const b of box.children) { const is = b.dataset.id === id; b.setAttribute('aria-checked', is); b.tabIndex = is ? 0 : -1; } };
}
export const part = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
