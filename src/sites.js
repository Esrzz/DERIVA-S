// Puertos espaciales reales. El suelo se aplana alrededor de cada uno; las instalaciones son del juego.
import { latLon } from './relief.js';

export const SITES = [
  ['Cabo Cañaveral, Estados Unidos', 28.55, -80.68], ['Kourou, Guayana Francesa', 5.21, -52.80], ['Alcântara, Brasil', -2.36, -44.42], ['Bahía Blanca, Argentina', -38.60, -61.95],
  ['Baikonur, Kazajistán', 45.92, 63.34], ['Sriharikota, India', 13.72, 80.15], ['Wenchang, China', 19.61, 110.90], ['Tanegashima, Japón', 30.38, 130.93],
  ['Māhia, Nueva Zelanda', -39.10, 177.80], ['Vandenberg, Estados Unidos', 34.68, -120.50], ['Kiruna, Suecia', 67.89, 21.08], ['Hawái, Estados Unidos', 19.70, -155.45],
].map(([name, lat, lon]) => ({ name, dir: latLon(lat, lon), r: 0.45 }));

/** Elige el puerto donde el Sol está más cerca de la altura ideal para despegar. sun: dirección al Sol en el marco de la Tierra. */
export function bestSite(sun, ideal = 0.42) {
  const score = (s) => { const e = s.dir[0] * sun.x + s.dir[1] * sun.y + s.dir[2] * sun.z; return Math.abs(e - ideal); };
  return SITES.reduce((a, b) => (score(b) < score(a) ? b : a));
}
