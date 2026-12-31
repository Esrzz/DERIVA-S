// Llegada a la Luna: la nave baja a buscar una sonda, pierde el motor y toca el suelo de golpe. El recorrido es una función del tiempo, como el despegue (intro.js).
import * as THREE from 'three';
import { smooth } from './util.js';

export const HIT = 9.5, TOUCH = 24, END = 27.5; // segundos: se rompe el motor, toca el suelo, termina a oscuras
export const LINES = [
  [0.8, 5.2, 'Acá Nova. Bajamos a buscar a la Chingolo: la sonda dejó de responder hace dos días.'],
  [5.4, 9.3, 'Tengo su señal. Está a pocos kilómetros de acá.'],
  [HIT + 0.4, 14.2, '¡Impacto en la cola! Una roca nos arrancó el motor.'],
  [14.4, 19.2, 'Freno con los propulsores chicos. No alcanza para bajar suave: agarrate fuerte.'],
  [19.4, TOUCH, '¡Suelo en tres, dos, uno…!'],
];
const V = (...a) => new THREE.Vector3(...a), look = (dir, up) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), dir, up));
const left = (t) => Math.max(0, 1 - t / TOUCH);
/** Altura y distancia que faltan, en km */
export const high = (t) => { const u = left(t); return 7.5 * u * u + 0.12 * u; };
export const away = (t) => { const u = left(t); return 24 * u * u + 0.15 * u; };

/** Rumbo de llegada: tangente al suelo y perpendicular al Sol, para que ilumine de costado sin encandilar */
function heading(up, sun) { const f = V().crossVectors(up, sun); if (f.lengthSq() < 1e-4) f.set(0, 1, 0).cross(up); return f.normalize(); }
/** Cuánto subir de más para no rozar el relieve. ground(dir): radio del suelo ahí, con las patas */
export function clearing(up0, r0, sun, ground) {
  const f = heading(up0, sun), side = f.clone().cross(up0).normalize(), n = 97, need = new Float64Array(n), d = V();
  for (let i = 0; i < n; i++) { const t = i / (n - 1) * TOUCH, s = away(t); d.copy(up0).applyAxisAngle(side, s / r0); need[i] = Math.max(0, ground(d) + 0.25 * smooth(0, 3, s) - r0 - high(t)); }
  const pass = (l, w, g) => l.map((_, i) => g(l.subarray(Math.max(0, i - w), i + w + 1))), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, wide = pass(pass(pass(need, 5, (l) => Math.max(...l)), 3, mean), 3, mean);
  return (t) => { const x = Math.min(n - 1.001, Math.max(0, t / TOUCH * (n - 1))), i = Math.floor(x); return (wide[i] + (wide[i + 1] - wide[i]) * (x - i)) * smooth(0, 0.16, left(t)); };
}
export function pose(t, up0, r0, sun, extra = () => 0) {
  const f0 = heading(up0, sun), side = f0.clone().cross(up0).normalize(), a = away(t) / r0, up = up0.clone().applyAxisAngle(side, a), f = f0.clone().applyAxisAngle(side, a), after = Math.max(0, t - HIT), k = smooth(0, 0.5, after) * smooth(TOUCH, TOUCH - 4, t);
  const pitch = -0.26 * smooth(0, 0.35, left(t)) - 0.05 + k * 0.1 * Math.sin(after * 1.7) * Math.exp(-after / 6), roll = k * (0.42 * Math.sin(after * 1.25) * Math.exp(-after / 5) + 0.05 * Math.sin(after * 2.1));
  const quat = look(f.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch)), up).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
  return { rel: up.multiplyScalar(r0 + high(t) + extra(t)), quat, power: t < HIT ? 0.55 : 0, brake: t < HIT || t > TOUCH ? 0 : smooth(0.4, 1.4, after) * (0.62 + 0.38 * Math.sin(after * 9) * Math.sin(after * 5.3)), shake: t < HIT || t > TOUCH ? 0 : 0.0022 + 0.004 * smooth(0.6, 0, after), fade: Math.max(1 - smooth(0.2, 1.6, t), smooth(TOUCH + 0.05, TOUCH + 0.3, t)) };
}
/** Lugar llano donde queda la nave, a unos 25 km de la base para que no haya nadie cerca. ground(x, y, z): altura del suelo */
export function wreck(base, radius, ground) {
  const u = V(...base.dir), e = V(0, 1, 0).cross(u).normalize(), n = u.clone().cross(e), at = (o, x, y) => { const d = o.clone().addScaledVector(e, x / radius).addScaledVector(n, y / radius).normalize(); return [d, ground(d.x, d.y, d.z)]; }; let best = null, low = Infinity;
  for (let i = 0; i < 160; i++) { const a = i * 2.39996, r = 22 + 14 * (i / 160), [d, h] = at(u, Math.cos(a) * r, Math.sin(a) * r); let bad = 0; for (const [s, w] of [[0.03, 8], [0.25, 1.5], [1.2, 0.3]]) for (const [x, y] of [[s, 0], [-s, 0], [0, s], [0, -s]]) bad += Math.abs(at(d, x, y)[1] - h) / s * w; if (bad < low) { low = bad; best = d; } }
  return { name: base.name, dir: best.toArray(), r: base.r };
}
