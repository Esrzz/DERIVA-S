// Nebulosas y cúmulos. De lejos son manchas baratas; solo el objeto más grande en pantalla
// se dibuja en detalle (volumen para nebulosas, estrellas individuales para cúmulos).
import * as THREE from 'three';
import { raDecToWorld, rng, clamp, smooth } from './util.js';
import { LY, UPos } from './upos.js';
import { makePointField } from './stars.js';
import { FULLSCREEN } from './galaxy.js';
import { NEBULAE } from './nebulae.js';

const CLUSTER_NAMES = {
  'Melotte 22': 'Pléyades', 'Melotte 25': 'Híades', 'NGC 2632': 'El Pesebre (M44)', 'NGC 869': 'Doble Cúmulo: h Persei', 'NGC 884': 'Doble Cúmulo: χ Persei',
  'NGC 4755': 'El Joyero', 'NGC 6475': 'Cúmulo de Ptolomeo (M7)', 'NGC 6405': 'Cúmulo de la Mariposa (M6)', 'NGC 6705': 'Cúmulo del Pato Salvaje (M11)',
  'NGC 3532': 'Pozo de los Deseos', 'IC 2602': 'Pléyades del Sur', 'Melotte 111': 'Cabellera de Berenice', 'Collinder 285': 'Grupo de la Osa Mayor',
  'NGC 2264': 'Árbol de Navidad', 'NGC 5139': 'Omega Centauri', 'NGC 104': '47 Tucanae', 'NGC 6205': 'Cúmulo de Hércules (M13)', 'NGC 6715': 'M54',
  'NGC 6656': 'M22', 'NGC 6121': 'M4', 'NGC 5272': 'M3', 'NGC 5904': 'M5', 'NGC 7078': 'M15', 'NGC 7089': 'M2',
};
const REAL_STARS_LY = 700; // más cerca que esto, HYG ya trae las estrellas reales del cúmulo

const NOISE2D = /* glsl */ `
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p) { return n(p)*0.5 + n(p*2.1)*0.27 + n(p*4.3)*0.15 + n(p*8.7)*0.08; }`;

export class DeepSky {
  constructor(clusters, noise) {
    this.group = new THREE.Group();
    this.nebulae = NEBULAE.map(([name, alt, ra, dec, ly, diam, type, shape, text], i) => {
      const p = raDecToWorld(ra, dec).multiplyScalar(ly);
      return { kind: 'nebula', id: `neb${i}`, name, alt, type, shape, text, ly, radiusLy: diam / 2, radius: diam / 2 * LY, seed: i * 5.37 + 1, p, upos: UPos.fromLy(p.x, p.y, p.z) };
    });
    this.clusters = clusters.map(([catName, catAlt, x, y, z, r, type, age, mag, extra], i) => {
      const messier = /^M \d/.test(catAlt), name = CLUSTER_NAMES[catName] || (messier ? catAlt.replace(' ', '') : catName);
      return { kind: 'cluster', id: `clu${i}`, name, alt: [catName, messier ? '' : catAlt].filter((s) => s && s !== name).join(' · '),
        famous: !!CLUSTER_NAMES[catName], type, age, mag, extra, ly: Math.hypot(x, y, z), radiusLy: r, radius: r * LY, p: new THREE.Vector3(x, y, z), upos: UPos.fromLy(x, y, z) };
    });
    this.list = [...this.nebulae, ...this.clusters];
    this.makeSprites();
    this.makeBillboards();
    this.makeVolume(noise);
    this.members = null;
    this.memberOf = null;
    this.memberScale = 1;
  }

  makeSprites() {
    const n = this.clusters.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), data = new Float32Array(n * 2);
    this.clusters.forEach((c, i) => {
      c.p.toArray(pos, i * 3);
      col.set(c.type ? [1, 0.83, 0.62] : (c.age || 8) < 8 ? [0.66, 0.78, 1] : [0.92, 0.92, 0.95], i * 3);
      data[i * 2] = c.radiusLy;
      data[i * 2 + 1] = c.type ? c.mag ?? -6.5 : -3.2;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('data', new THREE.BufferAttribute(data, 2));
    this.sprites = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uCam: { value: new THREE.Vector3() }, uPx: { value: 1 }, uAng: { value: 0.001 }, uLimit: { value: 7 }, uBoost: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute vec2 data; uniform vec3 uCam; uniform float uPx, uAng, uLimit, uBoost; varying vec3 vC;
        void main() {
          vec3 rel = position - uCam; float d = max(length(rel), 1e-3), s = 4.0 * data.x / d / uAng;
          float m = data.y + 5.0 * log2(d / 32.6156) * 0.30103, b = pow(10.0, -0.4 * (m - uLimit));
          float size = clamp(s, 3.0, 260.0);
          // El brillo total se reparte en el área; en la escala de cúmulos se refuerza para ubicarlos
          float a = clamp(b * 5.0 / (size * size) , 0.0, 0.8);
          a = max(a, uBoost * 0.5 * smoothstep(60000.0, 3000.0, d));
          vC = color * a * smoothstep(520.0, 130.0, s);
          gl_PointSize = size * uPx;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (rel / d), 1.0); gl_Position.z = 0.0;
          if (a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * max(exp(-r * r * 6.0) - 0.0025, 0.0), 1.0); }',
    }));
    this.sprites.frustumCulled = false;
    this.sprites.renderOrder = 2;
    this.group.add(this.sprites);
  }

  makeBillboards() {
    const quad = new THREE.PlaneGeometry(2, 2);
    for (const nb of this.nebulae) {
      const dark = nb.type === 4;
      nb.mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { uType: { value: nb.type }, uSeed: { value: nb.seed }, uK: { value: 1 } },
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = 0.0; }',
        fragmentShader: `varying vec2 vP; uniform float uType, uSeed, uK; ${NOISE2D}
          void main() {
            float r = length(vP), f = fbm(vP * 3.0 + uSeed), edge = smoothstep(1.0, 0.35, r + (f - 0.5) * 0.8);
            if (r > 1.0 || edge <= 0.0) discard;
            float shell = exp(-pow((r - 0.55) / 0.16, 2.0)), a = 0.0; vec3 c;
            if (uType < 0.5) c = mix(vec3(0.95, 0.28, 0.36), vec3(0.45, 0.8, 0.8), exp(-r * 4.0)) * edge * smoothstep(0.2, 0.75, f);
            else if (uType < 1.5) c = vec3(0.35, 0.55, 1.0) * edge * f;
            else if (uType < 2.5) c = (vec3(0.25, 0.85, 0.8) * exp(-r * 3.0) + vec3(1.0, 0.4, 0.3) * shell) * 0.8 * smoothstep(1.0, 0.8, r);
            else if (uType < 3.5) c = mix(vec3(1.0, 0.4, 0.3), vec3(0.35, 0.75, 0.95), f) * (shell + 0.25) * smoothstep(0.4, 0.7, f) * smoothstep(1.0, 0.8, r);
            else { c = vec3(0.0); a = edge * 0.8; }
            gl_FragColor = vec4(c * uK * 0.62, a * uK);
          }`,
      }));
      nb.mesh.frustumCulled = false;
      nb.mesh.renderOrder = dark ? 5 : 2;
      this.group.add(nb.mesh);
    }
  }

  makeVolume(noise) {
    this.target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u = {
      uCam: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() },
      uNoise: { value: noise }, uType: { value: 0 }, uShape: { value: 0 }, uSeed: { value: 0 }, uSteps: { value: 64 },
    };
    const quad = new THREE.PlaneGeometry(2, 2), mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: FULLSCREEN,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        varying vec2 vUv; uniform vec3 uCam, uRight, uUp, uFwd; uniform sampler3D uNoise;
        uniform float uType, uShape, uSeed; uniform int uSteps;
        float n3(vec3 p) { return texture(uNoise, p / 48.0).r; }
        float fbm(vec3 p) { return n3(p) * 0.5 + n3(p * 2.03 + 7.1) * 0.27 + n3(p * 4.1 + 3.7) * 0.15 + n3(p * 8.3) * 0.08; }
        // rgb = emisión, a = absorción (unidad: radio de la nebulosa)
        vec4 medium(vec3 p) {
          float r = length(p); vec3 q = p + uSeed;
          if (uType < 1.5 || uType > 3.5) {
            vec3 w = vec3(n3(q * 2.1), n3(q * 2.1 + 9.0), n3(q * 2.1 + 17.0)) - 0.5;      // turbulencia
            float big = fbm(q * 2.4 + w * 1.6), fine = fbm(q * 7.0 + w * 3.0);
            float body = smoothstep(1.0, 0.25, r + (big - 0.5) * 1.5);
            float d = body * smoothstep(0.36, 0.72, big * 0.6 + fine * 0.4);
            if (uType > 3.5) return vec4(vec3(0.010, 0.007, 0.005) * d, d * 9.0);
            if (uType > 0.5) return vec4(vec3(0.24, 0.45, 1.0) * d * (0.5 + 1.8 * exp(-r * 2.5)), d * 0.6);
            float cavity = smoothstep(0.02, 0.34, r + (fine - 0.5) * 0.3);                  // hueco soplado por las estrellas
            float ion = exp(-r * 2.6);
            vec3 c = mix(vec3(0.95, 0.20, 0.27), vec3(0.32, 0.86, 0.82), smoothstep(0.35, 0.8, ion)) ;
            c = mix(c, vec3(0.75, 0.10, 0.10), smoothstep(0.45, 0.9, r));
            float dust = body * smoothstep(0.53, 0.66, fbm(q * 4.3 + 31.0 + w * 2.0));
            return vec4(c * d * cavity * (0.5 + 3.4 * ion), d * 0.7 + dust * 7.0);
          }
          if (uType < 2.5) {                                                              // planetaria: cáscara
            vec3 e = p * vec3(1.0, 1.0, 0.78);
            float k = length(e), lobes = 1.0;
            if (uShape > 0.5) { float ax = abs(p.y) / max(r, 1e-3); lobes = smoothstep(0.15, 0.85, ax); k = r / mix(0.35, 1.25, lobes); }
            float f = fbm(q * 6.0), wob = (fbm(q * 2.5) - 0.5) * 0.24;
            float inner = exp(-pow((k + wob - 0.40) / 0.13, 2.0)), outer = exp(-pow((k + wob - 0.60) / 0.12, 2.0));
            vec3 c = vec3(0.16, 0.72, 0.78) * (inner + 0.35 * exp(-k * k * 14.0)) + vec3(1.0, 0.30, 0.20) * outer * 0.9;
            return vec4(c * (0.35 + 1.5 * smoothstep(0.35, 0.7, f)) * smoothstep(1.0, 0.85, r), 0.35 * outer);
          }
          float a = 1.0 - abs(2.0 * fbm(q * 4.5) - 1.0), b = 1.0 - abs(2.0 * n3(q * 7.0 + 5.0) - 1.0); // supernova: filamentos
          float fil = pow(a, 14.0) * (0.35 + b), wob = (fbm(q * 2.0) - 0.5) * 0.25;
          float shell = uShape > 0.5 ? smoothstep(0.95, 0.55, r + wob) : exp(-pow((r + wob - 0.78) / 0.09, 2.0));
          vec3 c = mix(vec3(1.0, 0.32, 0.20), vec3(0.25, 0.80, 0.90), smoothstep(0.4, 0.6, n3(q * 3.0 + 40.0)));
          vec3 glow = uShape > 0.5 ? vec3(0.30, 0.42, 0.85) * exp(-r * r * 5.0) * 0.45 : vec3(0.10, 0.06, 0.14) * shell * 0.5;
          return vec4(c * fil * shell * 4.2 + glow, fil * shell * 0.5);
        }
        void main() {
          vec2 s = vUv * 2.0 - 1.0; vec3 rd = normalize(uFwd + s.x * uRight + s.y * uUp);
          float b = dot(uCam, rd), D = b * b - dot(uCam, uCam) + 1.0;
          if (D <= 0.0 || -b + sqrt(D) <= 0.0) { gl_FragColor = vec4(0.0); return; }
          float t0 = max(-b - sqrt(D), 0.0), t1 = -b + sqrt(D), dt = (t1 - t0) / float(uSteps);
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 sum = vec3(0.0); float T = 1.0;
          for (int i = 0; i < 64; i++) {
            if (i >= uSteps || T < 0.015) break;
            vec4 m = medium(uCam + rd * (t0 + (float(i) + j) * dt));
            float tr = exp(-m.a * dt);
            sum += T * m.rgb * dt * (0.5 + 0.5 * tr); T *= tr;
          }
          gl_FragColor = vec4(sum, 1.0 - T);
        }`,
    }));
    mesh.frustumCulled = false;
    this.pass = new THREE.Scene(); this.pass.add(mesh);
    this.passCam = new THREE.Camera();
    this.composite = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTex: { value: this.target.texture }, uK: { value: 0 } }, vertexShader: FULLSCREEN,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D uTex; uniform float uK; void main() { vec4 c = texture2D(uTex, vUv); gl_FragColor = vec4(pow(1.0 - exp(-c.rgb * 1.7), vec3(0.8)) * uK, c.a * uK * 0.85); }',
    }));
    this.composite.frustumCulled = false;
    this.composite.renderOrder = 4;
    this.group.add(this.composite);
    this.key = '';
  }

  setQuality(q, w, h) {
    const s = Math.min(q.nebulaScale, (1500 * q.nebulaScale) / w);
    this.target.setSize(Math.max(2, Math.ceil(w * s)), Math.max(2, Math.ceil(h * s)));
    this.u.uSteps.value = q.nebulaSteps;
    this.key = '';
    if (this.memberScale !== q.members) { this.memberScale = q.members; this.clearMembers(); }
  }

  clearMembers() {
    if (this.members) { this.group.remove(this.members); this.members.geometry.dispose(); this.members.material.dispose(); }
    this.members = this.memberOf = null;
  }

  /** Estrellas simuladas del cúmulo: perfil de Plummer y colores según la edad */
  buildMembers(c) {
    this.clearMembers();
    const seed = Math.abs(Math.round(c.p.x * 13 + c.p.y * 7 + c.p.z * 3)) + 1, rand = rng(seed);
    const count = Math.round((c.type ? clamp(26000 * 10 ** (-0.4 * ((c.mag ?? -6.5) + 8)), 6000, 40000) : clamp(60 + c.radiusLy * 16, 90, 700)) * (c.type ? this.memberScale : 1));
    const pos = new Float32Array(count * 3), mag = new Float32Array(count), temp = new Float32Array(count);
    const age = c.age || 8, turnoff = clamp(-5 + (age - 6.6) * 2.6, -5, 4);
    for (let i = 0; i < count; i++) {
      let r;
      do r = (c.type ? 1 : 0.45) * c.radiusLy / Math.sqrt(Math.max(rand(), 1e-6) ** (-2 / 3) - 1 + 1e-9); while (r > c.radiusLy * (c.type ? 9 : 1.6));
      const u = rand() * 2 - 1, a = rand() * 6.28318, s = Math.sqrt(1 - u * u);
      pos.set([r * s * Math.cos(a), r * u, r * s * Math.sin(a)], i * 3);
      if (c.type) { // población vieja: gigantes rojas, rama horizontal azul y enanas
        const k = rand();
        if (k < 0.05) { mag[i] = 0.4 + rand() * 0.5; temp[i] = 7000 + rand() * 4500; }
        else { mag[i] = 5 - 7.6 * rand() ** 3; temp[i] = mag[i] < 2.5 ? 4900 + mag[i] * 260 : 5700 + rand() * 500; }
      } else if (age > 8 && rand() < 0.05) { mag[i] = -0.8 + rand() * 1.8; temp[i] = 4300 + rand() * 700; }
      else {
        const m = mag[i] = turnoff + (9 - turnoff) * rand() ** 0.75;
        temp[i] = m < 0 ? 10500 - m * 4000 : m < 4 ? 10500 - m * 1080 : 6200 - (m - 4) * 520;
      }
    }
    this.members = makePointField(pos, mag, temp);
    this.memberOf = c;
    this.group.add(this.members);
  }

  /** @returns nada; deja listos sprites, volumen y miembros para esta cámara */
  update(cam, camLy, camera, pixAngle, px, limit, boost) {
    const su = this.sprites.material.uniforms, rel = _r;
    su.uCam.value.copy(camLy); su.uPx.value = px; su.uAng.value = pixAngle; su.uLimit.value = limit; su.uBoost.value = boost;

    let top = null, topR = 0;
    for (const nb of this.nebulae) {
      nb.upos.sub(cam, rel).divideScalar(LY);
      nb.dist = rel.length();
      nb.px = nb.radiusLy / Math.max(nb.dist, 1e-9) / pixAngle;
      if (nb.px > topR) { topR = nb.px; top = nb; }
      nb.mesh.visible = nb.px > 1.2;
      nb.mesh.position.copy(rel);
      nb.mesh.quaternion.copy(camera.quaternion);
      nb.mesh.scale.setScalar(nb.radiusLy);
      nb.mesh.material.uniforms.uK.value = smooth(1.2, 6, nb.px);
    }
    const k = smooth(28, 80, topR); // cambio gradual de mancha a volumen
    this.volume = k > 0 ? top : null;
    this.composite.visible = !!this.volume;
    this.composite.material.uniforms.uK.value = k;
    if (this.volume) { top.mesh.material.uniforms.uK.value *= 1 - k; top.mesh.visible = k < 1 && top.mesh.visible; }

    let near = null, nearR = 0;
    for (const c of this.clusters) {
      const d = Math.hypot(c.p.x - camLy.x, c.p.y - camLy.y, c.p.z - camLy.z);
      c.dist = d; c.px = c.radiusLy / Math.max(d, 1e-9) / pixAngle;
      if (c.px > nearR && c.ly > REAL_STARS_LY) { nearR = c.px; near = c; }
    }
    if (near && nearR > 14) { if (this.memberOf !== near) this.buildMembers(near); }
    else if (this.members && nearR < 10) this.clearMembers();
    if (this.members) {
      const c = this.memberOf, u = this.members.material.uniforms;
      c.upos.sub(cam, rel).divideScalar(-LY);
      u.uHi.value.set(Math.fround(rel.x), Math.fround(rel.y), Math.fround(rel.z));
      u.uLo.value.set(rel.x - u.uHi.value.x, rel.y - u.uHi.value.y, rel.z - u.uHi.value.z);
      u.uPx.value = px; const shown = 5 * Math.log10(Math.max(c.dist, 15) / 32.6);
      // Los globulares tienen decenas de miles de estrellas: se baja la exposición cuando se amontonan
      const boosted = c.type ? 2.6 + shown + Math.min(0, 2.5 * Math.log10(c.px / 260)) : Math.max(limit, 5.6 + shown);
      const near = smooth(50, 170, c.px); // de lejos, con el brillo real; al llegar, realzado
      u.uLimit.value = limit + (boosted - limit) * near;
    }
  }

  render(renderer, camera, cam) {
    const nb = this.volume;
    if (!nb) return;
    const u = this.u, q = camera.quaternion, th = Math.tan(camera.fov * Math.PI / 360);
    nb.upos.sub(cam, u.uCam.value).divideScalar(-nb.radius);
    const c = u.uCam.value, key = [nb.id, c.x.toFixed(5), c.y.toFixed(5), c.z.toFixed(5), q.x.toFixed(5), q.y.toFixed(5), q.z.toFixed(5), q.w.toFixed(5), camera.aspect].join();
    if (key === this.key) return;
    this.key = key;
    u.uType.value = nb.type; u.uShape.value = nb.shape; u.uSeed.value = nb.seed;
    u.uFwd.value.set(0, 0, -1).applyQuaternion(q);
    u.uRight.value.set(th * camera.aspect, 0, 0).applyQuaternion(q);
    u.uUp.value.set(0, th, 0).applyQuaternion(q);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.pass, this.passCam);
    renderer.setRenderTarget(null);
  }
}
const _r = new THREE.Vector3();
