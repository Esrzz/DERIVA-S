// Puesto automático: máquinas que extraen y procesan solas, con energía y depósitos limitados.
// Trabaja por caudales y salta de evento en evento (algo se llena o se vacía): produce igual si estás mirando o a mitad de un viaje.
export const RES = { hielo: 'Hielo', regolito: 'Regolito', metal: 'Metal', oxigeno: 'Oxígeno' };
/** Toneladas por hora · kW · cost: metal (t) para construir otra. Consumos provisorios, del orden de los equipos reales */
export const MACHINES = {
  reactor: { name: 'Reactor', power: 400, cost: 0.12, text: 'Da 400 kW' },
  extractor: { name: 'Extractor de hielo', use: 40, out: { hielo: 0.4 }, cost: 0.05, text: 'Suelo → hielo' },
  excavadora: { name: 'Excavadora', use: 30, out: { regolito: 0.3 }, cost: 0.05, text: 'Suelo → regolito' },
  fundidora: { name: 'Fundidora', use: 250, in: { regolito: 0.15 }, out: { metal: 0.03, oxigeno: 0.01 }, cost: 0.08, text: 'Regolito → metal + oxígeno' },
  electrolizador: { name: 'Planta de oxígeno', use: 200, in: { hielo: 0.04 }, out: { oxigeno: 0.0355 }, cost: 0.06, text: 'Hielo → oxígeno' },
  deposito: { name: 'Depósito', space: 2, cost: 0.04, text: '+2 t de cada recurso' },
};
export const KIT = { reactor: 1, extractor: 1, excavadora: 1, fundidora: 1, deposito: 1 }; // lo que trae la nave la primera vez
const ORDER = ['extractor', 'excavadora', 'fundidora', 'electrolizador'], EPS = 1e-9;

export class Outpost {
  constructor(o) { this.kit = { ...KIT }; this.count = {}; this.stock = { hielo: 0, regolito: 0, metal: 0, oxigeno: 0 }; this.auto = true; this.dir = null; this.hours = 0; if (o) this.restore(o); }
  get built() { return Object.values(this.count).reduce((a, b) => a + b, 0); }
  get limit() { return 0.5 + (this.count.deposito || 0) * MACHINES.deposito.space; }
  get supply() { return (this.count.reactor || 0) * MACHINES.reactor.power; }
  can(id) { return this.kit[id] > 0 || this.stock.metal + EPS >= MACHINES[id].cost; }
  build(id) {
    if (!this.can(id)) return false;
    if (this.kit[id] > 0) this.kit[id]--; else this.stock.metal -= MACHINES[id].cost;
    this.count[id] = (this.count[id] || 0) + 1; return true;
  }
  /** Qué hace cada máquina ahora: k de 0 a 1, con el motivo si no llega; y el saldo de cada recurso (t/h) */
  rates() {
    const k = {}, why = {}, L = this.limit, S = this.stock;
    for (const id of ORDER) if (this.count[id]) k[id] = this.supply ? 1 : 0;
    let net = {}, load = 0;
    const flows = () => { const a = {}, b = {}; for (const id in k) for (const [t, sign] of [['out', a], ['in', b]]) for (const [r, v] of Object.entries(MACHINES[id][t] || {})) sign[r] = (sign[r] || 0) + v * this.count[id] * k[id]; return [a, b]; };
    for (let pass = 0; pass < 24; pass++) { // cada vuelta solo baja: converge
      for (const id in k) {
        const m = MACHINES[id];
        for (const r in m.in) if (S[r] <= EPS) { const [a, b] = flows(), f = b[r] > EPS ? (a[r] || 0) / b[r] : 1; if (f < 1 - 1e-6) { k[id] *= f; why[id] = `Falta ${RES[r].toLowerCase()}`; } }
        // con dos productos, sigue mientras alguno entre; lo que sobra se descarta
        const outs = Object.keys(m.out), full = outs.filter((r) => S[r] >= L - EPS);
        if (full.length === outs.length) { let f = 0; const [a, b] = flows(); for (const r of outs) f = Math.max(f, a[r] > EPS ? (b[r] || 0) / a[r] : 1); if (f < 1 - 1e-6) { k[id] *= f; why[id] = 'Depósito lleno'; } }
      }
      load = 0; for (const id in k) load += MACHINES[id].use * this.count[id] * k[id];
      if (load > this.supply + 1e-6) { const f = this.supply / load; for (const id in k) { k[id] *= f; why[id] ||= 'Falta energía'; } }
    }
    for (const id in k) if (!this.supply) why[id] = 'Sin energía'; else if (k[id] > 0.995) delete why[id];
    load = 0; for (const id in k) load += MACHINES[id].use * this.count[id] * k[id];
    const [a, b] = flows(); for (const r in RES) { net[r] = (a[r] || 0) - (b[r] || 0); if (net[r] > 0 && S[r] >= L - EPS) net[r] = 0; } // lo que no entra se descarta
    return { k, why, net, load };
  }
  /** Avanza `h` horas. Devuelve lo producido neto */
  run(h) {
    this.hours += h;
    for (let i = 0; h > EPS && i < 400; i++) {
      const { net } = this.rates(), L = this.limit; let step = h;
      for (const r in RES) { const v = net[r], s = this.stock[r]; if (v > EPS && s < L - EPS) step = Math.min(step, (L - s) / v); else if (v < -EPS && s > EPS) step = Math.min(step, s / -v); }
      step = Math.max(step, 1e-6);
      for (const r in RES) { const s = this.stock[r]; this.stock[r] = Math.max(0, net[r] > 0 ? Math.max(s, Math.min(L, s + net[r] * step)) : s + net[r] * step); }
      h -= step;
    }
  }
  /** Horas hasta que se llene o se vacíe algo (Infinity: estable) */
  next() { const { net } = this.rates(), L = this.limit; let best = { h: Infinity }; for (const r in RES) { const v = net[r], s = this.stock[r], h = v > EPS && s < L - EPS ? (L - s) / v : v < -EPS && s > EPS ? s / -v : Infinity; if (h < best.h) best = { h, r, full: v > 0 }; } return best; }
  save() { const { kit, count, stock, auto, dir } = this; return { kit, count, stock, auto, dir }; }
  restore(o) { Object.assign(this, { kit: { ...o.kit }, count: { ...o.count }, stock: { ...this.stock, ...o.stock }, auto: o.auto !== false, dir: o.dir || null }); }
}
