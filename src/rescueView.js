// El Ñandú, el robot de investigación varado en Marte, y su cohete roto. En metros.
import * as THREE from 'three';
import { Kit } from './hulls.js';
import { smooth } from './util.js';

export const TRIP = 17; // segundos que tarda en llegar a la nave
function rover() {
  const k = new Kit(); k.box('hull', 1.7, 0.55, 2.5, 0, 1.25, 0).box('dark', 1.8, 0.14, 2.6, 0, 0.95, 0).box('solar', 2.5, 0.06, 2.1, 0, 1.58, 0.35).box('accent', 1.72, 0.16, 0.3, 0, 1.4, -1.12);
  for (const s of [-1, 1]) { k.bar('metal', [s * 1.05, 0.95, -0.9], [s * 1.05, 0.75, 1.15], 0.06); for (const z of [-1.1, 0.05, 1.15]) k.add('dark', new THREE.CylinderGeometry(0.42, 0.42, 0.34, 20), [s * 1.25, 0.42, z], [0, 0, Math.PI / 2]).add('metal', new THREE.CylinderGeometry(0.2, 0.2, 0.37, 12), [s * 1.25, 0.42, z], [0, 0, Math.PI / 2]); }
  // el cuello largo y la cabeza con dos cámaras le dan el nombre
  k.bar('metal', [0, 1.5, -0.85], [0, 2.7, -1.15], 0.09, 12).bar('metal', [0, 2.7, -1.15], [0, 3.15, -1.2], 0.07, 12).box('hull', 0.72, 0.34, 0.42, 0, 3.28, -1.28); for (const s of [-1, 1]) k.add('dark', new THREE.CylinderGeometry(0.13, 0.13, 0.16, 16), [s * 0.19, 3.28, -1.52], [Math.PI / 2, 0, 0]).add('lamp', new THREE.CylinderGeometry(0.07, 0.07, 0.17, 12), [s * 0.19, 3.28, -1.53], [Math.PI / 2, 0, 0]);
  k.bar('metal', [0.6, 1.5, 0.95], [0.6, 2.8, 1.1], 0.03).add('hot', new THREE.SphereGeometry(0.09, 10, 8), [0.6, 2.84, 1.1]); return k;
}
function rocket() {
  const k = new Kit(); k.tube('hull', 0.75, 0.75, -2.6, 1.6, 0, 0.8, 24).add('accent', new THREE.ConeGeometry(0.75, 1.5, 24), [0, 0.8, -3.35], [-Math.PI / 2, 0, 0]).tube('accent', 0.77, 0.77, -0.3, 0.1, 0, 0.8, 24).tube('dark', 0.3, 0.62, 1.6, 2.5, 0, 0.8, 20, true);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.box('metal', 0.08, 1.1, 0.9, Math.cos(a) * 1, 0.8 + Math.sin(a) * 1, 1.1, [0, 0, a - Math.PI / 2]); }
  k.box('dark', 0.9, 0.1, 1.1, 1.9, 0.1, 2.6, [0.1, 0.6, 0.15]).box('hull', 0.7, 0.08, 0.6, -1.6, 0.1, 3.2, [0, 1.1, -0.2]).tube('dark', 0.55, 0.6, 3.4, 3.9, 1.2, 0.5, 18, true); return k; // pedazos sueltos
}
export class RescueView {
  constructor(scene) {
    const std = (p) => new THREE.MeshStandardMaterial(p), M = { hull: std({ color: 0xd9d7d0, roughness: 0.6 }), accent: std({ color: 0xe0801f, roughness: 0.6 }), dark: std({ color: 0x2a2c31, roughness: 0.8 }), metal: std({ color: 0x8b8f96, roughness: 0.5, metalness: 0.3 }), solar: std({ color: 0x1d2c55, roughness: 0.35, metalness: 0.2 }), lamp: new THREE.MeshBasicMaterial({ color: 0x9fe6ff }), hot: new THREE.MeshBasicMaterial({ color: 0xff8a3c }) };
    this.group = new THREE.Group(); this.group.visible = false; this.group.scale.setScalar(0.001); scene.add(this.group); this.bot = rover().build(M); this.wreck = rocket().build(M); this.wreck.rotation.y = 0.9; this.group.add(this.bot, this.wreck); this.hot = M.hot; this.group.traverse((o) => { o.frustumCulled = false; }); this.key = '';
  }
  /** b: Marte · spot: {dir, f} lugar y rumbo de la nave · t: segundos desde que lo llamaste (0: espera) · aboard: ya subió */
  /** Busca adelante de la nave un lugar parejo que se vea desde el puesto de pilotaje */
  pick(tall) {
    let best = Infinity; for (let z = 30; z <= 74; z += 4) for (let s = -0.16; s < 0.27; s += 0.07) {
      const x = s * z, y = tall(x, -z), eye = 5; let bad = Math.abs(z - 46) * 0.04 + Math.abs(s - 0.12) * 4; for (const [i, j] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) bad += Math.abs(tall(x + i, j - z) - y) * 0.8;
      for (let k = 0.15; k < 0.95; k += 0.1) bad += 6 * Math.max(0, tall(x * k, -z * k) - (eye + (y + 1.2 - eye) * k)); if (bad < best) { best = bad; this.far = z; this.side = x; }
    }
  }
  update(b, spot, t, aboard, on, time) {
    this.group.visible = on && !!spot && !!b?.relief; if (!this.group.visible) return;
    const key = spot.dir.join(), fresh = key !== this.key; if (fresh) { this.key = key; this.up = new THREE.Vector3(...spot.dir).normalize(); const f = new THREE.Vector3(...spot.f); f.addScaledVector(this.up, -f.dot(this.up)).normalize(); this.f = f; this.s = f.clone().cross(this.up); this.R = b.radius + b.relief.ground(...this.up); this.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.s, this.up, f.clone().negate())); }
    this.group.position.copy(this.up).multiplyScalar(this.R).applyQuaternion(b.quat).add(b.view); this.group.quaternion.copy(b.quat).multiply(this.q);
    const tall = (x, z) => { const d = _d.copy(this.up).addScaledVector(this.s, x / 1000 / b.radius).addScaledVector(this.f, -z / 1000 / b.radius).normalize(); return (b.relief.ground(d.x, d.y, d.z) - (this.R - b.radius)) * 1000; };
    if (fresh) this.pick(tall); const FAR = this.far, SIDE = this.side, wx = SIDE + 7, wz = -FAR - 3; if (fresh) this.wreck.position.set(wx, tall(wx, wz) - 0.1, wz); this.bot.visible = !aboard; this.hot.color.setScalar(time % 1.2 < 0.6 ? 1 : 0.12); this.hot.color.g *= 0.5; this.hot.color.b *= 0.2; if (aboard) return;
    const k = t > 0 ? smooth(0, 1, Math.min(1, t / TRIP)) : 0, x = SIDE * (1 - k), z = -FAR * (1 - k) - 6 * k, y = tall(x, z); this.bot.position.set(x, y, z); this.bot.rotation.set(0, t > 0 ? Math.PI + Math.atan2(SIDE, FAR) * smooth(0, 1.4, t) : Math.PI, 0);
  }
}
const _d = new THREE.Vector3();
