// Naves. Geometría en metros, a escala real; adelante es −Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** turn: respuesta del casco al girar · thrust: respuesta del motor · speed: factor de velocidad máxima */
export const HULLS = [
  { id: 'colibri', name: 'Colibrí', role: 'Exploradora', length: 17, ground: 2.6, crew: 2, turn: 6, thrust: 4.5, speed: 1,
    text: 'Chica y muy ágil. Ideal para acercarse a lunas y asteroides.', compare: 'El doble de largo que una cápsula Crew Dragon (8 m)' },
  { id: 'hornero', name: 'Hornero', role: 'Nave de trabajo', length: 37, ground: 5.2, crew: 6, turn: 3.2, thrust: 3, speed: 1.15,
    text: 'Tanques, brazos robóticos y lugar para carga. Equilibrada.', compare: 'Tan larga como un transbordador espacial (37 m)' },
  { id: 'condor', name: 'Cóndor', role: 'Larga distancia', length: 109, ground: 21.5, crew: 24, turn: 1.6, thrust: 1.9, speed: 1.4,
    text: 'Anillo habitable giratorio y grandes radiadores. Lenta al girar, la más rápida en línea recta.', compare: 'Tan grande como la Estación Espacial Internacional (109 m)' },
];

/** Placas del casco: tono variable y juntas finas, calculadas desde la posición en el modelo */
export function plated(params, size) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...params });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPanel = { value: size };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying vec3 vObjN; uniform float uPanel;
      float hh(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an = abs(vObjN); vec2 p = an.x > an.y && an.x > an.z ? vObj.zy : an.y > an.z ? vObj.zx : vObj.xy;
        p /= uPanel * vec2(1.6, 1.0); p.x += 0.5 * mod(floor(p.y), 2.0);
        vec2 c = floor(p), f = fract(p), w = fwidth(p) * 0.9 + 0.01;
        vec2 e = smoothstep(vec2(0.0), w, f) * smoothstep(vec2(0.0), w, 1.0 - f);
        float fade = smoothstep(0.7, 0.15, max(fwidth(p.x), fwidth(p.y)));
        diffuseColor.rgb *= mix(1.0, (0.9 + 0.1 * hh(c.xyx)) * mix(0.68, 1.0, e.x * e.y), fade); }`);
  };
  return m;
}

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
      float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.5), flick = 0.92 + 0.08 * sin(uTime * 61.0 + vK * 9.0);
      vec3 c = mix(vec3(0.25, 0.45, 1.0), vec3(0.95, 0.97, 1.0), pow(vK, 4.0));
      gl_FragColor = vec4(c * pow(vK, 1.8) * core * flick * uPower * 1.3, 1.0);
    }`,
});

/** Junta piezas por material para dibujar cada nave con muy pocas llamadas */
export class Kit {
  constructor() { this.parts = {}; }
  add(mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    if (scale[0] * scale[1] * scale[2] < 0) throw new Error('escala negativa');
    (this.parts[mat] ||= []).push(g);
    return this;
  }
  /** Cilindro a lo largo de Z, de z0 (adelante) a z1 (atrás) */
  tube(mat, r0, r1, z0, z1, x = 0, y = 0, seg = 32, open = false) {
    return this.add(mat, new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1, open), [x, y, (z0 + z1) / 2], [Math.PI / 2, 0, 0]);
  }
  bar(mat, a, b, r, seg = 6) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(mat, g, A.addScaledVector(d, 0.5).toArray());
  }
  box(mat, w, h, l, x, y, z, rot) { return this.add(mat, new THREE.BoxGeometry(w, h, l), [x, y, z], rot); }
  truss(mat, half, z0, z1, step, r) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.bar(mat, [x * half, y * half, z0], [x * half, y * half, z1], r);
    for (let z = z0, k = 0; z < z1 - 0.01; z += step, k++) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
      const [p, q] = k % 2 ? [a, b] : [b, a], e = Math.min(z + step, z1);
      this.bar(mat, [p[0] * half, p[1] * half, z], [q[0] * half, q[1] * half, e], r * 0.6);
      this.bar(mat, [a[0] * half, a[1] * half, e], [b[0] * half, b[1] * half, e], r * 0.7);
    }
    return this;
  }
  nozzle(r, z0, z1, x, y) {
    this.tube('dark', r * 0.45, r * 0.6, z0 - r * 0.6, z0, x, y);
    this.add('nozzle', new THREE.LatheGeometry([0, 0.25, 0.5, 0.75, 1].map((t) => new THREE.Vector2(r * (0.5 + 0.5 * t ** 0.6), (z1 - z0) * t)), 32), [x, y, z0], [Math.PI / 2, 0, 0]);
    this.add('hot', new THREE.CircleGeometry(r * 0.62, 24), [x, y, z0 + (z1 - z0) * 0.15]);
    (this.engines ||= []).push([x, y, z1, r]);
    return this;
  }
  build(mats) {
    const g = new THREE.Group();
    for (const [m, list] of Object.entries(this.parts)) g.add(new THREE.Mesh(mergeGeometries(list), mats[m]));
    return g;
  }
}
const wing = (pts, t) => { // contorno en planta (x, z), con espesor
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: t * 0.35, bevelThickness: t * 0.35, bevelSegments: 2 }).rotateX(-Math.PI / 2);
};
const mirror = (pts) => pts.map(([x, z]) => [-x, z]).reverse();

function colibri(k) {
  const curve = new THREE.CatmullRomCurve3([[0.02, 8.5], [0.5, 8], [1, 6.7], [1.42, 4.4], [1.65, 1.5], [1.65, -2], [1.45, -4.8], [1.15, -6.2]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  k.add('hull', new THREE.LatheGeometry(curve.getPoints(40).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)).reverse(), 48), [0, 0, 0], [-Math.PI / 2, 0, 0], [1.12, 1, 0.86]);
  k.tube('dark', 1.18, 1.0, 6.1, 6.7);
  k.add('glass', new THREE.SphereGeometry(1, 32, 20), [0, 0.72, -4.1], [0.13, 0, 0], [0.86, 0.72, 2.1]);
  k.add('dark', new THREE.TorusGeometry(0.88, 0.07, 8, 32), [0, 0.74, -3.9], [0.13, 0, 0], [1, 0.84, 1]);
  const w = [[1.3, -1.6], [5.9, 3], [6.1, 5.4], [1.3, 5]];
  for (const pts of [w, mirror(w)]) k.add('hull', wing(pts, 0.2), [0, -0.25, 0]);
  const a = [[4.7, 1.95], [5.9, 3.1], [6.12, 5.45], [4.7, 5.32]];
  for (const pts of [a, mirror(a)]) k.add('accent', wing(pts, 0.24), [0, -0.27, 0]);
  for (const s of [-1, 1]) {
    k.tube('hull', 0.62, 0.86, 0.6, 2.2, s * 2.35, 0.1).tube('hull', 0.86, 0.8, 2.2, 6.6, s * 2.35, 0.1).tube('dark', 0.5, 0.5, 0.5, 0.65, s * 2.35, 0.1);
    k.tube('accent', 0.89, 0.89, 3, 3.5, s * 2.35, 0.1);
    k.nozzle(0.78, 7, 8.5, s * 2.35, 0.1);
    k.box('hull', 0.14, 1.9, 1.9, s * 6, 0.35, 4.4, [0.25, 0, s * -0.12]);
    k.box('dark', 0.3, 0.3, 0.7, s * 1.15, -0.75, -4.6);
  }
  k.box('dark', 0.9, 0.12, 5.5, 0, 1.38, 1.6);
  k.lights = [[-6.1, 0.1, 5.2, 0xff3020], [6.1, 0.1, 5.2, 0x30ff60], [0, 1.5, 4.6, 0xffffff]];
}

function hornero(k) {
  k.tube('hull', 1.3, 2.7, -17.2, -15).tube('hull', 2.7, 2.7, -15, -9.6).tube('dark', 2.7, 1.8, -9.6, -8.9);
  k.tube('dark', 0.95, 0.95, -18.5, -17.1).tube('accent', 1.12, 1.12, -18.1, -17.8).tube('accent', 2.75, 2.75, -11, -10.4);
  for (let i = -3; i <= 3; i++) { const a = i * 0.33; k.box('glass', 0.72, 0.08, 1.35, Math.sin(a) * 2.18, Math.cos(a) * 2.18, -15.95, [Math.atan2(1.4, 2.2) * Math.cos(a), 0, -a]); }
  for (const s of [-1, 1]) k.add('glass', new THREE.SphereGeometry(0.55, 20, 14), [s * 2.62, 0.2, -13]);
  k.truss('metal', 1.05, -9, 12, 2.1, 0.12);
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; for (const z of [-4.6, 2.9]) {
    k.add(z < 0 ? 'hull' : 'gold', new THREE.CapsuleGeometry(1.5, 4, 10, 28), [Math.cos(a) * 2.75, Math.sin(a) * 2.75, z], [Math.PI / 2, 0, 0]);
    k.bar('metal', [Math.cos(a) * 0.8, Math.sin(a) * 0.8, z], [Math.cos(a) * 2, Math.sin(a) * 2, z], 0.2);
  } }
  k.box('accent', 2.3, 1.6, 3, 0, 1.95, 8.6).box('dark', 2.36, 0.12, 3.06, 0, 1.95, 8.6).box('hull', 2.3, 1.6, 3, 0, -1.95, 8.6);
  k.tube('hull', 2.2, 3.1, 11.4, 12.6).tube('hull', 3.1, 2.8, 12.6, 15.4).tube('accent', 3.14, 3.1, 13, 13.4).tube('dark', 2.6, 2.4, 15.4, 15.8);
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2.0944; k.nozzle(1.15, 16.2, 18.5, Math.cos(a) * 1.5, Math.sin(a) * 1.5); }
  for (const s of [-1, 1]) {
    k.bar('metal', [s * 1, 0, 9.8], [s * 5, 0, 9.8], 0.16);
    for (let i = 0; i < 3; i++) k.box('solar', 3.1, 0.07, 4.4, s * (5.4 + i * 3.25), 0, 9.8).box('metal', 3.2, 0.05, 4.5, s * (5.4 + i * 3.25), -0.05, 9.8);
    const e = [s * 3.5, -1.9, -11.4]; // brazo robótico plegado
    k.add('dark', new THREE.SphereGeometry(0.4, 16, 12), [s * 2.7, -1.2, -9.9]).bar('accent', [s * 2.7, -1.2, -9.9], e, 0.2, 10).add('dark', new THREE.SphereGeometry(0.33, 16, 12), e)
      .bar('hull', e, [s * 2.4, -2.3, -16.6], 0.16, 10).box('dark', 0.6, 0.3, 0.6, s * 2.35, -2.35, -16.9);
  }
  k.bar('metal', [0, 2.6, -10], [0, 5, -9.2], 0.07).add('hull', new THREE.SphereGeometry(1.1, 24, 8, 0, 6.2832, 0, 1), [0, 4.2, -9.2], [Math.PI, 0, 0]);
  k.lights = [[-13.7, 0, 9.8, 0xff3020], [13.7, 0, 9.8, 0x30ff60], [0, 5.1, -9.2, 0xffffff], [0, -3.3, 13, 0xffffff]];
}

function condor(k, ring) {
  k.add('hull', new THREE.SphereGeometry(8, 48, 16, 0, 6.2832, 0, 0.95), [0, 0, -46.5], [-Math.PI / 2, 0, 0]).add('dark', new THREE.TorusGeometry(6.5, 0.3, 8, 64), [0, 0, -51.8]);
  k.tube('metal', 0.9, 0.9, -52.5, -46).tube('hull', 2.6, 4.2, -47, -44).tube('hull', 4.2, 4.2, -44, -31).tube('dark', 4.2, 3, -31, -29.5).tube('accent', 4.26, 4.26, -34, -33);
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832; for (const z of [-41.5, -38]) k.box('lit', 0.75, 0.1, 0.9, Math.sin(a) * 4.2, Math.cos(a) * 4.2, z, [0, 0, -a]); }
  k.add('glass', new THREE.SphereGeometry(1.8, 28, 16), [0, 3.7, -43], [0.1, 0, 0], [1.2, 0.8, 1.6]);
  k.tube('dark', 3, 3, -29.5, -23).truss('metal', 2.4, -23, 37, 5, 0.26);
  ring.add('hull', new THREE.TorusGeometry(17, 2.1, 20, 96), [0, 0, 0]).add('accent', new THREE.TorusGeometry(17, 2.14, 20, 8, 0.35)).add('accent', new THREE.TorusGeometry(17, 2.14, 20, 8, 0.35), [0, 0, 0], [0, 0, Math.PI]);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.17; ring.bar('hull', [Math.cos(a) * 3, Math.sin(a) * 3, 0], [Math.cos(a) * 15.4, Math.sin(a) * 15.4, 0], 0.85, 16); }
  for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832; ring.box('lit', 0.12, 0.9, 0.7, Math.cos(a) * 14.93, Math.sin(a) * 14.93, 0, [0, 0, a]); }
  ring.tube('dark', 3.5, 3.5, -1.6, 1.6);
  for (const [i, z] of [-13, -1, 11].entries()) for (const s of [-1, 1]) {
    k.add(i === 1 ? 'gold' : 'hull', new THREE.SphereGeometry(5, 40, 24), [s * 6.6, 0, z]).add('dark', new THREE.TorusGeometry(5.03, 0.12, 6, 48), [s * 6.6, 0, z]);
    k.bar('metal', [s * 2, 2, z - 2], [s * 5, 3, z], 0.25).bar('metal', [s * 2, -2, z + 2], [s * 5, -3, z], 0.25);
  }
  for (const s of [-1, 1]) for (const v of [-1, 1]) {
    k.bar('metal', [s * 2, v * 2, 28], [s * 6, v * 4.2, 28], 0.35);
    for (let i = 0; i < 4; i++) k.box('radiator', 4.8, 0.16, 14, s * (8.3 + i * 5), v * (5.2 + i * 2.4), 28, [0, 0, s * v * 0.448]);
  }
  k.tube('hull', 4, 6, 36, 39).tube('hull', 6, 5.4, 39, 46).tube('accent', 6.06, 6.0, 39.8, 40.8).tube('dark', 5, 4.6, 46, 47);
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; k.nozzle(2.1, 48.4, 53.5, Math.cos(a) * 3, Math.sin(a) * 3); }
  k.lights = [[-25, -13.4, 28, 0xff3020], [25, 13.4, 28, 0x30ff60], [0, 6.4, 42, 0xffffff], [0, -4.6, -40, 0xffffff]];
}

/** Tren de aterrizaje: patas desde el casco hasta el suelo. top: altura de la que cuelga */
const LEGS = {
  colibri: { top: -0.7, r: 0.11, pad: 0.42, legs: [[0, -4.6, 0, -5.4], [-2.35, 3.2, -3.1, 3.7], [2.35, 3.2, 3.1, 3.7]] },
  hornero: { top: -2.2, r: 0.2, pad: 0.85, legs: [[-1.5, -12.5, -3, -13.4], [1.5, -12.5, 3, -13.4], [-1.9, 13.4, -4.2, 14.4], [1.9, 13.4, 4.2, 14.4]] },
  condor: { top: -2.4, r: 0.55, pad: 2.6, legs: [[-2.6, -38, -8, -41], [2.6, -38, 8, -41], [-2.4, -4, -9, -4], [2.4, -4, 9, -4], [-3.6, 38, -10, 41], [3.6, 38, 10, 41]] },
};
function gearKit(id, ground) {
  const { top, r, pad, legs } = LEGS[id], k = new Kit(), foot = -ground + pad * 0.16;
  for (const [x, z, X, Z] of legs) {
    const mid = [x + (X - x) * 0.55, (top + foot) * 0.52, z + (Z - z) * 0.55];
    k.bar('metal', [x, top, z], mid, r * 1.35, 14).bar('hull', mid, [X, foot, Z], r * 0.85, 14).add('accent', new THREE.SphereGeometry(r * 1.6, 14, 10), mid);
    k.bar('metal', [x * 0.4, top * 1.02, z + Math.sign(z) * r * 9], mid, r * 0.55, 8);
    k.add('dark', new THREE.CylinderGeometry(pad * 0.72, pad, pad * 0.32, 20), [X, foot, Z]);
  }
  return k;
}

/** Devuelve un grupo (en metros) con update(potencia, tiempo) */
export function buildHull(id) {
  const spec = HULLS.find((h) => h.id === id) || HULLS[0], L = spec.length, panel = L < 20 ? 0.7 : L < 50 ? 1 : 1.9;
  const std = (p) => new THREE.MeshStandardMaterial(p);
  const mats = {
    hull: plated({ color: 0xd9d7d0, roughness: 0.55, metalness: 0.15 }, panel), accent: plated({ color: 0xe0801f, roughness: 0.55, metalness: 0.1 }, panel),
    gold: plated({ color: 0xb98a3a, roughness: 0.35, metalness: 0.35 }, panel * 0.6), dark: std({ color: 0x2a2c31, roughness: 0.7, metalness: 0.2 }),
    metal: std({ color: 0x8b8f96, roughness: 0.45, metalness: 0.35 }), nozzle: std({ color: 0x4a4644, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }),
    glass: std({ color: 0x0b1420, roughness: 0.08, metalness: 0.2, emissive: 0x16202a, emissiveIntensity: 0.6 }),
    solar: plated({ color: 0x1a2c5e, roughness: 0.3, metalness: 0.3 }, 0.55), radiator: plated({ color: 0xc9ccd2, roughness: 0.7, metalness: 0.05 }, 1.2),
    lit: new THREE.MeshBasicMaterial({ color: 0xffdf9e }), hot: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  };
  const kit = new Kit(), ringKit = new Kit();
  ({ colibri, hornero, condor })[spec.id](kit, ringKit);
  const group = kit.build(mats);
  let ring = null;
  if (Object.keys(ringKit.parts).length) { ring = ringKit.build(mats); ring.position.z = -26; group.add(ring); }
  const gear = gearKit(spec.id, spec.ground).build(mats); group.add(gear);
  const plume = plumeMaterial();
  for (const [x, y, z, r] of kit.engines) {
    const len = r * 9, g = new THREE.CylinderGeometry(r * 0.12, r * 0.85, len, 24, 12, true);
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.uv.array.length }, (_, i) => (i % 2 ? 1 - (g.attributes.position.getY((i - 1) / 2) + len / 2) / len : 0)), 2));
    g.translate(0, len / 2, 0).rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, plume); m.position.set(x, y, z - r * 0.3); m.renderOrder = 5; group.add(m);
  }
  const lights = kit.lights.map(([x, y, z, c]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.07, L * 0.0032), 10, 8), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); group.add(m); return m;
  });
  group.traverse((o) => { o.frustumCulled = false; });
  group.spec = spec;
  group.update = (power, time, legs = 0) => {
    gear.visible = legs > 0.01; gear.scale.set(0.55 + 0.45 * legs, Math.max(0.05, legs), 1);
    plume.uniforms.uPower.value = power; plume.uniforms.uTime.value = time;
    mats.hot.color.setRGB(0.04 + power * 0.75, 0.025 + power * 0.8, 0.02 + power);
    lights.forEach((l, i) => { l.visible = i < 2 || time % 1.6 < 0.09; });
    if (ring) ring.rotation.z = time * 0.35;
  };
  group.dispose = () => { group.traverse((o) => o.geometry?.dispose()); for (const m of [...Object.values(mats), plume, ...lights.map((l) => l.material)]) m.dispose(); };
  return group;
}
