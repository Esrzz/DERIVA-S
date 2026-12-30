// Despegue: de una base en la Luna a su órbita, con la proa hacia Marte. El recorrido es una función del tiempo,
// así se puede saltar o probar en cualquier punto.
import * as THREE from 'three';
import { smooth } from './util.js';

export const DURATION = 56, INSIDE = 7.5, IGNITION = 12, OUTSIDE = 48; // segundos: entra a la cabina, despega, sale de la cabina
const TOP = 434; // km de altura al terminar

export const captions = (ship, date, place) => [
  [1.5, 6.8, `${date}. ${place}.`],
  [8, 9.4, `${ship}, sistemas en verde. Encendido en…`], [9.4, 10.2, '3'], [10.2, 11.1, '2'], [11.1, IGNITION, '1'],
  [IGNITION, 16.5, 'Despegue.'],
  [25, 31, 'Convertí una pequeña nave en una industria espacial autónoma.'],
  [40, 46.5, 'Primera misión: Marte.'],
  [50, 55, 'Tomá el control.'],
];
const look = (dir, up) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, up));
const V = (...a) => new THREE.Vector3(...a);

/** Altura sobre la plataforma, en km */
export function climb(t) {
  if (t <= IGNITION) return 0;
  const s = t - IGNITION, x = Math.min(1, (s * s) / (s + 2.2) / ((DURATION - IGNITION) ** 2 / (DURATION - IGNITION + 2.2)));
  return 0.02 * (Math.exp(Math.log(TOP / 0.02 + 1) * (1 - (1 - x) ** 1.5)) - 1);
}

/** up: vertical de la plataforma · r0: su distancia al centro · moon: posición del destino desde el mundo de partida. */
export function pose(t, up0, r0, moon, out = { rel: V(), quat: new THREE.Quaternion() }) {
  // Avanza hacia el destino, para que el mundo de partida no lo tape
  const gap = up0.angleTo(moon), ahead0 = moon.clone().normalize().addScaledVector(up0, -moon.clone().normalize().dot(up0));
  if (ahead0.lengthSq() < 1e-4) ahead0.set(0, 1, 0).addScaledVector(up0, -up0.y);
  const side = ahead0.normalize().clone().cross(up0).normalize(), sweep = 0.62 * Math.min(1, gap / 0.62);
  const at = (time) => {
    const a = -sweep * smooth(IGNITION + 6, DURATION + 6, time), up = up0.clone().applyAxisAngle(side, a), fwd = ahead0.clone().applyAxisAngle(side, a);
    const pitch = 0.04 + 0.05 * smooth(IGNITION + 1.5, IGNITION + 8, time) - 0.4 * smooth(IGNITION + 10, IGNITION + 24, time);
    return { up, rel: up.clone().multiplyScalar(r0 + climb(time)), cruise: look(fwd.multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch)), up) };
  };
  const now = at(t), end = at(DURATION);
  const turn = end.cruise.clone().invert().multiply(look(moon.clone().sub(end.rel).normalize(), end.up)); // siempre el mismo giro: no puede dar saltos
  out.rel.copy(now.rel);
  out.quat.copy(now.cruise).multiply(new THREE.Quaternion().slerp(turn, smooth(37, 47.5, t)));
  // El casco sale de la plataforma nivelado
  out.body = look(flatten(out.quat, now.up), now.up).slerp(out.quat, smooth(IGNITION + 0.6, IGNITION + 6, t));
  out.power = t < IGNITION ? 0 : smooth(IGNITION, IGNITION + 1.2, t) * (1 - 0.45 * smooth(44, DURATION, t));
  out.shake = smooth(IGNITION, IGNITION + 1, t) * (1 - 0.6 * smooth(20, 27, t)) * (1 - smooth(30, 38, t));
  // Tomas exteriores: la nave en la plataforma y, al final, el suelo que queda atrás
  if (t < INSIDE) {
    const a = 2.5 - t * 0.085, d = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), a).applyQuaternion(look(flatten(out.quat, now.up), now.up));
    out.shot = look(d.multiplyScalar(0.985).addScaledVector(now.up, 0.02).normalize(), now.up);
  } else {
    const back = look(now.rel.clone().negate().normalize(), V(0, 1, 0).applyQuaternion(out.quat)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.12));
    out.shot = back.slerp(out.quat, smooth(OUTSIDE + 2.4, DURATION - 0.2, t));
  }
  return out;
}
function flatten(q, up) { const f = V(0, 0, -1).applyQuaternion(q); return f.addScaledVector(up, -f.dot(up)).normalize(); }
