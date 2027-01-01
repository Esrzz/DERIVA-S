// Producción de a bordo: las máquinas del plano trabajan si les llega energía y materiales por tubo o caño. Lo que traen las sondas pasa del módulo al depósito. También las mejoras.
import { goodName } from './resources.js';
import { MACH, LINES, GASES } from './deck.js';

const EPS = 1e-9, STEP = 0.05; // horas

/** cost: toneladas de cada recurso */
export const UPGRADES = {
  baterias: { name: 'Baterías de azufre', text: 'Las sondas cargan el doble de rápido', cost: { azufre: 0.12, metal: 0.05 } },
  taladro: { name: 'Taladros de titanio', text: 'Todas las sondas extraen un 60 % más rápido', cost: { titanio: 0.08, metal: 0.1 } },
  tanque: { name: 'Oxígeno presurizado', text: 'El oxígeno dura el doble', cost: { placas: 0.15, nitrogeno: 0.04 } },
  casco: { name: 'Casco compuesto', text: 'La nave pesa un 20 % menos: rinde más el combustible', cost: { co2: 0.1, metano: 0.03 } },
  motor: { name: 'Inyector de helio-3', text: '+30 % de empuje', cost: { helio3: 0.02, bobinas: 0.1, titanio: 0.1 } },
};
/** El motor que abre las estrellas: cuatro etapas, armadas en órbita y en orden. La trampa de antimateria es una idea real; su costo es del juego (**) */
export const STAGES = {
  armazon: { name: 'Armazón', text: 'Una jaula de titanio alrededor de cada motor', cost: { placas: 2, titanio: 0.5 } },
  bobinas: { name: 'Bobinas magnéticas', text: 'Guían un chorro que ningún metal aguanta', cost: { bobinas: 0.8, circuitos: 0.15, metal: 0.5 } },
  capsulas: { name: 'Cápsulas de viaje', text: 'Aguantan el salto entre estrellas sin gastar oxígeno (**)', cost: { placas: 0.3, circuitos: 0.1, nitrogeno: 0.3 } },
  trampa: { name: 'Trampa de antimateria', text: 'Helio-3 y deuterio para encenderla y mantenerla fría', cost: { titanio: 0.5, circuitos: 0.1, helio3: 0.1, deuterio: 0.5 } },
};
/** Modo de prueba (?dev + F12): todo lo que se construye sale gratis */
export const creative = { on: false };
export const canPay = (craft, cost) => creative.on || Object.entries(cost).every(([k, t]) => (craft.cargo[k] || 0) + EPS >= t);
export function pay(craft, cost) { if (creative.on) return true; if (!canPay(craft, cost)) return false; for (const k in cost) { craft.cargo[k] -= cost[k]; if (craft.cargo[k] < 1e-6) delete craft.cargo[k]; } return true; }

export const machines = (deck) => deck.items.filter((m) => MACH[m.kind].use);
const kgIn = (craft, r) => (craft.cargo[r] || 0) * 1000, low = (s) => s.toLowerCase();
const HOLD = ['cargador'];
/** Lo que hace una máquina ahora: {name, in, out}. Las que eligen receta sola toman la primera que tiene material y todavía hace falta */
export function recipe(m, craft) {
  const D = MACH[m.kind]; if (!D.recipes) return D; if (m.recipe && D.recipes[m.recipe]) return D.recipes[m.recipe];
  const list = Object.values(D.recipes).filter((R) => Object.keys(R.in).every((r) => kgIn(craft, r) > 1e-3));
  if (list[0]?.share) { // piezas en proporción: sigue con la más atrasada, sin cambiar a cada rato
    const have = (R) => kgIn(craft, Object.keys(R.out)[0]) / R.share, open = list.filter((R) => m.mode !== 'auto' || short(m, craft, R)), next = (open.length ? open : list).reduce((a, b) => (have(b) < have(a) ? b : a)), now = open.find((R) => R.name === m.now);
    if (!now || have(now) > have(next) + 10) m.now = next.name; return now && m.now === now.name ? now : next;
  }
  return list.find((R) => m.mode !== 'auto' || short(m, craft, R)) || list[0] || null;
}
/** ¿Todavía falta algún producto para llegar al nivel pedido? */
const short = (m, craft, R) => Object.keys(R.out).some((r) => r !== 'oxigeno' && r !== 'hielo' && kgIn(craft, r) < m.level * (R.share || 1) - 1e-6);
/** Con el hidrógeno conectado y lugar en el depósito, el electrolizador sigue y larga afuera el oxígeno que sobra */
const vents = (m, craft) => craft.deck.links(m).some((l) => l.res === 'hidrogeno' && l.ok) && craft.spec.hold - craft.load > 1e-6;
const toTank = (craft, l) => l.res === 'deuterio' && craft.deck.grid('cano')[l.net]?.fuel;
/** Por qué no quiere trabajar ahora. '' si está lista */
function idle(m, craft, need, R) {
  const D = MACH[m.kind], o2 = craft.o2 / craft.spec.o2; if (m.mode === 'off') return 'Apagada';
  const links = craft.deck.links(m), cut = links.find((l) => !l.ok && !l.opt); if (cut) return cut.why;
  if (m.kind === 'electro' && o2 >= 0.9999 && (m.mode === 'auto' || !vents(m, craft))) return 'Tanque lleno';
  const shut = links.find((l) => l.ok && l.from && !l.from.some((x) => x.mode !== 'off')); if (shut) return `Falta ${low(goodName(shut.res))}: la máquina que lo hace está apagada`;
  if (m.kind === 'cargador') return need <= EPS ? 'Sin sondas para cargar' : '';
  const stuck = (l) => l.some((r) => craft.bay[r] > 1e-6) && !hauls(craft); if (!R) return stuck(Object.values(D.recipes).flatMap((x) => Object.keys(x.in))) ? STUCK : D.recipes.regolito ? 'Falta mineral: traelo con una sonda' : 'Falta material';
  const lack = Object.keys(R.in).find((r) => (craft.cargo[r] || 0) <= 1e-6); if (lack && stuck([lack])) return STUCK; if (lack) return `Falta ${low(goodName(lack))}`;
  if (m.kind === 'separador' && links.some((l) => toTank(craft, l))) { if (craft.fuel >= craft.spec.fuel - 1e-6) return 'Tanque lleno'; } else if (m.mode === 'auto' && m.kind !== 'electro' && !short(m, craft, R)) return `En espera: ya hay ${m.level} kg de ${low(goodName(Object.keys(R.out)[0]))}`;
  if (m.mode === 'auto' && m.kind === 'electro' && (m.run ? o2 >= Math.min(0.995, m.level / 100 + 0.05) : o2 >= m.level / 100)) return 'En espera: hay oxígeno de sobra';
  const net = Object.entries(R.out).filter(([r]) => r !== 'oxigeno').reduce((a, [, t]) => a + t, 0) - Object.values(R.in).reduce((a, b) => a + b, 0); if (net > 0 && craft.spec.hold - craft.load < 1e-6) return 'Depósito lleno';
  return '';
}
export const HAUL = 1.2; // t/h por cada boca de descarga (**)
const STUCK = 'El material quedó en el módulo de sonda: falta un tubo hasta el depósito';
/** Bocas de descarga unidas al depósito */
const hauls = (craft) => craft.deck.items.filter((m) => m.kind === 'boca' && craft.deck.links(m)[0].ok).length;
const linkOf = (links, r) => links.find((l) => l.dir === 'out' && (l.res === r || (l.res === '#out' && !GASES.has(r))));
/**
 * Qué hace cada máquina ahora. k: 0 a 1 · why: qué la frena · rec: receta · bat: kW que entran (+) o salen (−) de cada batería
 * nets: por cable, {supply: kW de generadores, load, extra: kW de baterías}. need: kWh que piden las sondas acopladas · haul: t/h que pasan del módulo de sonda al depósito
 */
export function rates(craft, need = 0) {
  const deck = craft.deck, all = machines(deck), k = {}, why = {}, rec = {}, bat = {}, grid = deck.grid('cable'), net = (m) => nets[deck.links(m)[0].net], cool = craft.cool ?? 1;
  const nets = grid.map((n) => ({ supply: n.supply, extra: 0, load: 0, want: 0, store: n.store }));
  const on = all.filter((m) => { k[m.id] = 0; const R = recipe(m, craft), w = idle(m, craft, need, R); rec[m.id] = R; if (w) { why[m.id] = w; if (m.mode === 'auto') m.run = false; } return !w; }), top = {};
  for (const m of on) { const clog = deck.faults.some((f) => f.item === m.id); top[m.id] = cool * (clog ? 0.4 : 1); if (top[m.id] < 0.999) why[m.id] = cool < 0.999 ? 'Demasiado calor: faltan radiadores' : 'Filtro tapado'; net(m).want += MACH[m.kind].use * top[m.id]; }
  for (const n of nets) { const can = n.store.reduce((a, b) => a + (b.kwh > 1e-6 ? MACH.bateria.power : 0), 0); n.extra = Math.min(Math.max(0, n.want - n.supply), can); }
  for (const m of on) {
    const n = net(m), D = MACH[m.kind], full = n.supply + n.extra;
    m.run = true; k[m.id] = Math.min(top[m.id], Math.max(0, full - n.load) / D.use); n.load += k[m.id] * D.use;
    if (k[m.id] < top[m.id] - 1e-3) why[m.id] = k[m.id] > 0 ? 'Falta energía' : 'Sin energía';
  }
  for (const n of nets) { // las baterías ponen lo que falta o guardan lo que sobra
    const live = n.store.filter((b) => b.kwh > 1e-6), room = n.store.filter((b) => b.kwh < MACH.bateria.store - 1e-6), out = Math.max(0, n.load - n.supply), spare = Math.max(0, n.supply - n.load);
    for (const b of n.store) bat[b.id] = 0; if (out > 1e-6) for (const b of live) bat[b.id] = -out / live.length; else for (const b of room) bat[b.id] = Math.min(MACH.bateria.power, spare / room.length);
  }
  for (const line of ['cano', 'tubo']) { // un caño o un tubo tiene un caudal máximo
    const flow = {}, mine = (m) => deck.links(m).filter((l) => l.line === line && l.ok), kg = (m, l) => { const T = rec[m.id][l.dir] || {}; return (l.res[0] === '#' ? Object.entries(T).reduce((a, [r, t]) => a + (GASES.has(r) ? 0 : t), 0) : T[l.res] || 0) * 1000; };
    for (const m of on) for (const l of mine(m)) flow[l.net] = (flow[l.net] || 0) + k[m.id] * kg(m, l);
    for (const m of on) for (const l of mine(m)) { const f = LINES[line].cap / flow[l.net]; if (f < 0.999 && k[m.id] * f < k[m.id]) { k[m.id] *= f; why[m.id] = `${line === 'cano' ? 'El caño' : 'El tubo'} no da abasto`; } }
  }
  return { k, why, rec, bat, nets, haul: craft.wait > 1e-6 && craft.spec.hold - craft.load > 1e-6 ? HAUL * hauls(craft) : 0, load: nets.reduce((a, n) => a + n.load, 0), supply: nets.reduce((a, n) => a + n.supply, 0) };
}
/** Saldo de cada recurso ahora, en t/h: {recurso: {in: lo que se hace, out: lo que se gasta}} */
export function flows(craft, need = 0, r = rates(craft, need)) {
  const F = {}, at = (g) => (F[g] ||= { in: 0, out: 0 });
  for (const m of machines(craft.deck)) { const k = r.k[m.id], R = r.rec[m.id]; if (!k || !R || HOLD.includes(m.kind)) continue; const links = craft.deck.links(m); for (const g in R.in) at(g).out += R.in[g] * k; for (const g in R.out) if (linkOf(links, g)?.ok) at(g).in += R.out[g] * k; }
  return F;
}
/** Lo que más frena a la fábrica ahora: {why, m, kind}. null si todo anda */
export function bottleneck(craft, r) {
  const on = machines(craft.deck).filter((m) => m.mode !== 'off' && r.why[m.id] && !/^(En espera|Tanque lleno|Sin sondas)/.test(r.why[m.id])); if (!on.length) return null;
  const score = (m) => (/calor/.test(r.why[m.id]) ? 5 : /energía|kW/.test(r.why[m.id]) ? 4 : /Avería|Filtro|Llave/.test(r.why[m.id]) ? 6 : /^Falta (un|el)|no llega|mezcla/.test(r.why[m.id]) ? 3 : 2); const m = on.sort((a, b) => score(b) - score(a))[0]; return { m, why: r.why[m.id], n: on.filter((x) => r.why[x.id] === r.why[m.id]).length };
}
const HOUR = 24; // horas de historia que guarda el tablero
/** Avanza h horas. fleet: need() y charge(kWh) */
export function run(h, craft, fleet) {
  const deck = craft.deck, busy = machines(deck).some((m) => m.mode !== 'off') || deck.items.some((m) => m.kind === 'bateria'), leak = deck.faults.some((f) => f.kind === 'fuga' && f.o2);
  record(craft, h); if (craft.wait > 0) unload(craft, h); if (!busy && craft.temp <= 21.001 && !leak) return;
  for (let i = 0; h > EPS && i < 4000; i++) {
    const dt = Math.min(h, STEP), { k, rec, bat, load } = rates(craft, fleet?.need() || 0); h -= dt; craft.warm(dt, load); if (leak) craft.o2 = Math.max(0, craft.o2 - 0.15 * dt);
    for (const m of deck.items) if (m.kind === 'bateria' && bat[m.id]) m.kwh = Math.min(MACH.bateria.store, Math.max(0, (m.kwh || 0) + bat[m.id] * dt));
    for (const m of machines(deck)) {
      const D = MACH[m.kind], R = rec[m.id]; let f = k[m.id] * dt; if (!f) continue; m.wear = (m.wear || 0) + f; // horas a pleno
      if (m.kind === 'cargador') { fleet.charge(f * D.use * (craft.up?.baterias ? 2 : 1)); continue; }
      const links = deck.links(m);
      for (const r in R.in) f = Math.min(f, (craft.cargo[r] || 0) / R.in[r]);
      if (m.kind === 'electro' && !(m.mode === 'on' && vents(m, craft))) f = Math.min(f, (craft.spec.o2 - craft.o2) / 1000 / D.out.oxigeno);
      for (const r in R.in) { craft.cargo[r] -= R.in[r] * f; if (craft.cargo[r] < 1e-7) delete craft.cargo[r]; }
      for (const r in R.out) { // lo que no tiene por dónde salir se ventea al espacio
        const l = linkOf(links, r), t = R.out[r] * f; if (!l?.ok) continue;
        if (r === 'oxigeno') craft.o2 = Math.min(craft.spec.o2, craft.o2 + t * 1000); else if (toTank(craft, l)) craft.refuel(t); else craft.store(r, t);
      }
    }
  }
}
/** El tubo se lleva lo que espera en el módulo, un material atrás de otro */
export function unload(craft, h) { let t = HAUL * hauls(craft) * h; for (const r in craft.bay) { const n = craft.store(r, Math.min(t, craft.bay[r])); craft.bay[r] -= n; t -= n; if (craft.bay[r] < 1e-7) delete craft.bay[r]; if (t <= EPS) break; } }
/** Guarda cuánto hay de cada cosa una vez por hora, para los gráficos */
function record(craft, h) { const H = craft.hist ||= { t: 1, rows: [] }; H.t += h; if (H.t < 1) return; H.t %= 1; H.rows.push({ ...craft.cargo }); if (H.rows.length > HOUR) H.rows.shift(); }
