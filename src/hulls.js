// Naves. Geometría en metros, a escala real; adelante es −Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Deck, RISE, LEVEL, colOf, floorOf } from './deck.js';
import { buildPilot } from './pilot.js';
import { grime } from './grime.js';

/**
 * Planos de salida: cada id es un plano de Deck. length: largo de ese plano sin ampliar (el real, con las salas que se sumen, está en model.spec)
 * turn: respuesta del casco al girar · thrust: respuesta del motor · speed: factor de velocidad máxima
 */
export const HULLS = [
  { id: 'colibri', name: 'Colibrí', role: 'Exploradora', length: 28.6, ground: 4.9, crew: 2, turn: 6, thrust: 4.5, speed: 1,
    text: 'Cuatro salas en fila y un motor. Chica y muy ágil, fácil de ampliar.', compare: 'Más de tres veces el largo de una cápsula Crew Dragon (8 m)' },
  { id: 'hornero', name: 'Hornero', role: 'Nave de trabajo', length: 28.6, ground: 4.9, crew: 6, turn: 3.2, thrust: 3, speed: 1.15,
    text: 'Nueve salas: dos motores, dos módulos de sonda, tanque y hangar. Equilibrada.', compare: 'Tan larga como la Colibrí y tres salas de ancho. Un transbordador espacial mide 37 m' },
  { id: 'condor', name: 'Cóndor', role: 'Larga distancia', length: 43.6, ground: 4.9, crew: 24, turn: 1.6, thrust: 1.9, speed: 1.4,
    text: 'Dieciocho salas, tres motores y tres hangares. Lenta al girar, la que más carga lleva.', compare: 'Más larga que un transbordador espacial (37 m)' },
];

/**
 * Chapa del casco con uso: placas de tono y brillo variable, juntas con remaches, chorreado, polvo, rayones y pintura saltada, todo desde la posición en el modelo.
 * size: placa en metros (0: sin placas) · soot: {value: [z donde empieza el hollín de los motores, cuánto tarda en taparlo]}, compartido
 */
export function plated(params, size, soot = CLEAN) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...params });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPanel = { value: size }; s.uniforms.uGrime = { value: grime() }; s.uniforms.uSoot = soot;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying vec3 vObjN; uniform float uPanel; uniform sampler2D uGrime; uniform vec2 uSoot; float wRough, wMetal, wH;
      float hh(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      vec4 tri(vec3 q, vec3 w) { vec3 a = dFdx(q), b = dFdy(q); // las caras planas, que son casi todas, leen una sola vez
    if (w.x > 0.96) return textureGrad(uGrime, q.zy, a.zy, b.zy); if (w.y > 0.96) return textureGrad(uGrime, q.xz, a.xz, b.xz); if (w.z > 0.96) return textureGrad(uGrime, q.xy, a.xy, b.xy);
    return textureGrad(uGrime, q.zy, a.zy, b.zy) * w.x + textureGrad(uGrime, q.xz, a.xz, b.xz) * w.y + textureGrad(uGrime, q.xy, a.xy, b.xy) * w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an = abs(vObjN), w3 = an * an; w3 *= w3; w3 /= max(w3.x + w3.y + w3.z, 1e-4); float px = length(fwidth(vObj)), near = smoothstep(0.03, 0.004, px), seam = 0.0, tone = 1.0, own = 0.5;
        if (uPanel > 0.0) { vec2 p = an.x > an.y && an.x > an.z ? vObj.zy : an.y > an.z ? vObj.zx : vObj.xy;
          p /= uPanel * vec2(1.6, 1.0); p.x += 0.5 * mod(floor(p.y), 2.0);
          vec2 c = floor(p), f = fract(p), w = fwidth(p) * 0.9 + 0.01, e = smoothstep(vec2(0.0), w, f) * smoothstep(vec2(0.0), w, 1.0 - f);
          float fade = smoothstep(0.7, 0.15, max(fwidth(p.x), fwidth(p.y))); own = hh(c.xyx); seam = (1.0 - e.x * e.y) * fade; tone = mix(1.0, 0.84 + 0.16 * own, fade);
          vec2 q = (0.5 - abs(f - 0.5)) * uPanel * vec2(1.6, 1.0), g = vec2(min(q.x, q.y), q.x < q.y ? p.y * uPanel : p.x * uPanel * 1.6); // remaches a 4 cm del borde, cada 12
          float r = length(vec2(g.x - 0.04, (fract(g.y / 0.12) - 0.5) * 0.12)); seam = max(seam, 0.6 * smoothstep(0.011, 0.007, r) * near); wH = -0.004 * seam; }
        vec4 A = tri(vObj * 0.11, w3), B = tri(vObj * 0.53 + 0.37, w3), F = tri(vObj * 2.9 + 0.71, w3); float g = A.r * 0.5 + B.r * 0.5, side = smoothstep(0.75, 0.3, an.y);
        float drip = side * smoothstep(0.5, 0.78, texture2D(uGrime, vec2((an.x > an.z ? vObj.z : vObj.x) * 0.47, vObj.y * 0.045)).r) * smoothstep(0.3, 0.75, A.a + 0.3 * B.r), dust = smoothstep(0.15, -1.6, vObj.y) * smoothstep(0.3, 0.7, g + 0.15 * F.r);
        float soot = smoothstep(uSoot.x, uSoot.x + uSoot.y, vObj.z + (g - 0.5) * 3.0), scr = B.b * smoothstep(0.4, 0.65, A.g + 0.4 * (A.r - 0.3)) * near, chip = near * smoothstep(0.55, 0.75, B.a * 0.45 + F.r * 0.4 + seam * 0.35 - 0.06) * step(metalness, 0.3);
        diffuseColor.rgb *= tone * (1.0 - 0.36 * seam) * (0.74 + 0.42 * g + 0.08 * (F.g - 0.5)); diffuseColor.rgb *= 1.0 - 0.34 * drip; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.14), 0.42 * dust); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.028, 0.026, 0.026), 0.72 * soot * (0.6 + 0.4 * B.r));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.31, 0.33), clamp(chip * 0.55 + scr * 0.3, 0.0, 0.7)); wRough = (g - 0.5) * 0.4 + (own - 0.5) * 0.14 + 0.2 * dust + 0.15 * soot - 0.15 * scr; wMetal = 0.5 * chip; wH += (B.r * 0.004 + F.g * 0.0006) * near; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + wRough, 0.12, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = min(1.0, metalness + wMetal);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition); float k = length(a) / max(length(dFdx(vObj)), 1e-9); a /= k; b /= k; vec3 r1 = cross(b, normal), r2 = cross(normal, a); float det = dot(a, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(wH) * r1 + dFdy(wH) * r2)); }`);
  };
  return m;
}
const CLEAN = { value: new THREE.Vector2(1e6, 1) };

const plumeMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uPower: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `#include <common>
    #include <logdepthbuf_pars_vertex>
    varying float vK; varying vec3 vN, vV; uniform float uPower;
    void main() { vK = uv.y; vec3 q = position; q.z *= 0.15 + uPower; vec4 p = modelViewMatrix * vec4(q, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(p.xyz); gl_Position = projectionMatrix * p;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `#include <common>
    #include <logdepthbuf_pars_fragment>
    varying float vK; varying vec3 vN, vV; uniform float uPower, uTime;
    void main() {
      #include <logdepthbuf_fragment>
      float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.5), flick = 0.88 + 0.12 * sin(uTime * 34.0 + vK * 42.0);
      vec3 c = mix(vec3(0.25, 0.45, 1.0), vec3(0.95, 0.97, 1.0), pow(vK, 4.0));
      gl_FragColor = vec4(c * pow(vK, 1.8) * core * flick * uPower * 1.3, 1.0);
    }`,
});

/** Junta piezas por material para dibujar cada nave con muy pocas llamadas */
export class Kit {
  constructor() { this.parts = {}; }
  add(mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k) && !(k === 'color' && mat === 'skin')) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    if (scale[0] * scale[1] * scale[2] < 0) throw new Error('escala negativa');
    (this.parts[mat] ||= []).push(g);
    return this;
  }
  /** Cilindro a lo largo de Z, de z0 (adelante) a z1 (atrás) */
  tube(mat, r0, r1, z0, z1, x = 0, y = 0, seg = 32, open = false) {
    return this.add(mat, new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1, open), [x, y, (z0 + z1) / 2], [Math.PI / 2, 0, 0]);
  }
  bar(mat, a, b, r, seg = 6) { // caño entre dos puntos; los finos van sin tapas
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, seg < 7);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(mat, g, A.addScaledVector(d, 0.5).toArray());
  }
  box(mat, w, h, l, x, y, z, rot) { return this.add(mat, new THREE.BoxGeometry(w, h, l), [x, y, z], rot); }
  /** Piel de revolución alrededor de Z con aristas vivas: perfil [[radio, z], …] de adelante hacia atrás */
  skin(mat, pts, x = 0, y = 0, seg = 40) {
    for (let i = 1; i < pts.length; i++) {
      const [r0, z0] = pts[i - 1], [r1, z1] = pts[i];
      if (Math.abs(z1 - z0) < 1e-4) this.add(mat, new THREE.RingGeometry(Math.min(r0, r1), Math.max(r0, r1), seg), [x, y, z0], r1 > r0 ? [0, Math.PI, 0] : [0, 0, 0]);
      else this.tube(mat, r0, r1, z0, z1, x, y, seg, true);
    }
    return this;
  }
  /** Aro alrededor de Z */
  ring(mat, R, r, z, x = 0, y = 0, seg = 40, sides = 8) { return this.add(mat, new THREE.TorusGeometry(R, r, sides, seg), [x, y, z]); }
  /** Panel plano o apenas quebrado; mira hacia afuera de `from` */
  pane(mat, pts, from) {
    const v = pts.map((p) => new THREE.Vector3(...p)), c = v.reduce((q, p) => q.add(p), new THREE.Vector3()).divideScalar(v.length), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    if (n.dot(c.sub(new THREE.Vector3(...from))) < 0) v.reverse();
    const pos = []; for (let i = 2; i < v.length; i++) pos.push(...v[0], ...v[i - 1], ...v[i]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.computeVertexNormals();
    return this.add(mat, g);
  }
  /** Propulsores de maniobra: un bloque con cuatro toberitas. side: hacia qué lado sobresale */
  rcs(x, y, z, s, side) {
    this.box('dark', s * 0.6, s, s, x, y, z);
    for (const [dy, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.add('metal', new THREE.CylinderGeometry(s * 0.22, s * 0.1, s * 0.5, 10), [x + side * s * 0.12, y + dy * s * 0.7, z + dz * s * 0.7], [dy > 0 ? 0 : dy < 0 ? Math.PI : dz * Math.PI / 2, 0, 0]);
    return this;
  }
  /** Contenedor de carga con esquineros, nervios y puerta. w, h, l: medidas; a: giro alrededor de Z */
  crate(w, h, l, x, y, z, a = 0, paint = 'hull') {
    const c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c - v * s, y + u * s + v * c], put = (m, W, H, D, u, v, dz) => this.box(m, W, H, D, ...at(u, v), z + dz, [0, 0, a]), t = Math.min(w, h) * 0.07;
    put(paint, w, h, l, 0, 0, 0);
    for (const u of [-1, 1]) for (const v of [-1, 1]) { put('dark', t, t, l + t, u * w / 2, v * h / 2, 0); for (const d of [-1, 1]) put('accent', t * 2, t * 2, t * 2.4, u * (w / 2 - t * 0.35), v * (h / 2 - t * 0.35), d * (l / 2 - t * 0.6)); }
    for (let i = 1; i < 6; i++) for (const u of [-1, 1]) { put('dark', t * 0.7, h * 0.84, t * 0.6, u * w / 2, 0, l * (i / 6 - 0.5)); put('dark', w * 0.84, t * 0.7, t * 0.6, 0, u * h / 2, l * (i / 6 - 0.5)); }
    for (const d of [-1, 1]) { put('dark', t * 0.4, h * 0.86, t * 0.7, 0, 0, d * l / 2); for (const u of [-0.12, 0.12]) put('metal', t * 0.5, h * 0.8, t, w * u, 0, d * l / 2); }
    return this;
  }
  /** Motor de fusión por pulsos: cámara con inyectores y tobera magnética de bobinas. r: radio de salida */
  fusion(r, z0, z1, x = 0, y = 0, fine = true) {
    const L = z1 - z0, seg = fine ? 40 : 24, at = (t) => z0 + L * t, polar = (a, R, z) => [x + Math.cos(a) * R, y + Math.sin(a) * R, z];
    const c = at(0.23), R = r * 0.47;
    this.add('metal', new THREE.SphereGeometry(R, fine ? 32 : 16, fine ? 20 : 10), [x, y, c]).tube('dark', R * 0.62, R * 0.62, z0, c, x, y, 20, true).ring('gold', R * 1.03, r * 0.05, c, x, y, seg, 6).ring('dark', R * 0.86, r * 0.04, c - R * 0.58, x, y, seg, 5);
    if (fine) this.ring('dark', R * 0.86, r * 0.04, c + R * 0.58, x, y, seg, 6);
    for (let i = 0; i < 8; i++) { // inyectores láser y sus capacitores
      const a = (i + 0.5) * Math.PI / 4, q = polar(a, r * 0.76, at(0.13));
      this.bar('metal', polar(a, R * 0.8, c), q, r * 0.035, 6).add(i % 2 ? 'hull' : 'accent', new THREE.CylinderGeometry(r * 0.105, r * 0.105, L * 0.17, fine ? 12 : 8), q, [Math.PI / 2, 0, 0]).bar('dark', polar(a, R * 0.5, at(0.05)), polar(a, r * 0.76, at(0.05)), r * 0.03, 5);
    }
    this.skin('nozzle', [[r * 0.3, at(0.36)], [r * 0.24, at(0.43)], [r * 0.4, at(0.5)], [r * 0.6, at(0.62)], [r * 0.7, at(0.7)]], x, y, seg);
    this.add('hot', new THREE.CircleGeometry(r * 0.245, 24), [x, y, at(0.44)]);
    const coils = [[0.5, 0.52, 0.05], [0.64, 0.74, 0.055], [0.8, 0.9, 0.06], [1, 1, 0.068]].map(([t, R, w]) => [R * r - w * r * 0.5, at(t) - (t === 1 ? w * r : 0), w * r]);
    coils.forEach(([R, z, w], j) => { this.ring('gold', R, w, z, x, y, seg, fine ? 12 : 6); if (fine || j % 3 === 0) this.ring('hot', R - w, w * 0.22, z, x, y, seg, fine ? 4 : 3); });
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; coils.forEach(([R, z, w], j) => {
      this.box('dark', w * 2.7, w * 1.8, w * 2.5, ...polar(a, R, z), [0, 0, a]);
      if (j) this.bar('metal', polar(a, coils[j - 1][0] + coils[j - 1][2], coils[j - 1][1]), polar(a, R + w, z), w * 0.42, fine ? 6 : 5);
    }); }
    (this.engines ||= []).push([x, y, z1, r]);
    return this;
  }
  build(mats) {
    const g = new THREE.Group();
    for (const [m, list] of Object.entries(this.parts)) g.add(new THREE.Mesh(mergeGeometries(list), mats[m]));
    return g;
  }
}
const wing = (pts, t, n = 2) => { // contorno en planta (x, z), con espesor
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: t * 0.35, bevelThickness: t * 0.35, bevelSegments: n }).rotateX(-Math.PI / 2);
};
const flip = (pts) => pts.map(([x, z]) => [-x, z]);
/** Radiador en planta (x, z) con caños y nervios, girado `tilt` alrededor de Z y corrido a (X, Y) */
function radiator(k, pts, t, tilt, r, X = 0, Y = 0, mat = 'radiator') {
  const c = Math.cos(tilt), s = Math.sin(tilt), at = ([x, z], y = 0) => [X + x * c - y * s, Y + x * s + y * c, z];
  k.add(mat, wing(pts, t, 1), [X + t / 2 * s, Y - t / 2 * c, 0], [0, 0, tilt]);
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; k.bar('metal', at(p), at(q), r, 6); k.add('metal', new THREE.SphereGeometry(r, 6, 5), at(p)); });
  const [a, b, d, e] = pts; // caños colectores entre la raíz y la punta
  for (const f of [0.25, 0.5, 0.75]) for (const v of [-1, 1]) k.bar('metal', at([a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f], v * t), at([b[0] + (d[0] - b[0]) * f, b[1] + (d[1] - b[1]) * f], v * t), r * 0.45, 4);
}

// ------------------------------------------------------------------ módulos
// Todo se arma en coordenadas de cubierta (piso en y = 0, proa hacia −z) y al final se corre al centro de la nave.
let fine = 1; // las naves grandes llevan curvas con menos lados
const sides = (n) => (fine < 1 && n > 12 ? Math.round(n * fine / 2) * 2 : n);
const cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, sides(n)), pill = (r, h, c, n) => new THREE.CapsuleGeometry(r, h, fine < 1 ? c >> 1 : c, sides(n));
const ball = (r, w, h, ...o) => new THREE.SphereGeometry(r, sides(w), fine < 1 ? Math.max(6, Math.round(h * 0.7)) : h, ...o), tor = (R, r, a, b, arc) => new THREE.TorusGeometry(R, r, fine < 1 ? Math.min(a, 5) : a, sides(b), arc);
const OUT = 0.14, IN = -0.05, TOP = 3.1, WALL = 2.5; // cuánto sobresale una cara libre, cuánto se retira una junta, techo
const pose = (g, m) => { g.setAttribute('position', new THREE.Float32BufferAttribute(m, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(m.length / 3 * 2), 2)); g.computeVertexNormals(); return g; };
/** Cuerpo por niveles: [y, x0, x1, z0, z1]. cut: ochava de cada esquina (−−, +−, ++, −+) */
function prism(k, mat, levels, cut = [0, 0, 0, 0], caps = 3) {
  const rings = levels.map(([y, x0, x1, z0, z1]) => [[x0, z0 + cut[0]], [x0 + cut[0], z0], [x1 - cut[1], z0], [x1, z0 + cut[1]], [x1, z1 - cut[2]], [x1 - cut[2], z1], [x0 + cut[3], z1], [x0, z1 - cut[3]]].map(([x, z]) => [x, y, z])), pos = [];
  const tri = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-7) pos.push(...a, ...b, ...c); };
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < 8; j++) { const n = (j + 1) % 8, A = rings[i - 1], B = rings[i]; tri(A[j], B[j], B[n]); tri(A[j], B[n], A[n]); }
  for (let j = 1; j < 7; j++) { if (caps & 1) tri(rings[0][0], rings[0][j], rings[0][j + 1]); if (caps & 2) { const R = rings.at(-1); tri(R[0], R[j + 1], R[j]); } }
  return k.add(mat, pose(new THREE.BufferGeometry(), pos));
}
/** Cuerpo de costillas: medias secciones [[x, y], …] a distintas z, espejadas */
function loft(k, mat, rings, from) {
  for (let i = 1; i < rings.length; i++) for (let j = 1; j < rings[i][1].length; j++) for (const s of [1, -1]) {
    const [za, A] = rings[i - 1], [zb, B] = rings[i], p = [[s * A[j - 1][0], A[j - 1][1], za], [s * A[j][0], A[j][1], za], [s * B[j][0], B[j][1], zb], [s * B[j - 1][0], B[j - 1][1], zb]];
    k.pane(mat, p.slice(0, 3), from); k.pane(mat, [p[0], p[2], p[3]], from);
  }
}
const HOOP = { cabina: 'accent', sala: 'metal', bodega: 'accent', motor: 'dark', tanque: 'gold', hangar: 'accent', soporte: 'oxy' };
const DOCKED = (r) => r.type === 'bodega' || r.type === 'hangar';
/** Sube piezas ya agregadas a la altura de su piso. Se usa: const up = lift([kits]); …agregar…; up(alto) */
const lift = (kits) => { const was = kits.map((k) => Object.fromEntries(Object.entries(k.parts).map(([m, l]) => [m, l.length]))); return (h) => { if (h) kits.forEach((k, i) => { for (const m in k.parts) for (const g of k.parts[m].slice(was[i][m] || 0)) g.translate(0, h, 0); }); }; };
/** Contexto de una sala: centro, vecinos y medidas de sus cuatro caras. L, R, F, B: true si la cara está libre */
function frame(deck, r) {
  const x = 5 * colOf(r), z = 5 * r.j, has = (a, b) => !!deck.room(r.i + a, r.j + b);
  const f = { r, x, z, L: !has(-1, 0), R: !has(1, 0), F: !has(0, -1), B: !has(0, 1), deep: DOCKED(r) ? -0.42 : -0.72 };
  /** Contorno a cierta altura: e lo que se mete en cada cara libre, s en cada junta */
  f.at = (y, e, s = e * 0.3) => [y, x - WALL - (f.L ? OUT - e : IN - s), x + WALL + (f.R ? OUT - e : IN - s), z - 0.5 - (f.F ? OUT - e : IN - s), z + 4.5 + (f.B ? OUT - e : IN - s)];
  f.cut = [f.L && f.F, f.R && f.F, f.R && f.B, f.L && f.B].map((v) => (v ? 0.28 : 0));
  f.sides = [[-1, f.L], [1, f.R]].filter((s) => s[1]).map((s) => s[0]);
  return f;
}

/** Cáscara presurizada común: panza oscura, paredes, techo biselado y aros en las puntas */
function shell(k, f, z0 = null) {
  const { x, z, deep } = f, cab = z0 !== null, lv = (y, e, s) => { const l = f.at(y, e, s); if (cab) l[3] = z0; return l; }, cut = cab ? [0, 0, f.cut[2], f.cut[3]] : f.cut;
  prism(k, 'keel', [lv(deep, 0.6, 0.12), lv(-0.28, 0.12, 0.04), lv(-0.02, 0.05, 0.03)], cut);
  const prow = (l, d) => { if (f.F && !cab) l[3] -= d; return l; }; // frente libre: una cuña baja que corta el polvo
  prism(k, 'hull', [prow(lv(0, 0, 0), 0.05), prow(lv(0.75, 0, 0), 0.4), prow(lv(1.5, 0, 0), 0.34), lv(2.4, 0, 0), lv(2.78, 0.2, 0.05), lv(TOP, 0.62, 0.18)], cut, 2);
  // Aros: siguen el perfil en las dos puntas del módulo y tapan las juntas de las placas
  const hoop = (a, b) => {
    const p = (y, e, s, o = 0.06) => { const l = f.at(y, e, s); l[3] = a; l[4] = b; if (f.L) l[1] -= o; if (f.R) l[2] += o; return l; };
    prism(k, HOOP[f.r.type], [p(0.02, 0, 0), p(2.42, 0, 0), p(2.82, 0.2, 0.05), p(TOP + 0.07, 0.6, 0.16)]);
    prism(k, 'dark', [p(deep - 0.05, 0.58, 0.12), p(-0.3, 0.1, 0.04), p(0, 0.02, 0.02)]);
  };
  if (!cab) hoop(z - 0.28, z - 0.06); hoop(z + 4.06, z + 4.28);
  for (const s of f.sides) if (!cab) for (const [u, y, r, m] of [[2.6, -0.34, 0.07, 'metal'], [2.46, -0.52, 0.05, 'dark']]) k.bar(m, [x + s * u, y, z - (f.F ? 0.15 : 0.5)], [x + s * u, y, z + (f.B ? 4.15 : 4.5)], r, 8); // caños de la quilla
  const joint = (i, j, a, b) => prism(k, 'dark', [[deep + 0.1, 0.62], [-0.28, 0.26], [0, 0.1, 0.05], [0.75, 0.1, 0.4], [1.5, 0.1, 0.34], [2.4, 0.1], [2.77, 0.3], [TOP - 0.17, 0.72]].map(([y, e, d = 0]) => { const l = f.at(y, i === 1 && y >= 0 && y < 2.8 ? e - 0.13 : e, 0); if (i === 1 && f.F && f.right?.F) l[3] -= d; l[i] = a; l[j] = b; return l; }));
  // Juntas con las salas de atrás y del costado: fuelle hundido y trabas
  if (!f.B) {
    joint(3, 4, z + 4.35, z + 4.65);
    for (const u of [-1, 1]) k.box('metal', 0.34, 0.1, 0.5, x + u * 1.2, TOP, z + 4.5);
    for (const s of f.sides) if (f.back && (s < 0 ? f.back.L : f.back.R)) for (const y of [0.35, 2.15]) k.box('metal', 0.1, 0.26, 0.46, x + s * 2.64, y, z + 4.5).box('dark', 0.13, 0.12, 0.14, x + s * 2.65, y, z + 4.5);
  }
  if (!f.R) { joint(1, 2, x + 2.35, x + 2.65); for (const u of [0.9, 3.1]) k.box('metal', 0.5, 0.1, 0.34, x + 2.5, TOP, z + u); }
}
/** Ojo de buey sobre una pared lateral */
function porthole(k, s, x, y, z) {
  const r = [0, 0, Math.PI / 2];
  k.add('dark', cyl(0.4, 0.4, 0.1, 24), [x + s * 0.02, y, z], r).add('metal', tor(0.34, 0.055, 8, 24), [x + s * 0.08, y, z], [0, Math.PI / 2, 0]).add('lit', cyl(0.28, 0.28, 0.12, 24), [x + s * 0.02, y, z], r);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.box('dark', 0.05, 0.045, 0.045, x + s * 0.14, y + Math.sin(a) * 0.34, z + Math.cos(a) * 0.34); }
}
/** Costados libres: ojos de buey y, en el medio, el panel por donde se amplía la nave */
function walls(k, f) {
  for (const s of f.sides) {
    const X = f.x + s * (WALL + OUT), z = f.z + 2, B = f.r.type === 'bodega';
    for (const u of [1, 3]) porthole(k, s, X, 1.5, f.z + u);
    k.box('dark', 0.06, 2.24, 1.12, X, 1.16, z).box('hull', 0.1, 2.06, 0.94, X, 1.16, z); // tapa abulonada
    for (const v of [-1, 1]) { for (const y of [0.14, 2.18]) k.box('accent', 0.13, 0.16, 0.26, X + s * 0.01, y, z + v * 0.38); k.bar('metal', [X + s * 0.1, 0.75, z + v * 0.3], [X + s * 0.1, 1.55, z + v * 0.3], 0.022); }
    k.box('dark', 0.12, 0.05, 0.7, X, 1.16, z);
    if (B) for (const y of [0.1, 2.3]) k.box('dark', 0.12, 0.12, 4, X, y, z).box('metal', 0.15, 0.05, 4, X, y, z); // correderas del portón
    for (const u of [0.55, 3.45]) if (B) k.box('accent', 0.08, 0.5, 0.72, X, 0.45, f.z + u).box('dark', 0.1, 0.08, 0.6, X, 0.45, f.z + u); else { k.box('dark', 0.07, 0.42, 0.62, X, 0.48, f.z + u); for (let i = 0; i < 3; i++) k.box('metal', 0.09, 0.04, 0.54, X + s * 0.01, 0.36 + i * 0.12, f.z + u); }
  }
  if (f.F) { // frente libre: faros y pasamanos
    for (const u of [-1.5, 1.5]) k.box('dark', 0.7, 0.26, 0.2, f.x + u, 1.12, f.z - 0.98).box('lit', 0.52, 0.12, 0.05, f.x + u, 1.12, f.z - 1.08);
    k.box('accent', 1.6, 0.16, 0.12, f.x, 1.12, f.z - 0.99).bar('metal', [f.x - 1.1, 1.95, f.z - 0.93], [f.x + 1.1, 1.95, f.z - 0.93], 0.028); for (const u of [-1.1, 0, 1.1]) k.bar('metal', [f.x + u, 1.95, f.z - 0.93], [f.x + u, 1.95, f.z - 0.72], 0.022);
  }
  if (f.B && f.r.type !== 'motor') {
    const Z = f.z + 4.5 + OUT, { x } = f;
    if (f.r.type === 'bodega') { // portón de carga
      k.box('dark', 3.5, 2.34, 0.08, x, 1.2, Z).box('accent', 3.2, 2.1, 0.14, x, 1.2, Z); for (let i = 0; i < 7; i++) k.box('dark', 3.1, 0.05, 0.18, x, 0.3 + i * 0.3, Z); for (const u of [-1.68, 1.68]) k.box('metal', 0.14, 2.4, 0.2, x + u, 1.2, Z); k.box('lit', 0.5, 0.07, 0.12, x, 2.46, Z + 0.02);
    } else { // esclusa, escalera y rejillas
      const r = [Math.PI / 2, 0, 0]; k.add('dark', cyl(0.86, 0.86, 0.12, 28), [x, 1.15, Z], r).add('hull', cyl(0.72, 0.72, 0.2, 28), [x, 1.15, Z], r).ring('metal', 0.79, 0.05, Z + 0.07, x, 1.15, 28, 6).add('lit', cyl(0.16, 0.16, 0.22, 16), [x, 1.4, Z], r).bar('accent', [x - 0.25, 0.85, Z + 0.14], [x + 0.25, 0.85, Z + 0.14], 0.03);
      for (const s of [-1, 1]) { k.box('dark', 0.8, 0.7, 0.08, x + s * 1.6, 0.6, Z); for (let i = 0; i < 4; i++) k.box('metal', 0.7, 0.05, 0.12, x + s * 1.6, 0.36 + i * 0.16, Z); }
      for (let i = 0; i < 6; i++) k.bar('metal', [x + 1.35, 1.2 + i * 0.3, Z + 0.16], [x + 1.85, 1.2 + i * 0.3, Z + 0.16], 0.022); for (const u of [1.35, 1.85]) k.bar('metal', [x + u, 1.1, Z + 0.16], [x + u, 2.8, Z + 0.16], 0.026);
    }
  }
}

// Lo propio de cada sala. k: estructura · P: piezas desmontables · f: contexto · n: cuántas de ese tipo hay antes
const BUILD = {
  cabina(_, P, f) {
    const k = P.cabina, O = [0, 1, 1]; shell(k, f, 2.2);
    // Morro facetado, siempre por debajo de la línea de visión del piloto
    const ring = [[-0.5, [[0, 0.72], [2.1, 0.72], [2.64, 0.42], [2.64, 0], [1.95, -0.72], [0, -0.72]]], [-1.75, [[0, 0.36], [1.7, 0.36], [2.12, 0.14], [2.12, -0.14], [1.55, -0.64], [0, -0.64]]], [-2.8, [[0, 0.02], [1, 0.02], [1.24, -0.1], [1.24, -0.22], [0.95, -0.46], [0, -0.46]]]];
    loft(k, 'hull', ring.map(([z, p]) => [z, p.slice(0, 4)]), [0, -0.2, -1]); loft(k, 'keel', ring.map(([z, p]) => [z, p.slice(3)]), [0, -0.2, -1]);
    k.box('dark', 2.1, 0.34, 0.12, 0, -0.2, -2.82).box('metal', 1.5, 0.05, 0.1, 0, -0.1, -2.88); for (const s of [-1, 1]) k.add('metal', cyl(0.13, 0.13, 0.12, 16), [s * 0.72, -0.24, -2.88], [Math.PI / 2, 0, 0]).add('lit', cyl(0.1, 0.1, 0.14, 16), [s * 0.72, -0.24, -2.89], [Math.PI / 2, 0, 0]);
    k.add('dark', ball(0.2, 16, 10), [0, -0.28, -2.88]).bar('metal', [0.25, -0.22, -2.85], [0.25, -0.2, -3.7], 0.018); // cámara y sonda de aire
    for (const s of [-1, 1]) {
      const m = (list) => list.map(([x, y, z]) => [s * x, y, z]), W = 2.64;
      // Costado con su ventana, panza y hombro
      for (const p of [[[W, 0, -0.5], [W, 0.9, -0.5], [W, 0.9, 2.2], [W, 0, 2.2]], [[W, 2.1, -0.5], [W, 2.4, -0.5], [W, 2.4, 2.2], [W, 2.1, 2.2]], [[W, 0.9, -0.5], [W, 2.1, -0.5], [W, 2.1, 0.2], [W, 0.9, 0.2]], [[W, 0.9, 1.8], [W, 2.1, 1.8], [W, 2.1, 2.2], [W, 0.9, 2.2]], [[W, 2.4, 1.2], [W, 2.4, 2.2], [2.44, 2.78, 2.2], [2.44, 2.78, 1.2]], [[2.44, 2.78, 1.2], [2.44, 2.78, 2.2], [2.02, TOP, 2.2], [2.02, TOP, 1.2]], [[2.05, 2.5, -0.5], [W, 2.4, -0.5], [2.44, 2.78, 1.2]], [[W, 2.4, -0.5], [W, 2.4, 1.2], [2.44, 2.78, 1.2]], [[2.05, 2.5, -0.5], [2.44, 2.78, 1.2], [2.02, TOP, 1.2]], [[2.2, 0.68, -0.66], [W, 0.68, -0.5], [W, 2.4, -0.5], [2.05, 2.5, -0.5]], [[0.8, 2.55, -0.75], [2.05, 2.5, -0.5], [2.02, TOP, 1.2]]]) k.pane('hull', m(p), O);
      k.pane('keel', m([[W, 0, -0.5], [W, 0, 2.2], [1.95, -0.72, 2.2], [1.95, -0.72, -0.5]]), O);
      const g = [[0.95, 0.56, -1.2], [2.2, 0.66, -0.66], [2.05, 2.5, -0.5], [0.8, 2.55, -0.75]], v = [[W, 0.9, 0.2], [W, 2.1, 0.2], [W, 2.1, 1.8], [W, 0.9, 1.8]];
      k.pane('glass', m(g), O).pane('glass', m(v), O);
      for (const q of [g, v]) q.forEach((p, i) => { const [a, b] = m([p, q[(i + 1) % 4]]); k.bar('dark', a, b, 0.05, 8).add('dark', ball(0.05, 8, 6), a); });
      k.bar('dark', [0, 0.56, -1.2], [s * 0.95, 0.56, -1.2], 0.05, 8).bar('dark', [0, 2.55, -0.75], [s * 0.8, 2.55, -0.75], 0.05, 8);
      k.bar('metal', [s * 2.74, 0.45, -0.3], [s * 2.74, 0.45, 2], 0.024); for (const z of [-0.3, 0.85, 2]) k.bar('metal', [s * 2.74, 0.45, z], [s * W, 0.45, z], 0.02);
      k.pane('accent', m([[2.65, 0.1, -0.5], [2.65, 0.28, -0.5], [2.65, 0.28, 2.2], [2.65, 0.1, 2.2]]), O).box('lit', 0.42, 0.08, 0.06, s * 0.5, 2.66, -0.7).box('dark', 0.6, 0.16, 0.14, s * 0.5, 2.67, -0.64);
    }
    k.pane('glass', [[-0.95, 0.56, -1.2], [0.95, 0.56, -1.2], [0.8, 2.55, -0.75], [-0.8, 2.55, -0.75]], O);
    k.pane('hull', [[-0.8, 2.55, -0.75], [0.8, 2.55, -0.75], [2.02, TOP, 1.2], [-2.02, TOP, 1.2]], O).pane('hull', [[-2.02, TOP, 1.2], [2.02, TOP, 1.2], [2.02, TOP, 2.2], [-2.02, TOP, 2.2]], O).pane('keel', [[-1.95, -0.72, -0.5], [1.95, -0.72, -0.5], [1.95, -0.72, 2.2], [-1.95, -0.72, 2.2]], O);
    // Detalles del morro: tapas de propulsores, franja y rejillas
    for (const s of [-1, 1]) { k.pane('accent', [[s * 1.3, 0.51, -1.35], [s * 1.52, 0.51, -1.35], [s * 1.12, 0.205, -2.3], [s * 0.9, 0.205, -2.3]].map(([x, y, z]) => [x, 0.72 - (-0.5 - z) * 0.288 * (z < -1.75 ? 1.01 : 1) + 0.012 + (z < -1.75 ? -0.02 : 0), z]), O); for (let i = 0; i < 3; i++) k.add('dark', cyl(0.07, 0.07, 0.1, 12), [s * (2.12 - i * 0.02), 0.03, -1.9 + i * 0.26], [0, 0, Math.PI / 2]); }
    // Interior que se ve por los vidrios
    k.box('inner', 5, 0.04, 2.7, 0, 0, 0.85).box('inner', 4.9, 2.62, 0.04, 0, 1.31, 2.17).box('inner', 4, 0.62, 0.7, 0, 0.33, -0.05).box('dark', 4, 0.06, 0.74, 0, 0.66, -0.05);
    for (const u of [-1.15, 0, 1.15]) k.box('dark', 0.8, 0.3, 0.05, u, 0.78, -0.05, [-0.6, 0, 0]).box('screen', 0.7, 0.22, 0.02, u, 0.79, -0.01, [-0.6, 0, 0]);
    for (const s of [-1, 1]) k.box('dark', 1, 1.7, 0.05, s * 1.6, 1.4, 2.13).box('screen', 0.5, 0.3, 0.03, s * 1.5, 1.7, 2.1).box('lit', 1.4, 0.05, 0.05, s * 0.9, 2.5, 2.1);
    // Botellones de oxígeno, en su cuna del techo
    const o = P.oxigeno, zs = [1.85, 2.72, 3.59]; _.box('dark', 2.1, 0.06, 2.8, 0, TOP + 0.05, 2.72); for (const z of zs) for (const s of [-1, 1]) _.add('metal', tor(0.24, 0.04, 6, 18), [s * 0.5, TOP + 0.14, z], [Math.PI / 2, 0, 0]);
    for (const z of zs) for (const s of [-1, 1]) o.add('oxy', ball(0.4, 24, 16), [s * 0.5, TOP + 0.47, z]).ring('metal', 0.403, 0.018, z, s * 0.5, TOP + 0.47, 24, 5).bar('metal', [s * 0.5, TOP + 0.86, z], [0, TOP + 0.93, z], 0.022);
    o.bar('metal', [0, TOP + 0.93, zs[0]], [0, TOP + 0.93, 4.0], 0.032, 8).bar('metal', [0, TOP + 0.93, 4], [0, TOP, 4.05], 0.032, 8).box('accent', 0.16, 0.16, 0.16, 0, TOP + 0.93, 3.98);
    for (const s of [-1, 1]) _.rcs(s * 2.42, 2.82, 3.3, 0.24, s);
    _.bar('metal', [1.62, TOP, 1.5], [1.62, TOP + 1.7, 1.75], 0.02).bar('metal', [1.62, TOP, 1.9], [1.62, TOP + 1.2, 2.05], 0.016).box('dark', 0.2, 0.12, 0.7, 1.62, TOP + 0.05, 1.7);
    P.anchors.cabina = [0, 2.75, -0.9]; P.anchors.oxigeno = [0, TOP + 0.95, 2.7];
  },
  sala(k, P, f, n) { // aire acondicionado, ductos y chimeneas
    const { x, z } = f, m = (f.r.i + f.r.j) % 2 ? -1 : 1, X = (u) => x + u * m; // alterna el lado para que no se repita
    k.box('dark', 1.62, 0.1, 2.5, X(-0.62), TOP + 0.05, z + 1.75).box('hull', 1.5, 0.52, 2.36, X(-0.62), TOP + 0.34, z + 1.75);
    for (const u of [1.18, 2.32]) { k.add('dark', cyl(0.47, 0.47, 0.1, 24), [X(-0.62), TOP + 0.63, z + u]).add('metal', tor(0.47, 0.035, 6, 24), [X(-0.62), TOP + 0.68, z + u], [Math.PI / 2, 0, 0]).add('metal', cyl(0.1, 0.1, 0.08, 12), [X(-0.62), TOP + 0.7, z + u]); for (let i = 0; i < 5; i++) k.box('metal', 0.38, 0.02, 0.1, X(-0.62) + Math.cos(i * 1.2566) * 0.26, TOP + 0.69, z + u + Math.sin(i * 1.2566) * 0.26, [0, -i * 1.2566, 0]); }
    for (let i = 0; i < 6; i++) k.box('dark', 1.54, 0.05, 0.06, X(-0.62), TOP + 0.2 + i * 0.06, z + 0.57 + 0);
    k.box('metal', 0.42, 0.34, 2.9, X(0.7), TOP + 0.2, z + 2.1).box('metal', 0.9, 0.3, 0.36, X(0.2), TOP + 0.2, z + 2.6); for (let i = 0; i < 4; i++) k.box('dark', 0.48, 0.4, 0.07, X(0.7), TOP + 0.2, z + 0.85 + i * 0.85);
    for (const [u, h] of [[3.42, 0.85], [3.8, 0.6]]) k.add('hull', cyl(0.14, 0.16, h, 14), [X(-0.9), TOP + h / 2, z + u]).add('dark', cyl(0.19, 0.19, 0.1, 14), [X(-0.9), TOP + h, z + u]);
    if (n % 2 === 0) { // antena de alta ganancia
      const p = [X(1.35), TOP + 1.3, z + 1.3]; k.box('dark', 0.36, 0.14, 0.36, p[0], TOP + 0.06, p[2]).bar('metal', [p[0], TOP, p[2]], p, 0.05, 10).add('hull', ball(0.95, 28, 7, 0, 6.2832, 0, 0.8), [p[0], p[1] + 1.05, p[2] - 0.45], [Math.PI - 0.5, 0, 0]);
      k.bar('metal', [p[0], p[1] + 0.15, p[2]], [p[0], p[1] + 0.95, p[2] - 0.42], 0.018).add('dark', ball(0.07, 10, 8), [p[0], p[1] + 0.95, p[2] - 0.42]);
    } else k.add('dark', cyl(0.42, 0.42, 0.12, 24), [X(1.4), TOP + 0.05, z + 1.5]).add('hull', cyl(0.34, 0.34, 0.18, 24), [X(1.4), TOP + 0.06, z + 1.5]).bar('accent', [X(1.25), TOP + 0.2, z + 1.5], [X(1.55), TOP + 0.2, z + 1.5], 0.025);
  },
  bodega(k, P, f, n) { // contenedores trabados sobre rieles
    const { x, z } = f; for (const u of [-1.3, -0.34, 0.34, 1.3]) k.box('dark', 0.12, 0.12, 3.9, x + u, TOP + 0.05, z + 2.05);
    for (const v of [0.35, 2.05, 3.75]) { k.box('metal', 3, 0.07, 0.12, x, TOP + 0.05, z + v); for (const u of [-1.62, 0, 1.62]) k.box('accent', 0.12, 0.26, 0.2, x + u, TOP + 0.1, z + v); }
    const tall = n % 3 === 1; P.bodega.crate(1.42, 1.15, 3.4, x - 0.79, TOP + 0.71, z + 2.05, 0, n % 2 ? 'hull' : 'accent');
    if (tall) for (const v of [1.15, 2.95]) P.bodega.crate(1.42, 1.15, 1.6, x + 0.79, TOP + 0.71, z + v, 0, v < 2 ? 'accent' : 'oxy'); else P.bodega.crate(1.42, 1.15, 3.4, x + 0.79, TOP + 0.71, z + 2.05, 0, n % 2 ? 'oxy' : 'hull');
    P.anchors.bodega ||= [x, TOP + 1.35, z + 2];
  },
  tanque(k, P, f) { // esfera hundida en el techo, con cuatro auxiliares
    const { x, z } = f, c = [x, TOP + 0.35, z + 2], t = P.tanque;
    k.add('dark', cyl(1.72, 1.86, 0.3, 36), [x, TOP + 0.12, z + 2]).add('metal', tor(1.7, 0.07, 6, 36), [x, TOP + 0.28, z + 2], [Math.PI / 2, 0, 0]);
    t.add('gold', ball(1.6, 40, 16, 0, 6.2832, 0, 1.75), c).add('metal', cyl(0.34, 0.4, 0.16, 20), [x, c[1] + 1.62, z + 2]).add('dark', cyl(0.16, 0.16, 0.3, 14), [x, c[1] + 1.72, z + 2]).add('hull', tor(1.225, 0.06, 6, 40), [x, c[1] + 1.05, z + 2], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.3927; let p = null; for (const e of [0.12, 0.45, 0.8, 1.12, 1.38]) { const q = [x + Math.cos(a) * 1.64 * Math.cos(e), c[1] + 1.64 * Math.sin(e), z + 2 + Math.sin(a) * 1.64 * Math.cos(e)]; if (p) t.bar('metal', p, q, 0.035, 5); p = q; } }
    for (const [u, v] of [[-1.55, 0.35], [1.55, 0.35], [1.55, 3.65]]) t.add('gold', ball(0.4, 20, 14), [x + u * 0.92, TOP + 0.4, z + v]).add('metal', tor(0.405, 0.022, 5, 24), [x + u * 0.92, TOP + 0.4, z + v], [Math.PI / 2, 0, 0]);
    P.anchors.tank ||= [x, TOP + 2, z + 2];
  },
  hangar(k, P, f) { // techo plano con grúa plegada, baliza y marca
    const { x, z } = f; k.add('dark', cyl(1.5, 1.56, 0.08, 40), [x, TOP + 0.03, z + 2]).add('accent', new THREE.RingGeometry(1.12, 1.3, 40), [x, TOP + 0.08, z + 2], [-Math.PI / 2, 0, 0]).box('accent', 1.2, 0.02, 0.16, x, TOP + 0.075, z + 2).box('accent', 0.16, 0.02, 1.2, x, TOP + 0.075, z + 2);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.box('lit', 0.12, 0.08, 0.12, x + Math.cos(a) * 1.42, TOP + 0.09, z + 2 + Math.sin(a) * 1.42); }
    k.add('dark', cyl(0.26, 0.32, 0.5, 16), [x + 1.5, TOP + 0.25, z + 3.75]).bar('accent', [x + 1.5, TOP + 0.6, z + 3.75], [x + 1.55, TOP + 0.75, z + 0.7], 0.11, 10).add('dark', ball(0.17, 14, 10), [x + 1.55, TOP + 0.75, z + 0.7]).bar('hull', [x + 1.55, TOP + 0.75, z + 0.7], [x - 0.6, TOP + 0.55, z + 0.38], 0.08, 10).box('metal', 0.34, 0.12, 0.2, x - 0.72, TOP + 0.55, z + 0.38);
  },
  soporte(k, P, f) { // cuatro botellones acostados y su colector
    const { x, z } = f, o = P.oxigeno; for (const v of [0.9, 2.9]) { k.box('dark', 3.2, 0.12, 0.2, x, TOP + 0.06, z + v); for (const u of [-1.55, 1.55]) k.box('accent', 0.12, 0.5, 0.22, x + u, TOP + 0.25, z + v); }
    for (const u of [-1.14, -0.38, 0.38, 1.14]) { o.add('oxy', pill(0.35, 2.3, 6, 20), [x + u, TOP + 0.47, z + 1.9], [Math.PI / 2, 0, 0]).bar('metal', [x + u, TOP + 0.47, z + 3.35], [x + u, TOP + 0.47, z + 3.72], 0.05, 8); for (const v of [0.9, 2.9]) o.ring('metal', 0.36, 0.025, z + v, x + u, TOP + 0.47, 22, 5); }
    o.bar('metal', [x - 1.3, TOP + 0.47, z + 3.72], [x + 1.3, TOP + 0.47, z + 3.72], 0.075, 10).box('accent', 0.22, 0.22, 0.22, x, TOP + 0.47, z + 3.72).bar('metal', [x, TOP + 0.47, z + 3.72], [x, TOP, z + 3.72], 0.06, 8);
  },
  motor(k, P, f, n, deck) { // cápsulas de combustible en el techo; atrás, marco de empuje, motor y radiadores
    const { x, z } = f, t = P.tanque, Z = z + 4.5, m = P.motor, R = 1.9, Y = 1.3;
    for (const s of [-1, 1]) {
      for (const v of [0.95, 3.05]) { k.add('dark', tor(0.76, 0.055, 6, 16, Math.PI), [x + s * 0.82, TOP + 0.86, z + v], [0, 0, Math.PI]).box('metal', 0.9, 0.12, 0.16, x + s * 0.82, TOP + 0.08, z + v); t.ring('metal', 0.715, 0.03, z + v, x + s * 0.82, TOP + 0.86, 28, 5); }
      t.add('gold', pill(0.7, 2.2, 8, 26), [x + s * 0.82, TOP + 0.86, z + 2], [Math.PI / 2, 0, 0]).tube('hull', 0.712, 0.712, z + 1.65, z + 2.35, x + s * 0.82, TOP + 0.86, 28, true).tube('metal', 0.15, 0.2, z - 0.02, z + 0.24, x + s * 0.82, TOP + 0.86, 14).tube('metal', 0.2, 0.15, z + 3.76, z + 4.05, x + s * 0.82, TOP + 0.86, 14).bar('metal', [x + s * 0.82, TOP + 0.86, z + 4], [x + s * 0.82, TOP - 0.1, z + 4.42], 0.07, 8);
    }
    P.anchors.tank2 ||= [x, TOP + 1.6, z + 2];
    k.tube('dark', 2, 1.8, Z, Z + 0.34, x, Y, 36).ring('metal', 1.75, 0.09, Z + 0.34, x, Y, 36, 8); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.39; k.box('accent', 0.32, 0.2, 0.3, x + Math.cos(a) * 1.87, Y + Math.sin(a) * 1.87, Z + 0.24, [0, 0, a]); }
    m.skin('dark', [[0, Z + 0.42], [1.55, Z + 0.42], [1.55, Z + 0.62], [1.1, Z + 0.86], [0, Z + 0.86]], x, Y, 32).fusion(R, Z + 0.6, Z + 5.4, x, Y, deck.count('motor') < 2);
    P.anchors.motor ||= [x, Y + 1.7, Z + 3];
    // Radiadores donde no haya sala ni chorro; si falta lugar, van parados hacia arriba
    const plume = (i, j) => deck.rooms.some((r) => r.type === 'motor' && r.i === i && r.j <= j), busy = (d) => !!deck.room(f.r.i + d, f.r.j + 1) || plume(f.r.i + d, f.r.j);
    const free = [-1, 1].filter((s) => !busy(s)); 
    for (const s of free) {
      const tip = busy(2 * s) || deck.room(f.r.i + 2 * s, f.r.j) ? 4.7 : 6.4, w = [[2.15, Z + 0.7], [tip, Z + 1.7], [tip, Z + 4.5], [2.15, Z + 4]];
      radiator(m, s > 0 ? w : flip(w), 0.07, s * 0.1, 0.045, x, Y); m.bar('metal', [x + s * 1.1, Y, Z + 0.7], [x + s * 2.15, Y + 0.21, Z + 1], 0.07, 8).bar('metal', [x + s * 1.75, Y, Z + 3.9], [x + s * 2.15, Y + 0.21, Z + 3.7], 0.06, 8);
    }
    if (free.length < 2) for (const s of [-1, 1]) if (!free.includes(s)) {
      const w = [[2.15, Z + 0.7], [4.9, Z + 1.6], [4.9, Z + 4.4], [2.15, Z + 4]], a = Math.PI / 2 - s * 0.3, c = Math.cos(a), S = Math.sin(a);
      radiator(m, w, 0.07, a, 0.045, x, Y); for (const v of [1, 3.7]) m.bar('metal', [x + c * 1.5, Y + S * 1.5, Z + v], [x + c * 2.15, Y + S * 2.15, Z + v], 0.065, 8);
    }
    for (const s of f.sides) k.rcs(x + s * 2.42, 2.82, z + 0.55, 0.24, s);
  },
};

/** Radiadores de sala (room.rad: 0, 1 o 2): alas paradas en el borde del techo, apenas abiertas; no salen de su módulo ni tocan lo que hay arriba */
function coolers(k, f) {
  const n = Math.min(2, f.r.rad | 0), cab = f.r.type === 'cabina', [a, b] = cab ? [2.35, 4.1] : [0.3, 3.85], first = f.R || !f.L ? 1 : -1;
  for (const s of [first, -first].slice(0, n)) {
    const X = f.x + s * 1.93, Y = TOP + 0.42, t = Math.PI / 2 - s * 0.17, c = Math.cos(t), S = Math.sin(t), A = f.z + a, B = f.z + b, H = 1.95; radiator(k, [[0, A], [H, A + 0.16], [H, B - 0.16], [0, B]], 0.05, t, 0.034, X, Y, 'cooler');
    for (let i = 1; i < 7; i++) { const z = A + (B - A) * i / 7; k.bar('metal', [X + c * 0.05, Y + S * 0.05, z], [X + c * (H - 0.05), Y + S * (H - 0.05), z], 0.02, 5); }
    for (const z of [A + 0.35, B - 0.35]) k.box('dark', 0.24, 0.12, 0.3, X, TOP + 0.05, z).bar('metal', [X, TOP + 0.05, z], [X, Y, z], 0.045, 8).add('accent', cyl(0.075, 0.075, 0.2, 14), [X, Y, z], [Math.PI / 2, 0, 0]); k.bar('metal', [X, Y - 0.12, A + 0.35], [X, Y - 0.12, B - 0.35], 0.032, 8);
  }
}

/** Lo que agregan las mejoras y las etapas del motor estelar */
function extras(k, P, deck, up, star) {
  const E = P.motor.engines || [], K = P.motor, polar = (x, y, a, R, z) => [x + Math.cos(a) * R, y + Math.sin(a) * R, z];
  if (up.tanque) for (const s of [-1, 1]) for (const z of [2.2, 3.1]) k.add('oxy', ball(0.36, 20, 14), [s * 2.72, 1.1, z]).ring('dark', 0.37, 0.035, z, s * 2.72, 1.1, 20, 5); // botellones a los lados de la cabina
  for (const [x, y, z, r] of E) {
    if (up.motor) for (const s of [-1, 1]) { const p = polar(x, y, s > 0 ? 0.6 : Math.PI - 0.6, r * 1.02, z - r * 1.9); K.add('gold', pill(r * 0.17, r * 0.7, 6, 14), p, [Math.PI / 2, 0, 0]).bar('metal', p, polar(x, y, s > 0 ? 0.6 : Math.PI - 0.6, r * 0.5, z - r * 1.6), 0.035, 6); } // depósitos del inyector
    const R = r * 1.14, a = z - r * 0.5, b = z + r * 1.9, at = (t) => a + (b - a) * t;
    if (star > 0) { for (const t of [0, 0.5, 1]) K.ring('metal', R, r * 0.045, at(t), x, y, sides(36), 6); for (let i = 0; i < 8; i++) { const q = (i + 0.5) * Math.PI / 4; K.bar('metal', polar(x, y, q, R, a), polar(x, y, q, R, b), r * 0.035, 6).bar('dark', polar(x, y, q, R * 0.72, a - r * 0.5), polar(x, y, q, R, a), r * 0.03, 5); if (i % 2) K.bar('metal', polar(x, y, q, R, a), polar(x, y, q + Math.PI / 4, R, at(0.5)), r * 0.02, 5).bar('metal', polar(x, y, q + Math.PI / 4, R, at(0.5)), polar(x, y, q, R, b), r * 0.02, 5); } }
    if (star > 1) for (const t of [0.16, 0.39, 0.62, 0.85]) K.ring('gold', R * 0.96, r * 0.085, at(t), x, y, sides(36), 10).ring('hot', R * 0.96 - r * 0.085, r * 0.018, at(t), x, y, sides(36), 4);
    if (star > 3) for (let i = 0; i < 3; i++) { const q = Math.PI / 2 + (i - 1) * 0.62, p = polar(x, y, q, R + r * 0.2, at(0.28)); K.add('metal', ball(r * 0.2, 18, 12), p).add('gold', tor(r * 0.21, r * 0.03, 6, 18), p, [0, 0, 0]).bar('dark', p, polar(x, y, q, R, at(0.5)), r * 0.03, 5); }
  }
  if (star > 2) { const top = deck.rooms.filter((q) => !deck.room(q.i + LEVEL, q.j) && q.j), r = top.find((q) => q.i === 0 && q.j === 1) || top[0] || deck.rooms[0], z = 5 * r.j + 2.1, up = lift([k]); for (const s of [-1, 1]) k.add('hull', pill(0.42, 1.7, 8, 18), [5 * colOf(r) + s * 0.55, TOP + 0.5, z], [Math.PI / 2, 0, 0]).box('lit', 0.3, 0.02, 0.7, 5 * colOf(r) + s * 0.55, TOP + 0.925, z - 0.4).box('dark', 0.9, 0.16, 0.16, 5 * colOf(r) + s * 0.55, TOP + 0.1, z - 0.7).box('dark', 0.9, 0.16, 0.16, 5 * colOf(r) + s * 0.55, TOP + 0.1, z + 0.7); up(RISE * floorOf(r)); }
}

/** Caños por el techo: corren por el borde de cada columna y cruzan de costado donde hay salas pegadas */
function pipes(k, deck) {
  const bracket = (x, z) => k.box('dark', 0.5, 0.12, 0.12, x, TOP + 0.05, z), Y = TOP + 0.14;
  for (const r of deck.rooms) {
    const up = lift([k]); if (deck.room(r.i, r.j - 1)) continue; let j = r.j; while (deck.room(r.i, j + 1)) j++;
    const a = 5 * r.j + (r.type === 'cabina' ? 2.6 : 0.2), b = 5 * j + 4, x = 5 * colOf(r) - 1.86;
    k.bar('metal', [x - 0.09, Y, a], [x - 0.09, Y, b], 0.065, 8).bar(r.i ? 'accent' : 'oxy', [x + 0.09, Y, a], [x + 0.09, Y, b], 0.05, 8).box('dark', 0.44, 0.24, 0.3, x, TOP + 0.1, a).box('dark', 0.44, 0.24, 0.3, x, TOP + 0.1, b);
    for (let z = a + 1.6; z < b - 0.6; z += 2.4) bracket(x, z); up(RISE * floorOf(r));
  }
  for (const r of deck.rooms) if (deck.room(r.i + 1, r.j)) { const up = lift([k]), x = 5 * colOf(r) + 1.95, z = 5 * r.j + 0.02; k.bar('metal', [x, Y, z], [x + 1.2, Y, z], 0.06, 8).box('dark', 0.24, 0.26, 0.24, x, TOP + 0.1, z); up(RISE * floorOf(r)); }
}

/** Patas: dos por fila elegida, en los bordes de la nave. [{x, z, s, out}]; s = 0: pata recta bajo la panza */
function stance(deck) {
  const all = deck.rooms.filter((r) => floorOf(r) <= 0), rows = new Map(), C = colOf, Y = (r) => RISE * floorOf(r); for (const r of all) rows.set(r.j, [...(rows.get(r.j) || []), r]);
  const last = Math.max(...rows.keys()), gaps = Math.max(1, Math.round(last / 3)), out = [], plume = (i, j, k) => all.some((r) => r.type === 'motor' && C(r) === i && r.j < j && floorOf(r) <= k);
  const edge = (l, s) => l.reduce((a, r) => (s * C(r) > s * C(a) || (C(r) === C(a) && r.i < a.i) ? r : a)); // de las salas más salidas, la de más abajo
  for (const n of new Set(Array.from({ length: gaps + 1 }, (_, q) => Math.round(last * q / gaps)))) {
    const j = [...rows.keys()].reduce((a, q) => (Math.abs(q - n) < Math.abs(a - n) ? q : a)), l = rows.get(j), z = 5 * j + (j === 0 ? 0.6 : j === last ? 2.6 : 2);
    for (const s of [-1, 1]) { const r = edge(l, s); out.push({ x: 5 * C(r) + s * 2.3, y: Y(r), z, s, out: plume(C(r) + s, j, floorOf(r)) ? 0.35 : 1.25 }); }
  }
  for (let n = 0; n < 10; n++) { // alas que quedaron en el aire: otra pata en la sala más lejana
    const far = (r) => Math.min(...out.map((q) => Math.hypot(q.x - 5 * C(r), q.z - 5 * r.j - 2))), able = all.filter((r) => r.type !== 'cabina' && !DOCKED(r) && !deck.room(r.i - LEVEL, r.j)); if (!able.length) break;
    const r = able.reduce((p, q) => (far(q) > far(p) + 0.01 ? q : p)); if (far(r) < 11) break;
    const s = [-1, 1].find((d) => !all.some((q) => q.j === r.j && (C(q) - C(r)) * d > 0)) || 0; out.push({ x: 5 * C(r) + s * 2.3, y: Y(r), z: 5 * r.j + 2, s, out: s && !plume(C(r) + s, r.j, floorOf(r)) ? 1.25 : 0.35 * Math.abs(s) });
  }
  return out;
}
const GROUND = 4.9, FOOT = 1.3 - GROUND, HINGE = -0.35; // origen al suelo; suelo y bisagra en alturas de cubierta
function gearKit(legs, floor) {
  const k = new Kit(), r = 0.13, pad = 0.55;
  for (const { x, y, z, s, out } of legs) {
    const top = [x, s ? y + HINGE : y - 0.6, z], X = x + s * out, foot = [X, floor + 0.12, z], mid = [x + s * out * 0.55, (y + HINGE + floor) / 2, z];
    k.bar('metal', top, mid, r * 1.4, 14).bar('hull', mid, foot, r * 0.95, 14).add('dark', ball(r * 1.75, 14, 10), mid).add('accent', cyl(r * 1.5, r * 1.5, 0.14, 14), [mid[0], mid[1] - 0.02, z]);
    for (const v of [-1, 1]) k.bar('metal', [s ? x - s * 0.15 : x, y - 0.5, z + v * 1.35], mid, r * 0.55, 8);
    k.add('dark', cyl(pad * 0.7, pad, 0.2, 20), [X, floor + 0.1, z]).add('metal', cyl(r * 1.5, r * 2.2, 0.2, 12), [X, floor + 0.26, z]);
  }
  return k;
}
/** Soporte de una sonda: columna corta y dos quijadas que la toman desde arriba. d: punto de acople */
function clamp(k, [x, y, z]) {
  k.box('dark', 1.5, 0.12, 1.5, x, y + 0.29, z).add('metal', cyl(0.34, 0.42, 0.22, 18), [x, y + 0.1, z]).add('accent', tor(0.36, 0.05, 6, 22), [x, y, z], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) k.box('accent', 0.14, 0.4, 0.34, x + s * 0.62, y - 0.02, z, [0, 0, s * 0.35]).box('dark', 0.24, 0.1, 0.36, x + s * 0.5, y - 0.2, z).box('lit', 0.1, 0.05, 0.1, x + s * 0.62, y + 0.22, z + 0.6);
}

/** Motores de aterrizaje: cuatro toberas en la panza, lo más separadas que deja la nave. [[x, y, z, radio]] en alturas de cubierta */
function landers(deck) {
  const low = deck.rooms.filter((r) => floorOf(r) <= 0 && !DOCKED(r) && r !== deck.dock && !deck.room(r.i - LEVEL, r.j)), out = []; if (!low.length) return out;
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) { const r = low.reduce((a, b) => (sx * colOf(b) + sz * b.j * 1.5 > sx * colOf(a) + sz * a.j * 1.5 ? b : a)), x = 5 * colOf(r) + sx * 1.3, z = 5 * r.j + (r.type === 'cabina' ? (sz < 0 ? 0.3 : 1.7) : sz < 0 ? 0.9 : 3.1); if (!out.some((q) => Math.hypot(q[0] - x, q[2] - z) < 1)) out.push([x, RISE * floorOf(r) - 0.72, z, 0.36]); }
  return out;
}
function landerKit(k, [x, y, z, r]) {
  k.add('dark', cyl(r * 1.35, r * 1.5, 0.16, 22), [x, y - 0.06, z]).add('metal', cyl(r * 0.62, r * 0.7, 0.14, 18), [x, y - 0.2, z]).add('nozzle', cyl(r * 0.5, r, 0.42, 26), [x, y - 0.46, z]).add('gold', tor(r * 0.99, 0.03, 8, 28), [x, y - 0.66, z], [Math.PI / 2, 0, 0]).add('burn', new THREE.CircleGeometry(r * 0.94, 24), [x, y - 0.675, z], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78, c = Math.cos(a), s = Math.sin(a); k.bar('metal', [x + c * r * 1.25, y - 0.1, z + s * r * 1.25], [x + c * r * 0.72, y - 0.42, z + s * r * 0.72], 0.028, 7); }
}

const PALE = new THREE.Color(0xc9ccd1), COLD = new THREE.Color(0xb9bcc2), HOT = new THREE.Color(0x4a2f2a);
export const PARTS = ['motor', 'tanque', 'oxigeno', 'bodega', 'cabina'];
let astronaut = null; // un solo piloto para todas las naves: armarlo de nuevo en cada ampliación sería tirar tiempo
/** Piloto a escala real que solo se dibuja de cerca: a más de 60 m no llega a verse por el vidrio */
function seat() {
  const g = new THREE.LOD(), eye = new THREE.Vector3(), me = new THREE.Vector3(); astronaut ||= buildPilot(); g.add(astronaut.clone()); g.name = 'piloto';
  g.update = (cam) => { cam.getWorldPosition(eye); g.getWorldPosition(me); g.children[0].visible = eye.distanceTo(me) < 60 * g.matrixWorld.getMaxScaleOnAxis(); };
  return g;
}

/**
 * Nave armada a partir de su plano: cada sala de `deck` es un módulo. Devuelve un grupo (en metros) con update(potencia, tiempo, patas), heat (0 a 1: temperatura de los radiadores de sala; sin definir, sale de la potencia),
 * las piezas desmontables (parts, anchors, setPart, highlight), docks (acoples de sondas), engines y dispose()
 */
export function buildHull(id, deck = new Deck(id), { up = {}, star = 0 } = {}) {
  const std = (p) => new THREE.MeshStandardMaterial(p), panel = 0.8, soot = { value: new THREE.Vector2(1e6, 1) }, skin = (p, size = panel) => plated(p, size, soot);
  const mats = {
    hull: skin({ color: up.casco ? 0x8f979f : 0xd9d7d0, roughness: up.casco ? 0.7 : 0.55, metalness: 0.15 }), accent: skin({ color: 0xe0801f, roughness: 0.55, metalness: 0.1 }, panel),
    gold: skin({ color: 0xb98a3a, roughness: 0.35, metalness: 0.35 }, panel * 0.6), dark: skin({ color: 0x2a2c31, roughness: 0.7, metalness: 0.2 }, 0),
    keel: skin({ color: 0x5a5e67, roughness: 0.65, metalness: 0.1, emissive: 0x14161b }, panel), metal: skin({ color: 0x8b8f96, roughness: 0.42, metalness: 0.45 }, 0), nozzle: skin({ color: 0x4a4644, roughness: 0.4, metalness: 0.5 }, 0),
    glass: std({ color: 0x9fc4d8, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), oxy: skin({ color: 0x8fb9cf, roughness: 0.4, metalness: 0.15 }, panel),
    inner: std({ color: 0x4b4f57, roughness: 0.85, emissive: 0x8a6a48, emissiveIntensity: 0.28, side: THREE.DoubleSide }), radiator: plated({ color: 0xb9bcc2, roughness: 0.7, metalness: 0.05, emissive: 0xff3a0c, emissiveIntensity: 0 }, 0.5),
    cooler: plated({ color: 0xc9ccd1, roughness: 0.6, metalness: 0.1, emissive: 0xff4a14, emissiveIntensity: 0 }, 0.5),
    lit: new THREE.MeshBasicMaterial({ color: 0xffdf9e }), screen: new THREE.MeshBasicMaterial({ color: 0x5fb4c8 }), hot: new THREE.MeshBasicMaterial({ color: 0x000000 }), burn: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  };
  fine = deck.rooms.length > 18 ? 0.5 : deck.rooms.length > 10 ? 0.65 : 1;
  const kit = new Kit(), P = Object.fromEntries(PARTS.map((n) => [n, new Kit()])), [cx, cz] = deck.center, seen = {}, clamps = [], A = P.anchors = {}; P.motor.engines = [];
  const model = ([x, y, z]) => new THREE.Vector3(x - cx, y - 1.3, z - cz), frames = new Map(deck.rooms.map((r) => [r, frame(deck, r)]));
  for (const [r, f] of frames) {
    f.back = frames.get(deck.room(r.i, r.j + 1)); f.right = frames.get(deck.room(r.i + 1, r.j)); const n = seen[r.type] || 0; seen[r.type] = n + 1; const k = floorOf(r), h = RISE * k, up = lift([kit, ...Object.values(P).filter((p) => p instanceof Kit)]), eng = P.motor.engines.length, was = { ...A };
    if (r.type !== 'cabina') { shell(kit, f); walls(kit, f); } BUILD[r.type](kit, P, f, n, deck); coolers(kit, f);
    if (r.type === 'hangar' || r === deck.dock) {
      for (const s of [-1, 1]) clamps.push([f.x + s * 1.27, h - 0.75, f.z + 2 + s * 1.25]);
      if (r.type === 'hangar') { for (const s of [-1, 1]) kit.box('accent', 0.14, 0.05, 4, f.x + s * 2.0, f.deep - 0.02, f.z + 2).box('accent', 3.9, 0.05, 0.14, f.x, f.deep - 0.02, f.z + 2 + s * 1.95); kit.box('metal', 0.06, 0.05, 3.8, f.x, f.deep - 0.02, f.z + 2); }
    }
    up(h); if (h) { for (const e of P.motor.engines.slice(eng)) e[1] += h; for (const a in A) if (A[a] !== was[a] && A[a]) A[a] = [A[a][0], A[a][1] + h, A[a][2]]; }
  }
  extras(kit, P, deck, up, star); clamps.forEach((d) => clamp(kit, d)); const land = landers(deck); land.forEach((q) => landerKit(kit, q)); pipes(kit, deck); A.tanque = A.tank || A.tank2;
  // Luces de posición en los costados más salidos, y destellos arriba y abajo
  const by = (d) => deck.rooms.reduce((a, r) => (d * colOf(r) > d * colOf(a) || (colOf(r) === colOf(a) && r.j > a.j) ? r : a)), end = deck.rooms.reduce((a, r) => (r.j > a.j ? r : a)), [l, r] = [by(-1), by(1)];
  const lamps = [[5 * colOf(l) - 2.68, 2.5 + RISE * floorOf(l), 5 * l.j + 3.7, 0xff3020], [5 * colOf(r) + 2.68, 2.5 + RISE * floorOf(r), 5 * r.j + 3.7, 0x30ff60], [1.62, TOP + 1.72, 1.75, 0xffffff], [5 * colOf(end), RISE * floorOf(end) - 0.85, 5 * end.j + 0.6, 0xffffff]];

  const group = new THREE.Group(), parts = {}, shift = (g) => { for (const o of g.children) o.geometry.translate(-cx, -1.3, -cz); return g; };
  group.add(...shift(kit.build(mats)).children); for (const n of PARTS) { parts[n] = shift(P[n].build(mats)); parts[n].name = n; group.add(parts[n]); }
  const pilot = seat(); pilot.position.copy(model([0, 1.25, 1.4])); parts.cabina.add(pilot);
  const box = new THREE.Box3(); for (const o of [...group.children, ...PARTS.flatMap((n) => parts[n].children)]) if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); }
  // Tren: plegado, cada pata se junta contra su bisagra (deformación por vértice, así sigue siendo una malla por material)
  const sunk = -RISE * Math.min(0, ...deck.rooms.map(floorOf)), legs = stance(deck), gear = shift(gearKit(legs, FOOT - sunk).build(mats)), pins = legs.map((q) => model([q.x, q.y + HINGE, q.z])); group.add(gear);
  for (const o of gear.children) {
    const p = o.geometry.attributes.position, m = new Float32Array(p.array.length);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let q = pins[0], d = Infinity; for (const c of pins) { const e = (c.x - x) ** 2 + (c.z - z) ** 2; if (e < d) { d = e; q = c; } } m[i * 3] = (q.x - x) * 0.85; m[i * 3 + 1] = (q.y - p.getY(i)) * 0.94; }
    o.geometry.morphAttributes.position = [new THREE.BufferAttribute(m, 3)]; o.geometry.morphTargetsRelative = true; o.updateMorphTargets();
  }
  const engines = P.motor.engines.map(([x, y, z, r]) => ({ x: x - cx, y: y - 1.3, z: z - cz, r })); if (engines.length) soot.value.set(Math.min(...engines.map((e) => e.z)) - 8.5, 7);
  const flame = (r, len, mat) => {
    const g = new THREE.CylinderGeometry(r * 0.1, r * 0.74, len, 20, 8, true);
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.uv.array.length }, (_, i) => (i % 2 ? 1 - (g.attributes.position.getY((i - 1) / 2) + len / 2) / len : 0)), 2));
    const m = new THREE.Mesh(g.translate(0, len / 2, 0).rotateX(Math.PI / 2), mat); m.renderOrder = 5; return m;
  };
  const plume = plumeMaterial(), jets = engines.map(({ x, y, z, r }) => { const m = flame(r, r * 9, plume); m.position.set(x, y, z - r * 0.75); parts.motor.add(m); return m; }); // un chorro por motor; comparten material
  const thrust = plumeMaterial(), feet = land.map(([x, y, z, r]) => { const m = flame(r * 1.75, 8.5, thrust); m.rotation.x = Math.PI / 2; m.position.set(x - cx, y - 0.64 - 1.3, z - cz); group.add(m); return m; });
  // Las dos de posición quedan fijas; las blancas destellan
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true }), lights = [lamps.slice(0, 2), lamps.slice(2)].map((list) => {
    const m = new THREE.Mesh(mergeGeometries(list.map(([x, y, z, c]) => {
      const g = new THREE.SphereGeometry(0.1, 10, 8).translate(x - cx, y - 1.3, z - cz), k = new THREE.Color(c), n = g.attributes.position.count;
      return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [k.r, k.g, k.b][i % 3]), 3));
    })), lamp); group.add(m); return m;
  });
  group.traverse((o) => { o.frustumCulled = false; if (o.material === mats.glass) o.renderOrder = 4; });
  const lens = new Map(); let lit = null; // copias ámbar de los materiales, solo si se resalta algo
  const amber = (m) => {
    if (!lens.has(m)) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.emissive.set(0xffb454); c.emissiveIntensity = 0.24; c.color.lerp(c.emissive, 0.5); lens.set(m, c); }
    return lens.get(m);
  };
  group.spec = { ...(HULLS.find((h) => h.id === id) || HULLS[0]), length: box.max.z - box.min.z, width: box.max.x - box.min.x, ground: GROUND + sunk };
  group.parts = parts; group.docks = clamps.map(model); group.engines = engines; group.deck = deck;
  group.landers = land.length; group.anchors = Object.fromEntries(PARTS.map((n) => [n, model(A[n] || [0, TOP, 2])]));
  group.setPart = (n, on) => { if (parts[n]) parts[n].visible = !!on; };
  group.highlight = (n) => {
    if (lit === (n || null)) return;
    if (lit) for (const o of parts[lit].children) if (o.userData.base) o.material = o.userData.base;
    lit = parts[n] ? n : null;
    if (lit) for (const o of parts[lit].children) if (o.material?.emissive) { o.userData.base = o.material; o.material = amber(o.material); }
  };
  group.update = (power, time, legs = 0, brake = 0) => {
    thrust.uniforms.uPower.value = brake; thrust.uniforms.uTime.value = time; for (const j of feet) j.visible = brake > 0.01; mats.burn.color.setRGB(0.03 + brake * 0.8, 0.02 + brake * 0.8, 0.02 + brake);
    gear.visible = legs > 0.01; for (const o of gear.children) o.morphTargetInfluences[0] = 1 - Math.min(1, legs);
    plume.uniforms.uPower.value = power; plume.uniforms.uTime.value = time; for (const j of jets) j.visible = power > 0.002;
    mats.hot.color.setRGB(0.04 + power * 0.75, 0.025 + power * 0.8, 0.02 + power);
    mats.radiator.emissiveIntensity = 0.4 * power; mats.radiator.color.copy(COLD).lerp(HOT, Math.min(1, power * 3)); // al rojo cuando trabaja
    const heat = group.heat ?? 0.12 + 0.5 * power; mats.cooler.emissiveIntensity = 0.42 * heat * heat + 0.05 * heat; mats.cooler.color.copy(PALE).lerp(HOT, Math.min(1, heat * 1.5)); // temperatura de los radiadores de sala, de 0 a 1
    lights[1].visible = time % 1.6 < 0.09;
  };
  group.dispose = () => { pilot.removeFromParent(); group.traverse((o) => o.geometry?.dispose()); for (const m of [...Object.values(mats), ...lens.values(), plume, thrust, lamp]) m.dispose(); };
  return group;
}
