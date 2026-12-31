// La nave. Su posición se guarda relativa a un cuerpo de referencia, así acompaña
// a la Luna o a un planeta mientras orbitan, sin importar la velocidad del tiempo.
import * as THREE from 'three';
import { UPos } from './upos.js';
import { buildHull } from './hulls.js';
import { clamp, smooth } from './util.js';
import { rules, limitRadius } from './rules.js';
import { Helm, turnTo, rested, warpAt, envelope, accelOf, push } from './flight.js';
import { Craft } from './craft.js';

const M = 0.001; // la geometría está en metros; el mundo, en km

/** Sentado, la vista baja un poco para que se vean el tablero y las manos (radianes) */
export const SEAT_LOOK = 0.19;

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
    this.gaze = { yaw: 0, pitch: 0, on: false }; this.view = 'chase'; this.jolt = 0; this.helm = new Helm(); this.craft = new Craft(hull); this.warp = 1; // warp: horas de viaje que pasan por hora de juego
    this.kind = 'ship'; this.name = 'Tu nave'; this.id = 'ship'; this.upos = this.pos;
    this.mesh = new THREE.Group(); this.mesh.scale.setScalar(M);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.fill = new THREE.HemisphereLight(0x9db4d6, 0x3a2a1c, 0.12);
    this.sunDir = new THREE.Vector3(0, 1, 0); this.light = 1;
    this.refit();
  }
  setHull(id, deck) { if (this.hull && this.craft.hull === id) return; this.craft.swap(id, deck); this.refit(); }
  /** Rearma el modelo si cambiaron las salas del plano */
  refit() {
    const { hull, deck } = this.craft, key = hull + JSON.stringify(deck.rooms.map((r) => [r.type, r.i, r.j, r.rad || 0])) + this.craft.star + ['motor', 'tanque', 'casco'].map((u) => +!!this.craft.up[u]); if (key === this.built) return this.showParts();
    this.built = key; if (this.model) { this.mesh.remove(this.model); this.model.dispose(); }
    this.model = buildHull(hull, deck, this.craft); this.hull = this.model.spec; this.length = this.hull.length * M; this.radius = this.length / 2; this.mesh.add(this.model); this.showParts();
  }
  /** Orientación con la que se dibuja el casco, con el rolido */
  frame(out = new THREE.Quaternion()) { return out.copy(this.body).multiply(_q2.setFromEuler(_e.set(this.parked ? 0 : this.bank.y * 0.12, 0, this.roll || 0))); }
  /** Cámara en los ojos de quien camina por la cubierta */
  cameraWalk(cam, camera, eye, yaw, pitch) {
    const q = this.frame(_q), [cx, cz] = this.craft.deck.center; cam.copy(this.pos).addVec(_d.set(eye[0] - cx, eye[1] - 1.3, eye[2] - cz).multiplyScalar(M).applyQuaternion(q)); camera.quaternion.copy(q).multiply(_q2.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')));
  }
  /** Sacudón de un golpe, para la vista de adentro: [cabeceo, rolido] */

  /** Dirección bajo la nave, en el marco del mundo */
  surfaceDir() { return this.rel.clone().applyQuaternion(this.ref.quat.clone().invert()).normalize().toArray(); }
  /** Muestra solo las piezas montadas */
  showParts() { for (const [k, on] of Object.entries(this.craft.fit)) this.model.setPart?.(k, on); }

  setRef(body) {
    if (body === this.ref) return;
    if (rules.drive.real && body?.vel && this.ref?.vel) this.vel.addScaledVector(this.ref.vel, 1 / this.warp).addScaledVector(body.vel, -1 / this.warp); // misma velocidad, medida desde otro mundo
    this.ref = body;
    if (body) this.pos.sub(body.upos, this.rel);
  }
  /** Velocidad a la que se mueve de verdad: la del motor por lo que multiplica (km/s) */
  get fast() { return this.speed * this.warp; }
  sync() { if (this.ref) this.pos.copy(this.ref.upos).addVec(this.rel); }

  /** Elige el cuerpo más chico cuya zona de influencia contiene a la nave */
  chooseRef(system) {
    let best = system?.star || null;
    if (system) for (const b of system.bodies) {
      if (b === system.star || b.near) continue;
      const d = b.upos.sub(this.pos, _d).length();
      if (d < b.influence && (best === system.star || b.influence < best.influence)) best = b;
    }
    this.setRef(best);
  }

  place(body, offset, lookDir, up) {
    this.ref = body;
    this.rel.copy(offset);
    this.vel.set(0, 0, 0); this.helm.stop(); this.warp = 1;
    this.sync();
    if (lookDir) this.quat.setFromRotationMatrix(_m.lookAt(_o, lookDir, up || THREE.Object3D.DEFAULT_UP));
    this.body.copy(this.quat);
  }

  /** Ubica la nave en un punto libre del espacio, sin cuerpo de referencia */
  placeAt(upos, quat) {
    this.ref = null; this.pos.copy(upos); this.quat.copy(quat); this.body.copy(quat); this.vel.set(0, 0, 0); this.helm.stop(); this.warp = 1;
  }

  look(dx, dy, roll = 0) {
    this.quat.multiply(_q.setFromEuler(_e.set(-dy, -dx, -roll, 'YXZ'))).normalize();
  }

  /** El piloto pide un giro; el casco lo hace a su ritmo, más despacio cuanto más rápido va */
  steer(dx, dy, roll = 0) { this.helm.steer(dx, dy, roll); }

  /**
   * W empuja hacia donde apunta la nave, S frena, y sin tocar nada se sigue por inercia. No hay marcha atrás.
   * clearance: km libres hasta la superficie más cercana; fija la velocidad segura. auto: orden del piloto automático
   */
  move(dt, keys, clearance, system, auto, env = {}) {
    const before = _b.copy(this.vel), side = _s.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), 0), D = rules.drive, H = this.hull, C = this.craft, lead = auto?.lead || _zero;
    const boost = keys.ShiftLeft || keys.ShiftRight ? 2 : 1, brake = !!keys.KeyS, go = !!keys.KeyW && !brake;
    this.warp += (warpAt(D, clearance, auto?.far) - this.warp) * (1 - Math.exp(-dt * 1.5)); this.retro = false;
    if (!auto && env.near && !env.assist) return this.drift(dt, side.setZ(brake ? 1 : go ? -1 : 0), boost, system, env);
    let { cap, safe, accel } = envelope(D, H, clearance, this.warp, C.accel), want = 0;
    if (auto?.hold) { // despegue: sube derecho, sin girar
      this.vmax = safe = auto.speed; want = 1;
      this.vel.lerp(_t.copy(auto.dir).multiplyScalar(auto.speed), 1 - Math.exp(-dt * H.thrust));
    } else if (auto) {
      turnTo(this.quat, _q.setFromRotationMatrix(_m.lookAt(_o, auto.nose || auto.dir, _u.set(0, 1, 0).applyQuaternion(this.quat))), dt, H, this.speed);
      const facing = Math.max(0, _u.set(0, 0, -1).applyQuaternion(this.quat).dot(auto.nose || auto.dir));
      this.vmax = safe = Math.min(cap, auto.speed);
      const along = this.vel.dot(auto.dir) - lead.dot(auto.dir);
      want = along < safe * 0.999 ? 1 : along > safe * 1.0001 ? 0.8 : 0; this.retro = D.real && want === 0.8 && along > 1;
      push(this.vel, _t.copy(auto.dir).multiplyScalar(safe * facing ** 6).add(lead), (D.real ? accel : Math.max(accel, accelOf(D, H, safe))) * (want === 1 ? boost : 1) * dt);
    } else {
      if (D.real) safe = Math.min(safe, (C.dv * 0.97 + this.vel.length()) / 2); // la computadora guarda combustible para frenar
      this.vmax = safe * this.throttle;
      if (brake) { push(this.vel, _t.set(0, 0, 0), accel * 1.2 * dt); want = this.vel.lengthSq() > 1e-8 ? 0.6 : 0; this.retro = D.real && this.vel.length() > 0.3; }
      else if (go) { push(this.vel, _t.set(side.x * 0.4, side.y * 0.4, -1).multiplyScalar(this.vmax).applyQuaternion(this.quat), accel * boost * dt); want = clamp(0.45 + 0.4 * this.throttle + (boost > 1 ? 0.3 : 0), 0.2, 1); }
      else if (env.near && env.alt < Math.min(20, env.radius * 0.05)) { // cerca del suelo, la computadora sostiene la nave quieta
        push(this.vel, _t.copy(side).multiplyScalar(this.vmax * 0.5).applyQuaternion(this.quat), accel * boost * dt); want = side.lengthSq() ? 0.3 : 0;
      } else if (side.lengthSq()) { // propulsores laterales: débiles
        _t.copy(side).normalize().applyQuaternion(this.quat); const v = this.vel.dot(_t), top = this.vmax * 0.25;
        if (v < top) this.vel.addScaledVector(_t, Math.min(accel * 0.35 * dt, top - v)); want = 0.25;
      }
    }
    this.power += (want - this.power) * (1 - Math.exp(-dt * 5));
    this.bank.lerp(auto ? auto.bank || _t.set(0, 0, 0) : side, 1 - Math.exp(-dt * H.turn));
    // Cerca de algo, la computadora frena hasta la velocidad segura
    this.vel.sub(lead); this.vel.clampLength(0, Math.max(safe, this.vel.length() * Math.exp(-dt * 4))).add(lead);
    if (env.near) { // cerca del suelo, la bajada se frena sola
      const down = -this.vel.dot(env.up), most = Math.max(env.alt, 0) * 0.75 + 0.0022;
      if (down > most) this.vel.addScaledVector(env.up, down - most);
      if (!auto) this.power = Math.max(this.power, 0.16 * smooth(3, 0.2, env.alt)); // sostener el peso
    }
    if (D.real) { C.burn(before.distanceTo(this.vel)); if (!C.fuel) this.power = 0; }
    this.advance(dt, auto?.far ? Math.max(clearance * 0.3, 1) : auto ? Infinity : Math.max(clearance * 0.6, 0.02), system, env);
  }

  /** Vuelo sin asistencia: solo empuje, inercia y gravedad reales */
  drift(dt, dir, boost, system, env) {
    this.warp = 1;
    const real = rules.drive.real, on = dir.lengthSq() > 0 && (!real || this.craft.fuel > 0), a = (real ? this.craft.accel : 0.012 * this.hull.thrust) * this.throttle * boost;
    if (real && on) this.craft.burn(a * dt);
    if (on) this.vel.addScaledVector(dir.normalize().applyQuaternion(this.quat), a * dt);
    this.vel.addScaledVector(env.up, -env.g * dt);
    this.vmax = a; this.power += ((on ? clamp(0.4 + 0.3 * this.throttle * boost, 0, 1) : 0) - this.power) * (1 - Math.exp(-dt * 5));
    this.bank.multiplyScalar(Math.exp(-dt * 3));
    this.advance(dt, Infinity, system, env);
  }

  /** Desplaza la nave y la frena contra las superficies */
  advance(dt, most, system, env) {
    this.speed = this.vel.length();
    const step = Math.min(this.speed * this.warp * dt, most);
    if (this.speed > 1e-9) {
      const k = step / this.speed;
      this.rel.addScaledVector(this.vel, k);
      if (this.ref) this.sync(); else this.pos.addVec(this.vel, k);
    }
    if (system) for (const b of system.bodies) { // no atravesar superficies
      const d = this.pos.sub(b.upos, _d).length();
      const limit = limitRadius(b); // mundos donde no se puede bajar: la computadora no deja pasar de acá
      if (d > Math.max(limit, b.radius * 1.05 + 30)) continue;
      const min = Math.max(limit, env.floor ? env.floor(b) : b.radius * 1.0006 + 0.6);
      if (d < min) {
        const vn = this.vel.dot(_d) / (d || 1); // se pierde la velocidad contra el suelo
        if (vn < 0) { if (!limit) env.hit?.(-vn); this.vel.addScaledVector(_d, -vn * (env.assist === false ? 1.15 : 1) / (d || 1)); if (env.assist === false) this.vel.multiplyScalar(Math.exp(-dt * 6)); }
        this.pos.copy(b.upos).addVec(_d.multiplyScalar(min / (d || 1))); if (this.ref) this.pos.sub(this.ref.upos, this.rel); }
    }
  }

  /** Mover la cabeza sin girar la nave. La vista queda donde la dejaste hasta que girás la nave o pedís volver al frente */
  glance(dx, dy) { const g = this.gaze; g.back = false; const first = this.view === 'cockpit'; g.yaw = first ? clamp(g.yaw - dx, -2.3, 2.3) : g.yaw - dx; g.pitch = clamp(g.pitch - dy, first ? -0.75 : -1.35, first ? 1.1 : 1.35); }
  relax(dt) { const g = this.gaze; if (g.on && !g.back) return; g.yaw = Math.atan2(Math.sin(g.yaw), Math.cos(g.yaw)); const k = Math.exp(-dt * 5); g.yaw *= k; g.pitch *= k; if (Math.abs(g.yaw) + Math.abs(g.pitch) < 1e-4) { g.yaw = g.pitch = 0; g.back = false; } }
  /** Giro de la cabeza respecto de la nave, sentado en la cabina */
  head(out) { return out.setFromEuler(_e.set(this.gaze.pitch - SEAT_LOOK, this.gaze.yaw, 0, 'YXZ')); }

  /** El casco persigue a la mira: se inclina al girar y al desplazarse de costado */
  settle(dt) {
    _q.copy(this.body).invert().multiply(this.quat);
    const yaw = 2 * (_q.w < 0 ? -_q.y : _q.y);
    if (this.retro) { // la proa sigue adelante; el casco se da vuelta para frenar con el motor
      turnTo(this.body, _q.setFromRotationMatrix(_m.lookAt(this.vel, _o, _u.set(0, 1, 0).applyQuaternion(this.quat))), dt, this.hull, 0); this.roll *= Math.exp(-dt * 3);
    } else if (this.body.angleTo(this.quat) > 1.2 && !this.parked && !this.level) turnTo(this.body, this.quat, dt, this.hull, 0);
    else this.follow(dt, yaw);
    this.pull += (1 + 0.3 * this.power - this.pull) * (1 - Math.exp(-dt * 2));
    this.clock = (this.clock || 0) + dt; this.jolt = this.jolt > 1e-4 ? this.jolt * Math.exp(-dt * 2.2) : 0; rested(this.quat); rested(this.body);
  }
  follow(dt, yaw) {
    if (this.level) _q.copy(this.quat).slerp(this.level.q, this.level.w); else _q.copy(this.quat);
    if (!this.parked) this.body.slerp(_q, 1 - Math.exp(-dt * this.hull.turn));
    this.roll = (this.roll || 0) + (clamp(yaw * 1.6 - this.bank.x * 0.3, -0.8, 0.8) * (1 - (this.level?.w || 0)) * (this.parked ? 0 : 1) - (this.roll || 0)) * (1 - Math.exp(-dt * this.hull.turn));
  }
  /** Vista de gestión: gira alrededor de la nave */
  cameraManage(cam, camera, yaw, pitch, shift = 0, far = 1.75) {
    const L = this.length, q = camera.quaternion.copy(this.body).multiply(_q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')));
    cam.copy(this.pos).addVec(_d.set(-L * shift, 0, L * far).applyQuaternion(q));
  }
  cameraFrom(cam, camera, first = this.view === 'cockpit') {
    const L = this.length, q = camera.quaternion.copy(this.quat);
    cam.copy(this.pos);
    if (!first) {
      if (this.shot) q.copy(this.shot); // toma cinematográfica
      if (this.tilt > 0.001) { // maniobra de órbita: la cámara sube para que se vea el mundo debajo
        const down = _t.copy(this.rel).negate().normalize(), f = _u.set(0, 0, -1).applyQuaternion(q), k = smooth(0.6, -0.1, f.dot(down)); q.premultiply(_q.setFromAxisAngle(_s.crossVectors(f, down).normalize(), this.tilt * k));
      }
      if (this.gaze.yaw || this.gaze.pitch) q.multiply(_q.setFromEuler(_e.set(this.gaze.pitch, this.gaze.yaw, 0, 'YXZ')));
      cam.addVec(_d.set(0, L * 0.5, L * 1.95 * this.pull).applyQuaternion(q));
    }
    const s = this.shake + (this.calm ? 0 : this.jolt), t = this.clock * 40; // el motor no sacude la vista: hacía temblar los textos
    if (s) q.multiply(_q.setFromEuler(_e.set(s * (Math.sin(t * 1.1) + Math.sin(t * 2.3)), s * Math.sin(t * 1.7), s * Math.sin(t * 0.9), 'YXZ')));
    if (first) q.multiply(this.head(_q));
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
    this.frame(this.mesh.quaternion);
    this.light = 1;
    const s = this.sunDir;
    if (system) {
      (system.star.compact?.hole && system.star2 ? system.star2 : system.star).upos.sub(this.pos, s).normalize();
      const b = this.ref; // sombra del planeta
      if (b && b.kind !== 'star') {
        const v = b.upos.sub(this.pos, _d), along = v.dot(s);
        if (along > 0) this.light = smooth(b.radius * 0.99, b.radius * 1.015, Math.sqrt(Math.max(0, v.lengthSq() - along * along)));
      }
    } else { s.set(0.4, 0.8, 0.45).normalize(); this.light = 0.25; }
    this.sun.position.copy(s); this.sun.intensity = 2.8 * this.light; this.fill.intensity = 0.14 + lift;
    this.model.update(this.power, time, this.legs || 0, this.brake || 0);
  }
}
const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _u = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3(), _b = new THREE.Vector3(), _zero = new THREE.Vector3();
