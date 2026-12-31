// Vuelo cerca del suelo: gravedad, acompañar el giro del mundo, aterrizar y despegar. Distancias en km.
import * as THREE from 'three';
import { isSolid } from './solid.js';
import { gmOf } from './gravity.js';
import { canLand, rules } from './rules.js';
import { clamp, smooth } from './util.js';

const M = 0.001, LOW = 0.03; // LOW: fracción del radio por debajo de la cual la nave gira con el mundo
const look = (dir, up) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, up));
/** Componente de v perpendicular a up, normalizada */
export function flat(v, up) {
  const f = v.clone().addScaledVector(up, -v.dot(up));
  if (f.lengthSq() < 1e-8) f.set(up.y, up.z, up.x).cross(up);
  return f.normalize();
}

export class Surface {
  constructor(ship, terrain) {
    this.ship = ship; this.terrain = terrain; this.assist = true;
    this.landed = null; this.lander = null; this.lift = 0; this.alt = Infinity; this.g = 0; this.up = new THREE.Vector3(0, 1, 0); this.prev = new THREE.Quaternion(); this.events = []; this.gear = 0;
  }
  get body() { return isSolid(this.ship.ref) ? this.ship.ref : null; }
  get legs() { return this.ship.hull.ground * M; }
  get low() { return !!this.landed || !!this.lander || this.lift > 0 || (this.body && this.alt < this.body.radius * LOW); }
  reset() { this.landed = this.lander = null; this.lift = 0; this.frame = null; }

  /** Antes de mover nada: la nave acompaña la rotación del mundo si está baja */
  carry() {
    const s = this.ship, b = s.ref, L = this.landed;
    if (b && b === this.frame && this.low) {
      const d = b.quat.clone().multiply(this.prev.invert());
      s.rel.applyQuaternion(d); s.vel.applyQuaternion(d); s.quat.premultiply(d).normalize(); s.body.premultiply(d).normalize();
    }
    if (L) { s.rel.copy(L.p).applyQuaternion(b.quat); s.body.copy(b.quat).multiply(L.q); s.vel.set(0, 0, 0); }
    this.frame = b; if (b) this.prev.copy(b.quat);
  }
  /** Altura libre bajo las patas y gravedad del lugar */
  sense() {
    const s = this.ship, r = s.rel.length(), b = s.ref;
    this.g = b ? gmOf(b) / Math.max(r, b.radius) ** 2 : 0;
    if (b) this.up.copy(s.rel).divideScalar(r || 1);
    this.alt = this.body ? r - this.floor(b) : Infinity;
    return this.alt;
  }
  /** Radio mínimo permitido en la posición actual */
  floor(b) { return isSolid(b) ? b.radius + (b === this.ship.ref ? this.terrain.ground(b, this.ship.rel) : 0) + this.legs : b.radius * 1.0006 + 0.6; }

  /** Datos para que la nave se mueva sabiendo dónde está el suelo */
  env() { return { alt: this.alt, up: this.up, g: this.g, assist: this.assist, near: canLand(this.body), radius: this.ship.ref?.radius || 0, floor: (b) => this.floor(b), hit: (v) => this.hit(v) }; }
  hit(v) { if (v > 0.05) { this.events.push(['golpe', v]); this.ship.jolt = Math.min(0.02, v * 0.05); } }

  touchDown(dir) {
    const s = this.ship, b = this.body, inv = b.quat.clone().invert(), d = (dir || s.rel.clone().applyQuaternion(inv)).clone().normalize(), rel = b.relief;
    const h = rel ? rel.ground(d.x, d.y, d.z) : 0, n = rel ? this.terrain.normal(b, d, Math.max(s.length * 0.45, 0.006)) : d.clone();
    const f = flat(new THREE.Vector3(0, 0, -1).applyQuaternion(s.body).applyQuaternion(inv), n);
    const water = rel?.water(d.x, d.y, d.z);
    this.landed = { p: d.multiplyScalar(b.radius + h).addScaledVector(n, this.legs), q: look(f, n), ease: 0, water };
    this.landed.from = { p: s.rel.clone().applyQuaternion(inv), q: inv.multiply(s.body) };
    this.lander = null; s.vel.set(0, 0, 0); s.speed = 0; s.warp = 1; s.retro = false; this.events.push(['posada', b, water]);
  }
  takeOff() {
    if (!this.landed) return;
    this.landed = null; this.lift = 2.4; this.lander = null; this.ship.vel.set(0, 0, 0); this.events.push(['despegue', this.body]);
  }

  /** Busca dónde bajar: de día, en tierra firme y en lo más llano que haya cerca */
  site() {
    const s = this.ship, b = this.body, inv = b.quat.clone().invert(), rel = b.relief, d0 = s.rel.clone().applyQuaternion(inv).normalize(), sun = b.rel.clone().negate().normalize().applyQuaternion(inv);
    const far = this.alt > b.radius * 0.12, start = d0.clone();
    if (far && d0.dot(sun) < 0.34) { // de noche: correrse hasta que el Sol esté a unos 28°
      const axis = d0.clone().cross(sun); if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0);
      start.applyAxisAngle(axis.normalize(), d0.angleTo(sun) - 1.08);
    }
    let best = null, bestScore = Infinity;
    const e = flat(new THREE.Vector3(0, 1, 0), start), n = start.clone().cross(e);
    const tryAt = (c, x, y, span) => {
      const d = c.clone().addScaledVector(e, x).addScaledVector(n, y).normalize(), h = rel.height(d.x, d.y, d.z);
      const slope = 1 - this.terrain.normal(b, d, Math.max(s.length, 0.02)).dot(d), lit = d.dot(sun);
      const score = slope * 40 + (rel.sea && h < rel.level(d.x, d.y, d.z) + 0.004 ? 60 : 0) + (far && lit < 0.25 ? 8 : 0) + Math.hypot(x, y) / span;
      if (score < bestScore) { bestScore = score; best = d; }
    };
    const spread = (c, span, count) => { for (let i = 0; i < count; i++) { const r = span * Math.sqrt(i / count), a = i * 2.39996; tryAt(c, Math.cos(a) * r, Math.sin(a) * r, span); } };
    if (far) spread(start, rel.sea ? 0.6 : 0.02, rel.sea ? 220 : 40); else spread(start, Math.min(Math.max(this.alt * 0.5, 0.05), 40) / b.radius, 40);
    const c = best; bestScore = Infinity; spread(c, Math.min(2, b.radius * 0.02) / b.radius, 60);
    return best;
  }
  /** Descenso automático */
  land() {
    const b = this.body, s = this.ship; if (!b?.relief || this.landed || !canLand(b)) return false;
    const inv = b.quat.clone().invert(), t = this.site();
    this.lander = { t, h: b.relief.ground(t.x, t.y, t.z), time: 0, f: new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat).applyQuaternion(inv) };
    this.lift = 0; this.assist = true; s.warp = 1; s.helm.stop();
    return true;
  }
  descend(dt) {
    const s = this.ship, b = this.body, L = this.lander, inv = b.quat.clone().invert(), p = s.rel.clone().applyQuaternion(inv), r0 = p.length(), d = p.clone().divideScalar(r0);
    L.time += dt;
    const ramp = Math.min(1, L.time / 2.5), base = b.radius + L.h + this.legs, high = r0 - base, ang = d.angleTo(L.t), side = ang * b.radius;
    if (ang > 1e-9) { const ax = d.clone().cross(L.t); if (ax.lengthSq() > 0) d.applyAxisAngle(ax.normalize(), ang * (1 - Math.exp(-dt * 1.15 * ramp))); }
    const hold = clamp(1.6 - side / Math.max(high, 0.02) / 2, 0.08, 1), down = Math.max(high * 0.42 * hold, 0.0022) * ramp;
    let r = r0 - Math.min(down * dt, Math.max(high, 0));
    r = Math.max(r, b.radius + b.relief.ground(d.x, d.y, d.z) + this.legs);
    const now = d.clone().multiplyScalar(r); s.vel.copy(now).sub(p).divideScalar(dt).applyQuaternion(b.quat); s.speed = s.vel.length();
    s.warp = rules.drive.real ? clamp(1.6 * Math.sqrt(high), 1, 60) : 1; s.speed /= s.warp; s.vel.divideScalar(s.warp);
    s.rel.copy(now).applyQuaternion(b.quat); s.sync();
    const up = d, f = flat(L.f, up); L.f.copy(f);
    const pitch = -0.95 * smooth(0.02, 1.2, high / b.radius) - 0.16 - 0.3 * smooth(0.05, 5, high);
    s.quat.slerp(b.quat.clone().multiply(look(f.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch)), up)), 1 - Math.exp(-dt * 1.6 * ramp));
    s.power += (0 - s.power) * (1 - Math.exp(-dt * 1.2)); // el motor principal se apaga: bajan y frenan los de aterrizaje
    this.eta = Math.log(Math.max(high, 0.004) / 0.004) / 0.42;
    if (high < 0.0005 && side < 0.01) this.touchDown(L.t);
  }
  /** Motores de aterrizaje (ship.brake, 0 a 1): sostienen y frenan cerca del suelo, y dan todo en el despegue */
  hold(dt, keys) {
    const s = this.ship, b = this.body; let to = 0;
    if (this.lift > 0) s.power = Math.min(s.power, 0.2); // los primeros metros los levantan estos, no el principal
    if (b && !this.landed && canLand(b)) {
      if (this.lift > 0) to = 1; else if (this.lander) to = 0.45 + 0.35 * smooth(12, 1, this.alt) + 0.2 * smooth(0.4, 0.03, this.alt) - 0.35 * smooth(0.012, 0.002, this.alt);
      else if (this.alt < 3) to = smooth(3, 0.6, this.alt) * clamp(0.32 + Math.max(0, -s.vel.dot(this.up)) * 6 + (keys.Space ? 0.5 : 0) - (keys.KeyC ? 0.18 : 0), 0.1, 1);
    }
    s.brake = (s.brake || 0) + (to - (s.brake || 0)) * (1 - Math.exp(-dt * (this.landed ? 5 : 3))); if (s.brake < 0.003) s.brake = 0;
  }
  /** Después de mover la nave: decide si quedó apoyada y nivela el casco */
  settle(dt, keys, flying) {
    const s = this.ship, b = this.body;
    this.gear += ((b && this.alt < Math.max(0.35, s.length * 5) && s.speed < 0.6 ? 1 : 0) - this.gear) * (1 - Math.exp(-dt * 2.2));
    this.hold(dt, keys); const L = this.landed;
    if (L) {
      if (L.from) { // el último metro, suave
        L.ease = Math.min(1, L.ease + dt / 0.8); const k = smooth(0, 1, L.ease);
        s.rel.copy(L.from.p).lerp(L.p, k).applyQuaternion(b.quat); s.body.copy(b.quat).multiply(L.from.q.clone().slerp(L.q, k)); s.sync(); if (L.ease >= 1) L.from = null;
      }
      s.power *= Math.exp(-dt * 2.5); s.speed = 0; s.level = null; s.roll = 0; s.bank.set(0, 0, 0); s.quat.copy(s.body); s.helm.stop(); // apoyada, la proa es la del casco: no queda ningún giro pendiente
      return;
    }
    s.level = null;
    if (!b) return;
    this.sense();
    const w = this.assist ? smooth(0.5, 0.06, this.alt / Math.max(1, s.length * 30)) : 0;
    if (w > 0) s.level = { q: look(flat(new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat), this.up), this.up), w };
    if (this.lander || this.lift > 0 || !flying) return;
    if (this.assist && this.alt < this.body.radius * 0.02 && !keys.KeyQ && !keys.KeyE) { // horizonte derecho
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(s.quat), f = new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat), k = 1 - Math.abs(f.dot(this.up)) ** 2;
      s.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(f, right.dot(this.up) * k * (1 - Math.exp(-dt * 1.4)))).normalize();
    }
    const vn = s.vel.dot(this.up), side = Math.sqrt(Math.max(0, s.vel.lengthSq() - vn * vn));
    if (canLand(b) && this.alt < 0.0006 && side < 0.012 && vn < 0.001 && !keys.Space) this.touchDown();
  }
  /** Orden para la nave mientras despega sola */
  climb(dt) {
    this.lift -= dt;
    return { dir: this.up.clone(), speed: Math.max(0.012, this.ship.length * 0.7) * smooth(0, 0.8, 2.4 - this.lift), hold: true };
  }
  /** Estado para guardar la partida: respecto del suelo, así vale para cualquier fecha */
  save() {
    const s = this.ship, b = this.body; if (!b || !this.low) return null;
    const inv = b.quat.clone().invert(), L = this.landed;
    return { rel: s.rel.clone().applyQuaternion(inv).toArray(), quat: inv.clone().multiply(s.quat).toArray(), body: inv.multiply(s.body).toArray(), landed: L ? { p: L.p.toArray(), q: L.q.toArray(), water: L.water } : null };
  }
  restore(o) {
    const s = this.ship, b = s.ref; this.reset(); if (!o || !b) return;
    s.rel.fromArray(o.rel).applyQuaternion(b.quat); s.quat.fromArray(o.quat).premultiply(b.quat); s.body.fromArray(o.body).premultiply(b.quat); s.sync();
    if (o.landed) { this.landed = { p: new THREE.Vector3(...o.landed.p), q: new THREE.Quaternion(...o.landed.q), water: o.landed.water }; this.gear = 1; s.body.copy(b.quat).multiply(this.landed.q); s.quat.copy(s.body); s.helm.stop(); }
    this.frame = b; this.prev.copy(b.quat);
  }
}
