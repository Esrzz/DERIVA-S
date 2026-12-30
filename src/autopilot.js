// Piloto automático: acelera al alejarse del punto de salida, frena al llegar y rodea lo que tape el camino.
import * as THREE from 'three';

const GAIN = 0.9; // por segundo
export const stopDistance = (t) => t.radius * ({ star: 6, nebula: 1.7, cluster: 2, galaxy: 0.8, region: 0.5 }[t.kind] ?? (t.ring ? 5 : 3.2)) + (t.kind === 'body' ? 1 : 0);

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
      if (avoid(probe, v, b.radius, d) && (!nearest || v.length() < nearest.d)) nearest = { d: v.length(), dir: probe };
    }
    if (nearest) dir.copy(nearest.dir);
    const travelled = ship.pos.sub(this.from, _v).length();
    const base = nearest ? Math.max(clearance, 60) : Math.max(clearance, travelled, 0.1), gain = GAIN * ship.hull.speed, x = Math.min(base, left);
    const peak = Math.max(x, left / 2);
    this.eta = (Math.log(peak / x) + Math.log(Math.max(peak / Math.max(d - left, 1) * 6, 1.5))) / gain;
    return { dir, speed: Math.min(x * gain, left * gain) };
  }
}
const _v = new THREE.Vector3();
