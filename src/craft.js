// Sistemas de la nave: motor, combustible, oxígeno y bodega. Provisorio, pero con cuentas reales.
// El motor se inspira en el estudio Daedalus (1978): fusión por pulsos de deuterio y helio-3, con escape a 10.000 km/s.
import { Deck } from './deck.js';

export const G0 = 0.00980665; // km/s²
export const ENGINE = { name: 'Fusión por pulsos', ve: 10000, cap: 5000 };
export const O2_DAY = 0.84; // kg por persona y por día (NASA)
/** Lo que aporta cada sala: t en seco, de combustible y de bodega · kg de oxígeno · empuje: toneladas que mueve a 1 g · sondas */
const ROOM = { dry: 2.5, fuel: { motor: 10, tanque: 12 }, hold: { bodega: 6 }, o2: { cabina: 12, soporte: 16 }, push: { motor: 20 }, slots: { cabina: 2, hangar: 2 } };
const MAX_G = 1.5; // lo que aguanta la tripulación
/** Datos de una nave según las salas de su plano y las mejoras puestas */
export function specOf(deck, up = {}) {
  const sum = (o) => Object.entries(o).reduce((a, [t, v]) => a + v * deck.count(t), 0), dry = ROOM.dry * deck.rooms.length * (up.casco ? 0.8 : 1), fuel = sum(ROOM.fuel), push = sum(ROOM.push) * (up.motor ? 1.3 : 1);
  return { dry, fuel, hold: sum(ROOM.hold), o2: sum(ROOM.o2) * (up.tanque ? 2 : 1), slots: sum(ROOM.slots), push, g: Math.min(MAX_G, push / (dry + fuel)) };
}
const HULL_IDS = ['colibri', 'hornero', 'condor'];
export const PARTS = ['motor', 'tanque', 'oxigeno'];

export class Craft {
  constructor(hull = 'colibri') { this.hull = hull; this.crew = 1; this.up = {}; this.deck = new Deck(hull); this.fill(); }
  /** Datos de la nave: cambian al sumar salas o mejoras */
  get spec() {
    const u = this.up, key = `${this.deck.rooms.length}|${this.deck.version}|${!!u.tanque}${!!u.motor}${!!u.casco}`; if (key === this.key && this.of === this.deck) return this.cache;
    this.key = key; this.of = this.deck; return (this.cache = specOf(this.deck, u));
  }
  fill() { this.fit = { motor: true, tanque: true, oxigeno: true }; this.fuel = this.spec.fuel; this.o2 = this.spec.o2; this.cargo = {}; }
  strip() { this.fit = { motor: false, tanque: false, oxigeno: false }; this.fuel = this.o2 = 0; this.cargo = {}; }
  /** Cambia de nave conservando qué tan llenos están los tanques */
  swap(hull, deck = new Deck(hull)) { const f = this.fuel / this.spec.fuel, o = this.o2 / this.spec.o2; this.hull = hull; this.deck = deck; this.fuel = f * this.spec.fuel; this.o2 = o * this.spec.o2; const k = Math.min(1, this.spec.hold / Math.max(this.load, 1e-9)); for (const r in this.cargo) this.cargo[r] *= k; }
  get load() { return Object.values(this.cargo).reduce((a, b) => a + b, 0); }
  get mass() { return this.spec.dry + this.fuel + this.load; }
  get ready() { return PARTS.every((p) => this.fit[p]) && this.fuel > this.spec.fuel * 0.99 && this.o2 > this.spec.o2 * 0.99; }
  /** Cuánto puede cambiar de velocidad con lo que queda (ecuación de Tsiolkovski), km/s */
  get dv() { return ENGINE.ve * Math.log(this.mass / (this.mass - this.fuel)); }
  /** El empuje es fijo: cuanto más pesa la nave, menos acelera */
  get accel() { return this.fit.motor && this.fuel > 0 ? Math.min(MAX_G, this.spec.push / this.mass) * G0 : 0; }
  /** Empuje, en kN */
  get thrust() { return this.spec.push * G0 * 1000; }
  get days() { return this.o2 / (O2_DAY * this.crew); }
  burn(dv) { this.fuel = Math.max(0, this.fuel - this.mass * (1 - Math.exp(-dv / ENGINE.ve))); }
  breathe(sec) { this.o2 = Math.max(0, this.o2 - sec / 86400 * O2_DAY * this.crew); }
  store(what, t) { const n = Math.max(0, Math.min(t, this.spec.hold - this.load)); if (!n) return 0; this.cargo[what] = (this.cargo[what] || 0) + n; return n; }
  /** Electrólisis: una tonelada de agua da 889 kg de oxígeno */
  iceToO2() { const kg = Math.min(this.spec.o2 - this.o2, (this.cargo.hielo || 0) * 889); this.o2 += kg; this.cargo.hielo = (this.cargo.hielo || 0) - kg / 889; return kg; }
  save() { return { hull: this.hull, fit: this.fit, fuel: this.fuel, o2: this.o2, cargo: this.cargo, up: this.up, deck: this.deck.save() }; }
  restore(o) {
    if (!o || !HULL_IDS.includes(o.hull)) { this.up = {}; return this.fill(); }
    const old = !o.deck, { generador, bodega, ...up } = { ...o.up }; this.up = up; this.hull = o.hull; this.deck = new Deck(o.deck || o.hull); this.fill();
    if (old) { // partida anterior a las salas: todo queda conectado, y las mejoras pasan a ser piezas
      if (bodega) for (const [i, j] of [[1, 2], [-1, 2], [-2, 2]]) if (this.deck.addRoom('bodega', i, j)) break;
      if (generador) this.deck.place('generador', 2, 8, 0); for (const m of [...this.deck.items]) this.deck.wire(m);
    }
    Object.assign(this, { fit: { ...this.fit, ...o.fit }, cargo: { ...o.cargo } }); this.fuel = Math.min(+o.fuel || 0, this.spec.fuel); this.o2 = Math.min(+o.o2 || 0, this.spec.o2);
  }
}
