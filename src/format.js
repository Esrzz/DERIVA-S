import { AU, LY } from './upos.js';
const made = {}, nf = (d) => made[d] ||= new Intl.NumberFormat('es-AR', { maximumFractionDigits: d }); // crearlos en cada llamada cuesta caro
export const fmt = (x, d) => nf(d ?? (Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2)).format(x);
export function dist(km) {
  if (km < 1) return `${fmt(km * 1000, 0)} m`;
  if (km < 1e7) return `${fmt(km)} km`;
  if (km < 0.05 * LY) return `${fmt(km / AU, km < AU ? 3 : undefined)} UA`;
  const ly = km / LY;
  return ly < 1e6 ? `${fmt(ly)} años luz` : `${fmt(ly / 1e6)} M años luz`;
}
export function speed(kms) {
  const c = kms / 299792.458;
  if (c < 0.05) return `${fmt(kms)} km/s`;
  if (c < 1e5) return `${fmt(c)} c`;
  return `${fmt(kms / LY)} años luz/s`;
}
const ARTICLE = [[/^(Tierra|Luna|Nebulosa|Vía Láctea|Gran Nube|Pequeña Nube|Barra|Enana)\b/, 'la'], [/^(Sol|Cúmulo|Doble Cúmulo|Brazo|Grupo|Saco|Resto|Pozo|Árbol)\b/, 'el'], [/^(Pléyades|Híades)/, 'las']];
/** Nombre con artículo cuando hace falta: con('a', 'Sol') → 'al Sol' */
export function con(prep, name) {
  const art = ARTICLE.find(([re]) => re.test(name))?.[1];
  return art === 'el' && /^(a|de)$/.test(prep) ? `${prep}l ${name}` : [prep, art, name].filter(Boolean).join(' ');
}
export function days(d) {
  return d < 2 ? `${fmt(d * 24)} h` : d < 800 ? `${fmt(d)} días` : `${fmt(d / 365.25)} años`;
}
/** Horas de juego: 0.5 → '30 min', 3.98 → '3 h 59' */
export const hours = (h) => { if (h >= 48) return `${fmt(h / 24, 1)} días`; const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
