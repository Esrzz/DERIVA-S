// Cámara de exploración: orbita un foco, con zoom logarítmico desde metros hasta millones de años luz.
import * as THREE from 'three';
import { LY } from './upos.js';
import { isSolid } from './solid.js';
import { GAL_X, GAL_Y, GAL_Z, clamp, smooth } from './util.js';

const MAX = 9e6 * LY;
// Base con +Y = norte galáctico, para que la galaxia se vea derecha al alejarse
const GAL_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(GAL_X, GAL_Z, GAL_Y.clone().negate()));
const ID = new THREE.Quaternion(), _zero = new THREE.Vector3();

export class FreeCam {
  constructor() {
    this.focus = null;
    this.offset = new THREE.Vector3(); // del foco al punto que mira la cámara
    this.yaw = 0.6; this.pitch = -0.35;
    this.dist = 1; this.goal = 1;
    this.fly = null;
  }
  min(f = this.focus) { return f.kind === 'galaxy' || f.kind === 'region' ? f.radius * 0.02 : f.kind === 'nebula' || f.kind === 'cluster' ? f.radius * 0.01 : f.kind === 'ship' ? f.radius * 2.4 : isSolid(f) ? f.radius * 1.00001 + 0.05 : f.radius * 1.003 + 0.3; }

  /** end: desplazamiento final respecto del foco; turn: orientación final (para volver a una vista) */
  focusOn(target, dist, end, turn) {
    const goal = clamp(dist ?? target.radius * (target.kind === 'galaxy' ? 2.6 : target.ring ? 6 : target.kind === 'nebula' ? 2.4 : 4), this.min(target), MAX);
    if (this.focus && target !== this.focus) {
      this.focus.upos.clone().addVec(this.offset).sub(target.upos, this.offset);
    }
    this.focus = target;
    this.fly = { t: 0, from: this.dist, to: goal, off: this.offset.clone(), span: this.offset.distanceTo(end || _zero), end: (end || _zero).clone(), turn, yaw: this.yaw, pitch: this.pitch };
    this.goal = goal;
  }
  /** Vista actual (o la de llegada, si está viajando), para poder volver a ella */
  snapshot() {
    const f = this.fly;
    return { focus: this.focus, dist: f ? f.to : this.goal, offset: (f ? f.end : this.offset).clone(), yaw: f?.turn?.yaw ?? this.yaw, pitch: f?.turn?.pitch ?? this.pitch };
  }
  rotate(dx, dy) { if (this.fly) this.fly.turn = null;
    this.yaw -= dx; this.pitch = clamp(this.pitch - dy, -1.55, 1.55); }
  zoom(steps) {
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
    } else this.dist = Math.exp(THREE.MathUtils.damp(Math.log(this.dist), Math.log(this.goal), 9, dt));

    const g = smooth(0.7, 3, Math.log10(this.dist / LY));
    this.quat = ID.clone().slerp(GAL_Q, g).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')));

    const v = new THREE.Vector3((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
    if (v.lengthSq() && !this.fly) {
      this.goal = this.dist;
      const boost = keys.ShiftLeft || keys.ShiftRight ? 4 : 1;
      this.offset.addScaledVector(v.normalize().applyQuaternion(this.quat), this.dist * 0.8 * boost * dt);
    }
  }
  cameraFrom(cam, camera) {
    camera.quaternion.copy(this.quat);
    const back = new THREE.Vector3(0, 0, this.dist).applyQuaternion(this.quat).add(this.offset);
    cam.copy(this.focus.upos).addVec(back);
  }
}
