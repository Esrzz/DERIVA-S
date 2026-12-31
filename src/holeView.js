// Agujeros negros: cada píxel sigue el camino de un rayo de luz que la gravedad dobla. Se ven la sombra, el disco de gas y el cielo deformado detrás.
import * as THREE from 'three';
import { VERT, FRAG_HEAD, NOISE } from './bodies.js';

const REACH = 26; // hasta dónde se dobla la luz, en radios del agujero
const _size = new THREE.Vector2();

/** Disco fino visto de lejos: el gas que rodea a un agujero negro o a una estrella que gira muy rápido */
export function makeDisc(color, inner, outer) {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner / outer, 1, 128, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uIn: { value: inner / outer } }, vertexShader: VERT,
    fragmentShader: FRAG_HEAD + NOISE + `uniform vec3 uColor; uniform float uTime, uIn;
      void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP.xy), t = (r - uIn) / (1.0 - uIn), a = atan(vP.y, vP.x) + 3.5 / (r + 0.15) - uTime * 0.12 / (r + 0.1);
        float f = fbm(vec3(cos(a) * 2.0, sin(a) * 2.0, r * 9.0)), k = smoothstep(0.0, 0.06, t) * pow(max(1.0 - t, 0.0), 1.6);
        gl_FragColor = vec4(mix(vec3(1.0), uColor, smoothstep(0.0, 0.5, t)), k * (0.25 + 0.95 * f) * 0.75);
        #include <colorspace_fragment>
      }`,
  }));
  m.scale.setScalar(outer); m.size = outer; m.frustumCulled = false; m.renderOrder = 3; return m;
}

export class Hole {
  /** radius: horizonte (km) · normal: eje del disco · disk: 0 sin gas, 1 muy brillante */
  constructor(radius, normal, disk) {
    this.R = radius; this.normal = normal.clone().normalize(); this.shot = null; this.w = this.h = 0;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthWrite: false, transparent: true,
      uniforms: { uSky: { value: null }, uCam: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uProj: { value: new THREE.Vector2() }, uDisk: { value: disk }, uTime: { value: 0 } }, vertexShader: VERT,
      fragmentShader: FRAG_HEAD + NOISE + `
        uniform sampler2D uSky; uniform vec3 uCam, uN; uniform vec2 uProj; uniform float uDisk, uTime;
        #define REACH ${REACH.toFixed(1)}
        vec3 sky(vec3 d) { if (d.z > -0.02) return vec3(0.0); vec2 u = d.xy / -d.z * uProj; vec2 m = abs(u); u = u * 0.5 + 0.5; u = 1.0 - abs(1.0 - mod(u, 2.0)); return texture2D(uSky, u).rgb * smoothstep(3.0, 1.2, max(m.x, m.y)); }
        vec4 gas(vec3 p, vec3 v) {
          float r = length(p); if (r < 2.7 || r > 13.0) return vec4(0.0);
          vec3 X = normalize(abs(uN.y) < 0.9 ? cross(uN, vec3(0.0, 1.0, 0.0)) : cross(uN, vec3(1.0, 0.0, 0.0))), Y = cross(uN, X); float a = atan(dot(p, Y), dot(p, X)) - uTime * 2.4 / pow(r, 1.5) * 1.6;
          float t = (r - 2.7) / 10.3, f = noised(vec3(cos(a) * 3.0, sin(a) * 3.0, r * 1.7)).x * 0.6 + noised(vec3(cos(a) * 8.0, sin(a) * 8.0, r * 4.5)).x * 0.4;
          float dop = dot(normalize(cross(uN, p)), -v) * 0.62 / sqrt(r / 2.7), g = pow(1.0 + dop, 3.0) * sqrt(max(0.0, 1.0 - 1.0 / r)); // lo que viene hacia vos brilla más
          vec3 c = mix(vec3(1.0, 0.93, 0.82), vec3(1.0, 0.42, 0.12), smoothstep(0.0, 0.65, t)); c = mix(c, vec3(0.75, 0.86, 1.0), clamp(dop, 0.0, 0.6));
          float k = smoothstep(0.0, 0.07, t) * pow(1.0 - t, 1.4); return vec4(c * g * (0.45 + 1.0 * f) * 1.5 * uDisk, k * clamp(0.35 + f, 0.0, 1.0) * min(1.0, uDisk * 1.5));
        }
        void main() {
          #include <logdepthbuf_fragment>
          vec3 d = normalize(vV), p = uCam; float b = dot(p, d), c = dot(p, p) - REACH * REACH, q = b * b - c; if (q <= 0.0) discard;
          if (c > 0.0) { float t = -b - sqrt(q); if (t < 0.0) discard; p += d * t; }
          vec3 v = d, sum = vec3(0.0), h = cross(p, v); float h2 = dot(h, h), left = 1.0, fall = 0.0, was = dot(p, uN), miss = sqrt(max(0.0, dot(uCam, uCam) - b * b));
          for (int i = 0; i < 120; i++) {
            float r = length(p); if (r < 1.02) { fall = 1.0; break; }
            if (r > REACH && dot(p, v) > 0.0) break;
            float s = clamp(0.13 * (r - 0.75), 0.03, 2.2); vec3 o = p;
            v += -1.5 * h2 * p / (r * r * r * r * r) * s * 0.5; p += v * s; r = length(p); v += -1.5 * h2 * p / (r * r * r * r * r) * s * 0.5;
            float now = dot(p, uN);
            if (uDisk > 0.0 && was * now < 0.0) { vec4 g = gas(mix(o, p, was / (was - now)), normalize(v)); sum += g.rgb * g.a * left; left *= 1.0 - g.a; if (left < 0.02) break; }
            was = now;
          }
          float edge = smoothstep(REACH, REACH * 0.45, miss); vec3 to = normalize(mix(d, normalize(v), edge));
          gl_FragColor = vec4(sum + (fall > 0.5 ? vec3(0.0) : sky(to) * left), 1.0);
        }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false;
  }
  /** view: centro respecto de la cámara (km) */
  update(view, dist, camera, pixAngle, time) {
    const far = REACH * this.R / dist / pixAngle; this.px = far; this.mesh.visible = far > 3; if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms, R = REACH * this.R, inv = _q.copy(camera.quaternion).invert(); this.mesh.position.copy(view); this.mesh.quaternion.copy(camera.quaternion);
    this.mesh.scale.setScalar(dist > R * 1.3 ? R * dist / Math.sqrt(dist * dist - R * R) * 1.6 : dist * 30);
    u.uCam.value.copy(view).applyQuaternion(inv).divideScalar(-this.R); u.uN.value.copy(this.normal).applyQuaternion(inv); u.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]); u.uTime.value = time % 1000;
  }
  /** Copia el cielo ya dibujado, que es lo que el agujero deforma */
  grab(r) {
    const { x: w, y: h } = r.getDrawingBufferSize(_size), gl = r.getContext(); if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.shot?.dispose(); this.shot = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); r.initRenderTarget(this.shot); this.mesh.material.uniforms.uSky.value = this.shot.texture; }
    r.setRenderTarget(null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.properties.get(this.shot).__webglFramebuffer); gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  dispose() { this.shot?.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const _q = new THREE.Quaternion();
