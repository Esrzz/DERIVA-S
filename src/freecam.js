// Cámara de exploración: orbita un foco, con zoom logarítmico desde metros hasta millones de años luz.
import * as THREE from 'three';
import { LY } from './upos.js';
import { isSolid } from './solid.js';
import { GAL_X, GAL_Y, GAL_Z, clamp, smooth } from './util.js';

const MAX = 9e6 * LY;
// Base con +Y = norte galáctico, para que la galaxia se vea derecha al alejarse
const GAL_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(GAL_X, GAL_Z, GAL_Y.clone().negate()));
const ID = new THREE.Quaternion(), _zero = new THREE.Vector3();
const LOW = 0.12, HIGH = 0.2; // altura, en radios del mundo, a la que la cámara baja a mirar el paisaje y a la que vuelve a girar alrededor
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _m = new THREE.Matrix4();
/** Cuánto se levanta sola la vista (rad, 0 = horizontal) a esa altura: de mirar el suelo a tener el horizonte en el tercio de arriba */
export function tiltAt(alt, radius) {
  const dip = Math.acos(radius / (radius + Math.max(alt, 0))), k = smooth(Math.log(LOW), Math.log(LOW * 0.12), Math.log(Math.max(alt, 1e-6) / radius));
  return -Math.PI / 2 * (1 - k) + (-dip - 0.13) * k;
}

export class FreeCam {
  constructor() {
    this.focus = null;
    this.offset = new THREE.Vector3(); // del foco al punto que mira la cámara
    this.yaw = 0.6; this.pitch = -0.35;
    this.dist = 1; this.goal = 1;
    this.fly = null;
    this.low = null; // cerca del suelo: {n, t: arriba y adelante, girando con el mundo; e: inclinación; alt, goal: km sobre el suelo; own: la inclinó el jugador}
    this.quat = new THREE.Quaternion(); this.mix = 0; this.from = new THREE.Quaternion();
    this.ground = () => 0; // km de relieve en esa dirección, lo pone el juego
  }
  /** Lo más bajo que llega la cámara, sin contar el relieve */
  floor(f = this.focus) { return isSolid(f) ? f.radius : f.radius * 1.003; }
  canLow(f = this.focus) { return f?.kind === 'body' && !!f.quat; }
  /** Pasa de girar alrededor del mundo a volar bajo, sin mover la cámara */
  enter() {
    const b = this.focus, inv = b.quat.clone().invert(), p = V(0, 0, this.dist).applyQuaternion(this.quat).add(this.offset), r = p.length(), n = p.divideScalar(r);
    const f = V(0, 0, -1).applyQuaternion(this.quat), u = V(0, 1, 0).applyQuaternion(this.quat), e = Math.asin(clamp(f.dot(n), -1, 1)), t = f.multiplyScalar(Math.cos(e)).addScaledVector(u, -Math.sin(e)); t.addScaledVector(n, -t.dot(n)).normalize();
    const g = this.ground(b, n), alt = Math.max(r - this.floor() - g, 0.003);
    this.low = { n: n.clone().applyQuaternion(inv), t: t.applyQuaternion(inv), e, g, alt, goal: Math.min(alt, Math.max(this.goal - this.floor() - g, 0.003)), own: false }; this.offset.set(0, 0, 0); this.blend();
  }
  /** Vuelve a girar alrededor, desde el mismo lugar */
  leave() {
    const l = this.low; if (!l) return; const n = l.n.clone().applyQuaternion(this.focus.quat); this.low = null; this.offset.set(0, 0, 0);
    this.yaw = Math.atan2(n.x, n.z); this.pitch = -Math.asin(clamp(n.y, -1, 1)); this.goal = Math.max(this.dist, this.floor() + l.goal); this.blend();
  }
  blend() { this.from.copy(this.quat); this.mix = 1; }
  min(f = this.focus) { return f.kind === 'galaxy' || f.kind === 'region' ? f.radius * 0.02 : f.kind === 'nebula' || f.kind === 'cluster' ? f.radius * 0.01 : f.kind === 'ship' ? f.radius * 2.4 : isSolid(f) ? f.radius * 1.00001 + 0.05 : f.radius * 1.003 + 0.3; }

  /** end: desplazamiento final respecto del foco; turn: orientación final (para volver a una vista) */
  focusOn(target, dist, end, turn) {
    this.leave(); const goal = clamp(dist ?? target.radius * (target.kind === 'galaxy' ? 2.6 : target.ring ? 6 : target.kind === 'nebula' ? 2.4 : 4), this.min(target), MAX);
    if (this.focus && target !== this.focus) {
      this.focus.upos.clone().addVec(this.offset).sub(target.upos, this.offset);
    }
    this.focus = target;
    this.fly = { t: 0, from: this.dist, to: goal, off: this.offset.clone(), span: this.offset.distanceTo(end || _zero), end: (end || _zero).clone(), turn, yaw: this.yaw, pitch: this.pitch };
    this.goal = goal;
  }
  /** Vista actual (o la de llegada, si está viajando), para poder volver a ella */
  snapshot() {
    const f = this.fly, l = this.low; if (l) { const n = l.n.clone().applyQuaternion(this.focus.quat); return { focus: this.focus, dist: this.dist, offset: V(), yaw: Math.atan2(n.x, n.z), pitch: -Math.asin(clamp(n.y, -1, 1)) }; }
    return { focus: this.focus, dist: f ? f.to : this.goal, offset: (f ? f.end : this.offset).clone(), yaw: f?.turn?.yaw ?? this.yaw, pitch: f?.turn?.pitch ?? this.pitch };
  }
  /** Arrastrar. Cerca del suelo se mira alrededor: hacia abajo levanta la vista */
  rotate(dx, dy) { if (this.low) return this.look(dx * 0.55, dy * 0.55); if (this.fly) this.fly.turn = null;
    this.yaw -= dx; this.pitch = clamp(this.pitch - dy, -1.55, 1.55); }
  look(dx, dy) { const l = this.low; l.t.applyAxisAngle(l.n, dx).addScaledVector(l.n, -l.t.dot(l.n)).normalize(); if (dy) { l.e = clamp(l.e + dy, -Math.PI / 2, 1.3); l.own = true; } }
  zoom(steps) {
    if (this.low) { this.low.goal = clamp(this.low.goal * Math.exp(steps * 0.2), 0.003, this.focus.radius); return; }
    if (this.fly) { // en pleno viaje, la rueda cambia la distancia de llegada
      this.fly.to = this.goal = clamp(this.fly.to * Math.exp(steps * 0.16), this.min(), MAX);
      return;
    }
    const base = this.min() * 0.97;
    this.goal = clamp(base + (this.goal - base) * Math.exp(steps * 0.16), this.min(), MAX);
  }
  update(dt, keys) {
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + dt / 2.6);
      const s = smooth(0, 1, f.t), move = smooth(0.05, 0.72, f.t);
      const arc = f.span * 0.7 * Math.sin(Math.PI * clamp(f.t / 0.95, 0, 1)) ** 2; // alejarse, cruzar, acercarse
      this.dist = Math.max(Math.exp(THREE.MathUtils.lerp(Math.log(f.from), Math.log(f.to), s)), arc);
      this.offset.copy(f.off).lerp(f.end, move);
      if (f.turn) { this.yaw = THREE.MathUtils.lerp(f.yaw, f.turn.yaw, s); this.pitch = THREE.MathUtils.lerp(f.pitch, f.turn.pitch, s); }
      if (f.t >= 1) { this.fly = null; this.offset.copy(f.end); this.dist = f.to; }
    } else if (this.low) return this.glide(dt, keys); else this.dist = Math.exp(THREE.MathUtils.damp(Math.log(this.dist), Math.log(this.goal), 9, dt));

    const g = smooth(0.7, 3, Math.log10(this.dist / LY));
    this.turn(ID.clone().slerp(GAL_Q, g).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'))), dt);

    const v = new THREE.Vector3((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
    if (v.lengthSq() && !this.fly) {
      this.goal = this.dist;
      const boost = keys.ShiftLeft || keys.ShiftRight ? 4 : 1;
      this.offset.addScaledVector(v.normalize().applyQuaternion(this.quat), this.dist * 0.8 * boost * dt);
    }
    if (!this.fly && this.canLow() && V(0, 0, this.dist).applyQuaternion(this.quat).add(this.offset).length() - this.floor() < this.focus.radius * LOW) { this.enter(); this.glide(0, {}); }
  }
  /** Orientación de este cuadro; al cambiar de modo llega de a poco */
  turn(to, dt) { this.quat.copy(to); if (this.mix > 0) { this.mix = Math.max(0, this.mix - dt / 0.9); const k = smooth(0, 1, 1 - this.mix); this.quat.copy(this.from).slerp(to, k); } }
  /** Vuelo bajo: la altura se mide desde el suelo, W A S D recorren el terreno y las flechas mueven la vista */
  glide(dt, keys) {
    const l = this.low, b = this.focus, side = V().crossVectors(l.t, l.n), k = (a, c) => (keys[a] ? 1 : 0) - (keys[c] ? 1 : 0), boost = keys.ShiftLeft || keys.ShiftRight ? 4 : 1;
    if (k('ArrowUp', 'ArrowDown') || k('ArrowLeft', 'ArrowRight')) this.look(k('ArrowLeft', 'ArrowRight') * dt * 0.9, k('ArrowUp', 'ArrowDown') * dt * 0.7);
    if (k('Space', 'KeyC')) this.zoom(k('Space', 'KeyC') * dt * 5);
    l.alt = Math.exp(THREE.MathUtils.damp(Math.log(l.alt), Math.log(l.goal), 7, dt));
    const go = l.t.clone().multiplyScalar(k('KeyW', 'KeyS')).addScaledVector(side, k('KeyD', 'KeyA'));
    if (go.lengthSq()) { const a = Math.max(l.alt, 0.02) * 0.9 * boost * dt / b.radius, ax = V().crossVectors(l.n, go.normalize()).normalize(); l.n.applyAxisAngle(ax, a).normalize(); l.t.applyAxisAngle(ax, a).addScaledVector(l.n, -l.t.dot(l.n)).normalize(); }
    const n = l.n.clone().applyQuaternion(b.quat), t = l.t.clone().applyQuaternion(b.quat), g = this.ground(b, n);
    l.g = Math.max(g - l.alt * 0.5, THREE.MathUtils.damp(l.g, g, 5, dt)); // pasa sobre las montañas sin saltos
    if (!l.own) l.e = THREE.MathUtils.damp(l.e, tiltAt(l.alt, b.radius), 4, dt);
    this.dist = this.floor() + l.g + l.alt; this.goal = this.dist; this.offset.set(0, 0, 0); this.up = n;
    const f = t.clone().multiplyScalar(Math.cos(l.e)).addScaledVector(n, Math.sin(l.e)), u = t.multiplyScalar(-Math.sin(l.e)).addScaledVector(n, Math.cos(l.e));
    this.turn(new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(V().crossVectors(f, u), u, f.clone().negate())), dt);
    if (l.alt > b.radius * HIGH) this.leave();
  }
  cameraFrom(cam, camera) {
    camera.quaternion.copy(this.quat); if (this.low) { cam.copy(this.focus.upos).addVec(this.up.clone().multiplyScalar(this.dist)); return; }
    const back = new THREE.Vector3(0, 0, this.dist).applyQuaternion(this.quat).add(this.offset);
    cam.copy(this.focus.upos).addVec(back);
  }
}
