// Astros a los que no conviene acercarse: qué son, qué hacen y hasta dónde deja llegar la nave.
import * as THREE from 'three';
import { orbitRadius } from './rules.js';

/** Estrella azul, Wolf-Rayet o muy caliente */
export const isBlue = (t) => t.kind === 'star' && !t.compact && t.radius > 7e5 && (t.temp > 10000 || /^W[NCO\d]/.test(t.spect || ''));
/** null si no es peligroso. safe: distancia (km al centro) que la nave no deja cruzar */
export function hazardOf(t) {
  if (!t) return null;
  if (t.kind === 'nova') return { name: t.name, why: 'Onda expansiva y radiación', safe: t.radius * 1.5 };
  if (t.kind !== 'star') return null;
  if (t.compact?.hole) return { name: t.name, why: 'De un agujero negro no se vuelve', safe: orbitRadius(t) };
  if (t.compact) return { name: t.name, why: t.compact.spin ? 'Radiación y un campo magnético mortales' : 'Radiación mortal', safe: orbitRadius(t) };
  return isBlue(t) ? { name: t.name, why: 'Calor y radiación ultravioleta', safe: orbitRadius(t) } : null;
}

const _r = new THREE.Vector3(), _s = new THREE.Vector3();
/** Vigila a mano: avisa al acercarse y, en el límite, aparta la nave */
export class Guard {
  constructor() { this.reset(); }
  reset() { this.flee = null; this.warn = null; this.far = 0; }
  /** things: astros cercanos · Devuelve 'aviso', 'desvio', 'libre' o null */
  update(ship, things, on) {
    if (!on) { this.reset(); return null; }
    let best = null, k = 3; for (const t of things) { const h = hazardOf(t); if (!h) continue; const r = ship.pos.sub(t.upos, _r).length(); if (r / h.safe < k) { k = r / h.safe; best = { t, h, r }; } }
    if (this.flee) { // sigue apartándose hasta quedar lejos
      if (!best || best.t !== this.flee.t || k > 2) { this.reset(); return 'libre'; } this.warn = best; return null;
    }
    const was = this.warn; this.warn = null; if (!best) return null;
    ship.pos.sub(best.t.upos, _r); _s.copy(ship.vel); if (ship.ref && ship.ref !== best.t && best.t.vel && ship.ref.vel) _s.addScaledVector(ship.ref.vel, 1 / ship.warp).addScaledVector(best.t.vel, -1 / ship.warp); const down = _s.dot(_r) < 0;
    if (k < 1.12 && (down || k < 0.95)) { this.flee = best; this.warn = best; return 'desvio'; }
    if (down || k < 1.12) { this.warn = best; return was ? null : 'aviso'; } return null;
  }
  /** Orden de vuelo para apartarse: hacia afuera, conservando algo del rumbo que traía */
  order(ship, clearance, drive) {
    const t = this.flee.t, out = ship.pos.sub(t.upos, new THREE.Vector3()).normalize(), side = _s.copy(ship.vel).addScaledVector(out, -ship.vel.dot(out)); if (side.lengthSq() > 1e-9) out.addScaledVector(side.normalize(), 0.45).normalize();
    return { dir: out, speed: drive.real ? Math.min(drive.cap * 0.5, Math.sqrt(2 * ship.craft.accel * this.flee.h.safe)) : Math.max(this.flee.h.safe * 0.25, clearance * drive.gain) };
  }
}
