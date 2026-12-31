// Sistemas de la nave: motor, combustible, oxígeno y depósito. Provisorio, pero con cuentas reales.
// El motor se inspira en el estudio Daedalus (1978): fusión por pulsos de deuterio y helio-3, con escape a 10.000 km/s.
import { Deck, MACH, RADIATOR, S, colOf } from './deck.js';
import { WORK } from './timescale.js';

export const G0 = 0.00980665; // km/s²
export const ENGINE = { name: 'Fusión por pulsos', ve: 10000, cap: 5000 };
/** Motor estelar: antimateria guiada por bobinas magnéticas. El escape sale a dos tercios de la luz (estudios de núcleo de haz, *) */
export const STAR_ENGINE = { name: 'Antimateria', ve: 207000, cap: 90000 };
const BASE_FUEL = 1.4; // con helio-3, la misma masa empuja más
export const O2_DAY = 0.84; // kg por persona y por día (NASA)
/** Lo que aporta cada sala: t en seco, de combustible y lo que recibe de las sondas · kg de oxígeno · empuje: toneladas que mueve a 1 g · sondas */
const ROOM = { dry: 2.5, fuel: { motor: 10, tanque: 12 }, bay: { bodega: 6 }, o2: { cabina: 12, soporte: 16 }, push: { motor: 20 }, slots: { cabina: 2, hangar: 2 } };
const MAX_G = 1.5; // lo que aguanta la tripulación
/** Datos de una nave según las salas de su plano y las mejoras puestas */
export function specOf(deck, up = {}) {
  const sum = (o) => Object.entries(o).reduce((a, [t, v]) => a + v * deck.count(t), 0), dry = ROOM.dry * deck.rooms.length * (up.casco ? 0.8 : 1) + 0.09 * deck.rooms.reduce((a, r) => a + (r.rad || 0), 0), fuel = sum(ROOM.fuel), push = sum(ROOM.push) * (up.motor ? 1.3 : 1);
  return { dry, fuel, hold: MACH.silo.hold * deck.items.filter((m) => m.kind === 'silo').length, bay: sum(ROOM.bay), o2: sum(ROOM.o2) * (up.tanque ? 2 : 1), slots: sum(ROOM.slots), push, g: Math.min(MAX_G, push / (dry + fuel)) };
}
const GIMBAL = 0.14; // rad que puede inclinar el chorro cada motor
/**
 * Centro de masa y de empuje, en baldosas de cubierta. Con el peso a un costado, los motores del otro lado bajan la potencia para no hacer girar la nave.
 * f: parte del empuje que queda · skew: giro que no se llega a compensar (rad, positivo a la derecha)
 */
export function balance(deck, { fuel = 0, load = 0, wait = 0, up = {} } = {}) {
  const full = Object.entries(ROOM.fuel).reduce((a, [t, v]) => a + v * deck.count(t), 0) || 1, bays = deck.count('bodega') || 1, silos = deck.items.filter((s) => s.kind === 'silo'), here = new Map(); for (const s of silos) { const r = deck.roomAt(s.x, s.z); here.set(r, (here.get(r) || 0) + 1 / silos.length); } let m = 0, x = 0, z = 0;
  for (const r of deck.rooms) { const w = ROOM.dry * (up.casco ? 0.8 : 1) + 0.09 * (r.rad || 0) + fuel * (ROOM.fuel[r.type] || 0) / full + load * (here.get(r) || 0) + (r.type === 'bodega' ? wait / bays : 0); m += w; x += w * S * colOf(r); z += w * (S * r.j + 2); }
  x /= m; z /= m; const E = deck.rooms.filter((r) => r.type === 'motor').map((r) => ({ x: S * colOf(r), z: S * r.j + 4, k: 1 })); if (!E.length) return { com: [x, z], thrust: [x, z], f: 0, skew: 0, all: 0 };
  const T = () => E.reduce((a, e) => a + e.k, 0), X = () => E.reduce((a, e) => a + e.k * e.x, 0) / T(), all = X(), back = E.reduce((a, e) => a + e.z, 0) / E.length, room = Math.tan(GIMBAL) * Math.max(1, back - z);
  for (const e of [...E].sort((a, b) => Math.abs(b.x - x) - Math.abs(a.x - x))) { // baja primero el motor más lejano del lado que sobra
    const off = X() - x; if (Math.abs(off) <= room) break; if ((e.x - x) * off <= room * Math.abs(off)) continue;
    const lim = x + Math.sign(off) * room, rest = E.filter((o) => o !== e), w = rest.reduce((a, o) => a + o.k, 0), wx = rest.reduce((a, o) => a + o.k * o.x, 0); if (!w) continue; e.k = Math.min(1, Math.max(0, (lim * w - wx) / (e.x - lim)));
  }
  const off = X() - x, left = Math.sign(off) * Math.max(0, Math.abs(off) - room); return { com: [x, z], thrust: [X(), back], f: T() / E.length, skew: -Math.atan(left / Math.max(1, back - z)), all };
}
const HULL_IDS = ['colibri', 'hornero', 'condor'];
export const PARTS = ['motor', 'tanque', 'oxigeno'];

export class Craft {
  constructor(hull = 'colibri') { this.hull = hull; this.crew = 1; this.up = {}; this.star = 0; this.temp = 21; this.au = 1; this.break = 0; this.hurt = 0; this.deck = new Deck(hull); this.fill(); }
  /** Datos de la nave: cambian al sumar salas o mejoras */
  get spec() {
    const u = this.up, key = `${this.deck.rooms.length}|${this.deck.version}|${!!u.tanque}${!!u.motor}${!!u.casco}`; if (key === this.key && this.of === this.deck) return this.cache;
    this.key = key; this.of = this.deck; return (this.cache = specOf(this.deck, u));
  }
  get engine() { return this.star >= 4 ? STAR_ENGINE : ENGINE; }
  fill() { this.fit = { motor: true, tanque: true, oxigeno: true, electro: true }; this.fuel = this.spec.fuel; this.o2 = this.spec.o2; this.cargo = {}; this.bay = {}; this.hurt = 0; this.deck.faults = this.deck.faults.filter((f) => f.kind !== 'brecha'); }
  strip() { this.fit = { motor: false, tanque: false, oxigeno: false, electro: false }; this.fuel = this.o2 = 0; this.cargo = {}; this.bay = {}; }
  /** Cambia de nave conservando qué tan llenos están los tanques */
  swap(hull, deck = new Deck(hull)) { const f = this.fuel / this.spec.fuel, o = this.o2 / this.spec.o2; this.hull = hull; this.deck = deck; this.fuel = f * this.spec.fuel; this.o2 = o * this.spec.o2; const k = Math.min(1, this.spec.hold / Math.max(this.load, 1e-9)); for (const r in this.cargo) this.cargo[r] *= k; }
  get load() { return Object.values(this.cargo).reduce((a, b) => a + b, 0); }
  /** Lo que espera en el módulo de sonda hasta que un tubo lo lleve al depósito */
  get wait() { return Object.values(this.bay).reduce((a, b) => a + b, 0); }
  get mass() { return this.spec.dry + this.fuel + this.load + this.wait; }
  get ready() { return PARTS.every((p) => this.fit[p]) && this.fuel > this.spec.fuel * 0.99 && this.o2 > this.spec.o2 * 0.99; }
  /** Cuánto puede cambiar de velocidad con lo que queda (ecuación de Tsiolkovski), km/s */
  get dv() { return this.engine.ve * Math.log(this.mass / (this.mass - this.fuel)); }
  /** Equilibrio con la carga de ahora */
  get balance() { const k = `${this.deck.version}|${this.fuel.toFixed(1)}|${this.load.toFixed(1)}|${this.wait.toFixed(1)}|${!!this.up.casco}`; if (k !== this.bKey || this.bOf !== this.deck) { this.bKey = k; this.bOf = this.deck; this.bal = balance(this.deck, this); } return this.bal; }
  /** kW que la nave larga al espacio con esa temperatura (ley de Stefan-Boltzmann), menos lo que le da el Sol */
  cooling(T = this.temp) { const n = this.deck.rooms.length; return (n * 45 + RADIATOR.kw * this.deck.rooms.reduce((a, r) => a + (r.rad || 0), 0)) * ((T + 273) / 323) ** 4 - n * 2 / Math.max(0.1, this.au) ** 2; }
  /** h horas con esos kW de calor adentro. Por debajo de 21 °C, las persianas se cierran */
  warm(h, kw) { this.temp = Math.max(21, Math.min(90, this.temp + (kw + 10 - this.cooling()) * h / (1.5 * this.deck.rooms.length))); }
  /** Parte del trabajo que permite la temperatura: baja desde 45 °C y a 60 °C se corta */
  get cool() { return Math.min(1, Math.max(0, (60 - this.temp) / 15)); }
  /**
   * Pasa deuterio al tanque: hasta d toneladas, o lo que haya en el depósito. Solo rinde kilo por kilo; con helio-3 (una parte cada tres), un 40 % más.
   * Devuelve las toneladas que subió el tanque
   */
  refuel(d = null) {
    const own = d === null, was = this.fuel; let D = own ? this.cargo.deuterio || 0 : d, room = Math.max(0, this.spec.fuel - this.fuel); const he = this.cargo.helio3 || 0, mix = Math.min(he / 0.25, D / 0.75, room / BASE_FUEL);
    this.fuel += mix * BASE_FUEL; D -= mix * 0.75; room -= mix * BASE_FUEL; this.cargo.helio3 = he - mix * 0.25; const n = Math.min(D, room); this.fuel += n; D -= n;
    if (own) this.cargo.deuterio = D; for (const r of ['deuterio', 'helio3']) if (!(this.cargo[r] > 1e-6)) delete this.cargo[r]; return this.fuel - was;
  }
  /** El empuje es fijo: cuanto más pesa la nave, menos acelera */
  get accel() { return this.fit.motor && this.fuel > 0 ? Math.min(MAX_G, this.spec.push * this.balance.f / this.mass) * G0 : 0; }
  /** Empuje, en kN */
  get thrust() { return this.spec.push * G0 * 1000; }
  /** Minutos tuyos que dura el oxígeno */
  get air() { return this.o2 / (O2_DAY * this.crew) * 1440 / WORK; }
  burn(dv) { this.fuel = Math.max(0, this.fuel - this.mass * (1 - Math.exp(-dv * (1 + 3 * Math.abs(this.balance.skew)) / this.engine.ve))); } // torcida, los chorros chicos gastan de más
  breathe(sec) { this.o2 = Math.max(0, this.o2 - sec / 86400 * O2_DAY * this.crew); }
  store(what, t) { const n = Math.max(0, Math.min(t, this.spec.hold - this.load)); if (!n) return 0; this.cargo[what] = (this.cargo[what] || 0) + n; return n; }
  /** Una sonda deja su carga en el módulo. Devuelve lo que entró */
  drop(what, t) { const n = Math.max(0, Math.min(t, this.spec.bay - this.wait)); if (!n) return 0; this.bay[what] = (this.bay[what] || 0) + n; return n; }
  /** ¿Entra esa carga en el módulo? Con una carga más grande que el módulo, alcanza con que esté vacío */
  fits(t) { return this.spec.bay - this.wait >= Math.min(t, this.spec.bay) - 1e-6; }
  save() { return { hull: this.hull, fit: this.fit, fuel: this.fuel, o2: this.o2, cargo: this.cargo, bay: this.bay, up: this.up, star: this.star, temp: this.temp, break: this.break, hurt: this.hurt, deck: this.deck.save() }; }
  restore(o) {
    this.temp = +o?.temp || 21; this.break = +o?.break || 0; this.star = Math.min(4, +o?.star || 0);
    if (!o || !HULL_IDS.includes(o.hull)) { this.up = {}; return this.fill(); }
    const old = !o.deck, { generador, bodega, ...up } = { ...o.up }; this.up = up; this.hull = o.hull; this.deck = new Deck(o.deck || o.hull); this.fill();
    if (old) { // partida anterior a las salas: todo queda conectado, y las mejoras pasan a ser piezas
      if (bodega) for (const [i, j] of [[1, 2], [-1, 2], [-2, 2]]) if (this.deck.addRoom('bodega', i, j)) { this.deck.push('silo', 5 * i - 2, 5 * j + 3, 2); break; }
      if (generador) this.deck.place('generador', 2, 8, 0); for (const m of [...this.deck.items]) this.deck.wire(m);
    }
    Object.assign(this, { fit: { ...this.fit, ...o.fit }, cargo: { ...o.cargo }, bay: { ...o.bay } }); this.fuel = Math.min(+o.fuel || 0, this.spec.fuel); this.o2 = Math.min(+o.o2 || 0, this.spec.o2); this.hurt = Math.min(1, +o.hurt || 0); if (o.deck?.faults) this.deck.faults = o.deck.faults.map((f) => ({ ...f }));
  }
}
