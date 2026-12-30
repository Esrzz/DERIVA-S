// Qué se puede sacar de cada mundo, según su suelo y su atmósfera, y para qué sirve.
// La composición sale de mediciones de sondas y telescopios; la riqueza (3 abundante, 2 media, 1 escasa) es una simplificación del juego.
import { isSolid } from './solid.js';
import { latLon } from './relief.js';

/** kind: mineral (se refina) · solido · gas · pieza · repuesto */
export const GOODS = {
  regolito: { name: 'Regolito', kind: 'mineral', use: 'se funde en metal, con poco rinde' },
  hematita: { name: 'Hematita', kind: 'mineral', use: 'mineral de hierro: es lo que más metal da' },
  ilmenita: { name: 'Ilmenita', kind: 'mineral', use: 'da titanio y metal' },
  silice: { name: 'Sílice', kind: 'mineral', use: 'da silicio' },
  sulfatos: { name: 'Sulfatos', kind: 'mineral', use: 'dan azufre y algo de agua' },
  hielo: { name: 'Hielo de agua', kind: 'solido', use: 'oxígeno, hidrógeno y deuterio' },
  metal: { name: 'Metal', kind: 'solido', use: 'estructuras, máquinas y piezas' },
  titanio: { name: 'Titanio', kind: 'solido', use: 'motores, brocas y sondas' },
  silicio: { name: 'Silicio', kind: 'solido', use: 'circuitos y filtros' },
  azufre: { name: 'Azufre', kind: 'solido', use: 'baterías y sellos' },
  co2: { name: 'Dióxido de carbono', kind: 'gas', use: 'metano y fibra de carbono' },
  nitrogeno: { name: 'Nitrógeno', kind: 'gas', use: 'presión de tanques y cabina' },
  metano: { name: 'Metano', kind: 'gas', use: 'plásticos para el casco' },
  hidrogeno: { name: 'Hidrógeno', kind: 'gas', use: 'metano y refrigerar el motor' },
  oxigeno: { name: 'Oxígeno', kind: 'gas', use: 'respirar' },
  deuterio: { name: 'Deuterio', kind: 'gas', use: 'combustible de fusión' },
  helio3: { name: 'Helio-3', kind: 'gas', use: 'mezclado con deuterio, rinde más combustible', scarce: 0.15 },
  placas: { name: 'Placas', kind: 'pieza', use: 'salas, sondas y radiadores' },
  circuitos: { name: 'Circuitos', kind: 'pieza', use: 'sondas, hangares y motores' },
  bobinas: { name: 'Bobinas', kind: 'pieza', use: 'motores, y arreglar cables' },
  brocas: { name: 'Brocas', kind: 'repuesto', use: 'cambio de brocas de las sondas' },
  filtros: { name: 'Filtros', kind: 'repuesto', use: 'cambio de filtros de las máquinas' },
  sellos: { name: 'Sellos', kind: 'repuesto', use: 'arreglar fugas de los caños' },
};
export const KINDS = { mineral: 'Minerales', solido: 'Materiales', gas: 'Gases', pieza: 'Piezas', repuesto: 'Repuestos' };
export const goodName = (r) => GOODS[r]?.name || { '#in': 'Material', '#out': 'Producto' }[r] || r;
export const RICH = ['', 'escaso', 'medio', 'abundante'];
const parse = (s) => Object.fromEntries((s || '').split(' ').filter(Boolean).map((x) => [x.slice(0, -1), +x.at(-1)]));

// id: [suelo, atmósfera que alcanza para juntarla]
const WORLDS = {
  mercury: ['regolito3 azufre2 silice2 ilmenita1 hematita1 hielo1', ''],
  venus: ['regolito3 silice2 hematita2 ilmenita1', 'co23 nitrogeno2 azufre1'],
  earth: ['hielo3 silice3 regolito3 hematita2 ilmenita1', 'nitrogeno3 oxigeno2'],
  moon: ['regolito3 silice2 ilmenita2 hematita1 hielo1 helio31', ''],
  mars: ['regolito3 hielo2 hematita2 silice2 sulfatos2 ilmenita1', 'co23 nitrogeno1'],
  phobos: ['regolito3 silice2 hematita1', ''], deimos: ['regolito3 silice2 hematita1', ''],
  ceres: ['regolito3 hielo2 hematita1 nitrogeno1', ''],
  jupiter: ['', 'hidrogeno3 helio31 metano1'], saturn: ['', 'hidrogeno3 helio31 metano1'],
  uranus: ['', 'hidrogeno3 metano2 helio31'], neptune: ['', 'hidrogeno3 metano2 helio31'],
  io: ['azufre3 silice2 regolito2 hematita1', ''],
  europa: ['hielo3 sulfatos1', ''], ganymede: ['hielo3 regolito2 hematita1', ''], callisto: ['hielo3 regolito2 co21', ''],
  mimas: ['hielo3', ''], enceladus: ['hielo3 nitrogeno1', ''], tethys: ['hielo3', ''], dione: ['hielo3 regolito1', ''], rhea: ['hielo3 regolito1', ''],
  titan: ['hielo3 metano3', 'nitrogeno3 metano2'], iapetus: ['hielo3 regolito1', ''],
  miranda: ['hielo3 regolito2 nitrogeno1', ''], ariel: ['hielo3 regolito2 co21', ''], umbriel: ['hielo3 regolito2 co21', ''], titania: ['hielo3 regolito2 co21', ''], oberon: ['hielo3 regolito2', ''],
  triton: ['nitrogeno3 hielo3 metano1 co21', ''], proteus: ['hielo3 regolito2', ''],
  pluto: ['nitrogeno3 hielo3 metano2', ''], charon: ['hielo3 nitrogeno1', ''],
  haumea: ['hielo3 regolito1', ''], makemake: ['metano3 nitrogeno1', ''], eris: ['metano3 nitrogeno2', ''], sedna: ['metano2 hielo2', ''],
};

/** {ground, air, est}: recurso → riqueza. est: deducido de su tipo y temperatura */
export function resourcesOf(b) {
  const w = WORLDS[b.id]; if (w) return { ground: parse(w[0]), air: parse(w[1]), est: false };
  const T = b.temp || 200, L = b.look || {}, cold = T < 150;
  if (!isSolid(b) || L.type === 'gas') return { ground: {}, air: parse(`hidrogeno3 helio31${T < 700 ? ' metano1' : ''}`), est: true };
  const ground = L.lava ? 'hematita3 silice2 ilmenita1 azufre2' : cold ? `hielo3 regolito2${T < 90 ? ' metano2 nitrogeno2' : ''}` : L.type === 'ocean' ? 'hielo3 regolito2 silice2 hematita1' : 'regolito3 silice2 hematita2 ilmenita1';
  return { ground: parse(ground), air: parse(!L.atmo ? '' : cold ? 'nitrogeno3 metano1' : L.type === 'ocean' ? 'nitrogeno3 co21' : 'co23 nitrogeno1'), est: true };
}

// Lugares reales, con lo que encontraron ahí las misiones: [nombre, texto, suelo, latitud, longitud este, toneladas de lo principal]
const SITES = {
  mars: [
    ['Arcadia Planitia', 'Hielo a menos de un metro bajo el polvo', 'hielo3 regolito3', 47, 184, 400],
    ['Meridiani Planum', 'Donde el Opportunity halló esferas de óxido de hierro', 'hematita3 sulfatos2 regolito3', -2, 354, 60],
    ['Cráter Gusev', 'Donde el Spirit halló sílice casi pura', 'silice3 regolito3 hematita1', -14.6, 175.5, 40],
    ['Valles Marineris', 'Un cañón de 4.000 km con capas de sulfatos', 'sulfatos3 regolito2 hielo1', -14, 301, 50],
  ],
  moon: [
    ['Cráter Shackleton, polo sur', 'Hielo en sombra permanente', 'hielo2 regolito3', -88, 130, 90],
    ['Mar de la Tranquilidad', 'Basaltos ricos en titanio, donde bajó el Apolo 11', 'ilmenita3 regolito3 hematita1 helio31', 0.7, 23.5, 45],
    ['Tierras altas de Descartes', 'Roca clara, donde bajó el Apolo 16', 'silice3 regolito3', -9, 15.5, 50],
  ],
};
const SIZE = { hielo: [80, 320], metano: [40, 160], nitrogeno: [40, 160], co2: [40, 160], helio3: [0.05, 0.2], azufre: [20, 80] }; // toneladas; los minerales, 15 a 70
const dice = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };
const where = (lat, lon) => { const e = ((lon + 540) % 360) - 180; return `${Math.abs(lat).toFixed(0)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(e).toFixed(0)}° ${e < 0 ? 'O' : 'E'}`; };
const cache = new Map();
/** Dónde puede ir una sonda en ese mundo: [{name, text, lat, lon, dir, main, ground, air, size, pure}]. size: toneladas que hay de cada cosa. Las vetas que no son lugares reales las inventa el juego, siempre iguales */
export function sitesOf(b) {
  const k = `${b.system?.idx ?? 0}|${b.id}`; if (cache.has(k)) return cache.get(k);
  const { ground, air } = resourcesOf(b), rnd = dice(k), out = [], goods = Object.keys(ground).filter((r) => r !== 'regolito');
  const add = (name, text, g, lat, lon, main, tons, pure = false) => { const size = {}; for (const r in g) if (r !== 'regolito') { const [a, z] = SIZE[r] || [15, 70]; size[r] = r === main ? tons ?? a + (z - a) * rnd() : a * 0.5; } out.push({ name, text, lat, lon, dir: latLon(lat, lon), main, ground: g, air, size, pure }); };
  if (!goods.length && !ground.regolito) { // sin suelo: bandas de nubes, inagotables
    for (const [n, lat] of [['Banda ecuatorial', 4], ['Banda templada', 34], ['Nubes polares', -68]]) out.push({ name: n, text: 'Vuelo rasante entre las nubes, sin aterrizar', lat, lon: 0, dir: latLon(lat, 0), main: Object.keys(air)[0], ground: {}, air, size: {}, pure: false });
  } else {
    for (const [name, text, g, lat, lon, tons] of SITES[b.id] || []) { const q = parse(g); add(name, text, q, lat, lon, Object.keys(q)[0], tons); }
    const have = new Set(out.map((s) => s.main)), n = b.radius > 1500 ? 7 : b.radius > 300 ? 5 : 3, list = [...goods.filter((r) => !have.has(r))]; while (list.length < Math.max(goods.length, n) - out.length && goods.length) list.push(goods[Math.floor(rnd() * goods.length)]);
    if (!goods.length) list.push('regolito');
    for (const r of list) {
      const lat = Math.asin(rnd() * 1.7 - 0.85) * 57.2958, lon = rnd() * 360, pure = rnd() < 0.3, g = { [r]: Math.min(3, ground[r] + (rnd() < 0.55 ? 1 : 0)) }; if (ground.regolito) g.regolito ||= ground.regolito; const other = goods[Math.floor(rnd() * goods.length)]; if (other && other !== r) g[other] = 1;
      add(`Veta de ${GOODS[r].name.toLowerCase()}, ${where(lat, lon)}`, pure ? 'Veta pura: rinde una vez y media' : 'La marcó el escáner', g, lat, lon, r, undefined, pure);
    }
  }
  if (cache.size > 400) cache.clear(); cache.set(k, out); return out;
}
/** Parte del ritmo de extracción que rinde un recurso (0 a 1,5) */
export const yieldOf = (site, res) => [0, 0.12, 0.5, 1][Math.max(site.ground[res] || 0, site.air[res] || 0)] * (GOODS[res]?.scarce || 1) * (site.pure && res === site.main ? 1.5 : 1);
/** Escáner en órbita: qué vetas ya se vieron de cada mundo y cuánto se sacó */
export class Survey {
  constructor(o) { this.seen = { ...o?.seen }; this.used = structuredClone(o?.used || {}); this.on = o?.on || ''; }
  save() { return { seen: this.seen, used: this.used, on: this.on }; }
  /** Horas que lleva barrer todo el mundo: una vuelta, entre una hora y media y dos y media */
  hours(b, lap) { return Math.min(2.5, Math.max(1.5, lap)); }
  done(b) { return this.seen[b.id] || 0; }
  /** Barre h horas. Devuelve las vetas nuevas */
  run(h, b, lap) {
    if (!b || this.on !== b.id) return []; const all = sitesOf(b), was = this.found(b).length; this.seen[b.id] = Math.min(1, this.done(b) + h / this.hours(b, lap)); if (this.seen[b.id] >= 1) this.on = '';
    return this.found(b).slice(was);
  }
  found(b) { const all = sitesOf(b), x = this.done(b); return x >= 1 ? all : all.slice(0, Math.floor(x * (all.length + 0.6))); }
  /** Toneladas que quedan ahí */
  left(b, i, r) { const s = sitesOf(b)[i]; return !s ? 0 : s.size[r] === undefined ? Infinity : Math.max(0, s.size[r] - (this.used[b.id]?.[i]?.[r] || 0)); }
  take(id, i, bag) { for (const r in bag) { const u = ((this.used[id] ||= {})[i] ||= {}); u[r] = (u[r] || 0) + bag[r]; } }
}
