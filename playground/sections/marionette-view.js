// The camera of the marionette: turn, move and zoom, always with the fighter in the part of the picture that no panel covers.
import * as THREE from 'three';

const RAD = Math.PI / 180, FOV = 24, vec = a => new THREE.Vector3(...a);
export const ZOOM = { least: .5, most: 3 };      // 1 is the distance from which all of him just fits
// Degrees round him from his front towards his left, and degrees up.
export const VIEWS = { three: { yaw: 35, pitch: 13 }, front: { yaw: 0, pitch: 5 }, side: { yaw: 90, pitch: 5 }, back: { yaw: 180, pitch: 8 } };      // in the order of the button

export class View {
  constructor() { this.camera = new THREE.PerspectiveCamera(FOV, 1, 2, 2600); this.yaw = VIEWS.three.yaw; this.pitch = VIEWS.three.pitch; this.zoom = 1; this.far = 250; this.target = new THREE.Vector3(0, 42, 0); this.room = { x: 0, y: 0, w: 1, h: 1 }; this.w = this.h = 1; this.trip = null; }

  // The size of the picture, and the free part of it.
  frame(w, h, room) { this.w = w; this.h = h; this.room = room; const c = this.camera; c.aspect = w / h; c.setViewOffset(w, h, w / 2 - room.x - room.w / 2, h / 2 - room.y - room.h / 2, w, h); this.place(); }

  static bounded(zoom) { return Math.min(ZOOM.most, Math.max(ZOOM.least, +zoom || 1)); }
  static back(yaw, pitch) { const a = yaw * RAD, b = pitch * RAD; return new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)); }
  axes(yaw = this.yaw, pitch = this.pitch) { const back = View.back(yaw, pitch), right = new THREE.Vector3(Math.cos(yaw * RAD), 0, -Math.sin(yaw * RAD)); return { back, right, up: back.clone().cross(right) }; }
  get distance() { return this.far / this.zoom; }
  place() { const c = this.camera; c.position.copy(this.target).addScaledVector(View.back(this.yaw, this.pitch), this.distance); c.lookAt(this.target); c.updateMatrixWorld(); }

  // Where the camera has to stand, looking from an angle, so that all these points are in the free part.
  fit(points, yaw = this.yaw, pitch = this.pitch) {
    const { back, right, up } = this.axes(yaw, pitch), t = Math.tan(FOV / 2 * RAD) / (this.h / 2), wide = Math.max(40, this.room.w / 2 - 14) * t, tall = Math.max(40, this.room.h / 2 - 10) * t;
    const p = points.map(q => { const v = vec(q); return [v.dot(right), v.dot(up), v.dot(back)]; }), mid = k => { let lo = Infinity, hi = -Infinity; for (const q of p) { lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); } return (lo + hi) / 2; };
    const c = [mid(0), mid(1), mid(2)]; let far = 0;
    for (let i = 0; i < 4; i++) {
      far = Math.max(...p.map(q => q[2] - c[2] + Math.max(Math.abs(q[0] - c[0]) / wide, Math.abs(q[1] - c[1]) / tall)));
      for (const k of [0, 1]) { let lo = Infinity, hi = -Infinity; for (const q of p) { const s = (q[k] - c[k]) / (far - q[2] + c[2]); lo = Math.min(lo, s); hi = Math.max(hi, s); } c[k] += (lo + hi) / 2 * far; }
    }
    return { far, target: new THREE.Vector3().addScaledVector(right, c[0]).addScaledVector(up, c[1]).addScaledVector(back, c[2]) };
  }

  // Goes there in a quarter of a second, or at once.
  go(to, slowly = true) {
    let yaw = to.yaw ?? this.yaw; yaw = this.yaw + (((yaw - this.yaw + 180) % 360 + 360) % 360 - 180); const end = { yaw, pitch: to.pitch ?? this.pitch, zoom: to.zoom ?? this.zoom, far: to.far ?? this.far, target: (to.target ?? this.target).clone() };
    if (!slowly || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(this, end); this.trip = null; this.place(); return; }
    this.trip = { from: { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom, far: this.far, target: this.target.clone() }, end, start: null };
  }
  // Returns whether the camera is still on its way.
  update(now) {
    const T = this.trip; if (!T) return false; T.start ??= now; const t = Math.min(1, (now - T.start) / 260), k = t * t * (3 - 2 * t); for (const n of ['yaw', 'pitch', 'zoom', 'far']) this[n] = T.from[n] + (T.end[n] - T.from[n]) * k;
    this.target.lerpVectors(T.from.target, T.end.target, k); if (t === 1) this.trip = null; this.place(); return true;
  }

  // By how far the finger or the mouse moved, in points of the page.
  turn(dx, dy) { this.trip = null; this.yaw -= dx * .4; this.pitch = Math.min(89.5, Math.max(1.5, this.pitch + dy * .4)); this.place(); }
  move(dx, dy, box) { this.trip = null; const { right, up } = this.axes(), s = this.metres(this.distance); this.target.addScaledVector(right, -dx * s).addScaledVector(up, dy * s); box.clampPoint(this.target, this.target); this.place(); }
  // Zooms towards a point of the picture.
  zoomBy(f, x, y, box) { const was = this.metres(this.distance); this.trip = null; this.zoom = View.bounded(this.zoom * f); const s = was - this.metres(this.distance), { right, up } = this.axes(); this.target.addScaledVector(right, (x - this.room.x - this.room.w / 2) * s).addScaledVector(up, -(y - this.room.y - this.room.h / 2) * s); box.clampPoint(this.target, this.target); this.place(); }

  // How many metres one point of the page is, that far from the camera.
  metres(distance) { return 2 * Math.tan(FOV / 2 * RAD) * distance / this.h; }
  depthOf(p) { return vec(p).sub(this.camera.position).dot(this.axes().back) * -1; }
  onScreen(p) { const v = vec(p).project(this.camera); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }
  ray(x, y, caster) { caster.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.camera); return caster.ray; }
}
