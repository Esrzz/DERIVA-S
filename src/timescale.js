// Escala de tiempo: segundos simulados por segundo real, con control logarítmico.
/** El reloj del juego va 1:1. Lo que se fabrica, se respira y hacen las sondas va aparte: una hora de esas cuentas pasa en un minuto tuyo (**) */
export const WORK = 60;
export const DAY = 86400, YEAR = 365.25 * DAY;
export const MIN = 0.1, MAX = 10 * YEAR;
export const STOPS = [MIN, 1, 60, 3600, DAY, 7 * DAY, 30 * DAY, YEAR, MAX];
const SPAN = Math.log(MAX / MIN);

export const toSlider = (rate) => Math.round((1000 * Math.log(rate / MIN)) / SPAN);
/** Cerca de una velocidad redonda, el control se engancha a ella */
export function fromSlider(v) {
  for (const s of STOPS) if (Math.abs(toSlider(s) - v) <= 8) return s;
  return MIN * Math.exp((v / 1000) * SPAN);
}
export function stepRate(rate, dir) {
  const next = dir > 0 ? STOPS.find((s) => s > rate * 1.001) : STOPS.findLast((s) => s < rate * 0.999);
  return next ?? rate;
}
export function rateName(r) {
  if (Math.abs(r - 1) < 1e-9) return 'Tiempo real';
  const f = (x) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: x < 10 ? 1 : 0 }).format(x);
  if (r < 1) return `Cámara lenta ×${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(r)}`;
  if (r < 60) return `${f(r)} s por segundo`;
  if (r < 3600) return `${f(r / 60)} min por segundo`;
  if (r < DAY) return `${f(r / 3600)} h por segundo`;
  if (r < YEAR) return `${f(r / DAY)} ${f(r / DAY) === '1' ? 'día' : 'días'} por segundo`;
  return `${f(r / YEAR)} ${f(r / YEAR) === '1' ? 'año' : 'años'} por segundo`;
}
