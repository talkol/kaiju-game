// A picture of closely packed stones that repeats. The beach uses it for pebbles of several sizes (strand.js), the cliffs for broken rock (cliffs.js).
import * as THREE from 'three';
import { random } from './town.js';

const { sqrt, min: least, max: most, floor, hypot, PI } = Math;
// Red and green: how much the surface slopes along x and z. Blue: how high it lies, 0 in the gaps. Alpha: a number for each stone, for its colour, and whether it is there at all.
let pebbles; export const makePebbles = () => {
  if (pebbles) return pebbles; const N = 512, cells = 26, r = random(19), k = cells * cells, px = Float32Array.from({ length: k }, () => .5 + (r() - .5) * .86), py = Float32Array.from({ length: k }, () => .5 + (r() - .5) * .86), big = Float32Array.from({ length: k }, () => .72 + r() * .56), tone = Float32Array.from({ length: k }, r), turn = Float32Array.from({ length: k }, () => r() * PI), high = new Float32Array(N * N), who = new Uint16Array(N * N), a = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * cells, v = y / N * cells, i = floor(u), j = floor(v); let one = 9, two = 9, best = 0; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const c = ((j + dj + cells) % cells) * cells + (i + di + cells) % cells, X = i + di + px[c] - u, Y = j + dj + py[c] - v, s = Math.sin(turn[c]), o = Math.cos(turn[c]), d = hypot((X * o + Y * s) * .82, (Y * o - X * s) * 1.18) / big[c]; if (d < one) { two = one; one = d; best = c; } else if (d < two) two = d; }
    const edge = least(1, (two - one) / .42), round = most(0, 1 - (one / .66) ** 2); high[y * N + x] = sqrt(least(1 - (1 - edge) ** 2, round * 1.15)) * (.60 + .40 * tone[best] ** .5); who[y * N + x] = best;
  }
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (i, j) => high[((y + j + N) % N) * N + (x + i + N) % N], put = v => a[k++] = most(0, least(255, 128 + v * 127)); put((at(1, 0) - at(-1, 0)) * 3.2); put((at(0, 1) - at(0, -1)) * 3.2); a[k++] = 255 * high[y * N + x]; a[k++] = 255 * tone[who[y * N + x]]; }
  pebbles = new THREE.DataTexture(a, N, N); pebbles.wrapS = pebbles.wrapT = THREE.RepeatWrapping; pebbles.magFilter = THREE.LinearFilter; pebbles.minFilter = THREE.LinearMipmapLinearFilter; pebbles.generateMipmaps = true; pebbles.anisotropy = 8; pebbles.needsUpdate = true; return pebbles;
};
