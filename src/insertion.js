// Ponerse en órbita a mano: gravedad real y ninguna ayuda para la maniobra, salvo una marca que dice hacia dónde empujar.
import * as THREE from 'three';
import { gmOf } from './gravity.js';
import { orbitRadius } from './rules.js';
import { clamp } from './util.js';

export const ZONE = 1.9, FLOOR = 160, WARP = 25; // radios de la órbita de estacionamiento · km de altura mínima · segundos de vuelo por segundo de juego

/** Punto más bajo y más alto de la órbita que seguirías sin tocar nada, en km desde el centro */
export function apsides(gm, rel, vel) {
  const r = rel.length(), h2 = _h.crossVectors(rel, vel).lengthSq(), E = vel.lengthSq() / 2 - gm / r, e = Math.sqrt(Math.max(0, 1 + 2 * E * h2 / gm ** 2)), p = h2 / gm;
  return { low: p / (1 + e), high: E < 0 ? p / Math.max(1 - e, 1e-9) : Infinity };
}

export class Insertion {
  constructor() { this.reset(); }
  reset() { this.n = null; this.held = 0; this.info = null; this.braking = this.near = false; }
  inside(ship, b) { return ship.rel.length() < orbitRadius(b) * ZONE; }
  /** Hacia dónde empujar y qué falta. Deja la dirección en this.aim */
  guide(ship, b) {
    const r = ship.rel.length(), up = _u.copy(ship.rel).divideScalar(r), gm = gmOf(b), R = orbitRadius(b), need = Math.sqrt(gm / r), V = ship.vel, vr = V.dot(up);
    if (!this.n) { // plano: el que ya trae la nave o, si cae derecho, el que marca la proa
      const flat = V.clone().addScaledVector(up, -vr); if (flat.length() < 0.3) { flat.set(0, 0, -1).applyQuaternion(ship.quat); flat.addScaledVector(up, -flat.dot(up)); } if (flat.length() < 0.1) flat.set(0, 1, 0).cross(up);
      this.n = new THREE.Vector3().crossVectors(up, flat).normalize();
    }
    const tan = _t.crossVectors(this.n, up).normalize(), side = V.dot(tan), dv = _d.copy(tan).multiplyScalar(need).addScaledVector(up, clamp((R - r) / 1500, -0.5, 0.5)).sub(V), left = dv.length();
    const a = ship.craft.accel || 0.01, pull = gm / r / r - side * side / r; dv.addScaledVector(up, Math.max(0, pull) * Math.min(left / a, 600) * 0.2); // compensar lo que vas a caer mientras empujás
    this.aim = (this.aim || new THREE.Vector3()).copy(dv).normalize();
    const { low, high } = apsides(gm, ship.rel, V), off = _f.set(0, 0, -1).applyQuaternion(ship.quat).angleTo(this.aim), v = V.length(), fast = v > need * 1.3 || vr < -0.9 || (!!this.braking && v > 0.35 && side < need * 0.5); // una vez que frenás, hasta casi parar
    this.braking = fast;
    this.info = { alt: r - b.radius, side, need, vr, low: low - b.radius, high: high - b.radius, off, step: fast ? 0 : off > 0.22 && !this.near ? 1 : 2 };
    this.near = !fast && off < 0.45 && this.info.step === 2;
    this.info.ok = this.info.low > 250 && high < R * 2.6;
    return this.info;
  }
  /** Un paso de vuelo. Devuelve true cuando la órbita quedó lograda */
  update(dt, ship, keys, b) {
    const C = ship.craft, before = _b.copy(ship.vel), up = _u.copy(ship.rel).normalize(), r = ship.rel.length(), fuel = C.fuel > 0, a = C.accel * (keys.ShiftLeft || keys.ShiftRight ? 2 : 1);
    ship.warp += (WARP - ship.warp) * (1 - Math.exp(-dt * 1.5)); const sec = dt * ship.warp, V = ship.vel; let want = 0; ship.retro = false;
    if (fuel && keys.KeyS) { const v = V.length(); V.multiplyScalar(Math.max(0, v - a * 1.2 * sec) / (v || 1)); want = 0.7; ship.retro = v > 0.3; }
    else if (fuel && keys.KeyW) { V.addScaledVector(_f.set(0, 0, -1).applyQuaternion(ship.quat), a * ship.throttle * sec); want = 0.5 + 0.4 * ship.throttle; }
    const s = _f.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), 0);
    if (fuel && s.lengthSq()) { V.addScaledVector(s.normalize().applyQuaternion(ship.quat), a * 0.35 * sec); want = Math.max(want, 0.25); }
    const push = V.distanceTo(before);
    V.addScaledVector(up, -gmOf(b) / r ** 2 * sec);
    // Red de seguridad: la computadora no te deja caer más rápido de lo que se puede frenar
    const room = Math.max(0, r - b.radius - FLOOR), most = 0.9 * Math.sqrt(2 * Math.max(C.accel, 0.004) * room), vr = V.dot(up); this.saved = vr < -most;
    if (this.saved) { const fix = Math.min(-most - vr, Math.max(-most - vr, 0) * (1 - Math.exp(-dt * 6)) + 0.02); V.addScaledVector(up, fix); C.burn(fix); want = Math.max(want, 0.5); }
    C.burn(push);
    ship.rel.addScaledVector(V, sec); const min = Math.min(r, b.radius + FLOOR * 0.8); if (ship.rel.length() < min) { ship.rel.setLength(min); const d = V.dot(up); if (d < 0) V.addScaledVector(up, -d); }
    ship.sync(); ship.speed = V.length(); ship.vmax = Math.sqrt(gmOf(b) / r);
    ship.power += ((C.fuel ? want : 0) - ship.power) * (1 - Math.exp(-dt * 5)); ship.bank.multiplyScalar(Math.exp(-dt * 3));
    const g = this.guide(ship, b); this.held = g.ok ? this.held + dt : 0;
    return this.held > 0.8;
  }
}
const _h = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _b = new THREE.Vector3();
