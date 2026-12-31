// Masa y gravedad de cada cuerpo. Reales donde hay medición; si no, estimadas a partir del radio.
import { MASS } from './facts.js';

export const EARTH_KG = 5.972e24, GM_EARTH = 398600.44; // km³/s²

/** Masa en Tierras y si es una estimación */
export function massOf(b) {
  if (b.kind === 'star') return { mass: (b.suns ?? (b.starIdx === 0 ? 1 : Math.max(0.08, (b.lum || 1) ** 0.27))) * 332946, est: b.starIdx !== 0 };
  const m = MASS[b.id] ?? b.mass;
  if (m) return { mass: m, est: false };
  const r = b.radius / 6371;
  // Lunas y enanos helados: densidad de 1,5 g/cm³. Rocosos: se comprimen al crecer. Gaseosos: poca densidad.
  return { mass: r < 0.35 ? r ** 3 * 0.27 : r < 1.9 ? r ** 3.5 : r < 11 ? 9.5 * (r / 1.9) ** 1.75 : 200, est: true };
}
export const gmOf = (b) => (b.gm ??= massOf(b).mass * GM_EARTH);
/** m/s² en la superficie */
export const surfaceGravity = (b) => gmOf(b) / b.radius ** 2 * 1000;
/**
 * Radio (km) de la zona donde la nave acompaña al cuerpo: donde su gravedad manda (esfera de Hill),
 * sin pasar de 100 radios. Así una luna grande y cercana no le «roba» la nave a su planeta.
 */
export function influenceOf(b, central = b.parent || b.system?.star) {
  const top = b.radius * 100;
  if (!b.orbit || !central) return top;
  const hill = b.orbit.a * (1 - (b.orbit.e || 0)) * Math.cbrt(gmOf(b) / (3 * gmOf(central)));
  return Math.min(top, Math.max(hill, b.radius * 4));
}
