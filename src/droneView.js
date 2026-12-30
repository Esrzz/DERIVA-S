// Aspecto de las sondas: salen de abajo de la nave, se alejan hacia el mundo y vuelven a acoplarse. En metros.
import * as THREE from 'three';
import { Kit } from './hulls.js';

const SIZE = { chingolo: 1, benteveo: 1.7, carancho: 2.8 }, NEAR = 0.3; // horas de viaje durante las que se ve
function make() {
  const k = new Kit();
  k.add('hull', new THREE.CylinderGeometry(0.75, 0.95, 1.1, 8), [0, 0, 0]).add('dark', new THREE.CylinderGeometry(1.25, 1.05, 0.22, 24), [0, -0.68, 0]).add('accent', new THREE.CylinderGeometry(0.78, 0.78, 0.14, 8), [0, 0.6, 0]);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78, x = Math.cos(a), z = Math.sin(a); k.add('gold', new THREE.SphereGeometry(0.34, 18, 12), [x * 0.95, 0, z * 0.95]).bar('metal', [x * 0.8, -0.4, z * 0.8], [x * 1.7, -1.35, z * 1.7], 0.05, 8).add('dark', new THREE.CylinderGeometry(0.2, 0.24, 0.07, 14), [x * 1.7, -1.38, z * 1.7]); }
  for (const s of [-1, 1]) k.box('panel', 2.1, 0.04, 0.95, s * 2.0, 0.35, 0).bar('metal', [s * 0.7, 0.35, 0], [s * 1.0, 0.35, 0], 0.05, 8);
  k.bar('metal', [0, 0.6, 0], [0.35, 1.35, 0], 0.03, 8).add('hull', new THREE.SphereGeometry(0.3, 18, 8, 0, 6.2832, 0, 1.1), [0.38, 1.25, 0], [Math.PI, 0, 0.4]).bar('metal', [0, -0.7, 0], [0, -1.5, 0], 0.09, 10);
  const std = (p) => new THREE.MeshStandardMaterial(p);
  return k.build({ hull: std({ color: 0xe9e6de, roughness: 0.5 }), dark: std({ color: 0x2a2c31, roughness: 0.8 }), accent: std({ color: 0xe0801f, roughness: 0.6 }), gold: std({ color: 0xc99a3a, roughness: 0.35, metalness: 0.5 }), metal: std({ color: 0x8b8f96, roughness: 0.5, metalness: 0.3 }), panel: std({ color: 0x24406e, roughness: 0.3, metalness: 0.3 }) });
}
export class DroneView {
  constructor(scene) { this.scene = scene; this.model = null; this.pool = []; }
  update(ship, fleet, at, on) {
    let i = 0;
    if (on && at) for (const d of fleet.list) {
      if (d.body !== at || !d.plan) continue;
      const h = d.phase === 'caida' ? d.t : d.phase === 'cita' ? d.plan.cita - d.t : Infinity; if (h > NEAR) continue;
      if (!this.model) this.model = make();
      const g = (this.pool[i] ||= this.model.clone()); if (!g.parent) this.scene.add(g); i++;
      const x = h / NEAR, L = ship.hull.length, S = SIZE[d.model]; // sale despacio y se pierde de vista
      _p.set(0, -L * 0.16 - 2 * S - x * L * 0.35 - x * x * L * 5, -x * L * 0.5 - x * x * L * 9).multiplyScalar(0.001).applyQuaternion(ship.body);
      g.position.copy(ship.mesh.position).add(_p); g.quaternion.copy(ship.body); g.scale.setScalar(0.001 * S); g.visible = true;
      g.traverse((o) => { o.frustumCulled = false; });
    }
    for (; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
const _p = new THREE.Vector3();
