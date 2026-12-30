// Qué se puede sacar de cada mundo, según su suelo y su atmósfera, y para qué sirve.
// La composición sale de mediciones de sondas y telescopios; la riqueza (3 abundante, 2 media, 1 escasa) es una simplificación del juego.
import { isSolid } from './solid.js';

export const GOODS = {
  hielo: { name: 'Hielo de agua', use: 'oxígeno para respirar' },
  regolito: { name: 'Regolito', use: 'se funde en metal' },
  metal: { name: 'Metal', use: 'estructuras y máquinas', scarce: 0.5 },
  silicio: { name: 'Silicio', use: 'electrónica de las sondas' },
  titanio: { name: 'Titanio', use: 'bodegas, taladros y motor' },
  azufre: { name: 'Azufre', use: 'baterías' },
  co2: { name: 'Dióxido de carbono', use: 'fibra de carbono para el casco' },
  nitrogeno: { name: 'Nitrógeno', use: 'presión de tanques y cabina' },
  metano: { name: 'Metano', use: 'plásticos para el casco' },
  hidrogeno: { name: 'Hidrógeno', use: 'refrigerar el motor' },
  helio3: { name: 'Helio-3', use: 'combustible de fusión', scarce: 0.02 },
  oxigeno: { name: 'Oxígeno', use: 'respirar' },
};
export const RICH = ['', 'escaso', 'medio', 'abundante'];
const parse = (s) => Object.fromEntries((s || '').split(' ').filter(Boolean).map((x) => [x.slice(0, -1), +x.at(-1)]));

// id: [suelo, atmósfera que alcanza para juntarla]
const WORLDS = {
  mercury: ['regolito3 azufre2 silicio2 titanio1 metal1 hielo1', ''],
  venus: ['regolito3 silicio2 metal2 titanio1', 'co23 nitrogeno2 azufre1'],
  earth: ['hielo3 silicio3 regolito3 metal2 titanio1', 'nitrogeno3 oxigeno2'],
  moon: ['regolito3 silicio2 titanio2 metal1 hielo1 helio31', ''],
  mars: ['regolito3 hielo2 metal2 silicio2 azufre2', 'co23 nitrogeno1'],
  phobos: ['regolito3 silicio2 metal1', ''], deimos: ['regolito3 silicio2 metal1', ''],
  ceres: ['regolito3 hielo2 metal1 nitrogeno1', ''],
  jupiter: ['', 'hidrogeno3 helio31 metano1'], saturn: ['', 'hidrogeno3 helio31 metano1'],
  uranus: ['', 'hidrogeno3 metano2 helio31'], neptune: ['', 'hidrogeno3 metano2 helio31'],
  io: ['azufre3 silicio2 regolito2 metal1', ''],
  europa: ['hielo3 azufre1', ''], ganymede: ['hielo3 regolito2 metal1', ''], callisto: ['hielo3 regolito2 co21', ''],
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
  const ground = L.lava ? 'metal3 silicio2 titanio1 azufre2' : cold ? `hielo3 regolito2${T < 90 ? ' metano2 nitrogeno2' : ''}` : L.type === 'ocean' ? 'hielo3 regolito2 silicio2 metal1' : 'regolito3 silicio2 metal2 titanio1';
  return { ground: parse(ground), air: parse(!L.atmo ? '' : cold ? 'nitrogeno3 metano1' : L.type === 'ocean' ? 'nitrogeno3 co21' : 'co23 nitrogeno1'), est: true };
}

// Lugares reales, con lo que encontraron ahí las misiones
const SITES = {
  mars: [
    ['Arcadia Planitia', 'Hielo a menos de un metro bajo el polvo', 'hielo3 regolito3'],
    ['Meridiani Planum', 'Donde el Opportunity halló esferas de óxido de hierro', 'metal3 azufre2 regolito3'],
    ['Cráter Gusev', 'Donde el Spirit halló sílice casi pura', 'silicio3 regolito3 metal1'],
    ['Valles Marineris', 'Un cañón de 4.000 km con capas de sulfatos', 'azufre3 regolito2 hielo1'],
  ],
  moon: [
    ['Cráter Shackleton, polo sur', 'Hielo en sombra permanente', 'hielo2 regolito3'],
    ['Mar de la Tranquilidad', 'Basaltos ricos en titanio, donde bajó el Apolo 11', 'titanio3 regolito3 metal1 helio31'],
    ['Tierras altas de Descartes', 'Roca clara, donde bajó el Apolo 16', 'silicio3 regolito3'],
  ],
};
/** Dónde puede ir una sonda en ese mundo: [{name, text, ground, air}] */
export function sitesOf(b) {
  const { ground, air } = resourcesOf(b);
  if (SITES[b.id]) return SITES[b.id].map(([name, text, g]) => ({ name, text, ground: parse(g), air }));
  return [{ name: Object.keys(ground).length ? 'Zona llana' : 'Capa alta de nubes', text: Object.keys(ground).length ? 'La elige la computadora' : 'Vuelo rasante, sin aterrizar', ground, air }];
}
/** Parte del ritmo de extracción que rinde un recurso (0 a 1) */
export const yieldOf = (site, res) => [0, 0.12, 0.5, 1][Math.max(site.ground[res] || 0, site.air[res] || 0)] * (GOODS[res]?.scarce || 1);
