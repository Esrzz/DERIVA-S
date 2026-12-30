import { AU, LY } from './upos.js';
const nf = (d) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: d });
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
  if (c < 0.01) return `${fmt(kms)} km/s`;
  if (c < 1e5) return `${fmt(c)} c`;
  return `${fmt(kms / LY)} años luz/s`;
}
export function days(d) {
  return d < 2 ? `${fmt(d * 24)} h` : d < 800 ? `${fmt(d)} días` : `${fmt(d / 365.25)} años`;
}
