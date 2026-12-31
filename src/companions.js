// Estrellas que comparten sistema y púlsares. Órbitas medidas donde las hay; el resto, generadas siempre iguales para cada estrella.
import * as THREE from 'three';
import { Orbit } from './orbits.js';
import { AU } from './upos.js';
import { KNOWN, EXTRA, EXTRA_PAIRS, FEEDERS } from './stellar.js';
import { rng, clamp, raDecToWorld, starPhysics } from './util.js';

const RAD = Math.PI / 180, SUN = 695700;
export const J2000 = 2451545;

// Datos publicados, redondeados. a: separación media (UA), P: vuelta (días), e, i, nodo y periastro sobre el cielo (°), T: año del periastro
// m1, m2: masas en soles · t, r: temperatura y radio de la compañera · r1: radio de la principal · twin: si la compañera también figura en el catálogo
const Y = 365.25;
export const PAIRS = {
  'Rigil Kentaurus': { twin: 'Toliman', a: 23.3, P: 79.8 * Y, e: 0.52, i: 79.2, node: 205, peri: 231.7, T: 1955.6, m1: 1.08, m2: 0.91, t: 5260, r: 0.86, r1: 1.22 },
  Sirius: { name: 'Sirius B', twin: 'Gl 244B', a: 19.8, P: 50.13 * Y, e: 0.59, i: 136.3, node: 45.4, peri: 149.2, T: 1994.6, m1: 2.06, m2: 1.02, t: 25000, r: 0.0084, r1: 1.71 },
  Procyon: { name: 'Procyon B', a: 15.1, P: 40.84 * Y, e: 0.4, i: 31.4, node: 100.7, peri: 89.8, T: 1968.1, m1: 1.48, m2: 0.59, t: 7740, r: 0.0123, r1: 2.05 },
  '61 Cyg': { twin: '61 Cyg', name: '61 Cyg B', a: 84, P: 678 * Y, e: 0.49, i: 51, node: 178, peri: 149, T: 1709, m1: 0.7, m2: 0.63, t: 4050, r: 0.6 },
  '70 Oph': { name: '70 Oph B', a: 23.3, P: 88.4 * Y, e: 0.5, i: 121, node: 302, peri: 14, T: 1984.3, m1: 0.9, m2: 0.7, t: 4300, r: 0.67 },
  Achird: { name: 'Achird B', a: 71, P: 480 * Y, e: 0.5, i: 34.8, node: 278, peri: 268, T: 1889.6, m1: 0.97, m2: 0.57, t: 4040, r: 0.66 },
  Porrima: { name: 'Porrima B', a: 44.5, P: 169 * Y, e: 0.88, i: 149, node: 36, peri: 257, T: 2005.5, m1: 1.56, m2: 1.56, t: 7000, r: 1.45 },
  'Alula Australis': { twin: 'Alula Australis B', a: 19.5, P: 59.9 * Y, e: 0.4, i: 122, node: 101, peri: 127, T: 1995, m1: 1.05, m2: 1, t: 5600, r: 0.97 },
  Castor: { name: 'Castor B', twin: 'Castor B', a: 101, P: 460 * Y, e: 0.34, i: 115, node: 41, peri: 250, T: 1958, m1: 2.76, m2: 2.15, t: 8700, r: 1.6 },
  'Kruger 60': { name: 'Kruger 60 B', a: 9.6, P: 44.7 * Y, e: 0.41, i: 167, node: 154, peri: 211, T: 1970, m1: 0.27, m2: 0.18, t: 3000, r: 0.24 },
  Capella: { name: 'Capella Ab', a: 0.74, P: 104.02, e: 0, i: 137, node: 40.5, peri: 0, T: 2000, m1: 2.57, m2: 2.48, t: 5730, r: 8.8, r1: 12 },
  Algol: { name: 'Algol B', a: 0.0617, P: 2.867, e: 0, i: 98.7, node: 43, peri: 0, T: 2000, m1: 3.17, m2: 0.7, t: 4500, r: 3.5, r1: 2.73, text: 'La compañera la tapa cada 2,87 días y su brillo baja a un tercio: por eso los antiguos la llamaron «la cabeza del demonio».' },
  Spica: { name: 'Spica B', a: 0.131, P: 4.0145, e: 0.13, i: 63, node: 310, peri: 255, T: 2000, m1: 11.4, m2: 7.2, t: 20900, r: 3.7, r1: 7.5 },
  Sheliak: { name: 'Sheliak B', a: 0.272, P: 12.94, e: 0, i: 92, node: 254, peri: 0, T: 2000, m1: 2.97, m2: 13.2, t: 30000, r: 6, r1: 15.2, text: 'Una le roba gas a la otra: la que hoy pesa más era antes la más liviana.' },
  Menkalinan: { name: 'Menkalinan B', a: 0.0822, P: 3.96, e: 0, i: 77, node: 289, peri: 0, T: 2000, m1: 2.39, m2: 2.33, t: 9200, r: 2.63, r1: 2.77 },
  Mizar: { name: 'Mizar Ab', a: 0.241, P: 20.54, e: 0.54, i: 61, node: 106, peri: 105, T: 2000, m1: 2.22, m2: 2.22, t: 9000, r: 2.4, r1: 2.4 },
  Regulus: { name: 'Regulus B', a: 0.367, P: 40.1, e: 0, i: 86, node: 266, peri: 0, T: 2000, m1: 3.8, m2: 0.3, t: 20000, r: 0.06 },
  Polaris: { name: 'Polaris Ab', a: 17.9, P: 29.6 * Y, e: 0.61, i: 128, node: 19, peri: 303, T: 1987.7, m1: 5.4, m2: 1.26, t: 6900, r: 1.04 },
  Antares: { name: 'Antares B', a: 560, P: 3040 * Y, e: 0.1, i: 86, node: 270, peri: 0, T: 1900, m1: 12, m2: 7, t: 18500, r: 5.2 },
  'γ-2 Vel': { name: 'γ-2 Vel B', a: 1.2, P: 78.53, e: 0.33, i: 65.5, node: 247.7, peri: 67.4, T: 2000, m1: 9, m2: 28.5, t: 35000, r: 17 },
  Cih: { name: 'Cih B', a: 1.75, P: 203.5, e: 0.02, i: 45, node: 242, peri: 0, T: 2000, m1: 16, m2: 0.98, t: 20000, r: 0.012 },
  Mira: { name: 'Mira B', a: 80, P: 494 * Y, e: 0.16, i: 112, node: 138.8, peri: 258, T: 2285, m1: 1.9, m2: 0.7, t: 12000, r: 0.012, text: 'Mira late: cada 11 meses se infla, se achica y cambia de brillo cientos de veces. Una enana blanca junta el gas que pierde.' },
};

// Púlsares conocidos: [nombre, AR°, Dec°, distancia (al), vuelta (s), masa, mag. absoluta visible, texto, par]
export const PULSARS = [
  ['Púlsar del Cangrejo', 83.633, 22.0145, 6500, 0.0334, 1.4, 3.5, 'Nació en la supernova que se vio en el año 1054. Todavía enciende la nebulosa que lo rodea.'],
  ['Púlsar de Vela', 128.836, -45.176, 940, 0.0893, 1.4, 16, 'Lo que quedó de una estrella que explotó hace unos 11.000 años.'],
  ['Geminga', 98.476, 17.77, 815, 0.237, 1.4, 18, 'Uno de los púlsares más cercanos. Se lo descubrió por sus rayos gamma.'],
  ['PSR B1919+21', 290.437, 21.884, 1000, 1.337, 1.4, 22, 'El primero que se descubrió, en 1967, gracias a Jocelyn Bell. Tan regular que lo apodaron «hombrecitos verdes».'],
  ['PSR J0437-4715', 69.316, -47.253, 510, 0.00576, 1.44, 22, 'Da 174 vueltas por segundo con la precisión de un reloj atómico.', { name: 'PSR J0437-4715 B', P: 5.741, e: 0, m1: 1.44, m2: 0.22, t: 4000, r: 0.03, i: 137, node: 207, peri: 0, T: 2000 }],
  ['Púlsar de Hulse y Taylor', 288.867, 16.108, 21000, 0.059, 1.44, 22, 'Dos estrellas de neutrones que se acercan 3,5 metros por año. Fueron la primera prueba de las ondas gravitacionales y ganaron el Nobel de 1993.', { name: 'PSR B1913+16 B', P: 0.323, e: 0.617, m1: 1.44, m2: 1.39, t: 3e5, r: 1.7e-5, neutron: true, i: 47, node: 0, peri: 292, T: 2000 }],
  ['SGR 1806-20', 272.164, -20.411, 28000, 7.55, 1.4, 22, 'Un magnetar: el campo magnético más fuerte que se conoce. En 2004, una llamarada suya alteró la atmósfera de la Tierra desde el otro lado de la galaxia.'],
];

// Agujeros negros conocidos: [nombre, AR°, Dec°, distancia (al), masa (soles), brillo del gas que cae, chorros, texto, par, más estrellas]
export const HOLES = [
  ['Sagitario A*', 266.417, -29.0078, 26700, 4.3e6, 0.75, 0, 'El agujero negro del centro de la Vía Láctea. En 2022 se publicó la primera foto de su sombra.', { name: 'S2', a: 1026, P: 16.05 * Y, e: 0.885, i: 134.6, node: 228.2, peri: 66.3, T: 2018.38, m1: 4.3e6, m2: 14, t: 25000, r: 6.5, text: 'S2 pasa a 120 UA del agujero negro a 7.700 km/s. Seguirla durante décadas demostró qué hay ahí y valió el Nobel de 2020.' },
    [{ name: 'S55', a: 897, P: 12.8 * Y, e: 0.721, i: 150, node: 325, peri: 331, T: 2009.3, m1: 4.3e6, m2: 5, t: 17000, r: 3 }, { name: 'S38', a: 1178, P: 19.2 * Y, e: 0.82, i: 171, node: 101, peri: 18, T: 2003.2, m1: 4.3e6, m2: 5, t: 17000, r: 3 }]],
  ['Cygnus X-1', 299.59, 35.2016, 7200, 21.2, 1, 0.6, 'El primer agujero negro que se identificó. Le arranca gas a una supergigante azul.', { name: 'HD 226868', twin: 'Cygnus X-1', P: 5.6, e: 0.02, i: 27.5, node: 64, peri: 307, T: 2000, m1: 21.2, m2: 40.6, t: 31000, r: 22.3 }],
  ['V404 Cygni', 306.016, 33.867, 7800, 9, 0.55, 0, 'En 2015 despertó y durante dos semanas fue de lo más brillante del cielo en rayos X.', { name: 'V404 Cygni B', P: 6.473, e: 0, i: 67, node: 0, peri: 0, T: 2000, m1: 9, m2: 0.7, t: 4800, r: 6 }],
  ['Gaia BH1', 262.171, -0.581, 1560, 9.6, 0, 0, 'El más cercano que se conoce. No traga gas, así que no brilla: se lo encontró por cómo mueve a su estrella.', { name: 'Gaia BH1 B', P: 185.6, e: 0.45, i: 126.6, node: 97.8, peri: 12.8, T: 2016, m1: 9.6, m2: 0.93, t: 5850, r: 0.99 }],
  ['Gaia BH2', 207.57, -59.239, 3800, 8.9, 0, 0, 'Otro agujero negro dormido. Lo acompaña una gigante roja.', { name: 'Gaia BH2 B', P: 1276.7, e: 0.518, i: 34.9, node: 267, peri: 131, T: 2016, m1: 8.9, m2: 1.07, t: 4600, r: 7.8 }],
  ['Gaia BH3', 294.828, 14.931, 1926, 32.7, 0, 0, 'El más pesado de los que dejó una sola estrella en nuestra galaxia. Se lo anunció en 2024.', { name: 'Gaia BH3 B', P: 4253, e: 0.73, i: 110.6, node: 136, peri: 77, T: 2017.5, m1: 32.7, m2: 0.76, t: 5210, r: 4.9 }],
  ['A0620-00', 95.686, -0.346, 3460, 6.6, 0.3, 0, 'Su estrella lo rodea en menos de ocho horas.', { name: 'A0620-00 B', P: 0.323, e: 0, i: 51, node: 0, peri: 0, T: 2000, m1: 6.6, m2: 0.4, t: 4500, r: 0.67 }],
  ['GRS 1915+105', 288.798, 10.946, 28000, 12.4, 1, 1, 'Lanza chorros de gas casi a la velocidad de la luz.', { name: 'GRS 1915+105 B', P: 33.85, e: 0, i: 60, node: 0, peri: 0, T: 2000, m1: 12.4, m2: 0.5, t: 4100, r: 17 }],
];
/** Radio del horizonte (km) para una masa en soles */
export const horizon = (m) => 2.953 * m;

// Estrellas azules y sus parientes que no figuran en el catálogo: [nombre, AR°, Dec°, distancia (al), mag. absoluta, clase, datos]
export const GIANTS = [
  ['Eta Carinae', 161.265, -59.684, 7500, -8.5, 'LBV', { t: 25000, r: 240, m: 90, text: 'En 1843 tuvo una erupción enorme y fue la segunda estrella más brillante del cielo. Puede explotar como supernova en cualquier momento de los próximos miles de años.' }, { name: 'Eta Carinae B', P: 2022.7, e: 0.9, i: 138, node: 47, peri: 242, T: 2020.1, m1: 90, m2: 30, t: 37000, r: 14 }],
  ['P Cygni', 304.447, 38.033, 5200, -7.9, 'B1Ia+ LBV', { t: 18700, r: 76, m: 37, text: 'Apareció de golpe en el año 1600, cuando expulsó sus capas de afuera.' }],
  ['WR 104', 270.51, -23.628, 8400, -4.8, 'WC9 + B0.5V', { t: 45000, r: 3.3, m: 10, text: 'El polvo que sueltan las dos estrellas dibuja una espiral perfecta.' }, { name: 'WR 104 B', P: 241.5, e: 0.06, i: 16, node: 0, peri: 0, T: 2000, m1: 10, m2: 20, t: 30000, r: 10 }],
  ['R136a1', 84.676, -69.101, 163000, -7.6, 'WN5h', { t: 46000, r: 43, m: 196, text: 'La estrella más pesada que se conoce, en la Nebulosa de la Tarántula, en otra galaxia.' }],
  ['Estrella Pistola', 266.563, -28.834, 25000, -8, 'LBV', { t: 11800, r: 306, m: 27, text: 'En unos 20 segundos emite la energía que el Sol da en un año.' }],
];
// Datos medidos de otras que sí figuran. t: temperatura real · r: radio (soles) · flat: achatada por girar tan rápido
export const NOTES = {
  Rigel: { t: 12100, r: 78, m: 21, text: 'La supergigante azul más brillante del cielo nocturno.' }, Deneb: { t: 8500, r: 203, m: 19, text: 'Está a más de mil años luz y aun así es de las más brillantes del cielo.' },
  Alnilam: { t: 27000, r: 32, m: 40, text: 'La del medio en el cinturón de Orión.' }, Naos: { t: 40000, r: 18, m: 40, text: 'Una de las más calientes que se ven a simple vista. Escapó de donde nació a 60 km/s.' },
  Achernar: { t: 15000, r: 8, m: 6, flat: 0.68, text: 'Gira tan rápido que está aplastada: mide la mitad más de ancho que de alto.' }, Cih: { t: 25000, r: 10, m: 16, text: 'La primera estrella Be que se descubrió, en 1866.' },
  'ζ Oph': { t: 34000, r: 8.5, m: 20, text: 'Corre por el espacio y empuja el gas como la proa de un barco. Era compañera de una estrella que explotó.' }, 'λ Cep': { t: 36000, r: 19, m: 50, text: 'Otra estrella fugitiva: algo la expulsó del lugar donde nació.' },
  Pleione: { t: 12000, r: 3.2, m: 3.4, text: 'Cada tanto pierde su anillo de gas y vuelve a formarlo.' }, 'γ-2 Vel': { t: 57000, r: 6, m: 9, text: 'La estrella Wolf-Rayet más cercana.' },
};

// Púlsares con planetas, que ya están en el catálogo de exoplanetas: [vuelta (s), masa, texto]
export const LISTED = {
  'PSR B1257+12': [0.00622, 1.4, 'Sus planetas fueron los primeros que se confirmaron fuera del Sistema Solar, en 1992.'],
  'PSR B0329+54': [0.7145, 1.44, 'Uno de los púlsares que se oyen más fuerte por radio.'],
  'PSR J1719-1438': [0.00579, 1.4, 'Su planeta sería lo que quedó de otra estrella, y tan denso que lo apodan «planeta de diamante».'],
  'PSR J2322-2650': [0.00346, 1.4, 'Su planeta tiene la masa de Júpiter y da una vuelta en menos de ocho horas.'],
};

/** Suma los púlsares al final del catálogo y junta las parejas que el catálogo trae por separado */
export function extendCatalog(cat) {
  const n = cat.names.length > cat.n ? (cat.names.length = cat.spect.length = cat.lower.length = cat.n) : cat.n, k = PULSARS.length + HOLES.length + FEEDERS.length + GIANTS.length + EXTRA.length, pos = new Float32Array((n + k) * 3), mag = new Float32Array(n + k), temp = new Float32Array(n + k);
  pos.set(cat.pos); mag.set(cat.mag); temp.set(cat.temp); cat.compact = new Map(); cat.pairs = new Map(); cat.twin = new Map(); cat.notes = new Map(); cat.more = new Map();
  const put = (i, name, ra, dec, ly, m, t, spect) => { raDecToWorld(ra, dec).multiplyScalar(ly).toArray(pos, i * 3); mag[i] = m; temp[i] = t; cat.names[i] = name; cat.lower[i] = name.toLowerCase(); cat.spect[i] = spect; };
  const gone = cat.names.indexOf('Cygnus X-1'); // en el catálogo es la estrella visible, con la distancia mal medida
  HOLES.forEach(([name, ra, dec, ly, mass, disk, jets, text, pair, more], j) => {
    const i = n + PULSARS.length + j; put(i, name, ra, dec, ly, 40, disk ? 9000 : 3000, ''); cat.compact.set(i, { hole: true, mass, disk, jets, text }); cat.pairs.set(i, pair); if (more) cat.more.set(i, more);
    if (pair.twin && gone >= 0) { cat.twin.set(gone, i); mag[gone] += 5 * Math.log10(Math.hypot(pos[gone * 3], pos[gone * 3 + 1], pos[gone * 3 + 2]) / ly); pos.copyWithin(gone * 3, i * 3, i * 3 + 3); cat.names[gone] = pair.name; cat.lower[gone] = pair.name.toLowerCase(); cat.spect[gone] = 'O9.7Iab'; }
  });
  FEEDERS.forEach(([name, ra, dec, ly, spin, mass, text, pair], j) => { const i = n + PULSARS.length + HOLES.length + j; put(i, name, ra, dec, ly, 6, 30000, ''); cat.compact.set(i, { spin, mass, text, disk: 1 }); cat.pairs.set(i, pair); });
  [...GIANTS, ...EXTRA].forEach(([name, ra, dec, ly, m, spect, note, pair], j) => { const i = n + PULSARS.length + HOLES.length + FEEDERS.length + j; put(i, name, ra, dec, ly, m, note.t, spect); cat.notes.set(i, note); if (pair) cat.pairs.set(i, pair); });
  for (const [name, note] of Object.entries({ ...NOTES, ...KNOWN })) { const i = cat.names.indexOf(name); if (i >= 0) cat.notes.set(i, note); }
  PULSARS.forEach(([name, ra, dec, ly, spin, mass, m, text, pair], j) => {
    const i = n + j; raDecToWorld(ra, dec).multiplyScalar(ly).toArray(pos, i * 3); mag[i] = m; temp[i] = 30000; // color del punto; la superficie real ronda el millón de grados
    cat.names[i] = name; cat.lower[i] = name.toLowerCase(); cat.spect[i] = ''; cat.compact.set(i, { spin, mass, text });
    if (pair) cat.pairs.set(i, pair);
  });
  for (const [name, [spin, mass, text]] of Object.entries(LISTED)) { const i = cat.names.indexOf(name); if (i >= 0) { mag[i] = 22; temp[i] = 30000; cat.compact.set(i, { spin, mass, text }); } }
  Object.assign(cat, { n: n + k, pos, mag, temp });
  for (const [name, p] of Object.entries({ ...PAIRS, ...EXTRA_PAIRS })) {
    let i = -1, j = -1; for (let x = 0; x < n; x++) if (cat.names[x] === name && (i < 0 || (cat.mag[x] < cat.mag[i] && !p.twin))) i = x; if (i < 0) continue; cat.pairs.set(i, p);
    if (p.twin) { for (let x = 0; x < n; x++) if (x !== i && cat.names[x] === p.twin) j = x; if (j >= 0) { cat.twin.set(j, i); for (let q = 0; q < 3; q++) pos[j * 3 + q] = pos[i * 3 + q]; if (p.name) { cat.names[j] = p.name; cat.lower[j] = p.name.toLowerCase(); } } }
  }
  for (const [i, note] of cat.notes) if (note.name) { cat.names[i] = note.name; cat.lower[i] = note.name.toLowerCase(); }
  return cat;
}

/** Brillo (soles) y radio (km) de una estrella del catálogo */
export function physicsOf(cat, idx) {
  const dead = cat.compact?.get(idx); if (dead) return { lum: 1e-5, radius: dead.hole ? horizon(dead.mass) : NEUTRON };
  const p = starPhysics(cat.mag[idx], cat.temp[idx]), r = cat.notes?.get(idx)?.r ?? cat.pairs?.get(idx)?.r1; return r ? { lum: p.lum, radius: r * SUN } : p;
}
export const NEUTRON = 12; // km
/** Radio, brillo y temperatura de una estrella común según su masa */
export function bySize(m) {
  const lum = m < 0.43 ? 0.23 * m ** 2.3 : m < 2 ? m ** 4 : 1.4 * m ** 3.5, r = m < 1 ? m ** 0.8 : m ** 0.57;
  return { r, lum, t: 5772 * (lum / (r * r)) ** 0.25 };
}
/** Separación (UA) que corresponde a esas masas y esa vuelta */
export const axisOf = (P, m) => Math.cbrt(m * (P / Y) ** 2);

/** Órbita medida sobre el cielo, llevada a los ejes del juego. dir: hacia la estrella desde el Sol */
export function skyOrbit(p, dir) {
  const o = new Orbit({ a: p.a * AU, e: p.e, i: 0, node: 0, peri: 0, m0: 0, epoch: J2000 + (p.T - 2000) * Y, period: p.P });
  const L = dir.clone().normalize(), N = raDecToWorld(0, 90).addScaledVector(L, -raDecToWorld(0, 90).dot(L)).normalize(), E = N.clone().cross(L), at = (u) => {
    const cO = Math.cos(p.node * RAD), sO = Math.sin(p.node * RAD), c = Math.cos(u), s = Math.sin(u), ci = Math.cos(p.i * RAD), si = Math.sin(p.i * RAD);
    return new THREE.Vector3().addScaledVector(N, cO * c - sO * s * ci).addScaledVector(E, sO * c + cO * s * ci).addScaledVector(L, s * si);
  };
  o.P = at(p.peri * RAD); o.Q = at((p.peri + 90) * RAD); o.normal = o.P.clone().cross(o.Q); return o;
}

/**
 * Compañera de una estrella sin medir: null, o sus datos. Siempre la misma para cada estrella.
 * inner y outer: órbitas (UA) del primer y del último planeta. La pareja va bien adentro o bien afuera, donde no los desarma
 */
export function inventPair(idx, { spect = '', temp, radius, lum, inner, outer }) {
  const rand = rng(idx * 104729 + 71), R = radius / SUN, m1 = clamp(lum ** 0.27, 0.12, 15), known = /SB|comp|\+/.test(spect); if (R < 0.03) return null; // enana blanca sola
  const odds = temp > 10000 ? 0.75 : temp > 7500 ? 0.5 : temp > 5000 ? 0.45 : temp > 3900 ? 0.4 : 0.27; if (rand() > odds && !known) return null;
  const fate = rand(), dead = fate < 0.08, brown = fate > 0.94, m2 = dead ? 0.6 : brown ? 0.03 + 0.04 * rand() : Math.max(0.09, m1 * (0.25 + 0.72 * rand())), s = dead ? { r: 0.012, t: 8000 + 16000 * rand(), lum: 0.002 } : brown ? { r: 0.1, t: 900 + 1300 * rand(), lum: 1e-5 } : bySize(m2), min = 3.2 * (R + s.r) * SUN / AU, max = inner / 4.5, e = rand() * 0.5;
  const near = (rand() < 0.35 || /SB/.test(spect)) && max > min, a = near ? min * (max / min) ** rand() : Math.max(outer * 4.5 / (1 - e), min * 3) * (1 + 5 * rand() ** 2);
  return { a, P: Y * Math.sqrt(a ** 3 / (m1 + m2)), e: near ? e * 0.15 : e, i: Math.acos(2 * rand() - 1) / RAD, node: rand() * 360, peri: rand() * 360, T: 2000 + rand() * 50, m1, m2, t: s.t, r: s.r, known, made: true, kind: brown ? 'marron' : undefined, spect: brown ? 'L5' : '' };
}
