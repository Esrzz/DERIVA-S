// Carácter geológico de cada mundo: qué relieve tiene y con qué rasgos se genera su geografía. Sin Three.js: lo usan también las pruebas.
import { surfaceGravity } from './gravity.js';

export const REAL = { earth: 1, moon: 1, mars: 1, venus: 1, mercury: 1, pluto: 1, charon: 1 }; // con altimetría
export const GAPS = { venus: 1, pluto: 1, charon: 1 }; // con zonas que ninguna sonda midió
// Cráteres sueltos y aspereza de los mundos con geología activa, hielo joven o aire
const CRATERS = { earth: 0, venus: 0.1, mars: 0.45, io: 0.04, europa: 0.08, enceladus: 0.25, titan: 0.03, triton: 0.15, pluto: 0.25, haumea: 0.5, makemake: 0.25, eris: 0.2, ariel: 0.55, miranda: 0.6, deimos: 0.6 };
const ROUGH = { venus: 0.8, europa: 0.5, titan: 0.5, io: 0.7, triton: 0.7, enceladus: 0.8, deimos: 0.5 };
const ERODE = { earth: 1, mars: 0.55, venus: 0.4, titan: 0.4 };

/**
 * Geografía de los mundos del Sistema Solar sin altimetría. relief: altura (km) de sus mayores accidentes, según lo publicado
 * por las sondas que los visitaron; los que nadie vio de cerca (Haumea, Makemake, Eris y Sedna) son una suposición prudente.
 * big: cráter más grande (radianes) · young: parte de los cráteres con rayos claros · maria: fondos oscuros · rifts: cañones · spots: manchas claras
 */
const GEO = {
  titan: { kind: 'desierto', relief: 2, craters: 0.05, land: 0.55 },
  io: { relief: 5, craters: 0, soft: 1 }, europa: { relief: 0.6, craters: 0.05, soft: 1 }, ganymede: { relief: 1.8, soft: 1 }, callisto: { relief: 2, soft: 1 },
  mimas: { relief: 4, soft: 1 }, enceladus: { relief: 1.2, craters: 0.3, soft: 1 }, tethys: { relief: 3, soft: 1 }, dione: { relief: 2.5, soft: 1 }, rhea: { relief: 4, soft: 1 }, iapetus: { relief: 7, soft: 1 }, triton: { relief: 0.8, craters: 0.1, soft: 1 },
  pluto: { relief: 3, craters: 0.3 }, charon: { relief: 5, craters: 0.6 }, venus: { relief: 3, craters: 0.05 },
  phobos: { kind: 'roca', relief: 0.7, craters: 0.9, grooves: 1, one: [0.42, [0.12, 0.1, -0.98]], young: 0 }, // Stickney y sus surcos
  deimos: { kind: 'roca', relief: 0.35, craters: 0.35, wear: 0.7, young: 0, big: 0.25 },
  ceres: { kind: 'roca', relief: 5, craters: 1, big: 0.25, spots: 7, wear: 0.15 },
  miranda: { kind: 'hielo', relief: 6, craters: 0.5, style: 'surcos', rifts: 4, young: 0.02 },
  ariel: { kind: 'hielo', relief: 4, craters: 0.45, rifts: 12, young: 0.08 },
  umbriel: { kind: 'roca', relief: 4, craters: 1.1, big: 0.2, young: 0.004, one: [0.11, [0.35, 0.12, 0.93], 1] }, // Wunda, el anillo claro
  titania: { kind: 'hielo', relief: 3, craters: 0.75, rifts: 6, big: 0.22, young: 0.06 },
  oberon: { kind: 'roca', relief: 5, craters: 1.1, big: 0.22, maria: 0.1, young: 0.09 },
  proteus: { kind: 'roca', relief: 9, craters: 1, big: 0.55, wear: 0.25, young: 0 },
  haumea: { kind: 'hielo', relief: 4, craters: 0.4, rifts: 2, young: 0.05, stain: 1 },
  makemake: { kind: 'hielo', relief: 1.5, craters: 0.15, rifts: 1, stain: 2 },
  eris: { kind: 'hielo', relief: 1.2, craters: 0.1, style: 'tersa', rifts: 0 },
  sedna: { kind: 'hielo', relief: 2, craters: 0.5, rifts: 1, stain: 2 },
};
const COLD = { titan: 94, ceres: 168, mars: 210, phobos: 233, deimos: 233, venus: 737 };

/** Altura de los mayores accidentes de un mundo cualquiera, en km: más gravedad, más bajos; y nunca grandes frente al radio */
export function reliefOf(b, kind) {
  const g = surfaceGravity(b) || 1, k = kind === 'hielo' ? 0.55 : 1;
  return Math.min(b.radius < 150 ? b.radius * 0.07 : b.radius * 0.008 + 2, 7.5 * (9.8 / g) ** 0.25 * k);
}
/** Datos para `geography` (null si no hace falta: la altura del mundo está medida entera) */
export function geoOf(b) {
  if (REAL[b.id] && !GAPS[b.id]) return null;
  const look = b.look.ground || b.look, own = GEO[b.id] || {}, seed = look.seed || b.radius % 97, r = (k) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  const T = b.temp || COLD[b.id] || 60, air = look.atmo?.strength || b.look.atmo?.strength || 0;
  const kind = own.kind || (look.type === 'ocean' ? 'vivo' : look.lava ? 'lava' : T < 170 ? 'hielo' : air > 0.1 ? 'desierto' : 'roca'), g = surfaceGravity(b) || 1;
  return {
    kind, seed, T, air, radius: b.radius, relief: reliefOf(b, kind), turn: 3 * 9.8 / g * (kind === 'hielo' || b.radius < 1000 ? 0.15 : 1), // tamaño (km) desde el que un cráter tiene fondo plano: 3 en la Tierra, 18 en la Luna, menos en el hielo
    locked: !!b.locked && !b.isMoon, land: kind === 'vivo' ? 0.18 + 0.4 * r(1) : 0.5 + 0.2 * r(1), wet: 0.75 + 0.5 * r(2),
    craters: kind === 'vivo' ? 0 : kind === 'lava' ? 0.04 : kind === 'desierto' ? 0.15 + 0.5 * r(3) : kind === 'hielo' ? 0.15 + 0.7 * r(3) : 0.6 + 0.5 * r(3),
    maria: own.kind ? 0 : kind === 'roca' ? 0.05 + 0.32 * r(4) : 0, rifts: own.kind ? 0 : kind === 'hielo' ? Math.floor(1 + 9 * r(5)) : kind === 'desierto' ? Math.floor(1 + 4 * r(5)) : 0, style: !own.kind && kind === 'hielo' ? (r(6) < 0.35 ? 'tersa' : r(6) < 0.7 ? 'surcos' : '') : '',
    ...own,
  };
}
/** Datos para `Relief` */
export function reliefSpec(b) {
  const look = b.look.ground || b.look, sea = look.type === 'ocean', geo = geoOf(b), air = look.atmo?.strength || b.look.atmo?.strength || 0, kind = geo?.kind;
  const dry = !sea && air > 0.1;
  return { radius: b.radius, sea, craters: CRATERS[b.id] ?? (sea || kind === 'lava' ? 0 : dry ? 0.25 : 1), rough: ROUGH[b.id] ?? (REAL[b.id] ? 1 : 0.8), erode: ERODE[b.id] ?? (sea ? 1 : dry ? 0.7 : 0), mesa: !REAL[b.id] && kind === 'desierto' ? 1 : 0, seed: look.seed || b.radius % 97 };
}
