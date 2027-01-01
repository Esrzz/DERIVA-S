// El Ñandú, el robot de investigación varado en Marte, y su cohete roto. En metros.
import * as THREE from 'three';
import { Kit } from './hulls.js';
import { Rig, skinMaterial } from './droneView.js';
import { clamp, smooth } from './util.js';

export const TRIP = 17; // segundos que tarda en llegar a la nave
const WHEEL = 0.42, SPIN = 4, HEAD = 3; // articulaciones del material de las sondas: 4 gira con uSpin, 3 con uA[3]
function rover() {
  const k = new Rig(), HALF = Math.PI / 2, ball = (r) => new THREE.SphereGeometry(r, 14, 10), cyl = (r0, r1, h, n = 20, open = false) => new THREE.CylinderGeometry(r0, r1, h, n, 1, open);
  // caja de electrónica, panza envuelta en manta dorada y cubierta con bulones
  k.box('hull', 1.7, 0.5, 2.5, 0, 1.27, 0).box('gold', 1.56, 0.2, 2.3, 0, 0.94, 0).box('dark', 1.8, 0.07, 2.6, 0, 1.05, 0).box('metal', 1.74, 0.04, 2.54, 0, 1.52, 0).box('accent', 1.72, 0.16, 0.3, 0, 1.38, -1.12);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) k.add('metal', cyl(0.022, 0.022, 0.03, 6), [s * 0.86, 1.45, -1.1 + i * 0.22], [0, 0, HALF]);
    for (let i = 0; i < 5; i++) k.box('dark', 0.03, 0.035, 0.34, s * 0.86, 1.15 + i * 0.055, 0.55); // rejillas
    k.box('grey', 0.05, 0.3, 0.46, s * 0.87, 1.25, -0.35).rail([s * 0.86, 1.3, -1.05], [s * 0.86, 1.3, 0.05], [s * 0.1, 0.06, 0], 0.02);
    k.box('dark', 0.24, 0.16, 0.08, s * 0.55, 1.2, -1.29).box('lamp', 0.16, 0.09, 0.03, s * 0.55, 1.2, -1.335);
  }
  // panel solar con bastidor, apoyado en cuatro soportes
  k.box('panel', 2.5, 0.05, 2.1, 0, 1.68, 0.35);
  for (const s of [-1, 1]) { k.box('metal', 2.56, 0.08, 0.05, 0, 1.68, 0.35 + s * 1.05).box('metal', 0.05, 0.08, 2.1, s * 1.26, 1.68, 0.35).box('metal', 0.03, 0.065, 2.1, s * 0.42, 1.68, 0.35); for (const z of [-0.45, 1.15]) k.bar('metal', [s * 0.72, 1.52, z], [s * 0.95, 1.66, z], 0.035, 8); }
  // suspensión de balancín: un brazo largo adelante y un carrito atrás, y seis ruedas con tacos
  for (const s of [-1, 1]) {
    const x = s * 1.02, P = [x, 1.08, -0.15], Q = [x, 0.78, 0.6];
    k.bar('metal', [s * 0.8, 1.08, -0.15], P, 0.1, 12).bar('metal', P, [x, 0.72, -1.1], 0.065, 10).bar('metal', P, Q, 0.065, 10).bar('metal', Q, [x, 0.62, 0.05], 0.05, 10).bar('metal', Q, [x, 0.62, 1.15], 0.05, 10);
    for (const p of [P, Q]) k.add('dark', cyl(0.13, 0.13, 0.17, 16), p, [0, 0, HALF]).add('metal', cyl(0.05, 0.05, 0.21, 8), p, [0, 0, HALF]);
    k.pipe('dark', [[s * 0.8, 1.15, -0.25], [x, 1.22, -0.45], [x + s * 0.06, 0.95, -0.85], [x + s * 0.04, 0.6, -1.1]], 0.025, 5).pipe('dark', [[s * 0.8, 1.12, 0], [x, 1.08, 0.35], [x + s * 0.06, 0.82, 0.75], [x + s * 0.04, 0.6, 1.14]], 0.025, 5);
    for (const [z, y] of [[-1.1, 0.72], [0.05, 0.62], [1.15, 0.62]]) {
      const X = s * 1.27, q = [0, 0, HALF];
      k.bar('metal', [x, y, z], [x, 0.42, z], 0.055, 8).add('dark', cyl(0.1, 0.1, 0.16, 14), [x + s * 0.05, 0.42, z], q);
      k.joint(SPIN, 1, [X, WHEEL, z], [1, 0, 0]);
      k.add('dark', cyl(0.39, 0.39, 0.32, 32, true), [X, WHEEL, z], q).add('grey', cyl(0.33, 0.33, 0.3, 32, true), [X, WHEEL, z], q).add('metal', cyl(0.11, 0.11, 0.36, 14), [X, WHEEL, z], q).add('accent', cyl(0.045, 0.045, 0.4, 8), [X, WHEEL, z], q);
      for (const d of [-0.16, 0.16]) k.add('metal', new THREE.TorusGeometry(0.385, 0.022, 6, 36), [X + d, WHEEL, z], [0, HALF, 0]);
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; for (const d of [-1, 1]) k.box('metal', 0.17, 0.05, 0.045, X + d * 0.078, WHEEL + Math.cos(a + d * 0.07) * 0.405, z + Math.sin(a + d * 0.07) * 0.405, [a + d * 0.07, d * 0.3, 0]); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.bar('metal', [X + s * 0.12, WHEEL, z], [X + s * 0.05, WHEEL + Math.cos(a) * 0.34, z + Math.sin(a) * 0.34], 0.022, 5); }
      k.joint(0);
    }
  }
  // el cuello largo y la cabeza con dos cámaras le dan el nombre
  k.add('dark', cyl(0.17, 0.22, 0.14, 20), [0, 1.59, -0.86]).bar('metal', [0, 1.6, -0.86], [0, 2.7, -1.15], 0.085, 14).add('dark', ball(0.13), [0, 2.7, -1.15]).bar('metal', [0, 2.7, -1.15], [0, 3.12, -1.2], 0.062, 14);
  for (const t of [0.25, 0.5, 0.75]) k.add('dark', new THREE.TorusGeometry(0.095, 0.02, 6, 20), [0, 1.6 + 1.1 * t, -0.86 - 0.29 * t], [HALF - 0.26, 0, 0]);
  k.pipe('dark', [[0.08, 1.55, -0.72], [0.17, 2.05, -0.86], [0.1, 2.5, -1.02], [0.17, 2.78, -1.05], [0.08, 3.12, -1.12]], 0.02, 5);
  k.joint(HEAD, 1, [0, 3.2, -1.2], [0, 1, 0]);
  k.add('metal', cyl(0.11, 0.13, 0.08, 18), [0, 3.12, -1.2]).box('hull', 0.74, 0.3, 0.4, 0, 3.31, -1.28).box('accent', 0.76, 0.05, 0.42, 0, 3.4, -1.28).box('dark', 0.66, 0.24, 0.03, 0, 3.29, -1.49).box('grey', 0.2, 0.1, 0.24, 0, 3.52, -1.24);
  k.add('glass', cyl(0.045, 0.045, 0.04, 16), [0, 3.52, -1.37], [HALF, 0, 0]);
  for (const s of [-1, 1]) { const x = s * 0.19; k.add('metal', cyl(0.135, 0.135, 0.14, 24, true), [x, 3.29, -1.55], [HALF, 0, 0]).add('metal', new THREE.TorusGeometry(0.135, 0.016, 6, 28), [x, 3.29, -1.62]).add('eye', cyl(0.065, 0.065, 0.02, 18), [x, 3.29, -1.595], [HALF, 0, 0]).add('glass', new THREE.SphereGeometry(0.1, 18, 8, 0, Math.PI * 2, 0, 0.9), [x, 3.29, -1.48], [-HALF, 0, 0]).box('hull', 0.27, 0.03, 0.14, x, 3.44, -1.55, [-0.12, 0, 0]).add('dark', cyl(0.06, 0.06, 0.07, 12), [s * 0.41, 3.31, -1.24], [0, 0, HALF]); }
  k.joint(0);
  // atrás: generador con aletas, antena parabólica y látigo con baliza
  k.add('dark', cyl(0.2, 0.2, 0.62, 20), [-0.35, 1.3, 1.52], [HALF - 0.5, 0, 0]);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.box('metal', 0.018, 0.16, 0.56, -0.35 + Math.sin(a) * 0.26, 1.3 + Math.cos(a) * 0.23, 1.52 + Math.cos(a) * 0.125, [-0.5, 0, -a]); }
  k.bar('metal', [-0.55, 1.72, 1.1], [-0.6, 2.12, 1.18], 0.035, 8).add('hull', new THREE.SphereGeometry(0.34, 28, 10, 0, Math.PI * 2, 0, 0.9), [-0.6, 2.42, 1.18], [Math.PI - 0.5, 0, 0]).bar('metal', [-0.6, 2.1, 1.18], [-0.6, 2.36, 1.04], 0.012, 5).add('dark', ball(0.035), [-0.6, 2.36, 1.04]);
  k.bar('metal', [0.6, 1.68, 0.95], [0.6, 2.8, 1.1], 0.018, 6).add('dark', cyl(0.05, 0.065, 0.14, 10), [0.6, 1.75, 0.96]).add('red', ball(0.085), [0.6, 2.84, 1.1]);
  // brazo de muestras, plegado contra el frente
  const A = [0.35, 1.05, -1.36], B = [-0.42, 0.98, -1.52], C = [0.28, 0.82, -1.6];
  k.bar('hull', A, B, 0.055, 10).bar('hull', B, C, 0.045, 10); for (const p of [A, B, C]) k.add('dark', ball(0.085), p);
  k.add('metal', cyl(0.09, 0.07, 0.17, 14), [0.28, 0.7, -1.6]).add('dark', new THREE.ConeGeometry(0.035, 0.14, 10), [0.28, 0.55, -1.6], [Math.PI, 0, 0]);
  return k.merge();
}
function rocket() {
  const k = new Kit(); k.tube('hull', 0.75, 0.75, -2.6, 1.6, 0, 0.8, 24).add('accent', new THREE.ConeGeometry(0.75, 1.5, 24), [0, 0.8, -3.35], [-Math.PI / 2, 0, 0]).tube('accent', 0.77, 0.77, -0.3, 0.1, 0, 0.8, 24).tube('dark', 0.3, 0.62, 1.6, 2.5, 0, 0.8, 20, true);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.box('metal', 0.08, 1.1, 0.9, Math.cos(a) * 1, 0.8 + Math.sin(a) * 1, 1.1, [0, 0, a - Math.PI / 2]); }
  k.box('dark', 0.9, 0.1, 1.1, 1.9, 0.1, 2.6, [0.1, 0.6, 0.15]).box('hull', 0.7, 0.08, 0.6, -1.6, 0.1, 3.2, [0, 1.1, -0.2]).tube('dark', 0.55, 0.6, 3.4, 3.9, 1.2, 0.5, 18, true); return k; // pedazos sueltos
}
export class RescueView {
  constructor(scene) {
    const std = (p) => new THREE.MeshStandardMaterial(p), M = { hull: std({ color: 0xd9d7d0, roughness: 0.6 }), accent: std({ color: 0xe0801f, roughness: 0.6 }), dark: std({ color: 0x2a2c31, roughness: 0.8 }), metal: std({ color: 0x8b8f96, roughness: 0.5, metalness: 0.3 }) };
    this.group = new THREE.Group(); this.group.visible = false; this.group.scale.setScalar(0.001); scene.add(this.group);
    this.skin = skinMaterial(); const u = this.skin.userData.u; u.uDust.value.set(0.4, 0.17, 0.075); u.uFloor.value = 1.7; u.uSettle.value = 0.6; u.uGlow.value = 1.1;
    this.bot = new THREE.Mesh(rover(), this.skin); this.bot.rotation.order = 'YXZ'; this.wreck = rocket().build(M); this.wreck.rotation.y = 0.9; this.group.add(this.bot, this.wreck); this.group.traverse((o) => { o.frustumCulled = false; }); this.key = '';
  }
  /** b: Marte · spot: {dir, f} lugar y rumbo de la nave · t: segundos desde que lo llamaste (0: espera) · aboard: ya subió */
  /** Busca adelante de la nave un lugar parejo que se vea desde el puesto de pilotaje */
  pick(tall) {
    let best = Infinity; for (let z = 30; z <= 74; z += 4) for (let s = -0.16; s < 0.27; s += 0.07) {
      const x = s * z, y = tall(x, -z), eye = 5; let bad = Math.abs(z - 46) * 0.04 + Math.abs(s - 0.12) * 4; for (const [i, j] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) bad += Math.abs(tall(x + i, j - z) - y) * 0.8;
      for (let k = 0.15; k < 0.95; k += 0.1) bad += 6 * Math.max(0, tall(x * k, -z * k) - (eye + (y + 1.2 - eye) * k)); if (bad < best) { best = bad; this.far = z; this.side = x; }
    }
  }
  /** sun: la luz del Sol de la escena (la sonda la lleva por uniforme) */
  update(b, spot, t, aboard, on, time, sun) {
    this.group.visible = on && !!spot && !!b?.relief; if (!this.group.visible) return;
    const key = spot.dir.join(), fresh = key !== this.key; if (fresh) { this.key = key; this.up = new THREE.Vector3(...spot.dir).normalize(); const f = new THREE.Vector3(...spot.f); f.addScaledVector(this.up, -f.dot(this.up)).normalize(); this.f = f; this.s = f.clone().cross(this.up); this.R = b.radius + b.relief.ground(...this.up); this.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.s, this.up, f.clone().negate())); }
    this.group.position.copy(this.up).multiplyScalar(this.R).applyQuaternion(b.quat).add(b.view); this.group.quaternion.copy(b.quat).multiply(this.q);
    const tall = (x, z) => { const d = _d.copy(this.up).addScaledVector(this.s, x / 1000 / b.radius).addScaledVector(this.f, -z / 1000 / b.radius).normalize(); return (b.relief.ground(d.x, d.y, d.z) - (this.R - b.radius)) * 1000; };
    if (fresh) this.pick(tall); const FAR = this.far, SIDE = this.side, wx = SIDE + 7, wz = -FAR - 3; if (fresh) this.wreck.position.set(wx, tall(wx, wz) - 0.1, wz); this.bot.visible = !aboard; if (aboard) return;
    const u = this.skin.userData.u; if (sun) { u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity); const a = 0.08 + 0.05 * sun.intensity; u.uAmb.value.setRGB(a, a * 0.85, a * 0.75); } u.uBlink.value = time % 1.2 < 0.6 ? 0.8 : 0.08;
    const k = t > 0 ? smooth(0, 1, Math.min(1, t / TRIP)) : 0, x = SIDE * (1 - k), z = -FAR * (1 - k) - 6 * k, y = tall(x, z), yaw = t > 0 ? Math.PI + Math.atan2(SIDE, FAR) * smooth(0, 1.4, t) : Math.PI;
    // se inclina con el terreno que pisa; las ruedas giran lo que avanza; quieto, mira alrededor
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), slope = (dx, dz, d) => Math.atan2(tall(x + dx * d, z + dz * d) - tall(x - dx * d, z - dz * d), 2 * d);
    this.bot.position.set(x, y, z); this.bot.rotation.set(clamp(slope(fx, fz, 1.15), -0.3, 0.3), yaw, clamp(slope(-fz, fx, 1.27), -0.3, 0.3));
    u.uSpin.value = -k * Math.hypot(SIDE, FAR - 6) / WHEEL;
    u.uA.value[HEAD] = (0.75 * Math.sin(time * 0.45) + 0.25 * Math.sin(time * 1.3)) * (t > 0 ? 1 - smooth(0, 1, t) : 1);
  }
}
const _d = new THREE.Vector3();
