// The mirror of the beach and of Liberty's harbour: one picture of everything that stands over the water, seen from below its surface. The sea (water.js), the puddles on land (wet.js) and the harbour (harbour.js) look into it.
// It is the dearest thing there, because everything is drawn once more for it. So it is drawn anew only `OFTEN` times a second, and in between each place of the water is looked up where it was in the last one: nothing slides when the camera moves.
import * as THREE from 'three';
import { reflector, uniform, vec4 } from 'three/tsl';

const OFTEN = 40, V = new THREE.Vector2();                      // at 60 pictures a second that is every second one, at 30 every one
// `.sample(q)`: the picture. `.at(P)`: where the place P on its plane is in it, as [across, down], 0 to 1. `.target`: put it where the plane is.
// It is drawn in the plain surroundings (`plain`) and with the shadows that are there already. The main picture brings its ambient occlusion along, which belongs to another camera, and with it three.js would build the shader of everything that throws a shadow anew for each picture: 6 ms on a Mac.
export function mirror(scale, { contextNode: plain }) {
  const M = reflector({ resolutionScale: scale, generateMipmaps: true, samples: scale === 1 ? 4 : 0 }), seen = uniform(new THREE.Matrix4()), R = M.reflector, draw = R.updateBefore.bind(R), was = new THREE.Matrix4(); let last = -1e9, eye = null, size = 0;
  M.at = P => { const p = seen.mul(vec4(P, 1)); return p.xy.div(p.w).mul(-.5).add(.5); };
  R.updateBefore = frame => {
    const { camera, renderer } = frame, m = camera.matrixWorld.elements, w = was.elements, t = performance.now(), wide = renderer.getDrawingBufferSize(V).x * 1e4 + V.y + camera.projectionMatrix.elements[5];
    // After a cut the old picture shows something else.
    const same = camera === eye && wide === size && Math.hypot(m[12] - w[12], m[13] - w[13], m[14] - w[14]) < 2.5 && m[8] * w[8] + m[9] * w[9] + m[10] * w[10] > .998; if (same && t - last < 1000 / OFTEN - 1) return;
    last = t; eye = camera; size = wide; was.copy(camera.matrixWorld); seen.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const around = renderer.contextNode, suns = []; frame.scene.traverse(o => { if (o.castShadow && o.shadow?.map && o.shadow.autoUpdate) suns.push(o.shadow); }); renderer.contextNode = plain; for (const s of suns) s.autoUpdate = false;
    try { return draw(frame); } finally { renderer.contextNode = around; for (const s of suns) s.autoUpdate = true; }
  };
  return M;
}
