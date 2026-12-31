// The shapes with which his parts feel each other, drawn over him, the same ones as in the fight (hulls.js): all of them to judge how well they fit, or in red only those that touch.
import * as THREE from 'three';
import { normalView, positionViewDirection, uniform } from 'three/tsl';

export class Shapes {
  constructor(puppet) {
    this.puppet = puppet; this.group = new THREE.Group(); this.group.visible = false;
    this.items = Object.entries(puppet.shapes).map(([j, shape]) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), tint = uniform(new THREE.Color()), rim = normalView.dot(positionViewDirection).abs().oneMinus(); m.colorNode = tint; m.opacityNode = rim.pow(2.5).mul(.75).add(.13);      // clear at the edge, thin in the middle
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(shape.points.flat(), 3)); g.setIndex(shape.sides.flatMap(s => s.at)); g.computeVertexNormals();
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), new THREE.LineBasicNodeMaterial({ transparent: true, opacity: .4, depthWrite: false, depthTest: false })), mesh = new THREE.Mesh(g, m); lines.material.colorNode = tint; for (const o of [mesh, lines]) { o.renderOrder = 10; o.frustumCulled = false; } mesh.add(lines); this.group.add(mesh); return { mesh, tint, j };
    });
  }
  // `all` shows every shape, `red` is a set of the joints whose shapes touch.
  update({ all, red }) {
    this.group.visible = all || red.size > 0; if (!this.group.visible) return;
    for (const { mesh, tint, j } of this.items) { mesh.visible = all || red.has(j); if (!mesh.visible) continue; tint.value.set(red.has(j) ? '#ff3a1c' : '#5fd0e6'); const { pos, quat } = this.puppet.at[j]; mesh.position.set(...pos); mesh.quaternion.set(...quat); }
  }
}
