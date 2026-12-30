// Piloto automático: acelera al alejarse del punto de salida, frena al llegar y rodea lo que tape el camino.
import * as THREE from 'three';
import { rules, DRIVES, orbitRadius, limitRadius } from './rules.js';
import { brakeSpeed } from './flight.js';
import { ENGINE } from './craft.js';

/** Distancia al centro donde termina el viaje: la órbita de los mundos y estrellas, o el borde de lo demás */
export const stopDistance = (t) => (t.kind === 'body' || t.kind === 'star' ? orbitRadius(t) : t.radius * ({ nebula: 1.7, cluster: 2, galaxy: 0.8, region: 0.5 }[t.kind] ?? 3));

/** Dirección que evita un cuerpo: v = vector hacia él. Devuelve dir modificada si el camino lo cruza. */
export function avoid(dir, v, radius, reach) {
  const d = v.length(), along = v.dot(dir);
  if (along <= 0 || along > reach) return false;
  const side = dir.clone().multiplyScalar(along).sub(v), miss = side.length(), safe = radius * 1.15;
  if (miss >= safe) return false;
  if (miss < radius * 1e-3) side.set(0, 1, 0).addScaledVector(v, -v.y / (d * d));
  const a = Math.asin(Math.min(1, safe / d));
  dir.copy(v).multiplyScalar(Math.cos(a) / d).addScaledVector(side.normalize(), Math.sin(a)).normalize();
  return true;
}

/** Estimación de un viaje con el motor actual: acelerar, seguir por inercia y frenar. `left` en km */
export function tripPlan(craft, left, drive) {
  const a = craft.accel; if (!a || left <= 0) return null;
  const peak = Math.min(drive.cap, craft.dv * 0.97 / 2, Math.sqrt(a * left)), sec = 2 * peak / a + Math.max(0, left - peak * peak / a) / peak;
  return { days: sec / 86400, minutes: sec / drive.warp / 60, fuel: craft.mass * (1 - Math.exp(-2 * peak / ENGINE.ve)) };
}

export class Autopilot {
  constructor() { this.target = null; }
  start(target, pos) { this.target = target; this.from = pos.clone(); }
  stop() { this.target = null; }
  /** @returns {dir, speed} o null al llegar */
  update(ship, bodies, clearance) {
    const dir = this.target.upos.sub(ship.pos, new THREE.Vector3()), d = dir.length(), left = d - stopDistance(this.target);
    this.left = Math.max(left, 0);
    if (left <= Math.max(0.05, d * 0.004)) return null;
    dir.divideScalar(d);
    let nearest = null; // solo el obstáculo más cercano; los demás se resuelven al avanzar
    for (const b of bodies) {
      if (b === this.target) continue;
      const v = b.upos.sub(ship.pos, new THREE.Vector3()), probe = dir.clone();
      if (avoid(probe, v, Math.max(b.radius, limitRadius(b) / 1.1), d) && (!nearest || v.length() < nearest.d)) nearest = { d: v.length(), dir: probe };
    }
    if (nearest) dir.copy(nearest.dir);
    if (rules.drive.real) return this.real(ship, dir, left, nearest ? clearance : Infinity);
    const travelled = ship.pos.sub(this.from, _v).length();
    const base = nearest ? Math.max(clearance, 60) : Math.max(clearance, travelled, 0.1), gain = DRIVES.libre.auto * ship.hull.speed, x = Math.min(base, left);
    const peak = Math.max(x, left / 2);
    this.eta = (Math.log(peak / x) + Math.log(Math.max(peak / Math.max(d - left, 1) * 6, 1.5))) / gain;
    return { dir, speed: Math.min(x * gain, left * gain) };
  }
  /** Acelera la primera mitad y frena la segunda, sin pasar del crucero ni gastar el combustible para frenar */
  real(ship, dir, left, room) {
    const { drive } = rules, C = ship.craft, a = C.accel, v = ship.speed, lead = _l.set(0, 0, 0);
    if (!a) return { dir, speed: v, lead }; // sin combustible: a la deriva
    if (this.target.vel && ship.ref?.vel) lead.copy(this.target.vel).sub(ship.ref.vel); // el destino también se mueve
    const top = Math.min(drive.cap, (C.dv * 0.97 + v) / 2), peak = Math.min(top, Math.sqrt(a * left + v * v / 2));
    const coast = Math.max(0, left - (peak * peak - v * v / 2) / a) / Math.max(peak, 1e-3);
    this.eta = (2 * peak / a - v / a + coast) / drive.warp + Math.log(Math.max(Math.min(left, 1.4e5) / Math.max(this.target.radius, 1), 1)) / 0.2;
    return { dir, speed: Math.min(top, brakeSpeed(a, left), room === Infinity ? Infinity : Math.max(brakeSpeed(a, room), 1)), lead };
  }
}
const _v = new THREE.Vector3(), _l = new THREE.Vector3();
