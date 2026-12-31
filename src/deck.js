// Plano de la nave: salas, máquinas sobre una grilla de 1 m, y cables, caños y tubos que las unen. Solo reglas, sin dibujo.
//
// Coordenadas de cubierta, en metros: cada baldosa tiene su centro en (x, z) enteros, x a la derecha y z hacia atrás.
// Una sala (i, j) ocupa 5 × 5 baldosas: x de 5i−2 a 5i+2, z de 5j a 5j+4. La cabina es siempre la (0, 0), con la proa en z = −0,5.
// Los pisos van uno al lado del otro en el mismo plano, separados por LEVEL salas: el piso k usa i + 32k. Así cada piso es una cubierta común
// y solo las escaleras los unen. Para el lugar de verdad: colOf, realX y RISE.
// Alturas de una línea: −1 bajo el piso, 0 piso, 1 por la pared, 2 por el techo. Un tramo es 'x,z' en el piso y 'x,z,h' en las otras.
import { goodName } from './resources.js';

export const S = 5, HIGH = 2.6, MAX_ROOMS = 26;
const EPS = 1e-9, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const key = (x, z) => `${x},${z}`, at = (k) => k.split(',').map(Number), DROP = 16; // DROP: ahí la línea baja (o sube) hasta el piso y se une con lo que haya
export const node = (x, z, h = 0) => (h ? `${x},${z},${h}` : `${x},${z}`);
export const LEVEL = 32, WIDE = LEVEL * S, RISE = 3.9, FLOORS = 2; // FLOORS: pisos que se pueden sumar arriba y abajo
export const levelOf = (x) => Math.round(x / WIDE), realX = (x) => x - WIDE * levelOf(x), floorOf = (r) => Math.round(r.i / LEVEL), colOf = (r) => r.i - LEVEL * floorOf(r);
export const HEIGHTS = [[-1, 'bajo el piso'], [0, 'por el piso'], [1, 'por la pared'], [2, 'por el techo']];
/** Alto de cada línea cuando va por la pared */
export const WALL_Y = { cable: 1.16, cano: 1.06, tubo: 0.92 };
export const floorName = (k) => (k ? `Piso ${k > 0 ? '+' : '−'}${Math.abs(k)}` : 'Piso principal');

/** Salas. fixed: equipos que vienen con la sala, [tipo, x, z, giro] desde su centro delantero */
export const ROOMS = {
  cabina: { name: 'Cabina', text: 'Puesto de pilotaje, computadora y oxígeno', fixed: [['puesto', -2, 0, 0], ['computadora', 2, 3, 3], ['o2', -2, 3, 1]] },
  sala: { name: 'Sala de máquinas', text: 'Espacio libre para fundidoras y otras máquinas', cost: { metal: 0.2 }, fixed: [] },
  bodega: { name: 'Módulo de sonda', text: 'Acá descargan las sondas. Un tubo lleva todo al depósito', cost: { metal: 0.15, placas: 0.12 }, fixed: [['boca', 1, 0, 0]] },
  motor: { name: 'Motor', text: '+20 t de empuje, +10 t de combustible y +60 kW', cost: { metal: 0.2, placas: 0.25, bobinas: 0.06, titanio: 0.1, circuitos: 0.01 }, fixed: [['reactor', -1, 3, 2], ['valvula', -2, 0, 1]] },
  tanque: { name: 'Tanque', text: '+12 t de combustible', cost: { metal: 0.1, placas: 0.25 }, fixed: [['deposito', -1, 1, 0]] },
  hangar: { name: 'Hangar', text: 'Lugar para dos sondas más', cost: { metal: 0.15, placas: 0.15, circuitos: 0.015 }, fixed: [['compuerta', -1, 1, 0]] },
  soporte: { name: 'Soporte vital', text: '+16 kg de oxígeno', cost: { metal: 0.1, placas: 0.1, nitrogeno: 0.02 }, fixed: [['o2', -2, 0, 1]] },
};

/**
 * Máquinas y equipos. w × d baldosas; el frente mira a +z con giro 0.
 * use/gen: kW · make: rendimiento por hora en toneladas · ports: [x, z, línea, 'in' | 'out', recurso, opcional]
 * touch: líneas que se conectan desde cualquier baldosa pegada
 */
export const MACH = {
  generador: { name: 'Generador', w: 1, d: 2, gen: 40, text: '+40 kW en su cable', cost: { metal: 0.025 }, touch: ['cable'] },
  electro: { name: 'Electrolizador', w: 2, d: 1, use: 30, text: 'Hielo → oxígeno para respirar e hidrógeno', cost: { metal: 0.06, silicio: 0.005 }, touch: ['cable'], in: { hielo: 0.0054 }, out: { oxigeno: 0.0048, hidrogeno: 0.0006 },
    ports: [[0, 1, 'tubo', 'in', 'hielo'], [1, 1, 'cano', 'out', 'oxigeno'], [2, 0, 'cano', 'out', 'hidrogeno', true]], levels: [50, 70, 90], unit: '%', rule: (v) => `Mantener el oxígeno en ${v} %` },
  horno: { name: 'Fundidora', w: 2, d: 2, use: 45, text: 'Refina minerales: metal, titanio, silicio o azufre', cost: { metal: 0.12 }, touch: ['cable'],
    recipes: { // proporciones de la química real de cada mineral
      hematita: { name: 'Hematita → metal', in: { hematita: 0.054 }, out: { metal: 0.0375, oxigeno: 0.016 } },
      ilmenita: { name: 'Ilmenita → titanio y metal', in: { ilmenita: 0.045 }, out: { titanio: 0.014, metal: 0.0165, oxigeno: 0.014 } },
      silice: { name: 'Sílice → silicio', in: { silice: 0.04 }, out: { silicio: 0.0185, oxigeno: 0.021 } },
      sulfatos: { name: 'Sulfatos → azufre y agua', in: { sulfatos: 0.05 }, out: { azufre: 0.0115, hielo: 0.0065 } },
      regolito: { name: 'Regolito → metal', in: { regolito: 0.081 }, out: { metal: 0.0162, oxigeno: 0.0054 } },
    },
    ports: [[0, 2, 'tubo', 'in', '#in'], [1, 2, 'tubo', 'out', '#out'], [2, 1, 'cano', 'out', 'oxigeno', true]], levels: [50, 200, 500], unit: 'kg', rule: (v) => `Refinar hasta tener ${v} kg de cada producto` },
  taller: { name: 'Taller de piezas', w: 2, d: 2, use: 40, text: 'Metal y silicio → placas, circuitos y bobinas', cost: { metal: 0.12, silicio: 0.005 }, touch: ['cable'],
    recipes: {
      placas: { name: 'Placas', in: { metal: 0.066 }, out: { placas: 0.06 }, share: 1 },
      circuitos: { name: 'Circuitos', in: { silicio: 0.005, metal: 0.002 }, out: { circuitos: 0.006 }, share: 0.2 },
      bobinas: { name: 'Bobinas', in: { metal: 0.022 }, out: { bobinas: 0.02 }, share: 0.2 },
    },
    ports: [[0, 2, 'tubo', 'in', '#in'], [1, 2, 'tubo', 'out', '#out']], levels: [100, 500, 3000], unit: 'kg', rule: (v) => `Fabricar hasta tener ${v} kg de placas, ${v / 5} de circuitos y ${v / 5} de bobinas` },
  impresora: { name: 'Impresora de repuestos', w: 2, d: 1, use: 20, text: 'Fabrica brocas, filtros y sellos, que se gastan con el uso', cost: { metal: 0.06, silicio: 0.005 }, touch: ['cable'],
    recipes: {
      filtros: { name: 'Filtros', in: { metal: 0.002, silicio: 0.001 }, out: { filtros: 0.003 } },
      sellos: { name: 'Sellos', in: { metal: 0.002, azufre: 0.001 }, out: { sellos: 0.003 } },
      brocas: { name: 'Brocas', in: { metal: 0.004, titanio: 0.002 }, out: { brocas: 0.006 } },
    },
    ports: [[0, 1, 'tubo', 'in', '#in'], [1, 1, 'tubo', 'out', '#out']], levels: [5, 15, 40], unit: 'kg', rule: (v) => `Tener siempre ${v} kg de cada repuesto` },
  separador: { name: 'Separador de deuterio', w: 2, d: 1, use: 50, text: 'Hielo → deuterio, y el resto del agua como propelente', cost: { metal: 0.15, silicio: 0.01 }, touch: ['cable'], in: { hielo: 0.18 }, out: { deuterio: 0.17 },
    ports: [[0, 1, 'tubo', 'in', 'hielo'], [1, 1, 'cano', 'out', 'deuterio']], levels: [500, 2000, 5000], unit: 'kg', rule: (v) => `Separar hasta tener ${v} kg guardados, o el tanque lleno` },
  bateria: { name: 'Batería', w: 1, d: 1, store: 120, power: 60, text: 'Guarda 2 kWh: carga lo que sobra y lo entrega en los picos', cost: { metal: 0.04, azufre: 0.02 }, touch: ['cable'] },
  sabatier: { name: 'Reactor Sabatier', w: 2, d: 1, use: 25, text: 'Dióxido de carbono + hidrógeno → metano y agua', cost: { metal: 0.15, titanio: 0.03 }, touch: ['cable'], in: { co2: 0.011, hidrogeno: 0.002 }, out: { metano: 0.004, hielo: 0.009 },
    ports: [[0, 1, 'cano', 'in', 'co2'], [1, 1, 'cano', 'in', 'hidrogeno'], [-1, 0, 'cano', 'out', 'metano'], [2, 0, 'tubo', 'out', 'hielo']], levels: [50, 200, 500], unit: 'kg', rule: (v) => `Trabajar hasta tener ${v} kg de metano` },
  cargador: { name: 'Cargador de sondas', w: 1, d: 1, use: 30, text: 'Recarga las sondas acopladas. Va en un módulo de sonda o un hangar', cost: { metal: 0.05, silicio: 0.005 }, touch: ['cable'], rooms: ['bodega', 'hangar'], levels: [100], unit: '%', rule: () => 'Cargar apenas se acoplan' },
  silo: { name: 'Depósito', w: 2, d: 2, hold: 6, text: 'Guarda 6 t. De acá salen y vuelven los materiales de las máquinas', cost: { metal: 0.1 }, touch: ['tubo', 'cano'] },
  // Escalera: ocupa la misma huella en los dos pisos; abajo es la escalera y arriba, el hueco
  escalera: { name: 'Escalera', w: 1, d: 3, text: 'Une dos pisos. Las líneas que lleguen a la misma baldosa de al lado, arriba y abajo, quedan unidas', cost: { metal: 0.08 }, stair: 1 }, hueco: { name: 'Escalera', w: 1, d: 3, text: 'Baja al piso de abajo', stair: -1 },
  // Equipos fijos de cada sala
  puesto: { name: 'Puesto de pilotaje', w: 5, d: 2, fixed: true }, computadora: { name: 'Computadora', w: 1, d: 1, fixed: true },
  o2: { name: 'Tanque de oxígeno', w: 1, d: 1, fixed: true, touch: ['cano'], text: 'Recibe oxígeno por caño' },
  boca: { name: 'Boca de descarga', w: 2, d: 1, fixed: true, touch: ['tubo'], text: 'Por acá sale lo que traen las sondas. Se une al depósito con un tubo' },
  reactor: { name: 'Reactor', w: 3, d: 2, fixed: true, gen: 60, touch: ['cable'], text: 'Mueve la nave y da 60 kW' }, valvula: { name: 'Válvula de combustible', w: 1, d: 1, fixed: true, touch: ['cano'], text: 'Un caño de deuterio hasta acá llena el tanque solo' },
  deposito: { name: 'Tanque de combustible', w: 3, d: 3, fixed: true }, compuerta: { name: 'Compuerta de sondas', w: 3, d: 3, fixed: true },
};
/** cap: kg/h por caño o tubo. El cable no tiene tope: lo tiende la nave sola (Deck.power) */
export const LINES = {
  cable: { name: 'Cable', text: 'Lleva energía. La nave los tiende sola', cap: Infinity },
  cano: { name: 'Caño', text: 'Lleva un solo gas o líquido', cap: 80 },
  tubo: { name: 'Tubo neumático', text: 'Lleva sólidos entre el módulo de sonda, el depósito y las máquinas', cap: 200 },
};
const LINE_COST = 0.0005; // t de metal por metro, cuando se acaba el rollo
/** Panel radiador: kW que larga al espacio a 50 °C. Hasta dos por sala */
export const RADIATOR = { kw: 60, max: 2, cost: { metal: 0.05, placas: 0.04 } };
export const GASES = new Set(['oxigeno', 'hidrogeno', 'metano', 'co2', 'nitrogeno', 'helio3', 'deuterio']);

/** Cuánto cuesta cada metro de cable según por dónde va: primero la pared, después el techo, y el piso a la vista al final. Y cada bajada */
const VIA = { 1: [1, 0.6], 2: [1.25, 1.4], [-1]: [1.5, 0.8], 0: [1.9, 0] };
const TALL = new Set(['separador', 'deposito']); // llegan al techo: ninguna línea les pasa por encima
// Planos de salida: [sala, i, j] y máquinas [tipo, x, z, giro]
const PLANS = {
  colibri: { rooms: [['cabina', 0, 0], ['sala', 0, 1], ['bodega', 0, 2], ['motor', 0, 3]] },
  hornero: { rooms: [['cabina', 0, 0], ['sala', 0, 1], ['hangar', 1, 1], ['bodega', 0, 2], ['bodega', 1, 2], ['sala', -1, 1], ['tanque', -1, 2], ['motor', -1, 3], ['motor', 1, 3]] },
  condor: { rooms: [['cabina', 0, 0], ['sala', 0, 1], ['soporte', -1, 1], ['soporte', 1, 1], ['bodega', 0, 2], ['bodega', -1, 2], ['bodega', 1, 2], ['hangar', -1, 3], ['sala', 0, 3], ['hangar', 1, 3], ['tanque', -1, 4], ['bodega', 0, 4], ['hangar', 1, 4], ['sala', 0, 5], ['tanque', 1, 5], ['motor', -1, 5], ['motor', 0, 6], ['motor', 1, 6]] },
};
const START = [['electro', 2, 5, 3], ['horno', -2, 5, 1], ['cargador', -2, 10, 1]];

/** Gira un punto un cuarto de vuelta r veces: el frente (0, 1) pasa a (1, 0) */
export function turn([x, z], r) { for (let i = 0; i < (r & 3); i++) [x, z] = [z, -x]; return [x, z]; }
/** Baldosas y puertos de un equipo ubicado por su esquina de menor x, z */
export function shape(kind, x, z, r) {
  const m = MACH[kind], cells = []; for (let a = 0; a < m.w; a++) for (let b = 0; b < m.d; b++) cells.push(turn([a, b], r));
  const mx = Math.min(...cells.map((c) => c[0])), mz = Math.min(...cells.map((c) => c[1])), put = ([a, b]) => [a - mx + x, b - mz + z];
  return { tiles: cells.map(put), ports: (m.ports || []).map(([a, b, line, dir, res, opt]) => { const [px, pz] = put(turn([a, b], r)); return { x: px, z: pz, line, dir, res, opt: !!opt }; }) };
}

export class Deck {
  /** o: lo que devolvió save(), o el id de un casco para su plano de salida */
  constructor(o = 'colibri') {
    this.version = 0; this.seq = 0; this.rooms = []; this.items = []; this.lines = { cable: new Map(), cano: new Map(), tubo: new Map() }; this.spool = { cable: 40, cano: 30, tubo: 40 }; this.valves = new Map(); this.faults = []; this.still = true;
    if (typeof o === 'object') return this.load(o);
    for (const [type, i, j] of (PLANS[o] || PLANS.colibri).rooms) this.pushRoom(type, i, j).base = true;
    for (const [kind, x, z, r] of START) this.push(kind, x, z, r);
    for (const r of this.rooms) if (r.type === 'bodega') this.push('silo', S * r.i - 2, S * r.j + 3, 2);
    this.still = false; this.power();
  }
  save() { return { auto: 1, seq: this.seq, rooms: this.rooms.map(({ type, i, j, base, rad }) => [type, i, j, base ? 1 : 0, rad || 0]), items: this.items.filter((m) => !MACH[m.kind].fixed).map(({ id, kind, x, z, r, mode, level, run, recipe, kwh, wear }) => ({ id, kind, x, z, r, mode, level, run, recipe, kwh, wear })), lines: Object.fromEntries(Object.entries(this.lines).map(([k, m]) => [k, [...m].map(([t, v]) => { const [x, z, h] = at(t); return h ? [x, z, v, h] : [x, z, v]; })])), spool: { ...this.spool }, valves: [...this.valves], faults: this.faults.map((f) => ({ ...f })) }; }
  load(o) {
    for (const [type, i, j, base, rad] of o.rooms) Object.assign(this.pushRoom(type, i, j), { base: !!base, rad: rad || 0 });
    for (const m of o.items) { const n = { ...m }, L = MACH[m.kind]?.levels; if (L && n.level && !L.includes(n.level)) n.level = L.find((v) => v >= n.level) || L.at(-1); this.items.push(n); }
    this.seq = Math.max(o.seq || 0, ...o.items.map((m) => m.id));
    for (const k in this.lines) for (const [x, z, v, h] of o.lines?.[k] || []) this.lines[k].set(node(x, z, h), v);
    Object.assign(this.spool, o.spool); this.valves = new Map(o.valves || []); this.faults = (o.faults || []).map((f) => ({ ...f })); this.touch(); this.still = false; if (!o.auto) this.renew();
  }
  /** Partida de antes del depósito: suma uno por módulo de sonda, tiende los cables y vuelve a unir lo que ya andaba */
  renew() {
    const was = this.items.filter((m) => MACH[m.kind].use && this.shape(m).ports.length && this.shape(m).ports.every((p) => p.opt || this.netAt(p.line, p.x, p.z) !== undefined)), all = [...this.rooms].sort((a, b) => (b.type === 'bodega') - (a.type === 'bodega')), pay = { cargo: { metal: 99 } };
    const fit = (r) => { for (const [a, b] of [[-2, 3], [1, 3], [-2, 0], [1, 0], [-2, 1], [1, 1], [-2, 2], [1, 2], [-1, 3], [0, 3]]) for (const q of [2, 1, 3, 0]) { const m = this.place('silo', S * r.i + a, S * r.j + b, q); if (m) return m; } return null; };
    for (let n = this.count('bodega'); n > 0; n--) if (!all.some(fit)) { const s = this.spots().find((p) => !this.canRoom('sala', p.i, p.j)); if (s) fit(this.pushRoom('sala', s.i, s.j)); }
    this.power(); if (was.length) for (const m of [...this.items.filter((x) => x.kind === 'boca'), ...was]) this.wire(m, false, pay);
  }
  touch() { this.version++; this.cache = {}; }

  // ---------------------------------------------------------------- salas
  room(i, j) { return this.rooms.find((r) => r.i === i && r.j === j) || null; }
  roomAt(x, z) { return this.room(Math.floor((x + 2) / S), Math.floor(z / S)); }
  count(type) { return this.rooms.filter((r) => r.type === type).length; }
  pushRoom(type, i, j) {
    const room = { type, i, j }; this.rooms.push(room);
    for (const [kind, x, z, r] of ROOMS[type].fixed) this.items.push({ id: `${kind}@${i},${j}`, kind, x: S * i + x, z: S * j + z, r, room });
    this.touch(); this.power(); return room;
  }
  /** Extremos de la cubierta en metros: {x0, x1, z0, z1} */
  get box() { return { x0: Math.min(...this.rooms.map((r) => r.i)) * S - 2.5, x1: Math.max(...this.rooms.map((r) => r.i)) * S + 2.5, z0: -0.5, z1: Math.max(...this.rooms.map((r) => r.j)) * S + 4.5 }; }
  /** Centro de la nave, en coordenadas de cubierta [x, z] */
  get center() { const b = this.box, c = this.rooms.map(colOf); return [(Math.min(...c) + Math.max(...c)) * S / 2, (b.z0 + b.z1) / 2]; }
  /** Pisos que tiene la nave, de abajo hacia arriba */
  get floors() { return [...new Set(this.rooms.map(floorOf))].sort((a, b) => a - b); }
  /** Bodega de la que cuelgan las dos primeras sondas: la primera sin nada abajo */
  get dock() { const l = this.rooms.filter((r) => r.type === 'bodega'); return l.find((r) => !this.room(r.i - LEVEL, r.j)) || l[0]; }
  /** Puertas: entre cada par de salas vecinas. a, b: salas · x, z: baldosa del lado de a · dir: 0 hacia +x, 1 hacia +z */
  doors() {
    return this.cache.doors ||= this.rooms.flatMap((a) => [[1, 0, 0], [0, 1, 1]].map(([di, dj, dir]) => {
      const b = this.room(a.i + di, a.j + dj); return b && this.opens(a, b) ? { a, b, dir, x: S * a.i + 2 * di, z: S * a.j + 2 + 2 * dj } : null;
    }).filter(Boolean));
  }
  opens(a, b) { return !(a.type === 'motor' && b.j > a.j) && !(b.type === 'motor' && a.j > b.j) && !(a.type === 'cabina' && b.i !== a.i) && !(b.type === 'cabina' && a.i !== b.i); }
  /** Por qué no se puede agregar esa sala ahí. '' si se puede. stair: se llega por una escalera */
  canRoom(type, i, j, stair = false) {
    if (type === 'cabina' || !ROOMS[type]) return 'No se puede';
    if (this.room(i, j)) return 'Ya hay una sala';
    if (this.rooms.length >= MAX_ROOMS) return 'La nave no puede ser más grande';
    if (j < 1) return 'La cabina necesita la vista libre';
    const me = { type, i, j }, up = this.room(i + LEVEL, j), low = this.room(i - LEVEL, j);
    if (Math.abs(floorOf(me)) > FLOORS) return `No se pueden sumar más de ${FLOORS} pisos ${floorOf(me) > 0 ? 'arriba' : 'abajo'}`;
    if (Math.abs(colOf(me)) > 12) return 'La nave no puede ser más ancha';
    if (low && type === 'hangar') return 'El hangar necesita libre abajo: de ahí cuelgan las sondas';
    if (up && (up.type === 'hangar' || up === this.dock)) return 'Ahí cuelgan las sondas del piso de arriba';
    if (low?.rad) return 'Primero sacá los radiadores del techo de abajo';
    if (this.room(i, j - 1)?.type === 'motor') return 'Ahí sale el chorro del motor';
    if (type === 'motor' && this.room(i, j + 1)) return 'El motor necesita la parte de atrás libre';
    if (stair) return '';
    const near = DIRS.map(([a, b]) => this.room(i + a, j + b)).filter((r) => r && this.opens(me, r));
    if (!near.length) return 'Tiene que tocar otra sala';
    if (!near.some((r) => !this.itemAt(...this.gate(r, me)))) return 'Una máquina tapa la puerta';
    return '';
  }
  /** Baldosa de la sala a que da a la sala b */
  gate(a, b) { return [S * a.i + 2 * Math.sign(b.i - a.i), S * a.j + 2 + 2 * Math.sign(b.j - a.j)]; }
  /** Lugares donde se puede sumar una sala: [{i, j}] */
  spots() {
    return this.cache.spots ||= [...new Set(this.rooms.flatMap((r) => DIRS.map(([a, b]) => key(r.i + a, r.j + b))))].map(at).filter(([i, j]) => Object.keys(ROOMS).some((t) => !this.canRoom(t, i, j))).map(([i, j]) => ({ i, j }));
  }
  addRoom(type, i, j) { return this.canRoom(type, i, j) ? null : this.pushRoom(type, i, j); }
  canDropRoom(r) {
    if (r.type === 'cabina') return 'La cabina no se puede sacar';
    if (['motor', 'bodega'].includes(r.type) && this.count(r.type) < 2) return `Es ${r.type === 'motor' ? 'tu único motor' : 'tu único módulo de sonda'}`;
    if (this.items.some((m) => !MACH[m.kind].fixed && !MACH[m.kind].stair && this.roomAt(m.x, m.z) === r)) return 'Primero sacá las máquinas';
    return this.whole(this.rooms.filter((x) => x !== r)) ? '' : 'Separaría la nave en dos';
  }
  /** ¿Se puede ir de cualquier sala a cualquier otra? skip: escalera que no cuenta */
  whole(left, skip = null) {
    const seen = new Set([left[0]]), go = [left[0]], add = (b) => { if (b && left.includes(b) && !seen.has(b)) { seen.add(b); go.push(b); } }, st = this.items.filter((m) => m.kind === 'escalera' && m !== skip).map((m) => [this.roomAt(m.x, m.z), this.roomAt(m.x + WIDE, m.z)]);
    while (go.length) { const a = go.pop(); for (const [di, dj] of DIRS) { const b = this.room(a.i + di, a.j + dj); if (b && this.opens(a, b)) add(b); } for (const [p, q] of st) if (p === a) add(q); else if (q === a) add(p); }
    return seen.size === left.length;
  }
  dropRoom(r) {
    if (this.canDropRoom(r)) return false;
    for (const k in this.lines) for (const t of [...this.lines[k].keys()]) if (this.roomAt(...at(t)) === r) this.cut(k, ...at(t));
    for (const m of this.items.filter((x) => MACH[x.kind].stair && this.roomAt(x.x, x.z) === r)) { const p = this.pair(m); this.items = this.items.filter((x) => x !== m && x !== p); }
    this.faults = this.faults.filter((f) => f.kind !== 'brecha' || this.roomAt(f.x, f.z) !== r); this.items = this.items.filter((m) => m.room !== r); this.rooms = this.rooms.filter((x) => x !== r); this.touch(); this.power(); return true;
  }

  // ------------------------------------------------------------- máquinas
  get(id) { return this.items.find((m) => String(m.id) === String(id)); }
  shape(m) { const c = this.cache.shapes ||= new Map(); if (!c.has(m)) c.set(m, shape(m.kind, m.x, m.z, m.r)); return c.get(m); }
  itemAt(x, z) { const c = this.cache.grid ||= new Map(this.items.flatMap((m) => this.shape(m).tiles.map(([a, b]) => [key(a, b), m]))); return c.get(key(x, z)) || null; }
  free(x, z) { return !!this.roomAt(x, z) && !this.itemAt(x, z); }
  push(kind, x, z, r) {
    const m = { id: ++this.seq, kind, x, z, r: r & 3 }; if (MACH[kind].use) Object.assign(m, { mode: kind === 'cargador' ? 'auto' : 'off', level: MACH[kind].levels.at(-1), run: false }); if (MACH[kind].recipes) m.recipe = ''; if (MACH[kind].store) m.kwh = 0;
    this.items.push(m); this.touch(); this.power(); return m;
  }
  /** Por qué no se puede poner ahí. '' si se puede. me: la misma máquina, si se la está mudando */
  canPlace(kind, x, z, r, me = null) {
    const { tiles } = shape(kind, x, z, r), room = this.roomAt(...tiles[0]), own = new Set(tiles.map((t) => key(...t))), taken = (a, b) => { const i = this.itemAt(a, b); return i && i !== me; }, stair = MACH[kind].stair;
    if (tiles.some(([a, b]) => !this.roomAt(a, b) || this.roomAt(a, b) !== room)) return 'No entra';
    if (tiles.some(([a, b]) => taken(a, b))) return 'Está ocupado';
    if (MACH[kind].rooms && !MACH[kind].rooms.includes(room.type)) return 'Va en un módulo de sonda o un hangar';
    if (tiles.some(([a, b]) => ['cano', 'tubo'].map((l) => this.lines[l]).some((l) => HEIGHTS.some(([h]) => { const v = l.get(node(a, b, h)); return v !== undefined && (stair || !h || h === 1 || v & DROP || (h === 2 && TALL.has(kind))); })))) return 'Pasa una línea por ahí';
    if (this.doors().some((d) => own.has(key(d.x, d.z)) || own.has(key(...this.gate(d.b, d.a))))) return 'Tapa la puerta';
    if (this.items.some((m) => MACH[m.kind].stair && own.has(key(...this.landing(m))))) return 'Tapa la escalera';
    if (stair) { const [a, b] = this.landing({ kind, x, z, r }); if (this.roomAt(a, b) !== room || taken(a, b)) return 'Hace falta una baldosa libre en cada punta de la escalera'; }
    // se tiene que poder caminar hasta cada sala y cada máquina
    const seen = this.walk(own, me), sees = (cells) => cells.some(([a, b]) => DIRS.some(([p, q]) => seen.has(key(a + p, b + q)) && this.roomAt(a + p, b + q) === this.roomAt(a, b)));
    if (!sees(tiles) || this.items.some((m) => m !== me && !sees(this.shape(m).tiles)) || this.doors().some((d) => !seen.has(key(d.x, d.z)))) return 'Cierra el paso';
    return '';
  }
  /** Baldosas a las que se llega caminando desde la cabina */
  walk(extra = new Set(), me = null) {
    const seen = new Set([key(0, 2)]), go = [[0, 2]], gates = new Set(this.doors().map((d) => key(d.x, d.z) + key(...this.gate(d.b, d.a)))), ways = new Map(), free = (x, z) => this.free(x, z) || (!!me && this.itemAt(x, z) === me);
    for (const m of this.items) if (m.kind === 'escalera') { const p = this.pair(m); if (p) { const a = this.landing(m), b = this.landing(p); ways.set(key(...a), b); ways.set(key(...b), a); } }
    while (go.length) {
      const [x, z] = go.pop(), over = ways.get(key(x, z)); if (over && !seen.has(key(...over)) && !extra.has(key(...over)) && free(...over)) { seen.add(key(...over)); go.push(over); }
      for (const [a, b] of DIRS) {
        const n = [x + a, z + b], k = key(...n); if (seen.has(k) || extra.has(k) || !free(...n)) continue;
        if (this.roomAt(...n) !== this.roomAt(x, z) && !gates.has(key(x, z) + k) && !gates.has(k + key(x, z))) continue;
        seen.add(k); go.push(n);
      }
    }
    return seen;
  }
  place(kind, x, z, r) { return this.canPlace(kind, x, z, r) ? null : this.push(kind, x, z, r); }
  /** Muda una máquina ya instalada, con todo lo suyo */
  move(m, x, z, r) { if (!m || MACH[m.kind].fixed || MACH[m.kind].stair || this.canPlace(m.kind, x, z, r, m)) return false; Object.assign(m, { x, z, r: r & 3 }); this.touch(); this.power(); return true; }
  /** Por qué no se puede desarmar. '' si se puede */
  canRemove(m) { if (!m || MACH[m.kind].fixed) return 'Es parte de la sala'; if (m.kind === 'silo' && this.items.filter((x) => x.kind === 'silo').length < 2) return 'Es tu único depósito'; return MACH[m.kind].stair && !this.whole(this.rooms, m.kind === 'escalera' ? m : this.pair(m)) ? 'Dejaría un piso sin entrada: primero sacá sus salas' : ''; }
  remove(m) { if (this.canRemove(m)) return false; const p = this.pair(m); this.items = this.items.filter((x) => x !== m && x !== p); this.faults = this.faults.filter((f) => f.item !== m.id); this.touch(); this.power(); return true; }

  // ----------------------------------------------------------- escaleras
  /** La otra mitad de una escalera, en el piso de al lado */
  pair(m) { const s = MACH[m.kind].stair; return s ? this.items.find((x) => MACH[x.kind].stair === -s && x.x === m.x + s * WIDE && x.z === m.z) || null : null; }
  /** Baldosa donde se pisa al salir: abajo, frente al primer escalón; arriba, detrás del último */
  landing(m) { const t = shape(m.kind, m.x, m.z, m.r).tiles, [a, b] = turn([0, 1], m.r), end = t[m.kind === 'escalera' ? 2 : 0], k = m.kind === 'escalera' ? 1 : -1; return [end[0] + a * k, end[1] + b * k]; }
  /** Escalera desde el piso de (x, z) hacia arriba (dir 1) o hacia abajo (−1). Si del otro lado no hay sala, trae una de máquinas: {why, cost, room} */
  canStair(dir, x, z, r) {
    const low = dir > 0 ? x : x - WIDE, here = this.roomAt(x, z), to = here && { i: here.i + dir * LEVEL, j: here.j }, no = (why) => ({ why, cost: {}, room: null }); if (!here) return no('No entra');
    if (here.type === 'cabina') return no('En la cabina no hay lugar'); const why = this.canPlace(dir > 0 ? 'escalera' : 'hueco', x, z, r); if (why) return no(why);
    const there = this.room(to.i, to.j), cost = { ...MACH.escalera.cost }; if (there) { const w = this.canPlace(dir > 0 ? 'hueco' : 'escalera', dir > 0 ? low + WIDE : low, z, r); return w ? no(`${dir > 0 ? 'Arriba' : 'Abajo'}: ${w.toLowerCase()}`) : { why: '', cost, room: null }; }
    const w = this.canRoom('sala', to.i, to.j, true); if (w) return no(w); if (dir > 0 && here.rad) return no('Primero sacá los radiadores del techo');
    const [a, b] = this.landing({ kind: dir > 0 ? 'hueco' : 'escalera', x, z, r }); if (this.roomAt(a, b) !== here) return no('Hace falta una baldosa libre en cada punta de la escalera');
    for (const k in ROOMS.sala.cost) cost[k] = (cost[k] || 0) + ROOMS.sala.cost[k]; return { why: '', cost, room: to };
  }
  stair(dir, x, z, r) { const p = this.canStair(dir, x, z, r); if (p.why) return null; if (p.room) this.pushRoom('sala', p.room.i, p.room.j); const low = dir > 0 ? x : x - WIDE; this.push('hueco', low + WIDE, z, r); return this.push('escalera', low, z, r); }
  first(id) { const m = this.get(id); this.items = [m, ...this.items.filter((x) => x !== m)]; this.touch(); }

  // -------------------------------------------------------------- líneas
  /** Tiende todos los cables: cada equipo se une a la red por la pared, el techo, bajo el piso o el piso, lo que salga más corto y prolijo. Se rehace cuando cambia algo */
  power() {
    if (this.still) return; const L = this.lines.cable = new Map(), id = (m) => String(m.id), rank = (m) => (MACH[m.kind].gen ? 0 : 1), all = this.items.filter((m) => MACH[m.kind].touch?.includes('cable')).sort((a, b) => rank(a) - rank(b) || (id(a) < id(b) ? -1 : 1)), on = []; this.touch();
    const link = (m) => { const near = this.around(m).filter((t) => this.free(...t)); if (on.length && !near.some((t) => this.grounded('cable', ...t).length)) this.tend(near, on); on.push(m); };
    const floor = (k) => { // en cada piso, siempre el equipo más cercano a lo que ya tiene energía
      const left = all.filter((m) => levelOf(m.x) === k && !on.includes(m)), base = on.filter((m) => levelOf(m.x) === k), far = (m) => Math.min(...base.map((o) => Math.abs(o.x - m.x) + Math.abs(o.z - m.z)));
      while (left.length) { const m = base.length ? left.reduce((a, b) => (far(b) < far(a) ? b : a)) : left[0]; left.splice(left.indexOf(m), 1); link(m); base.push(m); }
    };
    const levels = new Set(), go = all.length ? [levelOf(all[0].x)] : []; while (go.length) { // las escaleras llevan la energía a los otros pisos
      const k = go.shift(); if (levels.has(k)) continue; levels.add(k); floor(k);
      for (const m of this.items) if (m.kind === 'escalera') { const a = levelOf(m.x), to = a === k ? k + 1 : a === k - 1 ? k - 1 : null; if (to === null || levels.has(to) || go.includes(to)) continue; const d = (to - k) * WIDE, me = a === k ? m : this.pair(m), t = me && this.around(me).filter(([x, z]) => this.free(x, z) && this.free(x + d, z)); if (!t?.length) continue; const n = t.find((p) => this.grounded('cable', ...p).length) || this.tend(t, on); if (!n) continue; L.set(node(n[0] + d, n[1]), 0); on.push({ id: `piso${to}`, kind: 'paso', x: n[0] + d, z: n[1] }); this.touch(); go.push(to); }
    }
    for (const k of [...this.valves.keys()]) if (k.startsWith('cable|')) this.valves.delete(k); this.faults = this.faults.filter((f) => f.line !== 'cable' || L.has(node(f.x, f.z, f.h))); this.touch();
  }
  /** Une alguna de esas baldosas con la red. Devuelve la baldosa que usó, o null */
  tend(starts, on) {
    const L = this.lines.cable, tied = on.filter((m) => MACH[m.kind]?.gen || MACH[m.kind]?.store).flatMap((m) => this.around(m)).filter((t) => this.free(...t)); let best = null;
    const down = new Set(tied.map((t) => key(...t))); for (const k of L.keys()) { const [x, z] = at(k); if (this.grounded('cable', x, z).length && this.free(x, z)) down.add(key(x, z)); }
    const one = starts.find((t) => down.has(key(...t))); if (one) { L.set(node(...one), L.get(node(...one)) || 0); this.touch(); return one; }
    for (const h of [1, 2, -1, 0]) {
      const [per, drop] = VIA[h], cost = new Map(), from = new Map(), heap = [], less = (a, b) => heap[a][0] < heap[b][0], swap = (a, b) => { [heap[a], heap[b]] = [heap[b], heap[a]]; };
      const add = (c, t, d, p) => { const s = `${key(...t)}|${d}`; if (c >= (cost.get(s) ?? Infinity) || (best && c >= best.c)) return; cost.set(s, c); from.set(s, p); heap.push([c, t, d]); let i = heap.length - 1; while (i && less(i, i - 1 >> 1)) { swap(i, i - 1 >> 1); i = i - 1 >> 1; } };
      const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && less(c, m)) m = c; if (m === i) break; swap(i, m); i = m; } } return r; };
      for (const t of starts) if (this.open(...t, h)) add(drop, t, -1, null);
      while (heap.length) {
        const [c, t, d] = pop(), s = `${key(...t)}|${d}`; if (c > cost.get(s)) continue; if (best && c >= best.c) break; const k = key(...t), same = L.has(node(...t, h));
        if (same || d === 9) { const way = []; for (let p = d === 9 ? from.get(s) : s; p; p = from.get(p)) way.unshift(at(p.split('|')[0])); best = { c, h, way, end: !same }; break; }
        if (down.has(k)) add(c + drop + 1e-6, t, 9, s);
        DIRS.forEach(([p, q], n) => { const u = [t[0] + p, t[1] + q]; if (this.open(...u, h) && this.along(t, u, h)) add(c + per + (d >= 0 && d !== n ? 0.3 : 0), u, n, s); });
      }
    }
    if (!best) return null; const { h, way, end } = best; way.forEach((t, i) => { const k = node(...t, h); L.set(k, (L.get(k) || 0) | (h && (!i || (end && i === way.length - 1)) ? DROP : 0)); if (!i) return; const p = way[i - 1], d = DIRS.findIndex(([a, b]) => p[0] + a === t[0] && p[1] + b === t[1]), q = node(...p, h); L.set(q, L.get(q) | 1 << d); L.set(k, L.get(k) | 1 << (d + 2) % 4); });
    this.touch(); return way[0];
  }
  /** Paredes que toca una baldosa: rumbos 0 a 3. El frente vidriado de la cabina no cuenta */
  hugs(x, z) { const r = this.roomAt(x, z); if (!r) return []; const u = x - S * r.i, v = z - S * r.j; return [u === 2 && 0, v === 4 && 1, u === -2 && 2, v === 0 && r.type !== 'cabina' && 3].filter((d) => d !== false); }
  /** ¿Puede pasar una línea por ahí a esa altura? */
  open(x, z, h = 0) { if (!h) return this.free(x, z); if (!this.roomAt(x, z)) return false; const k = this.itemAt(x, z)?.kind; if (h === 1) return !k && this.hugs(x, z).length > 0; return h > 0 ? !k || (!TALL.has(k) && k !== 'escalera') : k !== 'hueco' && k !== 'compuerta'; }
  /** Por la pared solo se avanza pegado a ella, o atravesándola */
  along(a, b, h) { if (h !== 1 || this.roomAt(...a) !== this.roomAt(...b)) return true; const w = this.hugs(...b); return this.hugs(...a).some((d) => w.includes(d)); }
  /** Tramos de una baldosa que llegan al piso: ahí se unen entre sí y con las máquinas */
  grounded(kind, x, z) { const L = this.lines[kind], out = []; for (const h of [0, -1, 1, 2]) { const k = node(x, z, h), v = L.get(k); if (v !== undefined && (!h || v & DROP)) out.push(k); } return out; }
  /** Red que llega al piso en esa baldosa */
  netAt(kind, x, z) { const N = this.nets(kind); for (const k of this.grounded(kind, x, z)) { const n = N.get(k); if (n !== undefined) return n; } return undefined; }
  /** Camino más corto y derecho por baldosas libres. [] si no hay. ok(x, z): filtro extra · h: altura */
  path(a, b, ok = () => true, h = 0) {
    const goal = Array.isArray(b[0]) ? new Set(b.map((t) => key(...t))) : new Set([key(...b)]); if (!this.open(...a, h)) return [];
    const best = new Map([[`${key(...a)}|-1`, 0]]), from = new Map(), open = [[0, a, -1]];
    while (open.length) {
      let i = 0; for (let n = 1; n < open.length; n++) if (open[n][0] < open[i][0]) i = n;
      const [c, t, d] = open.splice(i, 1)[0], s = `${key(...t)}|${d}`; if (c > best.get(s)) continue;
      if (goal.has(key(...t))) { const out = [t]; let p = s; while (from.has(p)) { p = from.get(p); out.unshift(at(p.split('|')[0])); } return out; }
      DIRS.forEach(([p, q], n) => { const u = [t[0] + p, t[1] + q], w = c + 1 + (d >= 0 && d !== n ? 0.3 : 0), k = `${key(...u)}|${n}`; if (this.open(...u, h) && this.along(t, u, h) && (goal.has(key(...u)) || ok(...u)) && w < (best.get(k) ?? Infinity)) { best.set(k, w); from.set(k, s); open.push([w, u, n]); } });
    }
    return [];
  }
  /** Metros nuevos que pide un recorrido */
  fresh(kind, tiles, h = 0) { return tiles.filter(([x, z]) => !this.lines[kind].has(node(x, z, h))).length; }
  lineCost(kind, tiles, h = 0) { return Math.max(0, this.fresh(kind, tiles, h) - this.spool[kind]) * LINE_COST; }
  /** Tiende una línea por baldosas vecinas; craft paga lo que no alcance del rollo. Fuera del piso, las dos puntas bajan hasta él */
  lay(kind, tiles, craft = null, h = 0) {
    if (!tiles.length || tiles.some(([x, z]) => !this.open(x, z, h)) || (h && [tiles[0], tiles.at(-1)].some((t) => !this.free(...t)))) return false;
    const n = this.fresh(kind, tiles, h), cost = this.lineCost(kind, tiles, h);
    if (cost > 0) { if (!craft || (craft.cargo.metal || 0) + EPS < cost) return false; craft.cargo.metal -= cost; }
    this.spool[kind] = Math.max(0, this.spool[kind] - n);
    const L = this.lines[kind]; tiles.forEach((t, i) => { const k = node(...t, h); L.set(k, (L.get(k) || 0) | (h && (!i || i === tiles.length - 1) ? DROP : 0)); if (!i) return; const p = tiles[i - 1], d = DIRS.findIndex(([a, b]) => p[0] + a === t[0] && p[1] + b === t[1]), q = node(...p, h); if (d < 0) return; L.set(q, L.get(q) | 1 << d); L.set(k, L.get(k) | 1 << (d + 2) % 4); });
    this.touch(); return true;
  }
  /** Saca el tramo de una baldosa y lo devuelve al rollo. Las puntas que quedan sueltas bajan al piso */
  cut(kind, x, z, h = 0) {
    const L = this.lines[kind]; if (!L.delete(node(x, z, h))) return false;
    DIRS.forEach(([a, b], d) => { const k = node(x + a, z + b, h); if (L.has(k) && L.get(k) & 1 << (d + 2) % 4) L.set(k, (L.get(k) & ~(1 << (d + 2) % 4)) | (h && this.free(x + a, z + b) ? DROP : 0)); }); this.spool[kind]++; this.valves.delete(`${kind}|${node(x, z, h)}`); this.faults = this.faults.filter((f) => f.line !== kind || f.x !== x || f.z !== z || (f.h || 0) !== h); this.touch(); return true;
  }
  /** Una llave cerrada o una avería cortan la línea en ese tramo */
  shut(kind, k) { return this.valves.get(`${kind}|${k}`) === false || this.faults.some((f) => f.line === kind && node(f.x, f.z, f.h) === k); }
  /** Pone una llave en una línea, o la abre y cierra si ya está */
  valve(kind, x, z, h = 0) { const t = node(x, z, h), k = `${kind}|${t}`; if (!this.lines[kind]?.has(t)) return null; this.valves.set(k, this.valves.has(k) ? !this.valves.get(k) : true); this.touch(); return this.valves.get(k); }
  /** Llave que hay en esa baldosa: [línea, altura], o null */
  valveAt(x, z) { for (const l in LINES) for (const [h] of HEIGHTS) if (this.valves.has(`${l}|${node(x, z, h)}`)) return [l, h]; return null; }
  /** Redes de una línea: baldosa → número de red */
  nets(kind) {
    const c = this.cache.nets ||= {}; if (c[kind]) return c[kind];
    const L = this.lines[kind], of = new Map(), tie = this.ties(kind), off = new Set([...L.keys()].filter((k) => this.shut(kind, k))); let n = 0;
    for (const k of L.keys()) { if (of.has(k) || off.has(k)) continue; const go = [k]; of.set(k, n); while (go.length) { const t = go.pop(), [x, z, h] = at(t), add = (u) => { if (L.has(u) && !of.has(u) && !off.has(u)) { of.set(u, n); go.push(u); } }; DIRS.forEach(([a, b], d) => { if (L.get(t) & 1 << d) add(node(x + a, z + b, h)); }); for (const u of tie.get(t) || []) add(u); } n++; }
    return (c[kind] = of);
  }
  /** Tramos unidos sin ser vecinos: distinta altura en la misma baldosa, los dos pisos al lado de una escalera, y los cables de un mismo generador */
  ties(kind) {
    const c = this.cache.ties ||= {}; if (c[kind]) return c[kind]; const L = this.lines[kind], out = new Map(), tie = (l) => { if (l.length > 1) for (const t of l) out.set(t, [...(out.get(t) || []), ...l.filter((u) => u !== t)]); }, done = new Set();
    for (const k of L.keys()) { const [x, z, h] = at(k); if (h && !done.has(key(x, z))) { done.add(key(x, z)); tie(this.grounded(kind, x, z)); } }
    for (const [[x, z]] of this.risers(kind)) { const a = this.grounded(kind, x, z), b = this.grounded(kind, x + WIDE, z); for (const t of a) out.set(t, [...(out.get(t) || []), ...b]); for (const t of b) out.set(t, [...(out.get(t) || []), ...a]); }
    if (kind === 'cable') for (const m of this.items) if (MACH[m.kind].gen || MACH[m.kind].store) tie(this.around(m).flatMap((t) => this.grounded(kind, ...t)).filter((t) => !this.shut(kind, t)));
    return (c[kind] = out);
  }
  /** Baldosas al lado de una escalera donde la línea sigue al otro piso: [[x, z] de abajo] */
  risers(kind) { return this.items.filter((m) => m.kind === 'escalera').flatMap((m) => this.around(m).filter(([x, z]) => this.grounded(kind, x, z).length && this.grounded(kind, x + WIDE, z).length)).map((t) => [t]); }
  /** Baldosas pegadas a un equipo, dentro de su misma sala */
  around(m) { const { tiles } = this.shape(m), own = new Set(tiles.map((t) => key(...t))), room = this.roomAt(...tiles[0]); return [...new Map(tiles.flatMap(([x, z]) => DIRS.map(([a, b]) => [x + a, z + b])).filter(([x, z]) => !own.has(key(x, z)) && this.roomAt(x, z) === room).map((t) => [key(...t), t])).values()]; }
  /** Redes de esa línea que tocan un equipo */
  joined(m, kind) { return MACH[m.kind].touch?.includes(kind) ? [...new Set(this.around(m).map((t) => this.netAt(kind, ...t)).filter((n) => n !== undefined))] : []; }
  /** Todo lo que cuelga de cada red: {supply, res: Set, silo: llega al depósito, bay: llega al módulo de sonda, o2, fuel} */
  grid(kind) {
    const c = this.cache.info ||= {}; if (c[kind]) return c[kind];
    const nets = this.nets(kind), info = Array.from({ length: Math.max(-1, ...nets.values()) + 1 }, () => ({ supply: 0, store: [], res: new Set(), ends: [], silo: false, bay: false, o2: false, fuel: false }));
    for (const m of this.items) {
      for (const n of this.joined(m, kind)) { if (MACH[m.kind].gen && kind === 'cable') info[n].supply += MACH[m.kind].gen; if (MACH[m.kind].store && !info[n].store.includes(m)) info[n].store.push(m); if (m.kind === 'silo') info[n].silo = true; if (m.kind === 'boca') info[n].bay = true; if (m.kind === 'valvula') info[n].fuel = true; if (m.kind === 'o2') info[n].o2 = true; }
      for (const p of this.shape(m).ports) { const n = p.line === kind ? this.netAt(kind, p.x, p.z) : undefined; if (n !== undefined) { info[n].res.add(p.res); info[n].ends.push({ m, dir: p.dir, res: p.res }); } }
    }
    return (c[kind] = info);
  }
  /** ¿Lo que corta el cable de esta máquina es una avería o una llave cerrada? '' si ninguna */
  severed(m, n) {
    const nets = this.nets('cable'), by = this.around(m).flatMap((t) => this.grounded('cable', ...t)), cut = [...this.lines.cable.keys()].filter((t) => this.shut('cable', t) && (by.includes(t) || (n !== undefined && DIRS.some(([a, b]) => nets.get(node(at(t)[0] + a, at(t)[1] + b, at(t)[2])) === n))));
    return !cut.length ? '' : cut.some((t) => this.faults.some((f) => f.line === 'cable' && node(f.x, f.z, f.h) === t)) ? 'Avería: el cable está cortado' : 'Llave cerrada en el cable';
  }
  /** Conexiones de una máquina: [{line, dir, res, opt, x, z, net, ok, why}] */
  links(m) {
    const c = this.cache.links ||= new Map(); if (c.has(m)) return c.get(m);
    const D = MACH[m.kind], out = [];
    if (D.use) { const nets = this.joined(m, 'cable'), n = nets.sort((a, b) => this.grid('cable')[b].supply - this.grid('cable')[a].supply)[0], ok = n !== undefined && (this.grid('cable')[n].supply > 0 || this.grid('cable')[n].store.length > 0); out.push({ line: 'cable', dir: 'in', res: 'energía', net: n, ok, why: ok ? '' : this.severed(m, n) || (n === undefined ? 'Falta un cable' : 'El cable no llega a un generador') }); }
    if (m.kind === 'boca') { const nets = this.joined(m, 'tubo'), n = nets.find((i) => this.grid('tubo')[i].silo) ?? nets[0], ok = n !== undefined && this.grid('tubo')[n].silo; out.push({ line: 'tubo', dir: 'out', res: '#carga', net: n, ok, why: ok ? '' : n === undefined ? 'Falta un tubo hasta el depósito' : 'El tubo no llega al depósito' }); }
    for (const p of this.shape(m).ports) {
      const on = this.grounded(p.line, p.x, p.z), n = this.netAt(p.line, p.x, p.z), g = n === undefined ? null : this.grid(p.line)[n], air = p.res === 'oxigeno', name = goodName(p.res).toLowerCase(), shut = !g && on.some((t) => this.shut(p.line, t));
      const why = shut ? (this.faults.some((f) => f.line === p.line && f.x === p.x && f.z === p.z) ? `Avería en ${p.line === 'tubo' ? 'el tubo' : 'el caño'}` : 'Llave cerrada') : !g ? `Falta ${p.line === 'tubo' ? 'un tubo' : 'un caño'} de ${name}` : p.line === 'cano' && g.res.size > 1 ? `El caño mezcla ${[...g.res].map((r) => goodName(r).toLowerCase()).join(' y ').replace(/ y (?=hi)/, ' e ')}` : air ? (g.o2 || g.silo ? '' : 'El caño no llega al tanque de oxígeno') : g.silo || (p.res === 'deuterio' && g.fuel) || g.ends.some((e) => e.res === p.res && e.dir !== p.dir) ? '' : `${p.line === 'tubo' ? 'El tubo' : 'El caño'} de ${name} no llega al depósito`;
      const from = p.dir === 'in' && g && !g.silo ? g.ends.filter((e) => e.dir === 'out' && e.res === p.res).map((e) => e.m) : null; // sin depósito: solo le llega lo que hacen esas máquinas
      out.push({ ...p, from, net: n, ok: !why, why });
    }
    c.set(m, out); return out;
  }
  /** Qué le falta a una línea recién tendida para servir. '' si ya une algo */
  loose(kind, tile, h = 0) {
    const n = this.nets(kind).get(node(...tile, h)), g = this.grid(kind)[n], name = LINES[kind].name; if (!g) return '';
    if (kind === 'cable') return !g.supply && !g.store.length ? `${name} tendido: todavía no llega a un generador` : this.items.some((m) => MACH[m.kind].use && this.joined(m, kind).includes(n)) ? '' : `${name} tendido: todavía no llega a una máquina`;
    if (!g.ends.length && g.bay) return g.silo ? '' : `${name} tendido: todavía no llega al depósito`; const bad = g.ends.map((e) => this.links(e.m).find((l) => l.line === kind && l.net === n && !l.ok)).find(Boolean); return !g.ends.length ? `${name} tendido: todavía no llega a la entrada ni a la salida de una máquina` : bad ? `${name} tendido. ${bad.why}` : '';
  }
  /** Qué uniría ese tendido antes de hacerlo: {joins: equipos que toca, miss: lo que le falta, after: lo que todavía le va a faltar a una máquina} */
  preview(kind, tiles, h = 0) {
    const D = new Deck(JSON.parse(JSON.stringify(this.save()))); D.items = this.items; D.touch(); if (!D.lay(kind, tiles, { cargo: { metal: 9 } }, h)) return null;
    const n = D.nets(kind).get(node(...tiles[0], h)), g = D.grid(kind)[n]; if (!g) return null;
    const on = kind === 'cable' ? D.items.filter((m) => D.joined(m, kind).includes(n)) : [...new Set([...D.items.filter((m) => ['boca', 'silo', 'o2', 'valvula'].includes(m.kind) && D.joined(m, kind).includes(n)), ...g.ends.map((e) => e.m)])];
    const was = this.nets(kind).get(node(...tiles[0], h)), old = (m) => was !== undefined && this.joined(m, kind).includes(was); on.sort((a, b) => old(a) - old(b)); // primero lo que se suma
    const joins = [...new Set(on.map((m) => MACH[m.kind].name))], left = on.filter((m) => MACH[m.kind].use && D.links(m).some((l) => l.line === kind && l.ok)).flatMap((m) => D.links(m).filter((l) => !l.ok && !l.opt).map((l) => ({ m, line: l.line, res: l.res })));
    return { joins, miss: D.loose(kind, tiles[0], h).replace(/^[^:.]*[:.] /, ''), after: left[0] || null };
  }
  ready(m) { return this.links(m).every((l) => l.ok || l.opt); }
  /** Conecta sola una máquina con lo que tenga más cerca. Devuelve lo que no pudo unir */
  wire(m, all = false, craft = null, tank = true) {
    const fail = [];
    for (let i = 0; i < this.links(m).length; i++) {
      const l = this.links(m)[i]; if (l.line === 'cable' || l.ok || (l.opt && !all)) continue;
      const near = (kinds) => this.items.filter((x) => kinds.includes(x.kind)).flatMap((x) => this.around(x)), info = this.grid(l.line), nets = this.nets(l.line);
      const good = [...nets].filter(([, n]) => l.line === 'tubo' ? info[n].silo : (l.res === 'oxigeno' ? info[n].o2 : l.res === 'deuterio' ? info[n].fuel || (!tank && info[n].silo) : info[n].silo) && [...info[n].res].every((r) => r === l.res)).map(([t]) => at(t).slice(0, 2)).filter((t) => this.grounded(l.line, ...t).length);
      const ends = [...good, ...near(l.res === 'oxigeno' ? ['o2'] : l.res === 'deuterio' ? [tank ? 'valvula' : 'silo'] : ['silo'])], goal = new Set(good.map((t) => key(...t)));
      // un caño no puede cruzar otro de distinto gas ni pasar por la boca de otra máquina
      const bad = l.line === 'cano' ? new Set([...[...nets.keys()].map((t) => key(...at(t).slice(0, 2))).filter((t) => !goal.has(t) && this.grounded(l.line, ...at(t)).length), ...this.items.flatMap((x) => this.shape(x).ports).filter((p) => p.line === 'cano' && p.res !== l.res).map((p) => key(p.x, p.z)), ...(l.res === 'oxigeno' ? [] : near(['o2']).map((t) => key(...t)))]) : new Set();
      const starts = l.x === undefined ? this.around(m).filter((t) => this.free(...t)) : [[l.x, l.z]], to = ends.filter((t) => this.free(...t) && !bad.has(key(...t)));
      let done = false; // por el piso; si no hay lugar, por debajo, por el techo o por la pared
      for (const h of to.length ? [0, -1, 2, 1] : []) {
        const busy = (x, z) => l.line === 'cano' && (h ? nets.has(node(x, z, h)) : bad.has(key(x, z))), ways = starts.filter((t) => !bad.has(key(...t)) && !(h && busy(...t))).map((t) => this.path(t, h ? to.filter((u) => !busy(...u)) : to, (x, z) => !busy(x, z), h)).filter((w) => w.length).sort((a, b) => a.length - b.length);
        if (ways.length && (done = this.lay(l.line, ways[0], craft, h))) break;
      }
      if (!done) fail.push(l);
    }
    if (tank && fail.some((l) => l.res === 'deuterio')) return this.wire(m, all, craft, false); // sin camino al tanque, que al menos llegue al depósito
    return fail;
  }
}
