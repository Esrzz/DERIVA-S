// Escalas del universo: decide qué nivel se está mirando según la posición de la cámara.
import { LY } from './upos.js';

export const LEVELS = [
  { id: 1, name: 'Planeta y lunas' },
  { id: 2, name: 'Sistema planetario' },
  { id: 3, name: 'Estrellas y sus sistemas' },
  { id: 4, name: 'Nebulosas y cúmulos' },
  { id: 5, name: 'Vía Láctea' },
  { id: 6, name: 'Grupo Local de galaxias' },
];

/**
 * worldRatio: máximo de (alcance de las lunas / distancia) entre los planetas cercanos
 * systemRatio: órbita del planeta más lejano / distancia a la estrella (0 si no hay sistema)
 * deep: el foco es una nebulosa o un cúmulo, y se lo está mirando
 * span: tamaño de lo que se mira, km · toGalaxy: distancia al centro de la Vía Láctea, km
 * Cada límite se corre un 12 % a favor del nivel actual, para que no parpadee en el borde.
 */
export function pickLevel({ worldRatio, systemRatio, span, toGalaxy, deep }, current = 0) {
  const stay = (level) => (current && current <= level ? 1.12 : 1);
  if (worldRatio * stay(1) > 0.12) return 1;
  if (systemRatio * stay(2) > 0.08) return 2;
  if (deep) return 4;
  if (span < 400 * LY * stay(3)) return 3;
  if (span < 6000 * LY * stay(4)) return 4;
  if (toGalaxy < 350000 * LY * stay(5)) return 5;
  return 6;
}
