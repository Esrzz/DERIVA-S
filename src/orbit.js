// Órbita de estacionamiento: el piloto automático frena, toma la velocidad orbital real y se queda dando vueltas.
import * as THREE from 'three';
import { gmOf } from './gravity.js';
import { rules, orbitRadius } from './rules.js';
import { turnTo, warpAt } from './flight.js';
import { clamp, smooth } from './util.js';

export const orbitSpeed = (b, r) => Math.sqrt(gmOf(b) / r);

export class Orbiter {
  constructor() { this.body = null; this.n = new THREE.Vector3(0, 1, 0); this.settled = false; this.look = true; this.t = 0; this.push = 1; }
  get radius() { return orbitRadius(this.body); }
  /** Entra por donde viene la nave: el plano sale de su velocidad o, si cae derecho, de hacia dónde apunta */
  start(ship, body) {
    this.body = body; this.settled = false; this.look = true; this.t = 0; this.push = ship.warp;
    const up = ship.rel.clone().normalize(), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quat);
    const flat = (v) => v.addScaledVector(up, -v.dot(up));
    let t = flat(ship.vel.clone());
    if (t.length() < 0.15 * ship.vel.length() || t.length() < 1e-6) t = flat(fwd);
    if (t.length() < 0.15) t = new THREE.Vector3(0, 1, 0).cross(up);
    if (t.length() < 0.15) t = new THREE.Vector3(1, 0, 0).cross(up);
    this.n.crossVectors(up, t).normalize();
  }
  stop() { const b = this.body; this.body = null; return b; }
  /** floor: radio mínimo permitido (suelo o límite) */
  update(dt, ship, floor) {
    const b = this.body, R = this.radius, r = ship.rel.length(), up = _u.copy(ship.rel).divideScalar(r), tan = _t.crossVectors(this.n, up).normalize();
    const v = orbitSpeed(b, r), room = Math.max(0, r - floor), low = r < R ? smooth(0.03, 0.5, room / Math.max(R - floor, 1e-6)) : 1; // desde el suelo: primero subir
    // De costado, la nave pasa enseguida a la velocidad de órbita real (1:1); el motor multiplicado solo la sube o la baja hasta su altura
    ship.warp += (1 - ship.warp) * (1 - Math.exp(-dt * 1.5)); this.push += (warpAt(rules.drive, room) - this.push) * (1 - Math.exp(-dt * 1.5)); const push = this.push;
    const most = Math.max(0.03, Math.min(room * 0.25, R * 0.25)) / push;
    this.t += dt; const soft = 0.15 + 0.85 * smooth(0, 4, this.t); // la maniobra entra de a poco
    let vr = ship.vel.dot(up), vt = ship.vel.dot(tan); const was0 = vr, was1 = vt;
    vr += (clamp((R - r) * 0.5 / push, -most, most) - vr) * (1 - Math.exp(-dt * 3 * soft));
    vt += (v * low - vt) * (1 - Math.exp(-dt * 1.1 * soft));
    if (rules.drive.real) ship.craft.burn(Math.hypot(vr - was0, vt - was1));
    ship.retro = false;
    const angle = vt * ship.warp * dt / r;
    _q.setFromAxisAngle(this.n, angle);
    ship.rel.applyQuaternion(_q).setLength(Math.max(floor, r + vr * push * dt));
    ship.quat.premultiply(_q).normalize(); ship.body.premultiply(_q).normalize();
    up.copy(ship.rel).normalize(); tan.crossVectors(this.n, up).normalize();
    ship.vel.copy(tan).multiplyScalar(vt).addScaledVector(up, vr);
    ship.speed = ship.vel.length(); ship.vmax = v; ship.sync();
    if (this.look) { // mira hacia adelante, con el mundo asomando abajo
      _d.copy(tan).multiplyScalar(0.94).addScaledVector(up, -0.34);
      const left = turnTo(ship.quat, _p.setFromRotationMatrix(_m.lookAt(_o, _d, up)), dt, ship.hull, 0, 0.45);
      if (this.settled && left < 0.01) this.look = false; // después, la mira es del piloto
    }
    const was = this.settled;
    this.settled ||= Math.abs(r - R) < R * 0.01 && Math.abs(vt - v) < v * 0.05;
    ship.power += ((this.settled ? 0 : 0.7) - ship.power) * (1 - Math.exp(-dt * 3));
    ship.bank.multiplyScalar(Math.exp(-dt * 3));
    return !was && this.settled;
  }
}
const _u = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _m = new THREE.Matrix4();
