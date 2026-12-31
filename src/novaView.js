// Dibujo de las supernovas: un punto con destellos en el cielo y, de cerca, la nube de gas en expansión.
import * as THREE from 'three';
import { VERT, FRAG_HEAD, NOISE, SPHERE_HI } from './bodies.js';

const MAX = 6, _v = new THREE.Vector3();
export class NovaView {
  /** sky: fondo del cielo · scene: el mundo en km */
  constructor(sky, scene) {
    const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['look', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage)); this.geo = g;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } },
      vertexShader: `attribute vec3 look; uniform float uPx; varying vec2 vL;
        void main() { vL = look.yz; gl_PointSize = look.x * uPx; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = 0.0; if (look.y < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying vec2 vL;
        void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard;
          float a = exp(-r * r * 90.0) * 1.4 + exp(-r * 9.0) * 0.5 + (exp(-abs(p.x) * 45.0) + exp(-abs(p.y) * 45.0)) * exp(-r * 5.0) * 0.55;
          gl_FragColor = vec4(mix(mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.72, 0.5), vL.y), vec3(1.0), exp(-r * r * 60.0)), a * vL.x * smoothstep(1.0, 0.6, r)); }`,
    })); this.points.frustumCulled = false; this.points.renderOrder = 3; sky.add(this.points);
    this.shell = new THREE.Mesh(SPHERE_HI, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { uAge: { value: 0 }, uSeed: { value: 0 }, uCamL: { value: new THREE.Vector3() } },
      vertexShader: VERT,
      // Nube con volumen: se suman muestras de gas a lo largo de la mirada. vP va de 0 (centro) a 1 (frente de choque)
      fragmentShader: FRAG_HEAD + NOISE + `uniform float uAge, uSeed; uniform vec3 uCamL;
        void main() {
          #include <logdepthbuf_fragment>
          vec3 d = normalize(vP - uCamL), p = uCamL; float b = dot(p, d), q = b * b - dot(p, p) + 1.0; if (q <= 0.0) discard;
          q = sqrt(q); float near = max(-b - q, 0.0), far = -b + q; if (far <= near) discard;
          const int N = 18; float ds = (far - near) / float(N), t = near + ds * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5), young = exp(-uAge * 0.022); vec3 sum = vec3(0.0);
          for (int i = 0; i < N; i++, t += ds) {
            vec3 x = p + d * t; float r = length(x); vec3 u = x / max(r, 1e-3);
            float lump = noised(u * 2.3 + uSeed).x, R = 0.66 + 0.32 * lump, shell = exp(-pow((r - R) * (r > R ? 13.0 : 5.5), 2.0)), inner = exp(-r * r * 9.0); if (shell + inner < 0.03) continue; // vacío
            float m = noised(u * 5.0 + uSeed * 1.7 + r * 1.5).x, k = noised(u * 13.0 + r * 6.0 + m * 2.5 + uSeed).x, w = 1.0 - abs(2.0 * k - 1.0); // borde irregular, grumos e hilos
            float fil = pow(w, 6.0) * smoothstep(0.25, 0.7, m);
            vec3 c = mix(vec3(1.0, 0.32, 0.16), vec3(0.28, 0.62, 1.0), smoothstep(0.35, 0.62, m)); c = mix(c, vec3(0.35, 0.95, 0.75), 0.45 * smoothstep(0.55, 0.8, lump) * (1.0 - young));
            sum += (c * shell * (0.06 + 2.0 * fil) + mix(vec3(1.0, 0.5, 0.28), vec3(1.0, 0.92, 0.8), young) * inner * (0.10 + 2.6 * young) * (0.5 + m)) * ds;
          }
          sum *= 1.25 + 1.5 * young; gl_FragColor = vec4(1.0 - exp(-sum), 1.0);
          #include <colorspace_fragment>
        }`,
    })); this.shell.frustumCulled = false; this.shell.visible = false; scene.add(this.shell);
  }
  /** novas: Novas · limit: magnitud límite del cielo · fade: 0 a 1, cuánto lo tapa el día */
  update(novas, cam, camLy, pixAngle, px, limit, fade) {
    const P = this.geo.attributes.position, L = this.geo.attributes.look; let best = null, size = 1.2; this.points.material.uniforms.uPx.value = px;
    for (let i = 0; i < MAX; i++) {
      const n = novas.list[i]; if (!n) { L.setXYZ(i, 0, 0, 0); continue; }
      n.upos.sub(cam, _v); n.dist = _v.length(); n.px = Math.min(1e5, n.radius / n.dist / pixAngle); const m = n.m = novas.seen(n, camLy), k = Math.min(1, Math.max(0, (limit - m) / 3)) * Math.max(0, 1 - n.px / 30) * fade;
      _v.divideScalar(n.dist); P.setXYZ(i, _v.x, _v.y, _v.z); L.setXYZ(i, Math.min(110, 14 + 7 * Math.max(0, 2 - m)), k, Math.min(1, n.age / 120)); if (n.px > size) { size = n.px; best = n; }
    }
    P.needsUpdate = L.needsUpdate = true; this.shell.visible = !!best && fade > 0; if (!best) return;
    best.upos.sub(cam, this.shell.position); this.shell.scale.setScalar(best.radius); const u = this.shell.material.uniforms; u.uAge.value = best.age; u.uSeed.value = best.seed; u.uCamL.value.copy(this.shell.position).negate().divideScalar(best.radius);
  }
}
