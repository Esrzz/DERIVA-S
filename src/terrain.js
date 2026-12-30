// Terreno cercano: seis caras de un cubo que se subdividen al acercarse, de miles de km a un metro.
import * as THREE from 'three';
import { Relief, FACES, faceDir, chunkIndex, SOILS } from './relief.js';
import { NOISE, AIR, SURFACE, surfaceUniforms, setGeo } from './bodies.js';
import { REAL, geoOf, reliefSpec } from './worlds.js';
import { isSolid } from './solid.js';
import { SITES, MOON_SITES } from './sites.js';
import { clamp, smooth, rng } from './util.js';

const DETAIL = [[0.0061, 0.4], [0.053, 1.7], [0.61, 0.9], [7.3, 2.6]].map(([L, a]) => ({ L, c: Math.cos(a), s: Math.sin(a) }));
const KEEP = 520;

export const hasRealRelief = (b) => !!REAL[b.id];

const VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute float alt;
  uniform vec3 uCenter; uniform float uR;
  varying vec3 vP, vL, vN; varying vec2 vUv; varying float vAlt, vStone;
  uniform float uCut;
  void main() {
    vec3 p = position; vN = normal; vUv = uv; vAlt = alt; vStone = 0.0;
    #ifdef USE_INSTANCING
      // Cada piedra es distinta: a la misma malla se le rebanan caras según dónde está
      vec3 k = fract(instanceMatrix[3].xyz * vec3(7919.0, 6131.0, 8537.0)), q = p * (0.8 + 0.4 * k.yzx);
      for (int i = 0; i < 6; i++) { k = fract(k.yzx * 7.13 + 0.317 * float(i)); vec3 c = normalize(k - 0.5 + 1e-3); q -= c * max(dot(q, c) - (0.4 + 0.45 * k.x), 0.0) * uCut; }
      vStone = 1.0; p = (instanceMatrix * vec4(q, 1.0)).xyz; vN = normalize(mat3(instanceMatrix) * normal); vAlt = 1.0;
      vec3 d = normalize(uCenter + p); vUv = vec2(atan(d.z, -d.x) / 6.2831853, 1.0 - acos(d.y) / 3.14159265);
    #endif
    vL = p; vP = (uCenter + p) / uR;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    #include <logdepthbuf_vertex>
  }`;
const FRAGMENT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vP, vL, vN; varying vec2 vUv; varying float vAlt, vStone;
  ${NOISE} ${AIR} ${SURFACE}
  uniform highp sampler2DArray uDetail; uniform vec4 uOffA, uOffB; uniform vec3 uU, uV, uCamC, uCamL, uShip, uLampDir, uDome;
  uniform mat3 uShipM; uniform float uR, uSea, uBoost, uFar, uLamp, uDomeK, uFog, uTime, uDust, uShipR, uSoil, uCut;
  void main() {
    #include <logdepthbuf_fragment>
    vec3 P = normalize(vP), N = normalize(vN), q = vL - uCamC, rd = normalize(q); float dist = length(q);
    if (vStone > 0.5) { vec3 e = normalize(cross(dFdx(vL), dFdy(vL))); N = normalize(mix(N, e, uCut)); }
    float up = dot(N, P), slope = vStone > 0.5 ? 0.0 : 1.0 - up, near = 1.0 - uFar;
    bool geo = uGeo > 0.5 && uHasMap < 0.5;
    vec3 col; float spec, emit, sea; surface(P, vUv, vAlt, slope, near, col, spec, emit, sea);
    N = normalize(P * up + (N - P * up) * uBoost);
    if (geo) N = normalize(mix(N, geoNormal(), uFar)); // de lejos, el mismo relieve que la esfera
    float water = uSea * step(vAlt, 0.0), rough = 0.045, foam = 0.0;
    vec2 g = vec2(dot(vL, uU), dot(vL, uV)), n = vec2(0.0); float tone = 0.0;
    vec4 t; float far; // cada capa se apaga de lejos, antes de que se note que se repite
    ${DETAIL.map(({ L, c, s }, i) => `vec2 p${i} = vec2(g.x * ${c.toFixed(6)} - g.y * ${s.toFixed(6)}, g.x * ${s.toFixed(6)} + g.y * ${c.toFixed(6)}) / ${L} + ${['uOffA.xy', 'uOffA.zw', 'uOffB.xy', 'uOffB.zw'][i]}, x${i} = dFdx(p${i}), y${i} = dFdy(p${i});`).join('\n    ')}
    if (water < 0.5) {
      // Tipo de suelo: el propio del mundo en lo llano, roca fracturada en lo empinado, matas donde hay humedad
      float soil = uSoil, rocky = smoothstep(0.06, 0.2, slope);
      if (geo && uKind > 0.5 && uKind < 1.5 && gA.b > 0.3) soil = ${SOILS.pasto}.0;
      if (geo && uKind > 1.5 && uKind < 2.5 && gA.a > 0.75) soil = ${SOILS.roca}.0; // salar agrietado
      if (geo && uKind > 3.5) soil = ${SOILS.roca}.0;
      if (vStone > 0.5) { soil = ${SOILS.regolito}.0; emit *= 0.1; if (geo && uKind > 0.5 && uKind < 1.5) col = mix(uC3 * 0.42, vec3(0.13, 0.115, 0.1), 0.55); }
      float cool = 1.0;
    ${DETAIL.map(({ L, c, s }, i) => `if (dist < ${(L * 26).toFixed(4)}) { t = textureGrad(uDetail, vec3(p${i}, ${i < 2 ? 'soil' : SOILS.lomas + '.0'}), x${i}, y${i});${i < 2 ? ` cool *= 1.0 - smoothstep(${[0.42, 0.44][i]}, ${[0.27, 0.3][i]}, t.r) * smoothstep(26.0, 5.0, dist / ${L}); if (rocky > 0.02) t = mix(t, textureGrad(uDetail, vec3(p${i}, ${SOILS.roca}.0), x${i}, y${i}), rocky);` : ''}
      far = smoothstep(26.0, 5.0, dist / ${L}); tone += (t.r - 0.5) * far * ${[0.55, 0.5, 0.45, 0.4][i]}; { vec2 m = (t.gb - 0.5) * far * ${[1.1, 0.9, 0.7, 0.5][i].toFixed(1)}; n += vec2(m.x * ${c.toFixed(6)} + m.y * ${s.toFixed(6)}, -m.x * ${s.toFixed(6)} + m.y * ${c.toFixed(6)}); } }`).join('\n    ')}
      if (uSea > 0.5) {
        if (uHasMap > 0.5) {
          vec3 shore = mix(vec3(0.42, 0.37, 0.26), vec3(0.17, 0.19, 0.09), smoothstep(0.004, 0.06, vAlt + tone * 0.02));
          col = mix(col, shore, max(sea, smoothstep(0.012, 0.002, vAlt)) * near);
        }
        col *= 1.0 - 0.45 * smoothstep(0.0014, 0.0004, vAlt + tone * 0.0006) * near; // arena mojada
        spec *= uFar;
      }
      if (emit > 0.0) { float crust = near * smoothstep(1.4, 0.2, dist); emit *= mix(1.0, 0.1 + 1.3 * (1.0 - cool), crust); } // de cerca, costra oscura con grietas al rojo
      col *= 1.0 + tone;
      if (!geo) col = mix(col, col * vec3(0.74, 0.72, 0.7), smoothstep(0.06, 0.32, slope));
      N = normalize(N + (uU * n.x + uV * n.y) * 0.85);
    } else { // agua: cuatro tamaños de ola que se mueven a la velocidad que les toca; las que no se distinguen dispersan el reflejo
      vec2 m = vec2(0.0), a; float crest = 0.0;
      ${[[0, [[0.13, 0.09], [-0.07, 0.12]], 0.2, 9], [1, [[0.045, 0.03], [0.018, -0.04]], 0.34, 12], [2, [[0.014, 0.009], [-0.004, 0.011]], 0.2, 14]].map(([i, v, k, reach]) => v.map(([x, y], j) => `t = textureGrad(uDetail, vec3(${j ? `p${i}.yx * 1.0 + 0.37` : `p${i}`} + uTime * vec2(${x}, ${y}), ${SOILS.olas}.0), ${j ? `x${i}.yx, y${i}.yx` : `x${i}, y${i}`}); far = smoothstep(${(reach * 3).toFixed(1)}, ${(reach / 3).toFixed(1)}, dist / ${DETAIL[i].L}); a = (t.gb - 0.5) * ${k}; m += ${j ? 'a.yx' : 'a'} * far; rough += (1.0 - far) * 0.004; ${i === 1 ? 'crest += (t.r - 0.5) * far;' : ''}`).join('\n      ')).join('\n      ')}
      rough = mix(0.004, 0.03, smoothstep(0.0, 0.03, rough - 0.045)) + 0.02 * uFar;
      float gust = textureGrad(uDetail, vec3(p3 + uTime * 0.0006, ${SOILS.lomas}.0), x3, y3).r - 0.5; m *= (0.8 + gust * 0.6 * near) * mix(0.3, 1.0, smoothstep(0.0, 0.4, -dot(P, rd))); /* a ras del agua las crestas se tapan entre sí */ rough *= 1.0 + gust;
      N = normalize(P + (uU * m.x + uV * m.y) * near);
      if (dot(N, rd) > -0.02) N = normalize(N - rd * (dot(N, rd) + 0.02));
      vec3 deep = geo ? seaColor(vAlt) : mix(col, seaColor(vAlt), near); if (!geo) { col = mix(deep, vec3(0.1, 0.27, 0.27), exp(vAlt * 90.0) * 0.6 * near); spec = mix(1.0, sea, uFar); }
      // Fondo a la vista en lo playo y espuma que llega a la orilla por tandas
      vec3 bed = uHasMap > 0.5 ? vec3(0.4, 0.36, 0.25) : uC3; col = mix(col, bed * vec3(0.55, 0.8, 0.75), exp(vAlt * 420.0) * 0.75 * near * step(0.5, spec));
      float along = length(vec2(dFdx(vAlt), dFdy(vAlt))) / max(length(vec2(length(dFdx(vL)), length(dFdy(vL)))), 1e-9), shore = -vAlt / max(along, 2e-3);
      float lace = textureGrad(uDetail, vec3(p0 * 0.7 + uTime * 0.02, ${SOILS.roca}.0), x0 * 0.7, y0 * 0.7).r + crest * 0.8;
      float wave = fract(shore / 0.018 + uTime * 0.11 + gust * 1.6);
      foam = smoothstep(0.036, 0.0, shore) * smoothstep(0.55, 1.0, wave) * smoothstep(0.62, 0.44, lace) + smoothstep(0.004, 0.0, shore) * 0.7;
      foam += smoothstep(0.17, 0.34, crest + gust * 0.25) * 0.55 * smoothstep(0.6, 0.45, lace);
      foam = clamp(foam, 0.0, 1.0) * smoothstep(3.0, 0.3, dist) * near * spec;
      col = mix(col, vec3(0.78, 0.82, 0.84), foam);
    }
    float cloud = 0.0;
    if (geo && uKind > 0.5 && uKind < 1.5 && uFar > 0.0) { cloud = clouds(P) * uFar; col = mix(col, vec3(0.9), cloud); spec *= 1.0 - cloud; N = normalize(mix(N, P, cloud)); }
    float mu = dot(P, uSunL), nl = dot(N, uSunL), day = smoothstep(-0.14, 0.22, mu), mv = max(-dot(N, rd), 0.0);
    float light = max(nl, 0.0) * smoothstep(-0.03, 0.05, mu);
    if (uAtmoK < 0.3) light = mix(light, light / (light + mv + 0.05) * 1.35 * step(0.0, nl), 0.55);
    float soft = 0.02 + 0.10 * uAtmoK;
    if (uType > 1.5 && !geo) light = mix(light, smoothstep(-soft, 1.0, mu) * (1.0 + soft), uFar * 0.8);
    // Sombra de la nave
    vec3 w = uShip - q;
    if (dot(w, w) < uShipR * uShipR * 900.0) {
      vec3 a = uShipM * w, b = uShipM * uSunL; float k = dot(a, b) / dot(b, b);
      if (k > 0.0) light *= 1.0 - 0.93 * smoothstep(1.12, 0.8, length(a - b * k)) * smoothstep(900.0, 200.0, dot(w, w) / (uShipR * uShipR));
      light *= 1.0 - 0.35 * smoothstep(1.6, 0.2, length(a)); // oclusión debajo del casco
    }
    vec3 sunc = uSunColor * mix(vec3(1.0), vec3(1.0, 0.62, 0.36), min(uAtmoK, 1.0) * smoothstep(0.32, 0.0, mu) * (1.0 - uFar));
    float open = 0.5 + 0.5 * dot(N, P);
    vec3 amb = vec3(0.0035 + 0.008 * (1.0 - uFar) * day) + vec3(0.016, 0.02, 0.03) * (1.0 - uFar) * (1.0 - day) + (uAtmo * 0.6 + 0.2) * uAtmoK * day * 0.42 * open * (1.0 - uFar);
    vec3 outc = col * (sunc * light * 1.25 * (1.0 - uDomeK * 0.85) + amb * uSunColor + uDome * uDomeK * day * (0.35 + 0.75 * open));
    if (spec > 0.0) {
      vec3 view = -rd;
      if (near > 0.0 && water > 0.5) {
        vec3 r = reflect(rd, N); r = normalize(r + P * max(0.03 - dot(r, P), 0.0) * 1.5);
        float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, view), 0.0), 5.0) / (1.0 + 9.0 * rough);
        vec3 sky = uAtmoK > 0.0 ? air(P * (1.0 + 1e-5), r, 10.0, uSunL, 4).rgb : vec3(0.0);
        outc = mix(outc, sky * uSunColor + vec3(0.002, 0.003, 0.005), fr * near * (1.0 - foam));
      }
      outc += spec * (1.0 - foam) * sunc * glint(water > 0.5 ? N : P, view, uSunL, rough);
    }
    if (emit > 0.0) outc += lavaLight(emit * (1.0 + 0.5 * tone));
    if (uLamp > 0.0) {
      float d = length(w); vec3 l = w / d;
      outc += (col + 0.03) * uLamp * 1.9 * sqrt(max(dot(N, l), 0.0)) * smoothstep(0.62, 0.93, dot(-l, uLampDir)) / (1.0 + d * d * 55.0) * vec3(1.0, 0.95, 0.85);
    }
    if (uDust > 0.0) { // polvo que levantan los motores
      vec3 h = w - P * dot(w, P); float d = length(h) / uShipR, a = atan(dot(h, uU), dot(h, uV));
      float puff = fbm(vec3(d * 2.2 - uTime * 4.0, cos(a) * 3.0, sin(a) * 3.0 + uTime * 0.4));
      outc = mix(outc, (col * 0.8 + 0.12) * (0.06 + 0.9 * max(mu, 0.0)) * uSunColor, uDust * (1.0 - water * 0.4) * smoothstep(5.0, 0.8, d) * smoothstep(0.32, 0.62, puff) * 0.85);
    }
    vec4 haze = air(uCamL, rd, dist / uR, uSunL, 7);
    outc = outc * haze.a + haze.rgb * uSunColor * (1.0 - uDomeK);
    outc = mix(uDome * day * uSunColor * 0.8, outc, mix(1.0, exp(-dist / uFog), uDomeK));
    gl_FragColor = vec4(outc, 1.0);
    #include <colorspace_fragment>
  }`;

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = new Map(), rand = rng(5);
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(k)) seen.set(k, 0.72 + rand() * 0.5);
    p.setXYZ(i, p.getX(i) * seen.get(k), p.getY(i) * seen.get(k), p.getZ(i) * seen.get(k));
  }
  g.computeVertexNormals();
  return g;
}

export class Terrain {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.group = new THREE.Group(); scene.add(this.group); this.built = false; this.warm(scene, camera);
    this.index = new THREE.BufferAttribute(chunkIndex(), 1);
    this.rock = rockGeometry();
    this.body = null; this.nodes = new Map(); this.want = []; this.flying = new Set(); this.ready = false; this.tick = 0; this.world = 0; this.arrived = [];
    this.detail = new THREE.DataArrayTexture(new Uint8Array(Array.from({ length: 6 }, () => [128, 128, 128, 110]).flat()), 1, 1, 6); this.detail.needsUpdate = true;
    this.painting = null; this.uploads = [];
    const n = clamp((navigator.hardwareConcurrency || 4) - 2, 2, 4);
    this.workers = Array.from({ length: n }, () => { const w = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => this.receive(e.data, w); w.busy = 0; return w; });
    this.jobs = new Map(); this.loaded = [];
    this.workers.at(-1).postMessage({ type: 'texture' });
  }
  receive(m, w) {
    if (m.type === 'texture') {
      const t = new THREE.DataArrayTexture(m.t, 512, 512, 6); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
      return this.uploads.push({ images: [t], layer: 0, done: () => { this.detail = t; if (this.material) this.material.uniforms.uDetail.value = t; } });
    }
    if (m.type === 'ready' || m.type === 'failed') { const j = this.jobs.get(m.id); this.jobs.delete(m.id); return m.type === 'ready' ? j.ok(m) : j.no(new Error(m.why)); }
    w.busy--; 
    if (m.world !== this.world) return;
    if (m.type === 'chunk') this.arrived.push(m); else this.flying.delete(m.key); // sigue «en camino» hasta que se monta: así no se pide dos veces
  }

  // ------------------------------------------------------------- carga
  /** Prepara el relieve de un mundo. Se puede llamar muchas veces. */
  load(b) {
    if (!isSolid(b)) return Promise.reject(new Error('Sin superficie sólida'));
    if (b.relief) return Promise.resolve(b.relief);
    return b.loading ||= this.prepare(b).then((r) => {
      b.relief = r; b.loading = null; this.loaded.push(b);
      while (this.loaded.length > 3) { const old = this.loaded.find((x) => x !== this.body && x !== b); this.loaded.splice(this.loaded.indexOf(old), 1); old.relief = null; this.paint(old, null); }
      return r;
    }).catch((e) => { b.loading = null; b.noRelief = true; throw e; });
  }
  ask1(msg, move) {
    const id = `${Math.random()}`, w = this.workers.at(-1); w.busy += 9; // mientras genera un mundo, las mallas las arman los demás
    return new Promise((ok, no) => { this.jobs.set(id, { ok, no }); w.postMessage({ ...msg, id }, move || []); }).finally(() => { w.busy -= 9; });
  }
  async prepare(b) {
    const spec = { ...reliefSpec(b), flats: b.id === 'earth' ? SITES : b.id === 'moon' ? MOON_SITES : [] };
    const got = await this.ask1({ type: 'prepare', url: REAL[b.id] ? new URL(`relief/${b.id}.bin`, document.baseURI).href : null, geo: geoOf(b), spec });
    const all = { ...spec, dem: got.dem, rug: got.rug, dry: got.dry, heights: got.heights }, r = new Relief(all);
    r.spec = all; if (got.paint) this.paint(b, got.paint);
    return r;
  }
  /** Imágenes de la geografía de un mundo, para la esfera y el terreno (null: las libera) */
  paint(b, g) {
    const free = (x) => { x?.a.dispose(); x?.b.dispose(); };
    this.uploads = this.uploads.filter((x) => x.b !== b || free(x.geo)); b.pending = !!g;
    if (!g) { free(b.geo); b.geo = null; return; }
    const tex = (data) => { const m = g.n + 1, t = new THREE.DataArrayTexture(data, m, m, 6); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
    const geo = { ...g, a: tex(g.a), b: tex(g.b) };
    this.uploads.push({ b, geo, images: [geo.a, geo.b], layer: 0, done: () => { free(b.geo); b.geo = geo; b.pending = false; } });
  }
  /** Sube a la placa una sola capa por cuadro: las seis juntas trababan el juego */
  upload() {
    const j = this.uploads[0]; if (!j) return;
    const t = j.images[0], last = t.image.depth - 1;
    t.addLayerUpdate(j.layer); t.needsUpdate = true; this.renderer.initTexture(t);
    if (j.layer++ < last) return;
    j.layer = 0; j.images.shift(); if (!j.images.length) { this.uploads.shift(); j.done(); }
  }
  /** Los mundos que se ven más grandes que un punto reciben una geografía liviana, de a uno; los que se ven grandes, la completa */
  preview(bodies) {
    let next = null;
    for (const b of bodies) if (b.mesh && isSolid(b) && b.look.type !== 'gas') {
      if (b.mesh.material.geo !== b.geo && (b.geo || b.mesh.material.geo)) setGeo(b.mesh.material, b.geo);
      if (!b.look.map && !REAL[b.id] && b.px > 2.5 && !b.noRelief && !b.pending && (!next || b.px > next.px) && (!b.geo || (b.px > 110 && !b.relief && !b.loading))) next = b;
    }
    if (!next || this.painting) return;
    if (next.geo || next.px > 110) return this.load(next).catch((e) => console.warn(`Geografía de ${next.name}:`, e.message));
    const b = next; this.painting = this.ask1({ type: 'paint', geo: geoOf(b) }).then((g) => { if (b.mesh && !b.geo) this.paint(b, g); }).catch((e) => console.warn(e.message)).finally(() => { this.painting = null; });
  }

  // --------------------------------------------------------- consultas
  /** Altura del suelo bajo un punto (vector desde el centro del cuerpo, en ejes del mundo), en km */
  ground(b, rel) {
    if (!b.relief) return 0;
    _v.copy(rel).applyQuaternion(_q.copy(b.quat).invert()).normalize();
    return b.relief.ground(_v.x, _v.y, _v.z);
  }
  /** Normal del suelo, en el marco del cuerpo, medida con un paso (km) parecido al tamaño de la nave */
  normal(b, local, step) {
    const r = b.relief, u = _a.copy(local).normalize(), t = _b.set(0, 1, 0); if (Math.abs(u.y) > 0.9) t.set(1, 0, 0);
    const e = t.cross(u).normalize().clone(), n = u.clone().cross(e), k = step / b.radius, h = (d, s) => { const p = u.clone().addScaledVector(d, s * k).normalize(); return r.ground(p.x, p.y, p.z); };
    return u.clone().addScaledVector(e, (h(e, -1) - h(e, 1)) / (2 * step)).addScaledVector(n, (h(n, -1) - h(n, 1)) / (2 * step)).normalize();
  }
  /** El shader del suelo tarda hasta 20 s en compilar la primera vez: se hace en segundo plano y mientras tanto se ve la esfera lisa */
  warm(scene, camera) {
    const g = new THREE.Group(), box = new THREE.BoxGeometry(), m = this.model = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {} }), done = () => { this.built = true; box.dispose(); };
    g.add(new THREE.Mesh(box, m), new THREE.InstancedMesh(box, m, 1)); this.renderer.compileAsync(g, camera, scene).then(done, done);
  }
  get settled() { return this.ready && !this.want.length && !this.flying.size && !this.arrived.length; }

  // ------------------------------------------------------------ mundo
  setBody(b) {
    if (b === this.body) return;
    if (this.body) this.body.covered = false;
    for (const n of this.nodes.values()) this.drop(n);
    this.nodes.clear(); this.flying.clear(); this.arrived.length = 0; this.want.length = 0; this.ready = false; this.body = b; this.world++;
    if (this.material) { this.spent?.dispose(); this.spent = this.material; this.material = null; } // el último usado queda, para no volver a compilar el shader
    if (!b) return;
    const look = b.look.ground || b.look, z = () => ({ value: new THREE.Vector3() }), f = (v = 0) => ({ value: v });
    this.material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {
      ...surfaceUniforms({ ...look, atmo: b.look.atmo }), uDetail: { value: this.detail }, uOffA: { value: new THREE.Vector4() }, uOffB: { value: new THREE.Vector4() }, uCenter: z(), uU: z(), uV: z(), uCamC: z(), uCamL: z(), uShip: z(), uLampDir: z(),
      uDome: { value: new THREE.Color(b.look.clouds?.color || '#000') }, uShipM: { value: new THREE.Matrix3() }, uR: f(b.radius), uSea: f(b.relief.sea ? 1 : 0), uBoost: f(1), uFar: f(), uLamp: f(), uDomeK: f(), uFog: f(b.look.clouds?.view || 10), uTime: f(), uDust: f(), uShipR: f(0.01),
      uCut: f(b.relief.sea ? 0.35 : b.relief.erode ? 0.7 : 0.85), uSoil: f(b.relief.sea || b.relief.mesa ? SOILS.arena : SOILS.regolito),
    } });
    setGeo(this.material, b.geo);
    this.material.uniforms.uGround.value = 1;
    b.mesh && this.material.uniforms.uSunColor.value.copy(b.mesh.material.uniforms.uSunColor.value);
  }
  drop(n) { if (!n.mesh) return; this.group.remove(n.mesh); n.mesh.geometry.dispose(); if (n.stones) n.stones.dispose(); n.mesh = n.stones = null; }

  add({ key, c }) {
    this.flying.delete(key);
    const g = new THREE.BufferGeometry(), n = this.nodes.get(key); if (!n || n.mesh) return;
    g.setIndex(this.index);
    g.setAttribute('position', new THREE.BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(c.nor, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2)); g.setAttribute('alt', new THREE.BufferAttribute(c.alt, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), c.radius);
    const m = n.mesh = new THREE.Mesh(g, this.material), U = new THREE.Vector3(...FACES[n.face][1]), V = new THREE.Vector3(...FACES[n.face][2]);
    m.position.set(...c.center); n.lo = c.lo; n.hi = c.hi; m.visible = false;
    const cu = m.position.dot(U), cv = m.position.dot(V), off = DETAIL.flatMap(({ L, c: k, s }) => [cu * k - cv * s, cu * s + cv * k].map((x) => { const y = x / L; return y - Math.floor(y); }));
    m.onBeforeRender = () => {
      const u = this.material.uniforms;
      u.uCenter.value.copy(m.position); u.uU.value.copy(U); u.uV.value.copy(V); u.uOffA.value.set(off[0], off[1], off[2], off[3]); u.uOffB.value.set(off[4], off[5], off[6], off[7]);
      u.uCamC.value.copy(this.camKm).sub(m.position); this.material.uniformsNeedUpdate = true;
    };
    if (c.rocks?.length) {
      const s = n.stones = new THREE.InstancedMesh(this.rock, this.material, c.rocks.length / 16);
      s.instanceMatrix = new THREE.InstancedBufferAttribute(c.rocks, 16); s.boundingSphere = new THREE.Sphere(new THREE.Vector3(), c.radius * 1.02); n.sizes = Float32Array.from({ length: s.count }, (_, i) => Math.hypot(c.rocks[i * 16], c.rocks[i * 16 + 1])); s.onBeforeRender = m.onBeforeRender; m.add(s);
    }
    this.group.add(m);
  }

  node(face, level, x, y) {
    const key = `${face}/${level}/${x}/${y}`; let n = this.nodes.get(key);
    if (!n) {
      const s = 2 / 2 ** level, d = faceDir(face, -1 + (x + 0.5) * s, -1 + (y + 0.5) * s, [0, 0, 0]), up = level ? this.nodes.get(`${face}/${level - 1}/${x >> 1}/${y >> 1}`) : null;
      n = { key, face, level, x, y, dir: new THREE.Vector3(...d), size: this.body.radius * Math.PI / 2 / 2 ** level, lo: up?.lo ?? 0, hi: up?.hi ?? 0, mesh: null, seen: 0 };
      this.nodes.set(key, n);
    }
    n.seen = this.tick;
    return n;
  }
  hidden(n) { // detrás del horizonte
    const R = this.body.radius, r = this.camKm.length(), a = Math.acos(clamp(this.camDir.dot(n.dir), -1, 1));
    const base = R + Math.min(n.lo, this.lowest), tip = R + n.hi;
    return a - n.size * 0.78 / R > Math.acos(clamp(base / r, 0, 1)) + Math.acos(clamp(base / tip, 0, 1));
  }
  priority(n) {
    const lateral = this.body.radius * Math.acos(clamp(this.camDir.dot(n.dir), -1, 1)), side = Math.max(0, lateral - n.size * 0.55), above = Math.max(this.camAlt - n.hi, 0);
    return n.size / (Math.max(Math.hypot(side, above), 1e-4) * this.pix);
  }
  ask(n, p) { if (!this.flying.has(n.key) && !n.mesh) this.want.push([p * (this.look.dot(_v.copy(n.dir).multiplyScalar(this.body.radius).sub(this.camKm).normalize()) > 0.2 ? 1 : 0.25), n]); }
  draw(n) {
    if (this.hidden(n)) return true;
    const p = this.priority(n);
    if (!n.mesh) { this.ask(n, p * 9); return false; }
    if (p > this.limit && n.level < this.body.relief.levels) {
      if (!n.kids || n.kids.some((k) => k.gone)) n.kids = [0, 1, 2, 3].map((k) => this.node(n.face, n.level + 1, n.x * 2 + (k & 1), n.y * 2 + (k >> 1)));
      const kids = n.kids; for (const k of kids) k.seen = this.tick;
      let all = true;
      for (const k of kids) if (!k.mesh && !this.hidden(k)) { all = false; this.ask(k, p); }
      if (all) { for (const k of kids) this.draw(k); return true; }
    }
    n.mesh.visible = true; this.shown++;
    if (n.stones) { // solo las piedras que se distinguen (unos 2 píxeles)
      const min = Math.max(_v.copy(this.camKm).sub(n.mesh.position).length() - n.mesh.geometry.boundingSphere.radius, 0) * this.pix * 1.1; let k = n.sizes.length;
      while (k && n.sizes[k - 1] < min) k--;
      n.stones.count = k; n.stones.visible = k > 0;
    }
    return true;
  }

  /** near: cuerpo sólido más cercano a la cámara. env: { ship, lamp, dust, time, detail } */
  update(b, cam, camera, pixAngle, env) {
    this.tick++; this.upload();
    if (env.bodies) this.preview(env.bodies);
    if (this.material && this.material.geo !== this.body.geo) setGeo(this.material, this.body.geo);
    const close = b && isSolid(b) && !b.noRelief && b.dist < b.radius * 6;
    if (close && !b.relief) this.load(b).catch((e) => console.warn(`Relieve de ${b.name}:`, e.message));
    this.setBody(close && b.relief && !b.pending && b.dist < b.radius * 4.2 ? b : null);
    if (!this.body) return;
    // Copiar el relieve entero a un worker cuesta unos milisegundos: uno por cuadro
    const late = this.workers.find((w) => w.world !== this.world);
    if (late) { late.world = this.world; late.postMessage({ type: 'world', world: this.world, spec: b.relief.spec }); }
    const R = b.radius, inv = _q.copy(b.quat).invert(), u = this.material.uniforms;
    this.camKm = (this.camKm || new THREE.Vector3()).copy(b.view).negate().applyQuaternion(inv);
    this.camDir = (this.camDir || new THREE.Vector3()).copy(this.camKm).normalize(); this.camAlt = this.camKm.length() - R;
    this.look = (this.look || new THREE.Vector3()).set(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    this.pix = pixAngle; this.limit = env.detail;
    for (const m of this.arrived.splice(0, 5)) this.add(m); // pocas por cuadro: subir mallas a la GPU cuesta
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = false;
    this.want.length = 0; this.shown = 0;
    // Punto más bajo de la zona (celdas de unos 80 km): con eso se sabe qué queda detrás del horizonte
    this.lowest = this.camAlt; for (const n of this.nodes.values()) if (n.mesh && n.level === Math.min(5, b.relief.levels) && Math.acos(clamp(this.camDir.dot(n.dir), -1, 1)) * R < n.size * 1.8) this.lowest = Math.min(this.lowest, n.lo);
    this.lowest -= 0.03;
    let all = true;
    for (let f = 0; f < 6; f++) if (!this.draw(this.node(f, 0, 0, 0))) all = false;
    all &&= this.built; this.ready = all;
    this.group.visible = all && !(b.look.clouds && this.camAlt > b.look.clouds.alt);
    b.covered = all;
    this.want.sort((x, y) => y[0] - x[0]);
    for (const [, n] of this.want) {
      const w = this.workers.filter((x) => x.world === this.world).reduce((x, y) => (y.busy < x.busy ? y : x));
      if (w.busy >= 2) break;
      w.busy++; this.flying.add(n.key);
      w.postMessage({ type: 'chunk', world: this.world, key: n.key, face: n.face, level: n.level, x: n.x, y: n.y });
    }
    if (this.nodes.size > KEEP * 2 || this.tick % 60 === 0) {
      const old = [...this.nodes.values()].filter((n) => n.level > 0 && n.seen < this.tick - 90 && !this.flying.has(n.key)).sort((x, y) => x.seen - y.seen);
      let extra = [...this.nodes.values()].filter((n) => n.mesh).length - KEEP;
      for (const n of old) { if (n.mesh && extra-- <= 0) continue; this.drop(n); n.gone = true; this.nodes.delete(n.key); }
    }
    this.group.position.copy(b.view); this.group.quaternion.copy(b.quat);

    const alt = this.camAlt / R, ship = env.ship, S = _a.copy(ship.mesh.position).applyQuaternion(inv);
    u.uSunL.value.copy(b.mesh.material.uniforms.uSunL.value); u.uCamL.value.copy(this.camKm).divideScalar(R);
    // El relieve medido se exagera a media altura y se calma antes de pasar a la esfera
    u.uBoost.value = 1 + (REAL[b.id] ? 5 : 0.5) * smooth(0.03, 0.6, alt) * (1 - 0.75 * smooth(1.4, 3.1, alt)); u.uFar.value = smooth(0.08, 0.8, alt); u.uInside.value = this.camAlt < R * u.uAirTop.value ? 1 : 0;
    u.uDomeK.value = b.look.clouds ? 1 : 0; u.uTime.value = env.time % 3600; u.uDust.value = env.dust; u.uLamp.value = env.lamp; u.uShipR.value = ship.length / 2;
    u.uShip.value.copy(ship.mesh.visible || env.inside ? S : _b.set(0, 1e9, 0));
    _q2.copy(inv).multiply(ship.mesh.quaternion);
    u.uLampDir.value.set(0, -0.62, -0.78).applyQuaternion(_q2).normalize();
    const L = ship.length, x = _x.set(1, 0, 0).applyQuaternion(_q2).multiplyScalar(1 / (L * 0.36)), y = _y.set(0, 1, 0).applyQuaternion(_q2).multiplyScalar(1 / (L * 0.12)), z = _z.set(0, 0, 1).applyQuaternion(_q2).multiplyScalar(1 / (L * 0.5));
    u.uShipM.value.set(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z);
  }
}
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
