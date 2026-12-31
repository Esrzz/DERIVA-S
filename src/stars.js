// Fondo de estrellas: catálogo real en 3D, con magnitud aparente recalculada desde la cámara.
import * as THREE from 'three';
import { tempColor, rng, galToLy, SUN_R } from './util.js';
import { AU } from './upos.js';

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-r * r * 5.0) - 0.0067;
    if (a <= 0.0) discard;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), exp(-r * r * 22.0) * 0.6) * vAlpha * a, 1.0);
  }`;

const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

// Tamaño y brillo a partir de la magnitud aparente m y la magnitud límite.
export const MAG_GLSL = /* glsl */ `
  void magnitude(float m, float limit, float px, out float size, out float alpha) {
    float b = pow(10.0, -0.4 * (m - limit));
    size = clamp(2.4 + 1.25 * log2(1.0 + b), 2.4, 15.0) * px;
    alpha = clamp(b * 0.55, 0.0, 1.0);
  }`;

export const makeStarField = (cat) => makePointField(cat.pos, cat.mag, cat.temp);

/** Estrellas en años luz; uHi + uLo es la cámara en el mismo marco */
export function makePointField(pos, mag, temp) {
  const n = mag.length, color = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.set(tempColor(temp[i]), i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('absmag', new THREE.BufferAttribute(new Float32Array(mag), 1));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const mat = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uHi: { value: new THREE.Vector3() }, uLo: { value: new THREE.Vector3() }, uLimit: { value: 7 }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float absmag; attribute vec3 color;
      uniform vec3 uHi, uLo; uniform float uLimit, uPx;
      varying vec3 vColor; varying float vAlpha;
      ${MAG_GLSL}
      void main() {
        // Resta en dos partes: evita el temblor de float32 al lado de una estrella.
        vec3 rel = (position - uHi) - uLo;
        float d = max(length(rel), 1e-9), size;
        magnitude(absmag + 5.0 * log2(d / 32.6156) * 0.30103, uLimit, uPx, size, vAlpha);
        vColor = color;
        gl_PointSize = size;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (rel / d), 1.0);
        gl_Position.z = 0.0;
        if (vAlpha < 0.012) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: POINT_FRAG,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return pts;
}

export const ARM = { pitch: Math.tan(12.5 * Math.PI / 180), rRef: 9.1, betaRef: 20 * Math.PI / 180 };

/** Estrellas gigantes y cúmulos simulados: dan grano a la galaxia fuera del catálogo real. */
export function makeGalaxyGrains(count = 150000) {
  const rand = rng(20260), gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(6.28318 * rand());
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), lum = new Float32Array(count);
  const v = new THREE.Vector3(), spacing = ARM.pitch * Math.PI / 2;
  for (let i = 0; i < count;) {
    const kind = rand();
    let T;
    if (kind < 0.16) { // bulbo y barra (28° respecto de la línea Sol–centro)
      const a = gauss() * 1.7, b = gauss() * 0.6, c = 28 * Math.PI / 180;
      v.set(-Math.cos(c) * a + Math.sin(c) * b, Math.sin(c) * a + Math.cos(c) * b, gauss() * 0.42);
      T = 3600 + rand() * 1600;
    } else {
      let r = -2.9 * Math.log((1 - rand()) * (1 - rand()));
      if (r < 1.5 || r > 16.5) continue;
      let beta = rand() * 6.28318;
      if (kind < 0.75) { // brazos: espirales logarítmicas
        const k = Math.floor(rand() * 4) + gauss() * 0.085;
        beta = ARM.betaRef + (k * spacing - Math.log(r / ARM.rRef)) / ARM.pitch;
        r += gauss() * 0.15;
        T = rand() < 0.65 ? 9000 + rand() * 16000 : 3500 + rand() * 2500;
      } else T = 3800 + rand() * 3000;
      v.set(-r * Math.cos(beta), r * Math.sin(beta), gauss() * (kind < 0.75 ? 0.07 : 0.22));
      if (Math.hypot(v.x + SUN_R, v.y, v.z) < 0.7) continue; // cerca del Sol manda el catálogo real
    }
    galToLy(v, v);
    v.toArray(pos, i * 3);
    col.set(tempColor(T), i * 3);
    lum[i] = 0.12 + 0.88 * rand() ** 5;
    i++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('lum', new THREE.BufferAttribute(lum, 1));
  const mat = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uCam: { value: new THREE.Vector3() }, uFade: { value: 0 }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute float lum;
      uniform vec3 uCam; uniform float uFade, uPx;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vec3 rel = position - uCam; float d = length(rel);
        float near = clamp(6000.0 / d, 0.0, 1.0);
        vColor = color;
        vAlpha = uFade * lum * mix(0.30, 1.0, near) * smoothstep(9.0e5, 1.5e5, d);
        gl_PointSize = (1.7 + 2.6 * near * lum) * uPx;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (rel / d), 1.0);
        gl_Position.z = 0.0;
      }`,
    fragmentShader: POINT_FRAG,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  return pts;
}

/** Asteroides y cometas reales (JPL SBDB). La GPU resuelve Kepler para cada uno. */
export function makeSmallBodies(data) {
  const buf = new THREE.InterleavedBuffer(data, 8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0)); // a, e, i
  g.setAttribute('angles', new THREE.InterleavedBufferAttribute(buf, 4, 3)); // nodo, peri, M0, n
  g.setAttribute('kind', new THREE.InterleavedBufferAttribute(buf, 1, 7));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uSun: { value: new THREE.Vector3() }, uPx: { value: 1 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 angles; attribute float kind;
      uniform float uT, uPx, uAlpha; varying float vA; uniform vec3 uSun; // Sol relativo a la cámara, UA
      varying vec3 vC;
      void main() {
        float a = position.x, e = position.y, i = position.z;
        float M = mod(angles.z + angles.w * uT, 6.2831853);
        float E = M + e * sin(M) / max(1.0 - sin(M + e) + sin(M), 0.3);
        for (int k = 0; k < 6; k++) E -= clamp((E - e * sin(E) - M) / (1.0 - e * cos(E)), -1.0, 1.0);
        float px = a * (cos(E) - e), py = a * sqrt(1.0 - e * e) * sin(E);
        float cO = cos(angles.x), sO = sin(angles.x), cw = cos(angles.y), sw = sin(angles.y), ci = cos(i), si = sin(i);
        vec3 ecl = px * vec3(cO*cw - sO*sw*ci, sO*cw + cO*sw*ci, sw*si) + py * vec3(-cO*sw - sO*cw*ci, -sO*sw + cO*cw*ci, cw*si);
        vec3 rel = vec3(ecl.x, ecl.z, -ecl.y) + uSun;
        vC = kind > 0.5 ? vec3(0.35, 0.75, 0.95) : (a > 6.0 ? vec3(0.55, 0.6, 0.85) : vec3(0.8, 0.68, 0.5));
        // De lejos el cinturón principal se amontona en pocos píxeles: se atenúa solo ese grupo
        vA = uAlpha * (a < 6.0 ? clamp(9.0 / length(uSun), 0.05, 1.0) : 1.0);
        gl_PointSize = (kind > 0.5 ? 2.2 : 1.7) * uPx;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel * ${AU.toFixed(1)}, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying float vA; varying vec3 vC;
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(vC, 0.55 * vA);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}
