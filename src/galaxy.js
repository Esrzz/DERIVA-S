// Vía Láctea volumétrica: el mismo modelo se ve como banda desde adentro y como espiral desde afuera.
// Barra + bulbo + disco exponencial + 4 brazos logarítmicos ajustados a Reid et al. 2019 + polvo.
import * as THREE from 'three';
import { WORLD_TO_GAL, lyToGal, galToLy, raDecToWorld, rng } from './util.js';
import { ARM } from './stars.js';
import { LY, UPos } from './upos.js';

function noiseTexture(size = 48) {
  const r = rng(7), data = new Uint8Array(size ** 3 * 4);
  for (let i = 0; i < data.length; i++) data[i] = r() * 255;
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const FULLSCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), MARGIN = 1.22; // la imagen guardada abarca un poco más que la pantalla
export class Galaxy {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    this.uniforms = {
      uCam: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() },
      uFwd: { value: new THREE.Vector3() }, uNoise: { value: noiseTexture() }, uSteps: { value: 72 },
    };
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.uniforms, vertexShader: FULLSCREEN,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        varying vec2 vUv;
        uniform vec3 uCam, uRight, uUp, uFwd; uniform sampler3D uNoise; uniform int uSteps;
        const float ZMAX = 1.3, RMAX = 17.0;
        float n3(vec3 p) { return texture(uNoise, p / 48.0).r; }
        float fbm(vec3 p) { return n3(p) * 0.5 + n3(p * 2.03 + 7.1) * 0.27 + n3(p * 4.1 + 3.7) * 0.15 + n3(p * 8.3) * 0.08; }

        // rgb = emisión, a = absorción por kpc
        vec4 medium(vec3 p) {
          float R = length(p.xy), z = abs(p.z);
          float beta = atan(p.y, -p.x);
          float spacing = ${(ARM.pitch * Math.PI / 2).toFixed(6)};
          float warp = (fbm(vec3(p.xy * 0.9, 1.0)) - 0.5) * 0.30;
          float ph = (log(max(R, 0.1) / ${ARM.rRef.toFixed(2)}) + (beta - ${ARM.betaRef.toFixed(5)}) * ${ARM.pitch.toFixed(6)}) / spacing + warp;
          float f = ph - floor(ph + 0.5);
          float arm = exp(-f * f / 0.018);
          float lane = exp(-(f + 0.13) * (f + 0.13) / 0.006);         // polvo en el borde interno
          // Brazo Local: un espolón corto que contiene al Sol
          float lf = (log(max(R, 0.1) / 8.26) + (beta - 0.157) * 0.2016) / 0.045;
          float local = exp(-lf * lf) * smoothstep(-0.35, 0.0, beta) * smoothstep(1.25, 0.8, beta);
          arm = max(arm, local * 0.75);
          float inDisk = smoothstep(2.4, 4.2, R), edge = smoothstep(RMAX, 11.0, R);
          float clump = fbm(p * vec3(2.6, 2.6, 5.0));
          float fine = fbm(p * vec3(9.0, 9.0, 14.0) + 11.0);
          float disk = exp(-R / 2.9) * edge;
          float old = disk * exp(-z / 0.28);
          float young = exp(-R / 4.6) * edge * exp(-z / 0.09) * arm * inDisk * (0.25 + 2.2 * smoothstep(0.38, 0.72, clump));
          vec2 bar = vec2(-0.8829 * p.x + 0.4695 * p.y, 0.4695 * p.x + 0.8829 * p.y);
          float rb = length(vec3(bar.x / 1.9, bar.y / 0.68, p.z / 0.48));
          float bulge = exp(-rb * rb * 0.9) + 1.6 * exp(-length(p) / 0.28);
          vec3 e = old * vec3(1.0, 0.80, 0.58) * 0.85 + young * vec3(0.52, 0.70, 1.0) * 0.75 + bulge * vec3(1.0, 0.74, 0.46) * 0.55;
          e += young * smoothstep(0.62, 0.78, fine) * vec3(1.0, 0.28, 0.42) * 0.8;   // regiones HII
          float dust = exp(-z / 0.075) * edge * inDisk * exp(-R / 7.0) * (0.22 + 2.4 * lane + 0.7 * arm) * smoothstep(0.36, 0.66, fine * 0.55 + clump * 0.45);
          return vec4(e, dust * 3.4);
        }

        void main() {
          vec2 q = vUv * 2.0 - 1.0;
          vec3 rd = normalize(uFwd + q.x * uRight + q.y * uUp);
          // Recorte contra el cilindro que contiene la galaxia
          vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-7);
          float za = (-ZMAX - uCam.z) * inv.z, zb = (ZMAX - uCam.z) * inv.z;
          float t0 = max(min(za, zb), 0.0), t1 = max(za, zb);
          float A = dot(rd.xy, rd.xy), B = dot(uCam.xy, rd.xy), C = dot(uCam.xy, uCam.xy) - RMAX * RMAX;
          float D = B * B - A * C;
          if (D < 0.0) { gl_FragColor = vec4(0.0); return; }
          t0 = max(t0, (-B - sqrt(D)) / max(A, 1e-7)); t1 = min(t1, (-B + sqrt(D)) / max(A, 1e-7));
          if (t1 <= t0) { gl_FragColor = vec4(0.0); return; }
          float N = float(uSteps);
          float power = t0 > 0.0 ? 1.0 : 2.0;   // desde adentro, más muestras cerca
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 sum = vec3(0.0); float T = 1.0, prev = 0.0;
          for (int i = 0; i < 72; i++) {
            if (i >= uSteps) break;
            float s = pow((float(i) + 0.5 + (jitter - 0.5) * 0.7) / N, power);
            float next = pow(float(i + 1) / N, power), dt = (next - prev) * (t1 - t0);
            prev = next;
            vec4 m = medium(uCam + rd * (t0 + s * (t1 - t0)));
            float tr = exp(-m.a * dt);
            sum += T * m.rgb * dt * (0.5 + 0.5 * tr);
            T *= tr;
            if (T < 0.01) break;
          }
          gl_FragColor = vec4(sum, 1.0 - T);
        }`,
    });
    const quad = new THREE.PlaneGeometry(2, 2);
    this.pass = new THREE.Scene();
    const m = new THREE.Mesh(quad, mat); m.frustumCulled = false; this.pass.add(m);
    this.passCam = new THREE.Camera();

    this.composite = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTex: { value: this.target.texture }, uGain: { value: 1 }, uTurn: { value: new THREE.Matrix3() } }, vertexShader: FULLSCREEN,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uTex; uniform float uGain; uniform mat3 uTurn;
        void main() {
          vec3 d = uTurn * vec3(vUv * 2.0 - 1.0, 1.0);   // dónde cae este píxel en la imagen guardada
          vec4 c = texture2D(uTex, d.xy / d.z * 0.5 + 0.5);
          vec3 x = pow(1.0 - exp(-c.rgb * uGain), vec3(0.72));
          gl_FragColor = vec4(x, c.a * 0.75);
        }`,
    }));
    this.composite.frustumCulled = false;
    this.composite.renderOrder = 1;
    this.key = '';
  }

  setQuality(q, w, h) {
    const s = Math.min(q.galaxyScale, (1920 * q.galaxyScale) / w);
    this.uniforms.uSteps.value = q.galaxySteps;
    this.target.setSize(Math.ceil(w * s * MARGIN), Math.ceil(h * s * MARGIN));
    this.key = '';
  }

  /** ¿La vista actual entra en la imagen guardada? Deja en uTurn cómo pasar de una a la otra */
  covers(q, tx, ty) {
    const S = this.saved; if (!S) return false; const r = _q.copy(S.q).invert().multiply(q), m = this.composite.material.uniforms.uTurn.value, col = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(r);
    const a = col(tx, 0, 0), b = col(0, ty, 0), f = col(0, 0, -1); m.set(a.x / S.tx, b.x / S.tx, f.x / S.tx, a.y / S.ty, b.y / S.ty, f.y / S.ty, -a.z, -b.z, -f.z);
    return [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([x, y]) => { _v.set(x, y, 1).applyMatrix3(m); return _v.z > 0.05 && Math.abs(_v.x) <= _v.z + 1e-6 && Math.abs(_v.y) <= _v.z + 1e-6; });
  }
  /** Solo se recalcula si te corriste entre las estrellas o la vista se salió de la imagen guardada: girar cuesta casi cero. */
  render(renderer, camera, camLy) {
    const u = this.uniforms, th = Math.tan(camera.fov * Math.PI / 360);
    lyToGal(camLy, u.uCam.value);
    const q = camera.quaternion, c = u.uCam.value, tx = th * camera.aspect, key = [c.x.toFixed(4), c.y.toFixed(4), c.z.toFixed(4)].join();
    if (key === this.key && this.covers(q, tx, th)) return;
    const wide = key === this.key || !this.key ? MARGIN : 1; this.key = key; // viajando se rehace en cada cuadro: sin margen, más nítida
    this.saved = { q: q.clone(), tx: tx * wide, ty: th * wide }; this.covers(q, tx, th);
    u.uFwd.value.set(0, 0, -1).applyQuaternion(q).applyMatrix3(WORLD_TO_GAL);
    u.uRight.value.set(this.saved.tx, 0, 0).applyQuaternion(q).applyMatrix3(WORLD_TO_GAL);
    u.uUp.value.set(0, this.saved.ty, 0).applyQuaternion(q).applyMatrix3(WORLD_TO_GAL);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.pass, this.passCam);
    renderer.setRenderTarget(null);
  }
}

/** Regiones con nombre, ubicadas sobre el mismo modelo de brazos que se dibuja */
export function makeRegions() {
  const spacing = ARM.pitch * Math.PI / 2;
  const arm = (k, deg) => { const beta = deg * Math.PI / 180; return [ARM.rRef * Math.exp(k * spacing - (beta - ARM.betaRef) * ARM.pitch), beta]; };
  return [
    ['Barra central', [2.2, 28 * Math.PI / 180]],
    ['Brazo de Escudo-Centauro', arm(-2, -45)],
    ['Brazo de Sagitario-Carina', arm(-1, -30)],
    ['Brazo de Orión (el nuestro)', [8.26 * Math.exp(-(0.55 - 0.157) * 0.2016), 0.55]],
    ['Brazo de Perseo', arm(0, 75)],
    ['Brazo Exterior', arm(1, 35)],
  ].map(([name, [r, beta]]) => {
    const p = galToLy({ x: -r * Math.cos(beta), y: r * Math.sin(beta), z: 0 });
    return { kind: 'region', id: name, name, radius: 3000 * LY, upos: UPos.fromLy(p.x, p.y, p.z), modeled: 'Posición aproximada según el modelo de brazos', center: r };
  });
}

// Grupo Local: posiciones, distancias y orientaciones medidas (NED / McConnachie 2012); textura generada.
// nombre, AR, Dec, distancia (kly), diámetro (kly), inclinación, ángulo de posición, tipo (0 espiral, 1 irregular, 2 elíptica)
const LOCAL_GROUP = [
  ['Andrómeda (M31)', 10.6847, 41.269, 2537, 152, 77, 38, 0],
  ['Triángulo (M33)', 23.4621, 30.66, 2730, 61, 54, 23, 0],
  ['Gran Nube de Magallanes', 80.8942, -69.756, 163, 32, 35, 170, 1],
  ['Pequeña Nube de Magallanes', 13.1867, -72.829, 206, 19, 55, 45, 1],
  ['M32', 10.6743, 40.866, 2490, 6.5, 0, 0, 2],
  ['M110', 10.0921, 41.685, 2690, 17, 50, 170, 2],
  ['NGC 6822', 296.2358, -14.803, 1630, 7, 30, 0, 1],
  ['IC 10', 5.0721, 59.304, 2200, 5, 30, 0, 1],
  ['Enana de Sagitario', 283.8313, -30.545, 70, 10, 60, 102, 2],
  ['Enana de Fornax', 39.9971, -34.449, 466, 6, 45, 41, 2],
  ['Leo I', 152.1171, 12.306, 820, 2, 30, 79, 2],
  ['WLM', 0.4925, -15.461, 3040, 8, 65, 4, 1],
];

export function makeLocalGroup() {
  const group = new THREE.Group(), list = [], quad = new THREE.PlaneGeometry(2, 2), rad = Math.PI / 180;
  LOCAL_GROUP.forEach(([name, ra, dec, kly, diam, incl, pa, type], i) => {
    const los = raDecToWorld(ra, dec), pole = raDecToWorld(0, 90);
    const north = pole.clone().addScaledVector(los, -pole.dot(los)).normalize();
    const east = north.clone().cross(los).normalize();
    const major = north.clone().multiplyScalar(Math.cos(pa * rad)).addScaledVector(east, Math.sin(pa * rad));
    const sky = north.clone().multiplyScalar(-Math.sin(pa * rad)).addScaledVector(east, Math.cos(pa * rad));
    const minor = sky.multiplyScalar(Math.cos(incl * rad)).addScaledVector(los, Math.sin(incl * rad));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uType: { value: type }, uSeed: { value: i * 3.7 + 1 }, uGain: { value: 1.8 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = 0.0; }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uType, uSeed, uGain;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p) { return n(p)*0.5 + n(p*2.1)*0.27 + n(p*4.3)*0.15 + n(p*8.7)*0.08; }
        void main() {
          float r = length(vP); if (r > 1.0) discard;
          float fade = smoothstep(1.0, 0.55, r);
          vec3 c;
          if (uType < 0.5) {
            float ph = atan(vP.y, vP.x) + log(r + 0.02) * 4.6 + (fbm(vP * 4.0) - 0.5) * 1.6;
            float arm = pow(0.5 + 0.5 * cos(ph * 2.0), 2.0);
            c = vec3(1.0, 0.82, 0.6) * (exp(-r * 13.0) * 1.1 + exp(-r * 3.6) * 0.32)
              + vec3(0.5, 0.68, 1.0) * arm * exp(-r * 2.6) * smoothstep(0.08, 0.3, r) * (0.15 + fbm(vP * 13.0)) * 0.55;
          } else if (uType < 1.5) {
            float f = fbm(vP * 3.5 + uSeed);
            c = vec3(0.62, 0.74, 1.0) * exp(-r * 3.0) * smoothstep(0.25, 0.75, f) * 0.8 + vec3(1.0, 0.85, 0.7) * exp(-pow(length(vP * vec2(1.0, 2.6)), 1.4) * 4.0) * 0.3;
          } else c = vec3(1.0, 0.84, 0.64) * exp(-r * 5.0) * 0.5;
          gl_FragColor = vec4(c * fade * uGain, 1.0);
        }`,
    });
    if (kly < 1000) mat.uniforms.uGain.value = 0.8;
    const mesh = new THREE.Mesh(quad, mat), R = diam * 500; // radio en años luz
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    const pos = UPos.fromLy(los.x * kly * 1000, los.y * kly * 1000, los.z * kly * 1000);
    const normal = major.clone().cross(minor), rel = new THREE.Vector3(), S = 1e6;
    list.push({
      kind: 'galaxy', name, radius: R * LY, upos: pos, kly, diam, type,
      update(cam) { // unidades reducidas para no salir del rango de float32
        this.upos.sub(cam, rel).multiplyScalar(1 / (LY * S));
        // Tamaño mínimo en pantalla, para ubicarlas a millones de años luz
        const k = Math.max(R / S, rel.length() * 0.006);
        mesh.matrixWorldNeedsUpdate = true;
        mesh.matrix.makeBasis(major, minor, normal).scale(new THREE.Vector3(k, k, k)).setPosition(rel);
      },
    });
  });
  return { group, list };
}
