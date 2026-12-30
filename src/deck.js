// Plano de la nave: salas, máquinas sobre una grilla de 1 m, y cables, caños y tubos que las unen. Solo reglas, sin dibujo.
//
// Coordenadas de cubierta, en metros: cada baldosa tiene su centro en (x, z) enteros, x a la derecha y z hacia atrás.
// Una sala (i, j) ocupa 5 × 5 baldosas: x de 5i−2 a 5i+2, z de 5j a 5j+4. La cabina es siempre la (0, 0), con la proa en z = −0,5.
import { goodName } from './resources.js';

export const S = 5, HIGH = 2.6, MAX_ROOMS = 26;
const EPS = 1e-9, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const key = (x, z) => `${x},${z}`, at = (k) => k.split(',').map(Number);

/** Salas. fixed: equipos que vienen con la sala, [tipo, x, z, giro] desde su centro delantero */
export const ROOMS = {
  cabina: { name: 'Cabina', text: 'Puesto de pilotaje, computadora y oxígeno', fixed: [['puesto', -2, 0, 0], ['computadora', 2, 3, 3], ['o2', -2, 3, 1]] },
  sala: { name: 'Sala de máquinas', text: 'Espacio libre para fundidoras y otras máquinas', cost: { metal: 0.2 }, fixed: [] },
  bodega: { name: 'Bodega', text: '+6 t de carga y otra boca de carga', cost: { metal: 0.15, placas: 0.12 }, fixed: [['boca', 1, 0, 0]] },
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
  separador: { name: 'Separador de deuterio', w: 2, d: 1, use: 50, text: 'Hielo → deuterio para el tanque', cost: { metal: 0.15, silicio: 0.01 }, touch: ['cable'], in: { hielo: 0.18 }, out: { deuterio: 0.07 },
    ports: [[0, 1, 'tubo', 'in', 'hielo'], [1, 1, 'cano', 'out', 'deuterio']], levels: [500, 2000, 5000], unit: 'kg', rule: (v) => `Separar hasta tener ${v} kg guardados, o el tanque lleno` },
  bateria: { name: 'Batería', w: 1, d: 1, store: 120, power: 60, text: 'Guarda 120 kWh: carga lo que sobra y lo entrega en los picos', cost: { metal: 0.04, azufre: 0.02 }, touch: ['cable'] },
  sabatier: { name: 'Reactor Sabatier', w: 2, d: 1, use: 25, text: 'Dióxido de carbono + hidrógeno → metano y agua', cost: { metal: 0.15, titanio: 0.03 }, touch: ['cable'], in: { co2: 0.011, hidrogeno: 0.002 }, out: { metano: 0.004, hielo: 0.009 },
    ports: [[0, 1, 'cano', 'in', 'co2'], [1, 1, 'cano', 'in', 'hidrogeno'], [-1, 0, 'cano', 'out', 'metano'], [2, 0, 'tubo', 'out', 'hielo']], levels: [50, 200, 500], unit: 'kg', rule: (v) => `Trabajar hasta tener ${v} kg de metano` },
  cargador: { name: 'Cargador de sondas', w: 1, d: 1, use: 30, text: 'Recarga las sondas acopladas. Va en una bodega o un hangar', cost: { metal: 0.05, silicio: 0.005 }, touch: ['cable'], rooms: ['bodega', 'hangar'], levels: [100], unit: '%', rule: () => 'Cargar apenas se acoplan' },
  // Equipos fijos de cada sala
  puesto: { name: 'Puesto de pilotaje', w: 5, d: 2, fixed: true }, computadora: { name: 'Computadora', w: 1, d: 1, fixed: true },
  o2: { name: 'Tanque de oxígeno', w: 1, d: 1, fixed: true, touch: ['cano'], text: 'Recibe oxígeno por caño' },
  boca: { name: 'Boca de carga', w: 2, d: 1, fixed: true, touch: ['tubo', 'cano'], text: 'Une la bodega con tubos (sólidos) y caños (gases)' },
  reactor: { name: 'Reactor', w: 3, d: 2, fixed: true, gen: 60, touch: ['cable'], text: 'Mueve la nave y da 60 kW' }, valvula: { name: 'Válvula de combustible', w: 1, d: 1, fixed: true, touch: ['cano'], text: 'Un caño de deuterio hasta acá llena el tanque solo' },
  deposito: { name: 'Tanque de combustible', w: 3, d: 3, fixed: true }, compuerta: { name: 'Compuerta de sondas', w: 3, d: 3, fixed: true },
};
/** cap: kW por cable, kg/h por caño o tubo */
export const LINES = {
  cable: { name: 'Cable', text: 'Lleva energía. Aguanta 120 kW', cap: 120 },
  cano: { name: 'Caño', text: 'Lleva un solo gas o líquido', cap: 80 },
  tubo: { name: 'Tubo neumático', text: 'Lleva sólidos entre la bodega y las máquinas', cap: 200 },
};
const LINE_COST = 0.0005; // t de metal por metro, cuando se acaba el rollo
/** Panel radiador: kW que larga al espacio a 50 °C. Hasta dos por sala */
export const RADIATOR = { kw: 60, max: 2, cost: { metal: 0.05, placas: 0.04 } };
export const GASES = new Set(['oxigeno', 'hidrogeno', 'metano', 'co2', 'nitrogeno', 'helio3', 'deuterio']);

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
    this.version = 0; this.seq = 0; this.rooms = []; this.items = []; this.lines = { cable: new Map(), cano: new Map(), tubo: new Map() }; this.spool = { cable: 40, cano: 30, tubo: 40 }; this.valves = new Map(); this.faults = [];
    if (typeof o === 'object') return this.load(o);
    for (const [type, i, j] of (PLANS[o] || PLANS.colibri).rooms) this.pushRoom(type, i, j).base = true;
    for (const [kind, x, z, r] of START) this.push(kind, x, z, r);
    this.wire(this.items.find((m) => m.kind === 'cargador'), true); // lo único que viene conectado
  }
  save() { return { seq: this.seq, rooms: this.rooms.map(({ type, i, j, base, rad }) => [type, i, j, base ? 1 : 0, rad || 0]), items: this.items.filter((m) => !MACH[m.kind].fixed).map(({ id, kind, x, z, r, mode, level, run, recipe, kwh, wear }) => ({ id, kind, x, z, r, mode, level, run, recipe, kwh, wear })), lines: Object.fromEntries(Object.entries(this.lines).map(([k, m]) => [k, [...m].map(([t, v]) => [...at(t), v])])), spool: { ...this.spool }, valves: [...this.valves], faults: this.faults.map((f) => ({ ...f })) }; }
  load(o) {
    for (const [type, i, j, base, rad] of o.rooms) Object.assign(this.pushRoom(type, i, j), { base: !!base, rad: rad || 0 });
    for (const m of o.items) { const n = { ...m }, L = MACH[m.kind]?.levels; if (L && n.level && !L.includes(n.level)) n.level = L.find((v) => v >= n.level) || L.at(-1); this.items.push(n); }
    this.seq = Math.max(o.seq || 0, ...o.items.map((m) => m.id));
    for (const k in this.lines) for (const [x, z, v] of o.lines?.[k] || []) this.lines[k].set(key(x, z), v);
    Object.assign(this.spool, o.spool); this.valves = new Map(o.valves || []); this.faults = (o.faults || []).map((f) => ({ ...f })); this.touch();
  }
  touch() { this.version++; this.cache = {}; }

  // ---------------------------------------------------------------- salas
  room(i, j) { return this.rooms.find((r) => r.i === i && r.j === j) || null; }
  roomAt(x, z) { return this.room(Math.floor((x + 2) / S), Math.floor(z / S)); }
  count(type) { return this.rooms.filter((r) => r.type === type).length; }
  pushRoom(type, i, j) {
    const room = { type, i, j }; this.rooms.push(room);
    for (const [kind, x, z, r] of ROOMS[type].fixed) this.items.push({ id: `${kind}@${i},${j}`, kind, x: S * i + x, z: S * j + z, r, room });
    this.touch(); return room;
  }
  /** Extremos de la cubierta en metros: {x0, x1, z0, z1} */
  get box() { return { x0: Math.min(...this.rooms.map((r) => r.i)) * S - 2.5, x1: Math.max(...this.rooms.map((r) => r.i)) * S + 2.5, z0: -0.5, z1: Math.max(...this.rooms.map((r) => r.j)) * S + 4.5 }; }
  /** Centro de la nave, en coordenadas de cubierta [x, z] */
  get center() { const b = this.box; return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; }
  /** Puertas: entre cada par de salas vecinas. a, b: salas · x, z: baldosa del lado de a · dir: 0 hacia +x, 1 hacia +z */
  doors() {
    return this.cache.doors ||= this.rooms.flatMap((a) => [[1, 0, 0], [0, 1, 1]].map(([di, dj, dir]) => {
      const b = this.room(a.i + di, a.j + dj); return b && this.opens(a, b) ? { a, b, dir, x: S * a.i + 2 * di, z: S * a.j + 2 + 2 * dj } : null;
    }).filter(Boolean));
  }
  opens(a, b) { return !(a.type === 'motor' && b.j > a.j) && !(b.type === 'motor' && a.j > b.j) && !(a.type === 'cabina' && b.i !== a.i) && !(b.type === 'cabina' && a.i !== b.i); }
  /** Por qué no se puede agregar esa sala ahí. '' si se puede */
  canRoom(type, i, j) {
    if (type === 'cabina' || !ROOMS[type]) return 'No se puede';
    if (this.room(i, j)) return 'Ya hay una sala';
    if (this.rooms.length >= MAX_ROOMS) return 'La nave no puede ser más grande';
    if (j < 1) return 'La cabina necesita la vista libre';
    if (this.room(i, j - 1)?.type === 'motor') return 'Ahí sale el chorro del motor';
    if (type === 'motor' && this.room(i, j + 1)) return 'El motor necesita la parte de atrás libre';
    const me = { type, i, j }, near = DIRS.map(([a, b]) => this.room(i + a, j + b)).filter((r) => r && this.opens(me, r));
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
    if (['motor', 'bodega'].includes(r.type) && this.count(r.type) < 2) return `Es ${r.type === 'motor' ? 'tu único motor' : 'tu única bodega'}`;
    if (this.items.some((m) => !MACH[m.kind].fixed && this.roomAt(m.x, m.z) === r)) return 'Primero sacá las máquinas';
    const left = this.rooms.filter((x) => x !== r), seen = new Set([left[0]]), go = [left[0]];
    while (go.length) { const a = go.pop(); for (const [di, dj] of DIRS) { const b = left.find((x) => x.i === a.i + di && x.j === a.j + dj); if (b && !seen.has(b) && this.opens(a, b)) { seen.add(b); go.push(b); } } }
    return seen.size === left.length ? '' : 'Separaría la nave en dos';
  }
  dropRoom(r) {
    if (this.canDropRoom(r)) return false;
    for (const k in this.lines) for (const t of [...this.lines[k].keys()]) if (this.roomAt(...at(t)) === r) this.cut(k, ...at(t));
    this.items = this.items.filter((m) => m.room !== r); this.rooms = this.rooms.filter((x) => x !== r); this.touch(); return true;
  }

  // ------------------------------------------------------------- máquinas
  get(id) { return this.items.find((m) => String(m.id) === String(id)); }
  shape(m) { const c = this.cache.shapes ||= new Map(); if (!c.has(m)) c.set(m, shape(m.kind, m.x, m.z, m.r)); return c.get(m); }
  itemAt(x, z) { const c = this.cache.grid ||= new Map(this.items.flatMap((m) => this.shape(m).tiles.map(([a, b]) => [key(a, b), m]))); return c.get(key(x, z)) || null; }
  free(x, z) { return !!this.roomAt(x, z) && !this.itemAt(x, z); }
  push(kind, x, z, r) {
    const m = { id: ++this.seq, kind, x, z, r: r & 3 }; if (MACH[kind].use) Object.assign(m, { mode: kind === 'cargador' ? 'auto' : 'off', level: MACH[kind].levels.at(-1), run: false }); if (MACH[kind].recipes) m.recipe = ''; if (MACH[kind].store) m.kwh = 0;
    this.items.push(m); this.touch(); return m;
  }
  canPlace(kind, x, z, r) {
    const { tiles } = shape(kind, x, z, r), room = this.roomAt(...tiles[0]), own = new Set(tiles.map((t) => key(...t)));
    if (tiles.some(([a, b]) => !this.roomAt(a, b) || this.roomAt(a, b) !== room)) return 'No entra';
    if (tiles.some(([a, b]) => this.itemAt(a, b))) return 'Está ocupado';
    if (MACH[kind].rooms && !MACH[kind].rooms.includes(room.type)) return 'Va en una bodega o un hangar';
    if (tiles.some(([a, b]) => Object.values(this.lines).some((l) => l.has(key(a, b))))) return 'Pasa una línea por ahí';
    if (this.doors().some((d) => own.has(key(d.x, d.z)) || own.has(key(...this.gate(d.b, d.a))))) return 'Tapa la puerta';
    // se tiene que poder caminar hasta cada sala y cada máquina
    const seen = this.walk(own), sees = (cells) => cells.some(([a, b]) => DIRS.some(([p, q]) => seen.has(key(a + p, b + q)) && this.roomAt(a + p, b + q) === this.roomAt(a, b)));
    if (!sees(tiles) || this.items.some((m) => !sees(this.shape(m).tiles)) || this.doors().some((d) => !seen.has(key(d.x, d.z)))) return 'Cierra el paso';
    return '';
  }
  /** Baldosas a las que se llega caminando desde la cabina */
  walk(extra = new Set()) {
    const seen = new Set([key(0, 2)]), go = [[0, 2]], gates = new Set(this.doors().map((d) => key(d.x, d.z) + key(...this.gate(d.b, d.a))));
    while (go.length) {
      const [x, z] = go.pop();
      for (const [a, b] of DIRS) {
        const n = [x + a, z + b], k = key(...n); if (seen.has(k) || extra.has(k) || !this.free(...n)) continue;
        if (this.roomAt(...n) !== this.roomAt(x, z) && !gates.has(key(x, z) + k) && !gates.has(k + key(x, z))) continue;
        seen.add(k); go.push(n);
      }
    }
    return seen;
  }
  place(kind, x, z, r) { return this.canPlace(kind, x, z, r) ? null : this.push(kind, x, z, r); }
  remove(m) { if (!m || MACH[m.kind].fixed) return false; this.items = this.items.filter((x) => x !== m); this.faults = this.faults.filter((f) => f.item !== m.id); this.touch(); return true; }
  first(id) { const m = this.get(id); this.items = [m, ...this.items.filter((x) => x !== m)]; this.touch(); }

  // -------------------------------------------------------------- líneas
  /** Camino más corto y derecho por baldosas libres. [] si no hay. ok(x, z): filtro extra */
  path(a, b, ok = () => true) {
    const goal = Array.isArray(b[0]) ? new Set(b.map((t) => key(...t))) : new Set([key(...b)]); if (!this.free(...a)) return [];
    const best = new Map([[`${key(...a)}|-1`, 0]]), from = new Map(), open = [[0, a, -1]];
    while (open.length) {
      let i = 0; for (let n = 1; n < open.length; n++) if (open[n][0] < open[i][0]) i = n;
      const [c, t, d] = open.splice(i, 1)[0], s = `${key(...t)}|${d}`; if (c > best.get(s)) continue;
      if (goal.has(key(...t))) { const out = [t]; let p = s; while (from.has(p)) { p = from.get(p); out.unshift(at(p.split('|')[0])); } return out; }
      DIRS.forEach(([p, q], n) => { const u = [t[0] + p, t[1] + q], w = c + 1 + (d >= 0 && d !== n ? 0.3 : 0), k = `${key(...u)}|${n}`; if (this.free(...u) && (goal.has(key(...u)) || ok(...u)) && w < (best.get(k) ?? Infinity)) { best.set(k, w); from.set(k, s); open.push([w, u, n]); } });
    }
    return [];
  }
  /** Metros nuevos que pide un recorrido */
  fresh(kind, tiles) { return tiles.filter((t) => !this.lines[kind].has(key(...t))).length; }
  lineCost(kind, tiles) { return Math.max(0, this.fresh(kind, tiles) - this.spool[kind]) * LINE_COST; }
  /** Tiende una línea por baldosas vecinas; craft paga lo que no alcance del rollo */
  lay(kind, tiles, craft = null) {
    if (!tiles.length || tiles.some(([x, z]) => !this.free(x, z))) return false;
    const n = this.fresh(kind, tiles), cost = this.lineCost(kind, tiles);
    if (cost > 0) { if (!craft || (craft.cargo.metal || 0) + EPS < cost) return false; craft.cargo.metal -= cost; }
    this.spool[kind] = Math.max(0, this.spool[kind] - n);
    const L = this.lines[kind]; tiles.forEach((t, i) => { const k = key(...t); L.set(k, L.get(k) || 0); if (!i) return; const [px, pz] = tiles[i - 1], d = DIRS.findIndex(([a, b]) => px + a === t[0] && pz + b === t[1]); if (d < 0) return; L.set(key(px, pz), L.get(key(px, pz)) | 1 << d); L.set(k, L.get(k) | 1 << (d + 2) % 4); });
    this.touch(); return true;
  }
  /** Saca el tramo de una baldosa y lo devuelve al rollo */
  cut(kind, x, z) {
    const L = this.lines[kind]; if (!L.delete(key(x, z))) return false;
    DIRS.forEach(([a, b], d) => { const k = key(x + a, z + b); if (L.has(k)) L.set(k, L.get(k) & ~(1 << (d + 2) % 4)); }); this.spool[kind]++; this.valves.delete(`${kind}|${key(x, z)}`); this.faults = this.faults.filter((f) => f.line !== kind || f.x !== x || f.z !== z); this.touch(); return true;
  }
  /** Una llave cerrada o una avería cortan la línea en esa baldosa */
  shut(kind, k) { return this.valves.get(`${kind}|${k}`) === false || this.faults.some((f) => f.line === kind && key(f.x, f.z) === k); }
  /** Pone una llave en una línea, o la abre y cierra si ya está */
  valve(kind, x, z) { const k = `${kind}|${key(x, z)}`; if (!this.lines[kind]?.has(key(x, z))) return null; this.valves.set(k, this.valves.has(k) ? !this.valves.get(k) : true); this.touch(); return this.valves.get(k); }
  /** Línea de esa baldosa que tiene llave: '' si ninguna */
  valveAt(x, z) { return Object.keys(LINES).find((l) => this.valves.has(`${l}|${key(x, z)}`)) || ''; }
  faultAt(x, z) { return this.faults.find((f) => f.line && f.x === x && f.z === z) || null; }
  /** Redes de una línea: baldosa → número de red */
  nets(kind) {
    const c = this.cache.nets ||= {}; if (c[kind]) return c[kind];
    const L = this.lines[kind], of = new Map(), tie = new Map(), off = new Set([...L.keys()].filter((k) => this.shut(kind, k))); let n = 0;
    if (kind === 'cable') for (const m of this.items) if (MACH[m.kind].gen || MACH[m.kind].store) { const by = this.around(m).map((t) => key(...t)).filter((t) => L.has(t) && !off.has(t)); for (const t of by) tie.set(t, [...(tie.get(t) || []), ...by]); } // los cables que toca un mismo generador son uno solo
    for (const k of L.keys()) { if (of.has(k) || off.has(k)) continue; const go = [k]; of.set(k, n); while (go.length) { const t = go.pop(), [x, z] = at(t); DIRS.forEach(([a, b], d) => { const u = key(x + a, z + b); if (L.get(t) & 1 << d && L.has(u) && !of.has(u) && !off.has(u)) { of.set(u, n); go.push(u); } }); for (const u of tie.get(t) || []) if (!of.has(u)) { of.set(u, n); go.push(u); } } n++; }
    return (c[kind] = of);
  }
  /** Baldosas pegadas a un equipo, dentro de su misma sala */
  around(m) { const { tiles } = this.shape(m), own = new Set(tiles.map((t) => key(...t))), room = this.roomAt(...tiles[0]); return [...new Map(tiles.flatMap(([x, z]) => DIRS.map(([a, b]) => [x + a, z + b])).filter(([x, z]) => !own.has(key(x, z)) && this.roomAt(x, z) === room).map((t) => [key(...t), t])).values()]; }
  /** Redes de esa línea que tocan un equipo */
  joined(m, kind) { return MACH[m.kind].touch?.includes(kind) ? [...new Set(this.around(m).map((t) => this.nets(kind).get(key(...t))).filter((n) => n !== undefined))] : []; }
  /** Todo lo que cuelga de cada red: {supply, res: Set, boca, o2} */
  grid(kind) {
    const c = this.cache.info ||= {}; if (c[kind]) return c[kind];
    const nets = this.nets(kind), info = Array.from({ length: Math.max(-1, ...nets.values()) + 1 }, () => ({ supply: 0, store: [], res: new Set(), ends: [], boca: false, o2: false, fuel: false }));
    for (const m of this.items) {
      for (const n of this.joined(m, kind)) { if (MACH[m.kind].gen && kind === 'cable') info[n].supply += MACH[m.kind].gen; if (MACH[m.kind].store && !info[n].store.includes(m)) info[n].store.push(m); if (m.kind === 'boca') info[n].boca = true; if (m.kind === 'valvula') info[n].fuel = true; if (m.kind === 'o2') info[n].o2 = true; }
      for (const p of this.shape(m).ports) { const n = nets.get(key(p.x, p.z)); if (p.line === kind && n !== undefined) { info[n].res.add(p.res); info[n].ends.push({ m, dir: p.dir, res: p.res }); } }
    }
    return (c[kind] = info);
  }
  /** ¿Lo que corta el cable de esta máquina es una avería o una llave cerrada? '' si ninguna */
  severed(m, n) {
    const nets = this.nets('cable'), by = this.around(m).map((t) => key(...t)), cut = [...this.lines.cable.keys()].filter((t) => this.shut('cable', t) && (by.includes(t) || (n !== undefined && DIRS.some(([a, b]) => nets.get(key(at(t)[0] + a, at(t)[1] + b)) === n))));
    return !cut.length ? '' : cut.some((t) => this.faults.some((f) => f.line === 'cable' && key(f.x, f.z) === t)) ? 'Avería: el cable está cortado' : 'Llave cerrada en el cable';
  }
  /** Conexiones de una máquina: [{line, dir, res, opt, x, z, net, ok, why}] */
  links(m) {
    const c = this.cache.links ||= new Map(); if (c.has(m)) return c.get(m);
    const D = MACH[m.kind], out = [];
    if (D.use) { const nets = this.joined(m, 'cable'), n = nets.sort((a, b) => this.grid('cable')[b].supply - this.grid('cable')[a].supply)[0], ok = n !== undefined && (this.grid('cable')[n].supply > 0 || this.grid('cable')[n].store.length > 0); out.push({ line: 'cable', dir: 'in', res: 'energía', net: n, ok, why: ok ? '' : this.severed(m, n) || (n === undefined ? 'Falta un cable' : 'El cable no llega a un generador') }); }
    for (const p of this.shape(m).ports) {
      const n = this.nets(p.line).get(key(p.x, p.z)), g = n === undefined ? null : this.grid(p.line)[n], air = p.res === 'oxigeno', name = goodName(p.res).toLowerCase(), shut = this.lines[p.line].has(key(p.x, p.z)) && this.shut(p.line, key(p.x, p.z));
      const why = shut ? (this.faults.some((f) => f.line === p.line && f.x === p.x && f.z === p.z) ? `Avería en ${p.line === 'tubo' ? 'el tubo' : 'el caño'}` : 'Llave cerrada') : !g ? `Falta ${p.line === 'tubo' ? 'un tubo' : 'un caño'} de ${name}` : p.line === 'cano' && g.res.size > 1 ? `El caño mezcla ${[...g.res].map((r) => goodName(r).toLowerCase()).join(' y ').replace(/ y (?=hi)/, ' e ')}` : air ? (g.o2 || g.boca ? '' : 'El caño no llega al tanque de oxígeno') : g.boca || (p.res === 'deuterio' && g.fuel) || g.ends.some((e) => e.res === p.res && e.dir !== p.dir) ? '' : `${p.line === 'tubo' ? 'El tubo' : 'El caño'} de ${name} no llega a una boca de carga`;
      const from = p.dir === 'in' && g && !g.boca ? g.ends.filter((e) => e.dir === 'out' && e.res === p.res).map((e) => e.m) : null; // sin boca: solo le llega lo que hacen esas máquinas
      out.push({ ...p, from, net: n, ok: !why, why });
    }
    c.set(m, out); return out;
  }
  /** Qué le falta a una línea recién tendida para servir. '' si ya une algo */
  loose(kind, tile) {
    const n = this.nets(kind).get(key(...tile)), g = this.grid(kind)[n], name = LINES[kind].name; if (!g) return '';
    if (kind === 'cable') return !g.supply && !g.store.length ? `${name} tendido: todavía no llega a un generador` : this.items.some((m) => MACH[m.kind].use && this.joined(m, kind).includes(n)) ? '' : `${name} tendido: todavía no llega a una máquina`;
    const bad = g.ends.map((e) => this.links(e.m).find((l) => l.line === kind && l.net === n && !l.ok)).find(Boolean); return !g.ends.length ? `${name} tendido: todavía no llega a la entrada ni a la salida de una máquina` : bad ? `${name} tendido. ${bad.why}` : '';
  }
  ready(m) { return this.links(m).every((l) => l.ok || l.opt); }
  /** Conecta sola una máquina con lo que tenga más cerca. Devuelve lo que no pudo unir */
  wire(m, all = false, craft = null, tank = true) {
    const fail = [];
    for (let i = 0; i < this.links(m).length; i++) {
      const l = this.links(m)[i]; if (l.ok || (l.opt && !all)) continue;
      const near = (kinds, line) => this.items.filter((x) => kinds.includes(x.kind) || (line === 'cable' && MACH[x.kind].gen)).flatMap((x) => this.around(x)), info = this.grid(l.line), nets = this.nets(l.line);
      const good = [...nets].filter(([, n]) => l.line === 'cable' ? info[n].supply > 0 : l.line === 'tubo' ? info[n].boca : (l.res === 'oxigeno' ? info[n].o2 : l.res === 'deuterio' ? info[n].fuel || (!tank && info[n].boca) : info[n].boca) && [...info[n].res].every((r) => r === l.res)).map(([t]) => at(t));
      const ends = [...good, ...near(l.line === 'cable' ? [] : l.res === 'oxigeno' ? ['o2'] : l.res === 'deuterio' ? [tank ? 'valvula' : 'boca'] : ['boca'], l.line)], goal = new Set(good.map((t) => key(...t)));
      // un caño no puede cruzar otro de distinto gas ni pasar por la boca de otra máquina
      const bad = l.line === 'cano' ? new Set([...[...nets.keys()].filter((t) => !goal.has(t)), ...this.items.flatMap((x) => this.shape(x).ports).filter((p) => p.line === 'cano' && p.res !== l.res).map((p) => key(p.x, p.z)), ...(l.res === 'oxigeno' ? [] : near(['o2']).map((t) => key(...t)))]) : new Set();
      const starts = l.line === 'cable' ? this.around(m).filter((t) => this.free(...t)) : [[l.x, l.z]], to = ends.filter((t) => this.free(...t) && !bad.has(key(...t)));
      const ways = to.length ? starts.filter((t) => !bad.has(key(...t))).map((t) => this.path(t, to, (x, z) => !bad.has(key(x, z)))).filter((w) => w.length).sort((a, b) => a.length - b.length) : [];
      if (!ways.length || !this.lay(l.line, ways[0], craft)) fail.push(l);
    }
    if (tank && fail.some((l) => l.res === 'deuterio')) return this.wire(m, all, craft, false); // sin camino al tanque, que al menos llegue a la bodega
    return fail;
  }
}
