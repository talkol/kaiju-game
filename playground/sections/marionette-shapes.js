// The simple shapes with which his parts feel each other, drawn over him: all of them to judge how well they fit, or in red only those that touch.
import * as THREE from 'three';
import { normalView, positionViewDirection, uniform } from 'three/tsl';

export class Shapes {
  constructor(puppet) {
    this.puppet = puppet; this.group = new THREE.Group(); this.group.visible = false; const up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3();
    this.items = puppet.solids.map(s => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), tint = uniform(new THREE.Color()), rim = normalView.dot(positionViewDirection).abs().oneMinus(); m.colorNode = tint; m.opacityNode = rim.pow(2.5).mul(.75).add(.13);      // clear at the edge, thin in the middle
      way.set(...s.b).sub(new THREE.Vector3(...s.a)); const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(s.r, way.length(), 10, 28), m), own = { pos: new THREE.Vector3(...s.a).add(new THREE.Vector3(...s.b)).multiplyScalar(.5), quat: new THREE.Quaternion().setFromUnitVectors(up, way.lengthSq() > 1e-9 ? way.normalize() : up) }; mesh.renderOrder = 10; mesh.frustumCulled = false; this.group.add(mesh); return { mesh, tint, own, j: s.j };
    });
  }
  // `all` shows every shape, `red` is a set of the ones that touch, by number.
  update({ all, red }) {
    this.group.visible = all || red.size > 0; if (!this.group.visible) return; const q = new THREE.Quaternion();
    this.items.forEach(({ mesh, tint, own, j }, i) => { mesh.visible = all || red.has(i); if (!mesh.visible) return; tint.value.set(red.has(i) ? '#ff3a1c' : '#5fd0e6'); const A = this.puppet.at[j]; q.set(...A.quat); mesh.position.copy(own.pos).applyQuaternion(q).add(new THREE.Vector3(...A.pos)); mesh.quaternion.copy(q).multiply(own.quat); });
  }
}
