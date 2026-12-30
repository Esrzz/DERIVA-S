// Taller de a bordo: pocas máquinas, energía limitada y reglas que las prenden solas. También las mejoras de la nave.
import { GOODS } from './resources.js';

const EPS = 1e-9, STEP = 0.05; // horas
/** kW · toneladas por hora de entrada y de salida. levels: opciones de la regla automática */
export const SHOP = {
  electro: { name: 'Electrolizador', use: 30, in: { hielo: 0.0054 }, text: 'Hielo → oxígeno para respirar', levels: [50, 70, 90], rule: (v) => `Mantener el oxígeno en ${v} %`, unit: '%' },
  horno: { name: 'Fundidora', use: 45, in: { regolito: 0.027 }, out: { metal: 0.0054 }, o2: 1.8, text: 'Regolito → metal y algo de oxígeno', levels: [50, 200, 500], rule: (v) => `Fundir hasta tener ${v} kg de metal`, unit: 'kg' },
  cargador: { name: 'Cargador de sondas', use: 30, text: 'Recarga las baterías de las sondas acopladas', levels: [100], rule: () => 'Cargar apenas se acoplan', unit: '%' },
};
const O2_RATE = 4.8; // kg por hora del electrolizador
export const BASE_POWER = 60;

/** cost: toneladas de cada recurso */
export const UPGRADES = {
  generador: { name: 'Segundo generador', text: '+40 kW para el taller', cost: { metal: 0.025 } },
  baterias: { name: 'Baterías de azufre', text: 'Las sondas cargan el doble de rápido', cost: { azufre: 0.12, metal: 0.05 } },
  bodega: { name: 'Bodega ampliada', text: '+60 % de carga', cost: { metal: 0.3, titanio: 0.05 } },
  taladro: { name: 'Brocas de titanio', text: 'Las sondas extraen un 60 % más rápido', cost: { titanio: 0.08, metal: 0.1 } },
  tanque: { name: 'Tanque de oxígeno presurizado', text: 'El doble de días de oxígeno', cost: { metal: 0.15, nitrogeno: 0.04 } },
  casco: { name: 'Casco compuesto', text: 'La nave pesa un 20 % menos: rinde más el combustible', cost: { co2: 0.3, metano: 0.2 } },
  motor: { name: 'Inyector de helio-3', text: '+30 % de aceleración', cost: { helio3: 0.001, hidrogeno: 0.1, titanio: 0.1 } },
};
export const canPay = (craft, cost) => Object.entries(cost).every(([k, t]) => (craft.cargo[k] || 0) + EPS >= t);
export function pay(craft, cost) { if (!canPay(craft, cost)) return false; for (const k in cost) { craft.cargo[k] -= cost[k]; if (craft.cargo[k] < 1e-6) delete craft.cargo[k]; } return true; }

export class Works {
  constructor(o) {
    this.set = Object.fromEntries(Object.keys(SHOP).map((id) => [id, { mode: id === 'cargador' ? 'auto' : 'off', level: SHOP[id].levels.at(-1) }]));
    this.order = Object.keys(SHOP); if (o) { for (const id in this.set) Object.assign(this.set[id], o.set?.[id]); if (o.order?.length === this.order.length) this.order = [...o.order]; }
  }
  save() { return { set: this.set, order: this.order }; }
  supply(craft) { return BASE_POWER + (craft.up?.generador ? 40 : 0); }
  first(id) { this.order = [id, ...this.order.filter((x) => x !== id)]; }
  /** Qué hace cada máquina ahora: {k, why, load}. need: horas-kW que piden las sondas acopladas */
  rates(craft, need = 0) {
    const k = {}, why = {}; let left = this.supply(craft), load = 0;
    for (const id of this.order) {
      const m = SHOP[id], s = this.set[id], o2 = craft.o2 / craft.spec.o2; k[id] = 0;
      if (s.mode === 'off') { why[id] = 'Apagada'; continue; }
      if (s.mode === 'auto') {
        if (id === 'electro' && (s.run ? o2 >= Math.min(0.995, s.level / 100 + 0.05) : o2 >= s.level / 100)) { s.run = false; why[id] = 'En espera: hay oxígeno de sobra'; continue; }
        if (id === 'horno' && (craft.cargo.metal || 0) * 1000 >= s.level - 1e-6) { why[id] = 'En espera: ya hay metal'; continue; }
      }
      if (id === 'electro' && o2 >= 0.9999) { why[id] = 'Tanque lleno'; continue; }
      if (id === 'cargador' && need <= EPS) { why[id] = 'Sin sondas para cargar'; continue; }
      const lack = Object.keys(m.in || {}).find((r) => (craft.cargo[r] || 0) <= 1e-6); if (lack) { why[id] = `Falta ${GOODS[lack].name.toLowerCase()}`; continue; }
      s.run = true; k[id] = Math.min(1, left / m.use); left -= k[id] * m.use; load += k[id] * m.use;
      if (k[id] < 0.999) why[id] = k[id] > 0 ? 'Falta energía' : 'Sin energía';
    }
    return { k, why, load };
  }
  /** Avanza h horas. charge(kWh) → reparte energía a las sondas; need() → la que falta */
  run(h, craft, fleet) {
    for (let i = 0; h > EPS && i < 4000; i++) {
      const dt = Math.min(h, STEP); h -= dt; const { k } = this.rates(craft, fleet?.need() || 0);
      const part = (id) => { let f = k[id] * dt; for (const [r, v] of Object.entries(SHOP[id].in || {})) f = Math.min(f, (craft.cargo[r] || 0) / v); return f; }; // horas a pleno
      const take = (id, f) => { for (const [r, v] of Object.entries(SHOP[id].in)) { craft.cargo[r] -= v * f; if (craft.cargo[r] < 1e-7) delete craft.cargo[r]; } };
      if (k.electro) { const f = Math.min(part('electro'), (craft.spec.o2 - craft.o2) / O2_RATE); take('electro', f); craft.o2 += f * O2_RATE; }
      if (k.horno) { const f = part('horno'); take('horno', f); craft.cargo.metal = (craft.cargo.metal || 0) + SHOP.horno.out.metal * f; craft.o2 = Math.min(craft.spec.o2, craft.o2 + SHOP.horno.o2 * f); }
      if (k.cargador) fleet.charge(k.cargador * SHOP.cargador.use * dt * (craft.up?.baterias ? 2 : 1));
    }
  }
}
