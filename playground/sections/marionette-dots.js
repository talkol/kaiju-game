// What the Limbs mode of Marionette draws over the picture: a large dot for his body, one at the end of each arm and leg, much smaller ones on his elbows, knees and head, and round the part being aimed the ball on which its end moves, for as long as it is held.
import { pulled } from '../poser.js';
import { largestFirst, sizeOf } from './marionette-marks.js';

const NS = 'http://www.w3.org/2000/svg', { PI, sin, cos, hypot, atan2 } = Math, add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return a.map(v => v / l); };

const rank = k => (k === 'body' ? 'pelvis' : pulled(k) ? 'fine' : 'limb');

export class Dots {
  constructor(svg) { this.svg = svg; this.kept = {}; }
  // One element per name, made when it is first needed and hidden when it is not drawn this time.
  #put(name, tag, cls, attrs) { const e = this.kept[name] ||= this.svg.appendChild(document.createElementNS(NS, tag)); e.setAttribute('class', cls); for (const k in attrs) e.setAttribute(k, attrs[k]); e.style.display = ''; this.used.add(name); }

  // A circle in space, cut in what is in front of its middle (drawn firmly) and what is behind it (faintly).
  #ring(name, view, mid, a, b, radius, from = 0, to = 2 * PI) {
    const eye = view.camera.position.toArray(), away = p => hypot(...add(p, eye, -1)), far = away(mid), parts = { front: '', back: '' }; let was = null;
    for (let i = 0; i <= 72; i++) { const t = from + (to - from) * i / 72, p = add(add(mid, a, cos(t) * radius), b, sin(t) * radius), side = away(p) <= far ? 'front' : 'back', at = view.onScreen(p).map(v => v.toFixed(1)).join(' '); parts[side] += (side === was ? 'L' : (was ? `M${this.last}L` : 'M')) + at; was = side; this.last = at; }
    this.#put(name + '-back', 'path', 'ring back', { d: parts.back || 'M0 0' }); this.#put(name, 'path', 'ring', { d: parts.front || 'M0 0' });
  }

  draw({ view, poser, tips, picked, hover, held, coarse, ball }) {
    this.used = new Set();
    if (picked && ball) {
      const { mid, tip, radius } = ball, c = view.onScreen(mid), t = view.onScreen(tip);
      if (picked === 'body') {      // a ring round his hips, and on it where his chest looks
        const yaw = atan2(tip[0] - mid[0], tip[2] - mid[2]), to = add(mid, [sin(yaw), 0, cos(yaw)], radius), side = [cos(yaw), 0, -sin(yaw)], arrow = [add(to, side, 2.6), add(mid, [sin(yaw), 0, cos(yaw)], radius + 5), add(to, side, -2.6)].map(p => view.onScreen(p).join(' '));
        if (held) this.#ring('turn', view, mid, [1, 0, 0], [0, 0, 1], radius); this.#put('arrow', 'path', 'arrow', { d: `M${arrow.join('L')}Z` });
      } else {
        const d = unit(add(tip, mid, -1)), flat = hypot(d[0], d[2]) > .02 ? unit([d[0], 0, d[2]]) : [0, 0, 1], up = atan2(d[1], hypot(d[0], d[2]));
        if (held) { this.#ring('round', view, mid, [1, 0, 0], [0, 0, 1], radius); if (hypot(d[0], d[2]) > .25) this.#ring('over', view, mid, flat, [0, 1, 0], radius, 0, up); }      // level with his shoulder or hip, and from there up or down to where it points
        this.#put('line', 'line', 'line', { x1: c[0], y1: c[1], x2: t[0], y2: t[1] });
        const low = [tip[0], 0, tip[2]], g = view.onScreen(low); if (held && tip[1] > 3) { this.#put('drop', 'line', 'drop', { x1: t[0], y1: t[1], x2: g[0], y2: g[1] }); this.#put('spot', 'circle', 'spot', { cx: g[0], cy: g[1], r: 3 }); }      // straight down to the ground: how far ahead or behind it is
      }
    }
    for (const k of largestFirst(Object.keys(tips), rank)) { const [x, y] = tips[k].at, on = k === picked, near = k === hover, small = pulled(k); this.#put('dot-' + k, 'circle', `dot${small ? ' small' : ''}${poser.want[k].set ? ' set' : ''}${on ? ' on' : ''}${near ? ' near' : ''}${tips[k].hidden && !on ? ' behind' : ''}`, { cx: x, cy: y, r: sizeOf(rank(k), coarse, on || near) }); this.svg.append(this.kept['dot-' + k]); }
    this.svg.classList.toggle('held', !!held); for (const n in this.kept) if (!this.used.has(n)) this.kept[n].style.display = 'none';
  }
}
