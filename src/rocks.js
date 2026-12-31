// Rocas sueltas en el camino. Se simulan alrededor de la nave, en metros y segundos reales: a la velocidad de crucero verdadera
// no se llegarían a ver, así que se acercan a SPEED (**). Sin gráficos, para poder probarlo.
import { Vector3 } from 'three';

export const SPEED = 330, SEE = 80, WARN = 15, SLIDE = 42; // m/s de acercamiento · segundos antes con que las ve SpaceMaps · segundos de aviso de choque · m/s que la nave se corre de costado
const FIRST = 12, WAIT = [50, 110], LOOSE = [7, 18], PLAN = 26, GONE = 26, MOST = 16; // segundos hasta la primera, entre una peligrosa y otra, entre las que pasan lejos · desde cuándo esquiva el piloto automático · cuánto se las sigue viendo atrás · cuántas a la vez

export class Rocks {
  constructor(rnd = Math.random) { this.rnd = rnd; this.list = []; this.events = []; this.lat = new Vector3(); this.esc = null; this.n = 0; this.reset(); }
  reset() { this.list.length = 0; this.lat.set(0, 0, 0); this.esc = null; this.wait = FIRST; this.loose = 3; }
  between(a, b) { return a + (b - a) * this.rnd(); }
  /** Lo que pasa de costado cada roca: vector desde la nave, sin la parte del camino */
  off(r, out = new Vector3()) { return out.copy(r.p).addScaledVector(r.a, -r.p.dot(r.a)); }
  time(r) { return r.p.dot(r.a) / SPEED; }
  gap(r) { return r.r + this.size + 6; }
  /** ¿Va a chocar si no se hace nada? Las que se apartan (out) ya no cuentan */
  hits(r, more = 0) { return !r.out && this.time(r) > 0 && this.off(r, _o).length() < this.gap(r) + more; }
  /** La que está por chocar: null si no hay ninguna a menos de WARN segundos */
  get threat() { let best = null; for (const r of this.list) if (this.time(r) < WARN && this.hits(r) && (!best || this.time(r) < this.time(best))) best = r; return best; }
  add(dir, x, y, r, t = SEE) { const a = dir.clone().normalize(), s = sideOf(a), u = new Vector3().crossVectors(s, a); this.list.push({ id: ++this.n, a, r, show: 0, out: false, shape: Math.floor(this.rnd() * 3), spin: new Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize(), turn: this.between(0.15, 0.7), p: a.clone().multiplyScalar(SPEED * t).addScaledVector(s, x).addScaledVector(u, y) }); return this.list.at(-1); }
  /** Una roca al frente, una que pasa cerca o un grupo */
  spawn(dir) {
    const k = this.rnd(), a = this.between(0, 6.283), at = (d, w) => [Math.cos(w) * d, Math.sin(w) * d], big = this.between(22, 58), on = k > 0.2, d = on ? this.between(0, 0.45) * (big + this.size) : big + this.size + this.between(40, 220); this.add(dir, ...at(d, a), big);
    if (k > 0.72) for (let i = 0, n = 2 + Math.floor(this.rnd() * 3); i < n; i++) this.add(dir, ...at(this.between(110, 330), a + 1 + i * 6.283 / n), this.between(12, 40), SEE + this.between(0.3, 3));
  }
  /** Hacia dónde conviene correrse, entre las direcciones dadas: la que deja más lejos a todas las rocas */
  way(dirs) {
    let best = null, top = -Infinity; for (const d of dirs) { let worst = Infinity; for (const r of this.list) { const t = this.time(r); if (t <= 0 || r.out || t > PLAN + 12) continue; const move = Math.max(0, SLIDE * (t - 0.8)); for (const m of [Math.min(move, 110), Math.min(move, 170)]) worst = Math.min(worst, this.off(r, _o).addScaledVector(d, -m).length() - this.gap(r)); } if (worst > top) { top = worst; best = d; } } return best;
  }
  /**
   * dt: segundos reales de vuelo. e.on: hay viaje · e.dir: hacia dónde va · e.size: medio largo de la nave (m) · e.auto: el piloto automático puede esquivar
   * e.side: empuje de costado del piloto, en ejes del mundo · e.nose: proa, si está acelerando · e.often: cuántas más que lo normal · e.clear: borrarlas ya (aterrizó, empezó otra escena)
   */
  update(dt, e) {
    if (!e.on) { this.esc = null; this.lat.multiplyScalar(Math.exp(-dt)); this.wait = Math.max(this.wait, 10); if (e.clear) this.list.length = 0; for (const r of this.list) r.out = true; if (dt) this.pass(dt); return; }
    this.size = e.size; if (!dt) return; const often = e.often || 1; this.wait -= dt * often; this.loose -= dt * often;
    if (this.wait <= 0 && this.list.length < MOST) { this.spawn(e.dir); this.wait = this.between(...WAIT); }
    if (this.loose <= 0 && this.list.length < MOST) { const w = this.between(0, 6.283), d = this.between(150, 800); this.add(e.dir, Math.cos(w) * d, Math.sin(w) * d, this.between(5, 34)); this.loose = this.between(...LOOSE); }
    for (const r of this.list) if (!r.out && this.time(r) > WARN && r.a.dot(e.dir) < 0.94) r.out = true; // la nave dobló: las que estaban lejos quedan fuera del camino
    const want = _w.set(0, 0, 0), danger = this.list.some((r) => this.time(r) < PLAN && this.hits(r, 14));
    if (e.auto) { if (!danger) this.esc = null; else if ((this.think = (this.think || 0) - dt) <= 0 || !this.esc) { this.think = 0.4; const a = this.list.find((r) => this.time(r) < PLAN && this.hits(r, 14)).a, s = sideOf(a), u = new Vector3().crossVectors(s, a); this.esc = this.way([...(this.esc ? [this.esc] : []), ...Array.from({ length: 16 }, (_, i) => s.clone().multiplyScalar(Math.cos(i * 0.3927)).addScaledVector(u, Math.sin(i * 0.3927)))]); } if (this.esc) want.copy(this.esc).multiplyScalar(SLIDE); }
    else { this.esc = null; if (e.side) want.addScaledVector(e.side, SLIDE); if (e.nose) { _n.copy(e.nose).addScaledVector(e.dir, -e.nose.dot(e.dir)); want.addScaledVector(_n, 160); } if (want.length() > SLIDE) want.setLength(SLIDE); }
    this.lat.lerp(want, 1 - Math.exp(-dt * 1.8)); this.pass(dt);
  }
  /** Mueve las rocas. Aparecen chicas y lejos, siguen a la vista después de pasar, y las que quedan fuera del camino se apagan de a poco */
  pass(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i], t = this.time(r), hit = this.hits(r); if (hit) { r.seen = true; if (!r.told) { r.told = true; this.events.push(['ruta', t, r]); } if (t < WARN && !r.warned) { r.warned = true; this.events.push(['nueva', t, r]); } }
      const fade = (r.out && Math.abs(t) > 5) || t < 6 - GONE; r.show = Math.max(0, Math.min(1, r.show + (fade ? -dt / 5 : dt / 7)));
      if (r.out && t > 0) { const o = this.off(r, _o), d = o.length(); if (d < this.gap(r) + 60) r.p.addScaledVector(d > 1 ? o.divideScalar(d) : sideOf(r.a), 70 * dt); } // sin viaje no hay choques: pasa de costado
 r.p.addScaledVector(r.a, -SPEED * dt).addScaledVector(this.lat, -dt).addScaledVector(r.a, this.lat.dot(r.a) * dt); // la nave se corre; la roca sigue derecho
      if (!r.out && t > 0 && this.time(r) <= 0) { const miss = this.off(r, _o).length(), near = r.r + this.size * 0.85; if (miss < near) { this.events.push(['choque', Math.min(1, (0.25 + r.r / 70) * (1.15 - 0.7 * miss / near)), r]); this.list.splice(i, 1); } else if (r.seen) this.events.push(['esquivada', miss - near]); }
      else if (t < -GONE || (r.out && !r.show)) this.list.splice(i, 1);
    }
  }
  /** Lo que ven el radar y SpaceMaps, en ejes de la nave (m): inv, giro del mundo a la nave */
  radar(inv) { const t = this.threat; return { size: this.size, auto: !!this.esc, esc: this.esc && (({ x, y }) => ({ x, y }))(_n.copy(this.esc).applyQuaternion(inv)), threat: t ? this.time(t) : 0, list: this.list.filter((r) => !r.out && this.time(r) > -4).map((r) => { const o = this.off(r).applyQuaternion(inv); return { x: o.x, y: o.y, r: r.r, t: this.time(r), id: r.id, hit: this.hits(r), show: r.show }; }) }; }
}
/** Un costado cualquiera de esa dirección */
const sideOf = (a) => new Vector3(0, 1, 0).cross(a).lengthSq() > 0.01 ? new Vector3(0, 1, 0).cross(a).normalize() : new Vector3(1, 0, 0).cross(a).normalize();
const _o = new Vector3(), _w = new Vector3(), _n = new Vector3();
