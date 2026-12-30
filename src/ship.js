// La nave. Su posición se guarda relativa a un cuerpo de referencia, así acompaña
// a la Luna o a un planeta mientras orbitan, sin importar la velocidad del tiempo.
import * as THREE from 'three';
import { UPos } from './upos.js';
import { clamp } from './util.js';

const RADIUS = 0.02, CAM_BACK = 0.42, CAM_UP = 0.1; // km

export class Ship {
  constructor() {
    this.pos = new UPos();
    this.ref = null;
    this.rel = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.throttle = 1;
    this.kind = 'ship'; this.name = 'Tu nave'; this.radius = RADIUS; this.id = 'ship'; this.upos = this.pos;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 24), new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: 0 } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vN, vV;
        void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vV = p.xyz;
          vN = normalize(mat3(modelViewMatrix) * position); gl_Position = projectionMatrix * p;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vN, vV; uniform vec3 uSun; uniform float uGlow;
        void main() {
          #include <logdepthbuf_fragment>
          vec3 n = normalize(vN); float rim = 1.0 - max(dot(n, -normalize(vV)), 0.0);
          float l = max(dot(n, uSun), 0.0);
          vec3 c = vec3(0.80, 0.78, 0.74) * (l * 0.85 + 0.10) + vec3(1.0, 0.62, 0.22) * (smoothstep(0.62, 0.95, rim) * (0.55 + uGlow));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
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
  }

  /** Ubica la nave en un punto libre del espacio, sin cuerpo de referencia */
  placeAt(upos, quat) {
    this.ref = null; this.pos.copy(upos); this.quat.copy(quat); this.vel.set(0, 0, 0);
  }

  look(dx, dy, roll = 0) {
    this.quat.multiply(_q.setFromEuler(_e.set(-dy, -dx, -roll, 'YXZ'))).normalize();
  }

  /** clearance: km libres hasta la superficie más cercana. Fija la velocidad máxima. */
  move(dt, keys, clearance, system) {
    const dir = _d.set((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0), (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
    const boost = keys.ShiftLeft || keys.ShiftRight ? 4 : 1;
    this.vmax = Math.max(0.08, clearance * 0.5) * this.throttle * boost;
    if (dir.lengthSq()) dir.normalize().multiplyScalar(this.vmax).applyQuaternion(this.quat);
    // Al frenar, la inercia no puede superar lo que permite el entorno
    this.vel.clampLength(0, this.vmax).lerp(dir, 1 - Math.exp(-dt * (dir.lengthSq() ? 3.5 : 5)));
    this.speed = this.vel.length();
    const step = Math.min(this.speed * dt, Math.max(clearance * 0.6, 0.02));
    if (this.speed > 1e-6) {
      const k = step / this.speed;
      this.rel.addScaledVector(this.vel, k);
      if (this.ref) this.sync(); else this.pos.addVec(this.vel, k);
    }
    if (system) for (const b of system.bodies) { // no atravesar superficies
      const min = b.radius * 1.0006 + 0.6, d = this.pos.sub(b.upos, _d).length();
      if (d < min) { this.pos.copy(b.upos).addVec(_d.multiplyScalar(min / (d || 1))); if (this.ref) this.pos.sub(this.ref.upos, this.rel); }
    }
  }

  cameraFrom(cam, camera) {
    camera.quaternion.copy(this.quat);
    cam.copy(this.pos).addVec(_d.set(0, CAM_UP, CAM_BACK).applyQuaternion(this.quat));
  }
  updateView(cam, camera, system) {
    this.pos.sub(cam, this.mesh.position);
    this.mesh.visible = this.mesh.position.length() < 40;
    const s = this.mesh.material.uniforms.uSun.value;
    if (system) system.star.upos.sub(this.pos, s).normalize(); else s.set(0, 1, 0);
    s.applyQuaternion(_q.copy(camera.quaternion).invert());
    this.mesh.material.uniforms.uGlow.value = clamp(this.speed / (this.vmax || 1), 0, 1) * 0.6;
  }
}
const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
