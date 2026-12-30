// Sistemas de la nave: motor, combustible, oxígeno y bodega. Provisorio, pero con cuentas reales.
// El motor se inspira en el estudio Daedalus (1978): fusión por pulsos de deuterio y helio-3, con escape a 10.000 km/s.
export const G0 = 0.00980665; // km/s²
export const ENGINE = { name: 'Fusión por pulsos', ve: 10000, cap: 5000 };
export const O2_DAY = 0.84; // kg por persona y por día (NASA)
/** Toneladas en seco, de combustible y de bodega · kg de oxígeno · g: aceleración máxima */
export const SPECS = {
  colibri: { dry: 10, fuel: 10, hold: 6, o2: 12, g: 1 },
  hornero: { dry: 45, fuel: 45, hold: 40, o2: 40, g: 0.85 },
  condor: { dry: 350, fuel: 350, hold: 300, o2: 160, g: 0.7 },
};
export const PARTS = ['motor', 'tanque', 'oxigeno'];

export class Craft {
  constructor(hull = 'colibri') { this.hull = hull; this.crew = 1; this.up = {}; this.fill(); }
  /** Datos del casco con las mejoras puestas */
  get spec() {
    const u = this.up, key = this.hull + !!u.bodega + !!u.tanque + !!u.motor + !!u.casco; if (key === this.key) return this.cache;
    const s = SPECS[this.hull]; this.key = key;
    return (this.cache = { ...s, dry: s.dry * (u.casco ? 0.8 : 1), hold: s.hold * (u.bodega ? 1.6 : 1), o2: s.o2 * (u.tanque ? 2 : 1), g: s.g * (u.motor ? 1.3 : 1) });
  }
  fill() { this.fit = { motor: true, tanque: true, oxigeno: true }; this.fuel = this.spec.fuel; this.o2 = this.spec.o2; this.cargo = {}; }
  strip() { this.fit = { motor: false, tanque: false, oxigeno: false }; this.fuel = this.o2 = 0; this.cargo = {}; }
  /** Cambia de casco conservando qué tan llenos están los tanques */
  swap(hull) { const f = this.fuel / this.spec.fuel, o = this.o2 / this.spec.o2; this.hull = hull; this.fuel = f * this.spec.fuel; this.o2 = o * this.spec.o2; for (const k in this.cargo) this.cargo[k] = Math.min(this.cargo[k], this.spec.hold); }
  get load() { return Object.values(this.cargo).reduce((a, b) => a + b, 0); }
  get mass() { return this.spec.dry + this.fuel + this.load; }
  get ready() { return PARTS.every((p) => this.fit[p]) && this.fuel > this.spec.fuel * 0.99 && this.o2 > this.spec.o2 * 0.99; }
  /** Cuánto puede cambiar de velocidad con lo que queda (ecuación de Tsiolkovski), km/s */
  get dv() { return ENGINE.ve * Math.log(this.mass / (this.mass - this.fuel)); }
  get accel() { return this.fit.motor && this.fuel > 0 ? this.spec.g * G0 : 0; }
  /** Empuje a máxima aceleración, en kN */
  get thrust() { return this.mass * this.spec.g * G0 * 1000; }
  get days() { return this.o2 / (O2_DAY * this.crew); }
  burn(dv) { this.fuel = Math.max(0, this.fuel - this.mass * (1 - Math.exp(-dv / ENGINE.ve))); }
  breathe(sec) { this.o2 = Math.max(0, this.o2 - sec / 86400 * O2_DAY * this.crew); }
  store(what, t) { const n = Math.max(0, Math.min(t, this.spec.hold - this.load)); if (!n) return 0; this.cargo[what] = (this.cargo[what] || 0) + n; return n; }
  /** Electrólisis: una tonelada de agua da 889 kg de oxígeno */
  iceToO2() { const kg = Math.min(this.spec.o2 - this.o2, (this.cargo.hielo || 0) * 889); this.o2 += kg; this.cargo.hielo = (this.cargo.hielo || 0) - kg / 889; return kg; }
  save() { return { hull: this.hull, fit: this.fit, fuel: this.fuel, o2: this.o2, cargo: this.cargo, up: this.up }; }
  restore(o) { this.up = { ...o?.up }; this.fill(); if (!o || !SPECS[o.hull]) return; Object.assign(this, { hull: o.hull, fit: { ...this.fit, ...o.fit }, fuel: +o.fuel || 0, o2: +o.o2 || 0, cargo: { ...o.cargo } }); }
}
