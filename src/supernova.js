// Supernovas: cuándo explotan, cuánto brillan y cómo crece la nube. Son generadas y mucho más frecuentes que en la realidad (**).
import * as THREE from 'three';
import { UPos } from './upos.js';
import { rng, galToLy, SUN_R, clamp } from './util.js';

export const EVERY = 75, LIFE = 300; // días entre explosiones y cuánto se las sigue viendo
const EPOCH = 2451545, RISE = 18; // días hasta el brillo máximo
export const SPEED = 9000; // km/s de la nube en expansión

/** Magnitud absoluta, a t días de la explosión. type 0: enana blanca que estalla (Ia) · 1: estrella gigante que colapsa (II) */
export function magOf(peak, type, t) {
  if (t < 0 || t > LIFE) return 40;
  const x = t - RISE, end = 14 * clamp((t - LIFE + 50) / 50, 0, 1) ** 2; if (x < 0) return peak + 11 * (x / RISE) ** 2;
  return end + peak + (type ? (x < 80 ? 1.2 * x / 80 : x < 105 ? 1.2 + 1.8 * (x - 80) / 25 : 3 + 0.0098 * (x - 105)) : x < 30 ? 2.7 * (x / 30) ** 1.3 : 2.7 + 0.015 * (x - 30));
}
/** La explosión número k: siempre la misma */
export function novaAt(k) {
  const r = rng(k * 7919 + 5), t0 = EPOCH + (k + 0.6 * r()) * EVERY, type = r() < 0.35 ? 0 : 1, peak = type ? -16.6 - 1.4 * r() : -19.2 - 0.3 * r();
  const ly = 900 * 9 ** r(), a = r() * 2 * Math.PI, kpc = ly / 3261.56, p = galToLy({ x: -SUN_R + Math.cos(a) * kpc, y: Math.sin(a) * kpc, z: (r() - 0.5) * 0.35 }, new THREE.Vector3());
  const d = new Date((t0 - 2440587.5) * 864e5), y = d.getUTCFullYear(); let n = 0; for (let j = k - 1; new Date((EPOCH + (j + 0.6 * rng(j * 7919 + 5)()) * EVERY - 2440587.5) * 864e5).getUTCFullYear() === y; j--) n++;
  return { kind: 'nova', id: `sn${k}`, k, t0, type, peak, p, name: `SN ${y}${'ABCDEFGHIJ'[n]}`, upos: UPos.fromLy(p.x, p.y, p.z), ly: p.length(), radius: 1e6, seed: r() * 50 };
}

export class Novas {
  constructor() { this.list = []; this.k = NaN; this.memo = new Map(); this.last = null; }
  /** Actualiza las que se ven en esa fecha. Devuelve la que acaba de aparecer, si hay */
  update(jd) {
    const k = Math.floor((jd - EPOCH) / EVERY);
    if (k !== this.k) { this.k = k; this.near = []; for (let j = k - Math.ceil(LIFE / EVERY) - 1; j <= k; j++) { if (!this.memo.has(j)) this.memo.set(j, novaAt(j)); this.near.push(this.memo.get(j)); } if (this.memo.size > 40) for (const j of this.memo.keys()) if (Math.abs(j - k) > 8) this.memo.delete(j); }
    this.list = this.near.filter((n) => jd >= n.t0 + 1 && jd < n.t0 + LIFE);
    for (const n of this.list) { n.age = jd - n.t0; n.radius = Math.max(1e6, SPEED * n.age * 86400); n.mag = magOf(n.peak, n.type, n.age); }
    const top = this.list.at(-1)?.k ?? this.last, fresh = this.last !== null && top > this.last && this.list.at(-1).age < 40 ? this.list.at(-1) : null; this.last = this.last === null ? top ?? k : Math.max(this.last, top ?? this.last); return fresh;
  }
  /** Magnitud con que se la ve desde un lugar (años luz) */
  seen(n, at) { return n.mag + 5 * Math.log10(Math.max(n.p.distanceTo(at), 1e-4) / 32.6156); }
}
