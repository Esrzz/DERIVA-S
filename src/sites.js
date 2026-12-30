// Puertos espaciales reales. El suelo se aplana alrededor de cada uno; las instalaciones son del juego.
import { latLon } from './relief.js';

export const SITES = [
  ['Cabo Cañaveral, Estados Unidos', 28.55, -80.68], ['Kourou, Guayana Francesa', 5.21, -52.80], ['Alcântara, Brasil', -2.36, -44.42], ['Bahía Blanca, Argentina', -38.60, -61.95],
  ['Baikonur, Kazajistán', 45.92, 63.34], ['Sriharikota, India', 13.72, 80.15], ['Wenchang, China', 19.61, 110.90], ['Tanegashima, Japón', 30.38, 130.93],
  ['Māhia, Nueva Zelanda', -39.10, 177.80], ['Vandenberg, Estados Unidos', 34.68, -120.50], ['Kiruna, Suecia', 67.89, 21.08], ['Hawái, Estados Unidos', 19.70, -155.45],
].map(([name, lat, lon]) => ({ name, dir: latLon(lat, lon), r: 0.45 }));

/** Regiones de la Luna donde ya bajaron misiones reales; las bases son del juego */
export const MOON_SITES = [
  ['Mar de la Tranquilidad', 0.67, 23.47], ['Océano de las Tormentas', -3.01, -23.42], ['Valle Hadley', 26.13, 3.63], ['Tierras altas de Descartes', -8.97, 15.50],
  ['Valle Taurus-Littrow', 20.19, 30.77], ['Mar de las Lluvias', 44.12, -19.51], ['Monte Rümker', 43.06, -51.92], ['Cráter Von Kármán', -45.44, 177.60],
  ['Mar de las Crisis', 12.71, 62.21], ['Planicie de Reiner', 7.08, -64.37], ['Polo sur, cráter Manzinus', -69.37, 32.32], ['Cuenca Apolo', -41.64, -153.99],
].map(([name, lat, lon]) => ({ name, dir: latLon(lat, lon), r: 0.45 }));

/** Elige la base con el Sol cerca de la altura ideal para despegar y el destino sin tapar. sun y dest: direcciones en el marco de la Luna. */
export function bestSite(sun, dest, ideal = 0.42) {
  const dot = (s, v) => s.dir[0] * v.x + s.dir[1] * v.y + s.dir[2] * v.z, score = (s) => Math.abs(dot(s, sun) - ideal) + (dot(s, sun) < 0.12 ? 2 : 0) + Math.max(0, -0.5 - dot(s, dest)) + (s.dir[0] < 0 ? 0.3 : 0); // de la cara visible se ve la Tierra
  return MOON_SITES.reduce((a, b) => (score(b) < score(a) ? b : a));
}
