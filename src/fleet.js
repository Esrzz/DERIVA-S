// Sondas: naves chicas que bajan solas a juntar recursos y vuelven. Los tiempos salen de la física de cada mundo.
import { gmOf, surfaceGravity } from './gravity.js';
import { orbitRadius } from './rules.js';
import { isSolid } from './solid.js';
import { GOODS, Survey, sitesOf, yieldOf } from './resources.js';
import { canPay, pay } from './works.js';
import { GASES } from './deck.js';

/** Toneladas de carga · kg/h de extracción · kWh de batería · cost: toneladas · hold: depósito mínimo de la nave madre */
export const DRONES = {
  chingolo: { name: 'Chingolo', cap: 0.5, rate: 100, battery: 60, slots: 1, cost: { metal: 0.08, placas: 0.08, circuitos: 0.015 }, text: 'Baja a lunas y a mundos fríos de poca gravedad' },
  benteveo: { name: 'Benteveo', cap: 3, rate: 400, battery: 240, air: true, heat: true, slots: 2, cost: { placas: 0.5, titanio: 0.2, circuitos: 0.05, bobinas: 0.05, nitrogeno: 0.05 }, text: 'Aguanta calor y gravedad, y junta gas de las atmósferas' },
  carancho: { name: 'Carancho', cap: 12, rate: 1500, battery: 900, air: true, heat: true, giant: true, hold: 20, slots: 3, cost: { placas: 2.5, titanio: 1, circuitos: 0.2, bobinas: 0.3, azufre: 0.5 }, text: 'Cucharea hidrógeno y helio-3 en los planetas gigantes. Pide depósitos por 20 t' },
};
/** Módulos que se ponen y sacan en el hangar. Una vez hechos, sirven para cualquier sonda */
export const MODS = {
  taladro: { name: 'Taladro pesado', text: 'Extrae un 60 % más rápido', cost: { titanio: 0.03, bobinas: 0.01 } },
  tanque: { name: 'Bodega extra', text: 'Carga la mitad más', cost: { placas: 0.06 } },
  escudo: { name: 'Escudo térmico', text: 'Aguanta mundos calientes y de mucha gravedad', cost: { placas: 0.04, silicio: 0.02 } },
  brazo: { name: 'Brazo mecánico', text: 'La broca dura el doble y nunca se rompe', cost: { placas: 0.02, circuitos: 0.006, bobinas: 0.006 } },
};
/** Lo que puede una sonda con sus módulos: lo mismo que DRONES, corregido */
export function statsOf(d) {
  const D = DRONES[d.model], has = (m) => d.mods?.includes(m); return { ...D, cap: D.cap * (has('tanque') ? 1.5 : 1), rate: D.rate * (has('taladro') ? 1.6 : 1) * (d.bit >= 1 ? 0.5 : 1), heat: D.heat || has('escudo'), tough: has('brazo') };
}
const BIT = 0.002; // toneladas de broca por cambio
/** Minutos reales de entrada: Marte, los «siete minutos de terror»; Titán, lo que tardó la Huygens; Venus, las Venera */
const ENTRY = { mars: 7, titan: 147, venus: 60, earth: 7 };
export const PHASES = { caida: 'Bajando de la órbita', entrada: 'Entrada y descenso', trabajo: 'Extrayendo', subida: 'Subiendo', cita: 'Encuentro con tu nave', espera: 'Te espera en órbita' };
const ORDER = ['caida', 'entrada', 'trabajo', 'subida', 'cita'];
const EASY = { hielo: 2 }; // el hielo no se taladra: se derrite con calor y se bombea
const HOLD = 1; // horas que espera tu respuesta
/** Nombre elegido por el jugador: corto y sin signos que rompan los paneles */
export const cleanName = (s) => String(s ?? '').replace(/[<>&"'`{}$\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14).trim();
export const sum = (bag) => Object.values(bag || {}).reduce((a, b) => a + b, 0);

/** Por qué esa sonda (o modelo) no puede ir. '' si puede */
export function blocked(d, b) {
  const m = typeof d === 'string' ? DRONES[d] : statsOf(d), giant = !isSolid(b), g = surfaceGravity(b);
  if (b.kind !== 'body') return 'No hay nada para juntar';
  if (giant) return m.giant ? '' : 'Hace falta una Carancho: es la única que junta en planetas gigantes';
  if (!m.heat && (b.id === 'venus' || b.temp > 420 || b.id === 'mercury')) return 'El calor la destruiría: necesita un escudo térmico o una Benteveo';
  if (!m.heat && g > 5) return 'Demasiada gravedad: necesita un escudo térmico o una Benteveo';
  return '';
}
export const goodsAt = (model, site) => Object.keys({ ...site.ground, ...(DRONES[model].air ? site.air : {}) }).filter((r) => GOODS[r]);

/** Horas de cada etapa para juntar `t` toneladas */
export function schedule(b, d, site, res, t, up = {}) {
  const m = typeof d === 'string' ? DRONES[d] : statsOf(d);
  const gm = gmOf(b), R = b.radius, r = orbitRadius(b), half = (a) => Math.PI * Math.sqrt(a ** 3 / gm) / 3600, v = Math.sqrt(gm / R), giant = !isSolid(b);
  return {
    caida: half((r + R) / 2), entrada: giant ? 0.25 : ENTRY[b.id] ? ENTRY[b.id] / 60 : Math.max(0.05, v / 0.003 / 3600),
    trabajo: t * 1000 / (m.rate * (EASY[res] || 1) * Math.max(1e-6, yieldOf(site, res)) * (up.taladro ? 1.6 : 1)),
    subida: Math.max(0.03, v / 0.008 / 3600), cita: half((r + R) / 2) + 0.5,
  };
}
export const total = (s) => ORDER.reduce((a, p) => a + s[p], 0);

/** Altura (km), velocidad (km/s) y qué está pasando durante la entrada. x: 0 a 1 */
export function telemetry(b, x) {
  const v0 = Math.sqrt(gmOf(b) / b.radius);
  const T = ENTRY[b.id] ? [[0, 125, 1, 'Toca la atmósfera'], [0.12, 70, 0.96, 'Escudo a 1.300 °C, sin señal'], [0.3, 32, 0.62, 'Frena el aire, no el motor'], [0.57, 11, 0.12, 'Se abre el paracaídas'], [0.72, 7, 0.045, 'Suelta el escudo y busca dónde bajar'], [0.88, 2.1, 0.022, 'Motores encendidos'], [0.97, 0.05, 0.002, 'Patas afuera'], [1, 0, 0, 'Suelo']]
    : [[0, 15, 1, 'Enciende el motor para frenar'], [0.5, 9, 0.55, 'Sigue frenando: acá no hay aire que ayude'], [0.8, 2.5, 0.12, 'Busca un lugar llano'], [0.95, 0.15, 0.01, 'Últimos metros'], [1, 0, 0, 'Suelo']];
  let i = 0; while (i < T.length - 2 && x >= T[i + 1][0]) i++;
  const [a, h0, s0, text] = T[i], [c, h1, s1] = T[i + 1], f = Math.min(1, Math.max(0, (x - a) / (c - a)));
  return { alt: h0 + (h1 - h0) * f, speed: v0 * (s0 + (s1 - s0) * f), text };
}

// Decisiones: aparecen a mitad del trabajo. Si no contestás, la sonda elige lo prudente
export const CALLS = {
  veta: { title: 'Encontró algo mejor', text: (d) => `El taladro tocó ${GOODS[d.res].name.toLowerCase()} mucho más puro. ¿Se queda un minuto más?`, yes: 'Que siga un minuto', no: 'Que vuelva como estaba previsto' },
  polvo: { title: 'Se levanta polvo', text: () => 'Se viene una tormenta de polvo. Puede esperar 2 minutos cerrada o volver ya con lo que tiene.', yes: 'Esperar 2 minutos', no: 'Volver ya' },
  broca: { title: 'La broca se calienta', text: () => 'Dio con roca dura. A media marcha tarda más; si insiste, puede romperse y volver con la mitad.', yes: 'Insistir', no: 'Bajar el ritmo' },
};

export class Fleet {
  constructor(o) { this.list = []; this.log = []; this.seq = 0; this.count = 0; this.events = []; this.stock = { ...o?.stock }; this.survey = new Survey(o?.survey); if (o) { Object.assign(this, { list: o.list || [], log: (o.log || []).map((l) => (l.bag ? l : { ...l, bag: { [l.res]: l.t } })), seq: o.seq || 0, count: o.count || 0 }); for (const d of this.list) { d.bag ||= {}; if (typeof d.cargo === 'number') d.cargo = { [d.res]: d.cargo }; if (!o.survey) this.old(d); } } else this.add('chingolo'); }
  save() { const { list, log, seq, count, stock } = this; return { list, log, seq, count, stock, survey: this.survey.save() }; }
  /** Partida anterior a los minerales: lo que juntaba tiene otro nombre, y el mundo donde trabajaba cuenta como escaneado */
  old(d) { const M = { metal: 'hematita', titanio: 'ilmenita', silicio: 'silice', azufre: 'sulfatos' }; if (d.res) { if (d.phase !== 'nave' && d.got > 0) { d.bag[d.res] = (d.bag[d.res] || 0) + d.got; d.got = 0; d.want = 0; } d.res = M[d.res] || d.res; } if (d.order) d.order.res = M[d.order.res] || d.order.res; if (d.body) this.survey.seen[d.body] = 1; }
  add(model, name) { const n = this.list.filter((d) => d.model === model).length + 1; this.list.push({ id: ++this.seq, model, name: cleanName(name) || `${DRONES[model].name} ${n}`, trips: 0, charge: 1, phase: 'nave', cargo: null, bag: {}, mods: [], bit: 0 }); }
  /** Vacío: queda el que tenía */
  rename(d, s) { const n = cleanName(s); if (d && n) d.name = n; return d?.name || ''; }
  get(id) { return this.list.find((d) => d.id === +id); }
  get out() { return this.list.filter((d) => d.phase !== 'nave'); }
  get call() { return this.list.find((d) => d.call) || null; }
  /** kWh que faltan para cargar las sondas acopladas */
  need() { return this.list.reduce((a, d) => a + (d.phase === 'nave' ? (1 - d.charge) * DRONES[d.model].battery : 0), 0); }
  /** Pone o saca un módulo con la sonda en el hangar. Si no hay uno hecho, lo fabrica. Devuelve por qué no se pudo, o '' */
  fit(d, id, craft, free) {
    if (!d || d.phase !== 'nave') return 'Los módulos se cambian en el hangar'; d.mods ||= []; if (d.mods.includes(id)) { d.mods = d.mods.filter((x) => x !== id); this.stock[id] = (this.stock[id] || 0) + 1; return ''; }
    if (d.mods.length >= DRONES[d.model].slots) return 'No quedan lugares: sacá otro módulo'; if (this.stock[id] > 0) this.stock[id]--; else if (!free && !pay(craft, MODS[id].cost)) return 'Faltan materiales'; d.mods.push(id); return '';
  }
  canFit(d, id, craft, free) { return d.mods?.includes(id) || ((d.mods?.length || 0) < DRONES[d.model].slots && (free || this.stock[id] > 0 || canPay(craft, MODS[id].cost))); }
  charge(kwh) { for (const d of this.list) if (d.phase === 'nave' && d.charge < 1) { const B = DRONES[d.model].battery, n = Math.min(kwh, (1 - d.charge) * B); d.charge = Math.min(1, d.charge + n / B); if (d.charge > 0.9999) d.charge = 1; kwh -= n; } }
  /** order: {site (índice), res, part (0 a 1)} */
  launch(d, b, order, up = {}, craft = null) {
    const site = sitesOf(b)[order.site]; if (!d || d.phase !== 'nave' || d.charge < 1 || d.cargo || !site || order.site >= this.survey.found(b).length || blocked(d, b) || !goodsAt(d.model, site).includes(order.res)) return false;
    if (d.bit >= 0.75 && craft?.cargo.brocas >= BIT) { craft.cargo.brocas -= BIT; if (craft.cargo.brocas < 1e-6) delete craft.cargo.brocas; d.bit = 0; }
    const t = Math.min(statsOf(d).cap * order.part, this.survey.left(b, order.site, order.res) - this.booked(b.id, order.site, order.res)); if (t < 1e-6) return false;
    d.plan = schedule(b, d, site, order.res, t, up);
    Object.assign(d, { phase: 'caida', t: 0, body: b.id, world: b.name, order: { ...order }, site: site.name, dir: site.dir, res: order.res, want: t, spare: Math.max(0, this.survey.left(b, order.site, order.res) - this.booked(b.id, order.site, order.res) - t), got: 0, bag: {}, spent: 0, back: false, path: null, call: null, asked: false, quiet: false, air: !!ENTRY[b.id], n: ++this.count });
    this.events.push(['sale', d]); return true;
  }
  /** Suma el viaje al final de la cola; repetir el último agrega una vuelta más */
  enqueue(d, b, o) {
    const s = sitesOf(b)[o.site]; if (!s || !goodsAt(d.model, s).includes(o.res)) return; const q = d.queue ||= [], l = q.at(-1); d.paused = false; d.repeat = d.repeat && q.length > 0;
    if (l && l.body === b.id && l.site === o.site && l.res === o.res && l.part === o.part) { l.n++; l.of++; } else q.push({ body: b.id, world: b.name, name: s.name, site: o.site, res: o.res, part: o.part, n: 1, of: 1 });
  }
  /** Cambia cuántas veces va; en cero sale de la cola */
  requeue(d, i, by) { const q = d.queue?.[i]; if (!q) return; q.n += by; q.of = q.n; if (q.n < 1) d.queue.splice(i, 1); }
  /** Sale con lo primero de la cola. Con «repetir», lo que termina vuelve al final */
  next(d, near, craft, up, bodyOf) {
    const q = d.queue[0]; if (d.paused || q.body !== near || !craft.fits(statsOf(d).cap * q.part)) return; const b = bodyOf(near);
    if (this.launch(d, b, { site: q.site, res: q.res, part: q.part }, up, craft)) { d.quiet = true; if (--q.n < 1) { d.queue.shift(); if (d.repeat) d.queue.push({ ...q, n: q.of }); } }
    else if (this.survey.left(b, q.site, q.res) < 1e-6) { d.queue.shift(); this.events.push(['agotada', { ...d, order: q, site: q.name }]); }
  }
  /** Lo que otras sondas en camino ya van a sacar de esa veta */
  booked(body, site, res, but = null) { return this.out.reduce((a, d) => a + (d !== but && d.body === body && d.order?.site === site && d.res === res && !d.back ? Math.max(0, d.want - d.got) : 0), 0); }
  answer(yes) {
    const d = this.call; if (!d) return; const c = d.call; d.call = null; d.wait = 0; const rate = d.want / d.plan.trabajo, cap = statsOf(d).cap;
    if (c === 'veta' && yes) { const more = Math.min(cap, d.want + rate * 1.6, d.want + (d.spare ?? Infinity)); d.plan.trabajo += Math.min(1, (more - d.want) / (rate * 1.6)); d.want = Math.max(d.want, more); }
    if (c === 'polvo') { if (yes) d.pause = 2; else { d.plan.trabajo = Math.max(d.t, 1e-6); d.want = d.got; } }
    if (c === 'broca') { if (!yes) { const left = d.plan.trabajo - d.t; d.plan.trabajo += left; } else if (d.n % 2 && !statsOf(d).tough) { d.want = Math.max(d.got, d.want / 2); d.broke = true; } }
    d.choice = [c, !!yes];
  }
  /** Avanza h horas. near: id del mundo donde está la nave en órbita (o '') */
  run(h, near, craft, up = {}, bodyOf = null) {
    for (const d of this.list) { let left = h; for (let i = 0; i < 40 && left > 1e-9; i++) { const was = left; left = this.step(d, left, near, craft); if (left === was) break; } }
    if (bodyOf) for (const d of this.list) if (d.queue?.length && d.phase === 'nave' && !d.cargo && d.charge >= 1) this.next(d, near, craft, up, bodyOf);
    for (const d of this.list) if (d.repeat && !d.queue?.length && d.phase === 'nave' && !d.cargo && d.charge >= 1 && d.order && d.body === near && bodyOf && craft.fits(statsOf(d).cap * d.order.part) && !this.launch(d, bodyOf(near), d.order, up, craft) && this.survey.left(bodyOf(near), d.order.site, d.order.res) < 1e-6) { d.repeat = false; this.events.push(['agotada', d]); }
  }
  step(d, h, near, craft) {
    if (d.phase === 'nave') { this.unload(d, craft); return 0; }
    if (d.phase === 'espera') { if (near !== d.body) return 0; this.dock(d, craft); return 0; }
    if (d.call) { const n = Math.min(h, HOLD - d.wait); d.wait += n; d.spent += n; if (d.wait >= HOLD - 1e-9) this.answer(d.call === 'polvo'); return h - n; }
    if (d.pause > 0) { const n = Math.min(h, d.pause); d.pause -= n; d.spent += n; return h - n; }
    let end = d.plan[d.phase]; const ask = d.phase === 'trabajo' && !d.asked ? end * 0.5 : end, n = Math.min(h, Math.max(0, Math.min(end, ask) - d.t));
    d.t += n; d.spent += n;
    if (d.phase === 'trabajo') this.mine(d, Math.max(d.got, d.want * Math.min(1, d.t / end))); // tras un cambio de ritmo no pierde lo que ya juntó
    if (d.phase === 'trabajo' && !d.asked && d.t >= ask - 1e-9) { d.asked = true; const c = this.pick(d); if (c) { d.call = c; d.wait = 0; this.events.push(['consulta', d]); } return h - n; }
    if (d.t >= end - 1e-9) { let next = ORDER[ORDER.indexOf(d.phase) + 1]; if (next === 'trabajo' && d.back) next = 'subida'; if (d.phase === 'trabajo') this.mine(d, d.want); d.t = 0; if (next) { d.phase = next; this.events.push([next, d]); } else if (near === d.body) this.dock(d, craft); else { d.phase = 'espera'; this.events.push(['espera', d]); } }
    return h - n;
  }
  /** Lo que saca queda anotado: la veta se agota */
  mine(d, got) { if (got > d.got && d.order) this.survey.take(d.body, d.order.site, { [d.res]: got - d.got }); d.got = got; }
  /** El primer viaje siempre trae una decisión; después, dos de cada tres. En automático no molesta */
  pick(d) { if (d.repeat || d.quiet) return null; if (d.n === 1) return 'veta'; const k = (d.n * 7 + d.id) % 3; return k === 0 ? null : k === 1 ? (d.air ? 'polvo' : 'broca') : d.n % 2 ? 'veta' : 'broca'; }
  dock(d, craft) {
    const bag = this.bag(d); d.phase = 'nave'; d.trips++; d.cargo = sum(bag) > 1e-6 ? { ...bag } : null; d.back = false; d.charge = Math.max(0, 0.7 - 0.6 * sum(bag) / statsOf(d).cap); if (sum(bag) > 0 && !GASES.has(d.res)) d.bit = Math.min(1, (d.bit || 0) + (statsOf(d).tough ? 0.1 : 0.2)); if (d.broke) d.bit = 1; d.got = 0; d.bag = {}; d.pause = 0; d.path = null;
    this.log.unshift({ name: d.name, world: d.world, site: d.site, bag, h: d.spent, broke: !!d.broke }); this.log.length = Math.min(this.log.length, 8); d.broke = false;
    this.events.push(['vuelve', d]); this.unload(d, craft);
  }
  unload(d, craft) { if (!d.cargo) return; for (const r in d.cargo) { d.cargo[r] -= craft.drop(r, d.cargo[r]); if (d.cargo[r] < 1e-6) delete d.cargo[r]; } if (!Object.keys(d.cargo).length) d.cargo = null; }

  // ------------------------------------------------------------- órdenes a distancia
  /** Todo lo que lleva: {recurso: toneladas} */
  bag(d) { const b = d.phase === 'nave' ? { ...d.cargo } : { ...d.bag }; if (d.phase !== 'nave' && d.got > 1e-9) b[d.res] = (b[d.res] || 0) + d.got; return b; }
  /** Volver ya. Devuelve lo que va a pasar, o '' si no se puede */
  recall(d) {
    if (d.phase === 'nave' || d.phase === 'subida' || d.phase === 'cita' || d.phase === 'espera' || d.back) return '';
    d.call = null; d.wait = 0; d.pause = 0; if (d.queue?.length) d.paused = true; else d.repeat = false;
    if (d.phase === 'caida') { d.plan.cita = Math.max(0.4, d.t * 1.1 + 0.3); d.phase = 'cita'; d.t = 0; this.events.push(['aborta', d]); return 'Viaje cancelado: vuelve con las manos vacías'; }
    if (d.phase === 'entrada') { d.back = true; return 'No puede frenar en plena entrada: toca el suelo y vuelve a subir'; }
    d.plan.trabajo = Math.max(d.t, 1e-6); d.want = d.got; d.back = true; d.asked = true; return 'Guarda el taladro y vuelve con lo que tiene';
  }
  /** Tirar un recurso para hacer lugar. Si está en el suelo, sigue llenando con lo que esté juntando */
  drop(d, res, b = null, up = {}) {
    if (d.phase === 'nave') { if (!d.cargo?.[res]) return 0; const t = d.cargo[res]; delete d.cargo[res]; if (!Object.keys(d.cargo).length) d.cargo = null; return t; }
    const t = this.bag(d)[res] || 0; if (!t) return 0; delete d.bag[res]; if (d.res === res) d.got = 0;
    if (d.phase === 'trabajo' && !d.back && b) this.dig(d, d.res, b, up); return t;
  }
  /** Cambia lo que junta, o sigue hasta llenarse, con el lugar que le queda */
  dig(d, res, b, up = {}) {
    const site = sitesOf(b)[d.order.site]; if (d.phase !== 'trabajo' || d.back || !site || !goodsAt(d.model, site).includes(res)) return false;
    const bag = this.bag(d), room = Math.min(statsOf(d).cap - sum(bag), this.survey.left(b, d.order.site, res) - this.booked(b.id, d.order.site, res, d)); if (room < 1e-3) return false;
    d.bag = bag; d.got = 0; d.res = res; d.want = room; d.t = 0; d.asked = true; d.call = null; d.pause = 0; d.plan.trabajo = schedule(b, d, site, res, room, up).trabajo; return true;
  }
  /** Horas que le quedan al viaje */
  left(d) { if (d.phase === 'nave' || d.phase === 'espera') return 0; let s = d.plan[d.phase] - d.t + (d.pause || 0) + (d.call ? HOLD - d.wait : 0); for (const p of ORDER.slice(ORDER.indexOf(d.phase) + 1)) s += d.plan[p]; return s; }
}
