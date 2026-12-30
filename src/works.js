// Taller de a bordo: las máquinas del plano trabajan si les llega energía por cable y materiales por tubo o caño. También las mejoras.
import { GOODS } from './resources.js';
import { MACH, LINES } from './deck.js';

const EPS = 1e-9, STEP = 0.05; // horas

/** cost: toneladas de cada recurso */
export const UPGRADES = {
  baterias: { name: 'Baterías de azufre', text: 'Las sondas cargan el doble de rápido', cost: { azufre: 0.12, metal: 0.05 } },
  taladro: { name: 'Brocas de titanio', text: 'Las sondas extraen un 60 % más rápido', cost: { titanio: 0.08, metal: 0.1 } },
  tanque: { name: 'Oxígeno presurizado', text: 'El doble de días de oxígeno', cost: { metal: 0.15, nitrogeno: 0.04 } },
  casco: { name: 'Casco compuesto', text: 'La nave pesa un 20 % menos: rinde más el combustible', cost: { co2: 0.1, metano: 0.03 } },
  motor: { name: 'Inyector de helio-3', text: '+30 % de aceleración', cost: { helio3: 0.001, hidrogeno: 0.1, titanio: 0.1 } },
};
export const canPay = (craft, cost) => Object.entries(cost).every(([k, t]) => (craft.cargo[k] || 0) + EPS >= t);
export function pay(craft, cost) { if (!canPay(craft, cost)) return false; for (const k in cost) { craft.cargo[k] -= cost[k]; if (craft.cargo[k] < 1e-6) delete craft.cargo[k]; } return true; }

export const machines = (deck) => deck.items.filter((m) => MACH[m.kind].use);
/** Con el hidrógeno conectado y lugar en la bodega, el electrolizador sigue y larga afuera el oxígeno que sobra */
const vents = (m, craft) => craft.deck.links(m).some((l) => l.res === 'hidrogeno' && l.ok) && craft.spec.hold - craft.load > 1e-6;
/** Por qué no quiere trabajar ahora. '' si está lista */
function idle(m, craft, need) {
  const D = MACH[m.kind], o2 = craft.o2 / craft.spec.o2, kg = (r) => (craft.cargo[r] || 0) * 1000;
  if (m.mode === 'off') return 'Apagada';
  const cut = craft.deck.links(m).find((l) => !l.ok && !l.opt); if (cut) return cut.why;
  if (m.kind === 'electro' && o2 >= 0.9999 && (m.mode === 'auto' || !vents(m, craft))) return 'Tanque lleno';
  const shut = craft.deck.links(m).find((l) => l.ok && l.from && !l.from.some((x) => x.mode !== 'off')); if (shut) return `Falta ${GOODS[shut.res].name.toLowerCase()}: la máquina que lo hace está apagada`;
  if (m.mode === 'auto') {
    if (m.kind === 'electro' && (m.run ? o2 >= Math.min(0.995, m.level / 100 + 0.05) : o2 >= m.level / 100)) return 'En espera: hay oxígeno de sobra';
    if (m.kind === 'horno' && kg('metal') >= m.level - 1e-6) return 'En espera: ya hay metal';
    if (m.kind === 'sabatier' && kg('metano') >= m.level - 1e-6) return 'En espera: ya hay metano';
  }
  if (m.kind === 'cargador' && need <= EPS) return 'Sin sondas para cargar';
  const lack = Object.keys(D.in || {}).find((r) => (craft.cargo[r] || 0) <= 1e-6); return lack ? `Falta ${GOODS[lack].name.toLowerCase()}` : '';
}
/** Qué hace cada máquina ahora. k: 0 a 1 · why: qué la frena · load y supply: kW · nets: por cable, {supply, load, tight: llega al máximo del cable}. need: kWh que piden las sondas acopladas */
export function rates(craft, need = 0) {
  const deck = craft.deck, all = machines(deck), k = {}, why = {}, nets = deck.grid('cable').map((n) => ({ supply: Math.min(n.supply, LINES.cable.cap), load: 0, tight: n.supply > LINES.cable.cap })), net = (m) => nets[deck.links(m)[0].net];
  const on = all.filter((m) => { k[m.id] = 0; const w = idle(m, craft, need); if (w) { why[m.id] = w; if (m.mode === 'auto') m.run = false; } return !w; });
  for (const m of on) {
    const n = net(m), D = MACH[m.kind];
    m.run = true; k[m.id] = Math.min(1, Math.max(0, n.supply - n.load) / D.use); n.load += k[m.id] * D.use;
    if (k[m.id] < 0.999) why[m.id] = n.tight ? `El cable no lleva más de ${LINES.cable.cap} kW: tendé otro aparte` : k[m.id] > 0 ? 'Falta energía' : 'Sin energía';
  }
  for (const line of ['cano', 'tubo']) { // un caño o un tubo tiene un caudal máximo
    const flow = {}, mine = (m) => deck.links(m).filter((l) => l.line === line && l.ok), kg = (m, l) => (MACH[m.kind][l.dir][l.res] || 0) * 1000;
    for (const m of on) for (const l of mine(m)) flow[l.net] = (flow[l.net] || 0) + k[m.id] * kg(m, l);
    for (const m of on) for (const l of mine(m)) { const f = LINES[line].cap / flow[l.net]; if (f < 0.999 && k[m.id] * f < k[m.id]) { k[m.id] *= f; why[m.id] = `${line === 'cano' ? 'El caño' : 'El tubo'} no da abasto`; } }
  }
  return { k, why, nets, load: nets.reduce((a, n) => a + n.load, 0), supply: nets.reduce((a, n) => a + n.supply, 0) };
}
/** Avanza h horas. fleet: need() y charge(kWh) */
export function run(h, craft, fleet) {
  if (!machines(craft.deck).some((m) => m.mode !== 'off')) return;
  for (let i = 0; h > EPS && i < 4000; i++) {
    const dt = Math.min(h, STEP), { k } = rates(craft, fleet?.need() || 0); h -= dt;
    for (const m of machines(craft.deck)) {
      const D = MACH[m.kind]; let f = k[m.id] * dt; if (!f) continue; // horas a pleno
      if (m.kind === 'cargador') { fleet.charge(f * D.use * (craft.up?.baterias ? 2 : 1)); continue; }
      for (const r in D.in) f = Math.min(f, (craft.cargo[r] || 0) / D.in[r]);
      if (m.kind === 'electro' && !(m.mode === 'on' && vents(m, craft))) f = Math.min(f, (craft.spec.o2 - craft.o2) / 1000 / D.out.oxigeno);
      for (const r in D.in) { craft.cargo[r] -= D.in[r] * f; if (craft.cargo[r] < 1e-7) delete craft.cargo[r]; }
      for (const l of craft.deck.links(m)) if (l.dir === 'out' && l.ok) { // lo que no tiene por dónde salir se ventea al espacio
        const t = D.out[l.res] * f; if (l.res === 'oxigeno') craft.o2 = Math.min(craft.spec.o2, craft.o2 + t * 1000); else craft.store(l.res, t);
      }
    }
  }
}
