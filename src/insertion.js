// Ponerse en órbita a mano: la nave se detiene sola al acercarse y la maniobra es tuya, con gravedad real y una marca que dice hacia dónde empujar.
import * as THREE from 'three';
import { gmOf } from './gravity.js';
import { orbitRadius, limitRadius, rules } from './rules.js';
import { clamp } from './util.js';

export const ZONE = 1.9; // radios de la órbita de estacionamiento donde empieza la maniobra
const PUSH = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'Space'], BURN = 8; // BURN: segundos que lleva, como mínimo, tomar la velocidad de órbita

/** Medidas de la maniobra en ese mundo. La gravedad es la real, 1:1; el empuje se multiplica (boost) según lo que tarda la órbita, para que Fobos y Saturno se vuelen igual */
export function scaleOf(ship, b) {
  const R = orbitRadius(b), h = R - b.radius, u = Math.sqrt(gmOf(b) / R), limit = limitRadius(b), boost = clamp(R / u / 53, 1, 400), most = u / BURN;
  return { R, h, u, a: rules.drive.real ? Math.min(ship.craft.accel * boost, most) : most, floor: limit ? limit - b.radius : h * 0.19, low: limit ? limit - b.radius + h * 0.03 : h * 0.295, high: R * 2.6 - b.radius };
}
/** ¿Alcanza el motor para pelearle a la gravedad de ese mundo, aunque sea con doble empuje? */
export const canInsert = (ship, b) => { const s = scaleOf(ship, b); return s.a * 2 > 1.5 * s.u * s.u / s.R; };

/** Punto más bajo y más alto de la órbita que seguirías sin tocar nada, en km desde el centro */
export function apsides(gm, rel, vel) {
  const r = rel.length(), h2 = _h.crossVectors(rel, vel).lengthSq(), E = vel.lengthSq() / 2 - gm / r, e = Math.sqrt(Math.max(0, 1 + 2 * E * h2 / gm ** 2)), p = h2 / gm;
  return { low: p / (1 + e), high: E < 0 ? p / Math.max(1 - e, 1e-9) : Infinity };
}

export class Insertion {
  constructor() { this.reset(); }
  /** phase: 'freno' (se detiene sola) → 'espera' (quieta, hasta que toques un mando) → 'mano' */
  reset(phase = 'mano') { this.n = null; this.held = 0; this.info = null; this.braking = this.near = false; this.phase = phase; this.v0 = 0; }
  inside(ship, b, k = 1) { return ship.rel.length() < orbitRadius(b) * ZONE * k; }
  /** Hacia dónde empujar y qué falta. Deja la dirección en this.aim */
  guide(ship, b) {
    const { R, h, u, a, low: least, high: top } = scaleOf(ship, b), r = ship.rel.length(), up = _u.copy(ship.rel).divideScalar(r), gm = gmOf(b), need = Math.sqrt(gm / r), V = ship.vel, vr = V.dot(up);
    if (!this.n) { // plano: el que ya trae la nave o, si cae derecho, el que marca la proa
      const flat = V.clone().addScaledVector(up, -vr); if (flat.length() < 0.09 * u) { flat.set(0, 0, -1).applyQuaternion(ship.quat); flat.addScaledVector(up, -flat.dot(up)); } if (flat.length() < 0.09 * u || flat.length() < 1e-3) flat.set(0, 1, 0).cross(up);
      this.n = new THREE.Vector3().crossVectors(up, flat).normalize();
    }
    const tan = _t.crossVectors(this.n, up).normalize(), side = V.dot(tan), dv = _d.copy(tan).multiplyScalar(need).addScaledVector(up, 0.157 * u * clamp((R - r) / (h * 0.885), -1, 1)).sub(V), left = dv.length();
    const pull = gm / r / r - side * side / r; dv.addScaledVector(up, Math.max(0, pull) * Math.min(left / (a || 0.01), 24) * 0.2); // compensar lo que vas a caer mientras empujás
    this.aim = (this.aim || new THREE.Vector3()).copy(dv).normalize();
    const { low, high } = apsides(gm, ship.rel, V), off = _f.set(0, 0, -1).applyQuaternion(ship.quat).angleTo(this.aim), v = V.length(), fast = v > need * 1.3 || vr < -0.28 * u || (!!this.braking && v > 0.11 * u && side < need * 0.5); // una vez que frenás, hasta casi parar
    this.braking = fast;
    this.info = { alt: r - b.radius, side, need, vr, low: low - b.radius, high: high - b.radius, least, top, off, step: fast ? 0 : off > 0.22 && !this.near ? 1 : 2 };
    this.near = !fast && off < 0.45 && this.info.step === 2;
    this.info.ok = this.info.low > least && high < R * 2.6;
    return this.info;
  }
  /** Freno de seguridad: la computadora para la nave en unos segundos y la sostiene quieta hasta que toques un mando. Devuelve la fase */
  stop(dt, ship, keys, b) {
    const S = scaleOf(ship, b), V = ship.vel, v = V.length(), r = ship.rel.length(); this.v0 = Math.max(this.v0, v);
    if (this.phase === 'espera' && PUSH.some((k) => keys[k])) return (this.phase = 'mano');
    ship.warp += (1 - ship.warp) * (1 - Math.exp(-dt * 3)); ship.retro = false; let want = 0;
    if (this.phase === 'freno') {
      const now = v < 0.004 * S.u + this.v0 * 1e-3 ? 0 : Math.max(0, v - Math.max(this.v0 / 3, S.a) * dt); if (rules.drive.real) ship.craft.burn(v - now); V.multiplyScalar(now / (v || 1)); want = 0.9; ship.retro = now > 0.09 * S.u;
      const go = Math.min(now * ship.warp * dt, Math.max(0, r - b.radius - S.floor) * 0.5 * dt); if (now) ship.rel.addScaledVector(V, go / now);
      if (!now) { this.phase = 'espera'; ship.helm.stop(); }
    } else V.set(0, 0, 0);
    ship.sync(); ship.speed = V.length(); ship.vmax = S.u; ship.power += (want - ship.power) * (1 - Math.exp(-dt * 5)); ship.bank.multiplyScalar(Math.exp(-dt * 3));
    this.guide(ship, b); return this.phase;
  }
  /** Un paso de vuelo. Devuelve true cuando la órbita quedó lograda */
  update(dt, ship, keys, b) {
    const S = scaleOf(ship, b), C = ship.craft, real = rules.drive.real, before = _b.copy(ship.vel), up = _u.copy(ship.rel).normalize(), r = ship.rel.length(), fuel = !real || C.fuel > 0, a = S.a * (keys.ShiftLeft || keys.ShiftRight ? 2 : 1), burn = (x) => { if (real) C.burn(x); };
    ship.warp += (1 - ship.warp) * (1 - Math.exp(-dt * 1.5)); const V = ship.vel; let want = 0; ship.retro = false;
    if (fuel && keys.KeyS) { const v = V.length(); V.multiplyScalar(Math.max(0, v - a * 1.2 * dt) / (v || 1)); want = 0.7; ship.retro = v > 0.09 * S.u; }
    else if (fuel && keys.KeyW) { V.addScaledVector(_f.set(0, 0, -1).applyQuaternion(ship.quat), a * ship.throttle * dt); want = 0.5 + 0.4 * ship.throttle; }
    const s = _f.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), 0);
    if (fuel && s.lengthSq()) { V.addScaledVector(s.normalize().applyQuaternion(ship.quat), a * 0.35 * dt); want = Math.max(want, 0.25); }
    const push = V.distanceTo(before);
    V.addScaledVector(up, -gmOf(b) / r ** 2 * dt);
    // Red de seguridad: la computadora no te deja caer más rápido de lo que se puede frenar
    const room = Math.max(0, r - b.radius - S.floor), most = 0.9 * Math.sqrt(2 * Math.max(S.a, S.u / 32) * room), vr = V.dot(up); this.saved = vr < -most;
    if (this.saved) { const fix = Math.min(-most - vr, Math.max(-most - vr, 0) * (1 - Math.exp(-dt * 6)) + 0.0063 * S.u); V.addScaledVector(up, fix); burn(fix); want = Math.max(want, 0.5); }
    burn(push);
    ship.rel.addScaledVector(V, ship.warp * dt); const min = Math.min(r, b.radius + S.floor * (limitRadius(b) ? 1 : 0.8)); if (ship.rel.length() < min) { ship.rel.setLength(min); const d = V.dot(up); if (d < 0) V.addScaledVector(up, -d); }
    ship.sync(); ship.speed = V.length(); ship.vmax = Math.sqrt(gmOf(b) / r);
    ship.power += ((fuel ? want : 0) - ship.power) * (1 - Math.exp(-dt * 5)); ship.bank.multiplyScalar(Math.exp(-dt * 3));
    const g = this.guide(ship, b); this.held = g.ok ? this.held + dt : 0;
    return this.held > 0.8;
  }
}
const _h = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _b = new THREE.Vector3();
