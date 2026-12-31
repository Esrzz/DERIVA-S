// Física del vuelo: empuje limitado, inercia y giro que se endurece con la velocidad. Sin gráficos, para poder probarla.
import * as THREE from 'three';
import { clamp, smooth } from './util.js';
import { G0 } from './craft.js';

/** Giro máximo (rad/s). A velocidad de crucero queda el 12 % del que tiene la nave quieta */
export const turnRate = (hull, v) => (0.35 + hull.turn * 0.15) * (1 - 0.88 * smooth(0, 1, Math.log10(1 + v) / 3.7));

/** El timón: junta lo que pide el piloto y gira con la inercia del casco */
export class Helm {
  constructor() { this.pend = new THREE.Vector3(); this.spin = new THREE.Vector3(); }
  stop() { this.pend.set(0, 0, 0); this.spin.set(0, 0, 0); }
  steer(dx, dy, roll = 0) { this.pend.x -= dy; this.pend.y -= dx; this.pend.z -= roll; }
  /** Tecla sostenida: pide el giro máximo en ese sentido */
  hold(x, y, roll) { const p = this.pend; if (y) p.x = -y * 9; if (x) p.y = -x * 9; if (roll) p.z = -roll * 9; }
  turn(dt, quat, hull, v) {
    const max = turnRate(hull, v), a = 4 + hull.turn * 1.2, gain = a / 4, top = max / gain, p = this.pend, s = this.spin;
    for (const k of ['x', 'y', 'z']) {
      p[k] = clamp(p[k], -top, top);
      s[k] += (p[k] * gain - s[k]) * (1 - Math.exp(-dt * a));
      _r[k] = s[k] * dt; p[k] -= _r[k];
    }
    quat.multiply(_q.setFromEuler(_e.set(_r.x, _r.y, _r.z, 'YXZ'))).normalize();
  }
}
/** Gira hacia `to`: arranca y termina suave, sin pasar el giro máximo por `gentle`. Devuelve el ángulo que falta */
export function turnTo(quat, to, dt, hull, v, gentle = 1) {
  const left = quat.angleTo(to), top = turnRate(hull, v) * gentle; quat.busy = true;
  quat.rate = Math.min((quat.rate || 0) + top * dt / 0.9, top, left * 1.8 * Math.min(1, 0.5 + gentle / 2) + 0.002);
  if (left > 1e-6) quat.rotateTowards(to, quat.rate * dt);
  return left;
}
/** Al final de cada paso: el que dejó de girar solo vuelve a arrancar de cero */
export function rested(quat) { if (!quat.busy) quat.rate = 0; quat.busy = false; }

/** Cuánto se multiplica el motor (**): 1 junto a un mundo, hasta drive.warp en espacio abierto. far: viaje entre estrellas. El reloj no cambia */
export const warpAt = (drive, clearance, far = false) => (drive.real ? clamp(1.6 * Math.sqrt(Math.max(clearance, 0)), 1, (far && drive.far) || drive.warp) : 1);
/** La velocidad desde la que todavía se puede frenar en esa distancia, con un margen */
export const brakeSpeed = (accel, distance) => 0.9 * Math.sqrt(2 * accel * Math.max(distance, 0));

/** Velocidad segura (km/s) y aceleración (km/s por segundo), antes de multiplicar según el espacio libre */
export function envelope(drive, hull, clearance, warp, accel) {
  if (drive.real) return { cap: drive.cap, safe: Math.min(drive.cap, Math.max(0.012, brakeSpeed(accel || G0, clearance))), accel: accel * warp };
  const safe = Math.max(0.06, clearance * drive.gain) * hull.speed;
  return { cap: Infinity, safe, accel: accelOf(drive, hull, safe) };
}
export const accelOf = (drive, hull, v) => Math.max(0.02, v / (36 / hull.thrust * 0.15 / drive.gain));

/** Acerca vel a want sin pasar de `most` de cambio */
export function push(vel, want, most) {
  _d.copy(want).sub(vel);
  const l = _d.length();
  return vel.addScaledVector(_d, l > most ? most / l : 1);
}
const _r = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
