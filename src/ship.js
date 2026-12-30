// La nave. Su posición se guarda relativa a un cuerpo de referencia, así acompaña
// a la Luna o a un planeta mientras orbitan, sin importar la velocidad del tiempo.
import * as THREE from 'three';
import { UPos } from './upos.js';
import { buildHull } from './hulls.js';
import { clamp, smooth } from './util.js';

const M = 0.001; // la geometría está en metros; el mundo, en km

export class Ship {
  constructor(hull) {
    this.pos = new UPos();
    this.ref = null;
    this.rel = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();  // hacia dónde apunta el piloto (y la cámara)
    this.body = new THREE.Quaternion();  // orientación del casco: la sigue con inercia
    this.bank = new THREE.Vector3();
    this.throttle = 1; this.power = 0; this.shake = 0; this.shot = null; this.pull = 1; this.speed = 0;
    this.view = 'chase';
    this.kind = 'ship'; this.name = 'Tu nave'; this.id = 'ship'; this.upos = this.pos;
    this.mesh = new THREE.Group(); this.mesh.scale.setScalar(M);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.fill = new THREE.HemisphereLight(0x9db4d6, 0x3a2a1c, 0.12);
    this.sunDir = new THREE.Vector3(0, 1, 0); this.light = 1;
    this.setHull(hull);
  }
  setHull(id) {
    if (this.hull?.id === id) return;
    if (this.model) { this.mesh.remove(this.model); this.model.dispose(); }
    this.model = buildHull(id); this.hull = this.model.spec; this.length = this.hull.length * M; this.radius = this.length / 2;
    this.mesh.add(this.model);
  }

  setRef(body) {
    if (body === this.ref) return;
    this.ref = body;
    if (body) this.pos.sub(body.upos, this.rel);
  }
  sync() { if (this.ref) this.pos.copy(this.ref.upos).addVec(this.rel); }

  /** Elige el cuerpo más chico cuya zona de influencia contiene a la nave */
  chooseRef(system) {
    let best = system?.star || null;
    if (system) for (const b of system.bodies) {
      if (b.kind === 'star') continue;
      const d = b.upos.sub(this.pos, _d).length();
      if (d < b.influence && (best.kind === 'star' || b.influence < best.influence)) best = b;
    }
    this.setRef(best);
  }

  place(body, offset, lookDir, up) {
    this.ref = body;
    this.rel.copy(offset);
    this.vel.set(0, 0, 0);
    this.sync();
    if (lookDir) this.quat.setFromRotationMatrix(_m.lookAt(_o, lookDir, up || THREE.Object3D.DEFAULT_UP));
    this.body.copy(this.quat);
  }

  /** Ubica la nave en un punto libre del espacio, sin cuerpo de referencia */
  placeAt(upos, quat) {
    this.ref = null; this.pos.copy(upos); this.quat.copy(quat); this.body.copy(quat); this.vel.set(0, 0, 0);
  }

  look(dx, dy, roll = 0) {
    this.quat.multiply(_q.setFromEuler(_e.set(-dy, -dx, -roll, 'YXZ'))).normalize();
  }

  /** clearance: km libres hasta la superficie más cercana. Fija la velocidad máxima. auto: orden del piloto automático */
  move(dt, keys, clearance, system, auto, env = {}) {
    const dir = _d.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
    const boost = keys.ShiftLeft || keys.ShiftRight ? 4 : 1;
    if (!auto && env.near && !env.assist) return this.drift(dt, dir, boost, system, env);
    if (auto) {
      if (!auto.hold) {
        _q.setFromRotationMatrix(_m.lookAt(_o, auto.dir, _u.set(0, 1, 0).applyQuaternion(this.quat)));
        this.quat.slerp(_q, 1 - Math.exp(-dt * 2.2));
      }
      const facing = auto.hold ? 1 : _u.set(0, 0, -1).applyQuaternion(this.quat).dot(auto.dir);
      this.vmax = auto.speed;
      dir.copy(auto.dir).multiplyScalar(auto.speed * Math.max(0, facing) ** 6);
    } else {
      this.vmax = Math.max(env.near ? 0.03 : 0.08, clearance * 0.5) * this.throttle * boost * this.hull.speed;
      if (dir.lengthSq()) { _t.copy(dir); dir.normalize().multiplyScalar(this.vmax).applyQuaternion(this.quat); } else _t.set(0, 0, 0);
    }
    const want = dir.lengthSq() ? (auto ? 1 : clamp(-_t.z + 0.35 * (Math.abs(_t.x) + Math.abs(_t.y)), 0.12, 1) * clamp(0.45 + 0.4 * this.throttle + (boost > 1 ? 0.3 : 0), 0.2, 1)) : 0;
    this.power += (want - this.power) * (1 - Math.exp(-dt * 5));
    this.bank.lerp(_t.set(auto ? 0 : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), auto ? 0 : (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), 0), 1 - Math.exp(-dt * this.hull.turn));
    // Al frenar, la inercia no puede superar lo que permite el entorno
    this.vel.clampLength(0, Math.max(this.vmax, this.speed * Math.exp(-dt * 4))).lerp(dir, 1 - Math.exp(-dt * (dir.lengthSq() ? this.hull.thrust : 5)));
    if (env.near) { // cerca del suelo, la bajada se frena sola
      const down = -this.vel.dot(env.up), most = Math.max(env.alt, 0) * 0.75 + 0.0022;
      if (down > most) this.vel.addScaledVector(env.up, down - most);
      if (!auto) this.power = Math.max(this.power, 0.16 * smooth(3, 0.2, env.alt)); // sostener el peso
    }
    this.advance(dt, auto ? Infinity : Math.max(clearance * 0.6, 0.02), system, env);
  }

  /** Vuelo sin asistencia: solo empuje, inercia y gravedad reales */
  drift(dt, dir, boost, system, env) {
    const on = dir.lengthSq() > 0, a = 0.012 * this.hull.thrust * this.throttle * boost;
    if (on) this.vel.addScaledVector(dir.normalize().applyQuaternion(this.quat), a * dt);
    this.vel.addScaledVector(env.up, -env.g * dt);
    this.vmax = a; this.power += ((on ? clamp(0.4 + 0.3 * this.throttle * boost, 0, 1) : 0) - this.power) * (1 - Math.exp(-dt * 5));
    this.bank.multiplyScalar(Math.exp(-dt * 3));
    this.advance(dt, Infinity, system, env);
  }

  /** Desplaza la nave y la frena contra las superficies */
  advance(dt, most, system, env) {
    this.speed = this.vel.length();
    const step = Math.min(this.speed * dt, most);
    if (this.speed > 1e-9) {
      const k = step / this.speed;
      this.rel.addScaledVector(this.vel, k);
      if (this.ref) this.sync(); else this.pos.addVec(this.vel, k);
    }
    if (system) for (const b of system.bodies) { // no atravesar superficies
      const d = this.pos.sub(b.upos, _d).length();
      if (d > b.radius * 1.05 + 30) continue;
      const min = env.floor ? env.floor(b) : b.radius * 1.0006 + 0.6;
      if (d < min) {
        const vn = this.vel.dot(_d) / (d || 1); // se pierde la velocidad contra el suelo
        if (vn < 0) { env.hit?.(-vn); this.vel.addScaledVector(_d, -vn * (env.assist === false ? 1.15 : 1) / (d || 1)); if (env.assist === false) this.vel.multiplyScalar(Math.exp(-dt * 6)); }
        this.pos.copy(b.upos).addVec(_d.multiplyScalar(min / (d || 1))); if (this.ref) this.pos.sub(this.ref.upos, this.rel); }
    }
  }

  /** El casco persigue a la mira: se inclina al girar y al desplazarse de costado */
  settle(dt) {
    _q.copy(this.body).invert().multiply(this.quat);
    const yaw = 2 * (_q.w < 0 ? -_q.y : _q.y);
    if (this.level) _q.copy(this.quat).slerp(this.level.q, this.level.w); else _q.copy(this.quat);
    if (!this.parked) this.body.slerp(_q, 1 - Math.exp(-dt * this.hull.turn));
    this.roll = (this.roll || 0) + (clamp(yaw * 1.6 - this.bank.x * 0.3, -0.8, 0.8) * (1 - (this.level?.w || 0)) * (this.parked ? 0 : 1) - (this.roll || 0)) * (1 - Math.exp(-dt * this.hull.turn));
    this.pull += (1 + 0.3 * this.power - this.pull) * (1 - Math.exp(-dt * 2));
    this.clock = (this.clock || 0) + dt;
  }
  cameraFrom(cam, camera, first = this.view === 'cockpit') {
    const L = this.length, q = camera.quaternion.copy(this.quat);
    cam.copy(this.pos);
    if (!first) {
      if (this.shot) q.copy(this.shot); // toma cinematográfica
      cam.addVec(_d.set(0, L * 0.5, L * 1.95 * this.pull).applyQuaternion(q));
    }
    const s = this.shake + (this.calm ? 0 : this.power * 0.0006), t = this.clock * 40;
    if (s) q.multiply(_q.setFromEuler(_e.set(s * (Math.sin(t * 1.1) + Math.sin(t * 2.3)), s * Math.sin(t * 1.7), s * Math.sin(t * 0.9), 'YXZ')));
  }
  /** Cámara del menú: la nave a la derecha del texto y, si hay un astro cerca, con él de fondo */
  cameraAround(cam, camera, time, aspect) {
    const L = this.length, drift = this.calm ? 0 : Math.sin(time * 0.05), up = _u, fwd = _t.set(0, 0, -1).applyQuaternion(this.quat);
    const near = this.ref && this.ref.kind !== 'star', r = near ? this.rel.length() / this.ref.radius : 0;
    up.set(0, 1, 0).applyQuaternion(this.quat);
    let tilt = 0.22, turn = 2.3 + drift * 0.9;
    if (near && r < 1.6) up.copy(this.rel).normalize();             // órbita baja: el planeta queda abajo
    else if (near && r < 40) { fwd.copy(this.rel).negate().normalize(); turn = 0.42 + drift * 0.08; tilt = 0.26; }
    if (Math.abs(fwd.dot(up)) > 0.9) up.set(1, 0, 0).applyQuaternion(this.quat);
    fwd.addScaledVector(up, -fwd.dot(up)).normalize().applyAxisAngle(up, turn);
    const back = fwd.multiplyScalar(-Math.cos(tilt)).addScaledVector(up, Math.sin(tilt)).multiplyScalar(L * 1.6);
    camera.quaternion.setFromRotationMatrix(_m.lookAt(back, _o, up));
    cam.copy(this.pos).addVec(back);
    if (aspect > 1) cam.addVec(_d.set(-L * 0.4, -L * 0.14, 0).applyQuaternion(camera.quaternion));
  }
  updateView(cam, camera, system, time, hidden, lift = 0) {
    this.pos.sub(cam, this.mesh.position);
    const far = this.mesh.position.length();
    this.mesh.visible = !hidden && far > this.length * 0.7 && far < this.length * 1500;
    this.mesh.quaternion.copy(this.body).multiply(_q.setFromEuler(_e.set(this.parked ? 0 : this.bank.y * 0.12, 0, this.roll || 0)));
    this.light = 1;
    const s = this.sunDir;
    if (system) {
      system.star.upos.sub(this.pos, s).normalize();
      const b = this.ref; // sombra del planeta
      if (b && b.kind !== 'star') {
        const v = b.upos.sub(this.pos, _d), along = v.dot(s);
        if (along > 0) this.light = smooth(b.radius * 0.99, b.radius * 1.015, Math.sqrt(Math.max(0, v.lengthSq() - along * along)));
      }
    } else { s.set(0.4, 0.8, 0.45).normalize(); this.light = 0.25; }
    this.sun.position.copy(s); this.sun.intensity = 2.8 * this.light; this.fill.intensity = 0.14 + lift;
    this.model.update(this.power, time, this.legs || 0);
  }
}
const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _u = new THREE.Vector3(), _t = new THREE.Vector3();
