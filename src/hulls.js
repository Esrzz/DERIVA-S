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
  bar(mat, a, b, r, seg = 6) { // caño entre dos puntos; los finos van sin tapas
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, seg < 7);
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
const mirror = (pts) => pts.map(([x, z]) => [-x, z]).reverse();

/** Radiador en planta (x, z) con caños y nervios; y0/tilt lo ubican girado alrededor de Z */
function radiator(k, pts, t, tilt, r) {
  const c = Math.cos(tilt), s = Math.sin(tilt), at = ([x, z], y = 0) => [x * c - y * s, x * s + y * c, z];
  k.add('radiator', wing(pts, t, 1), [t / 2 * s, -t / 2 * c, 0], [0, 0, tilt]);
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; k.bar('metal', at(p), at(q), r, 6); if (r < 0.1) k.add('metal', new THREE.SphereGeometry(r, 6, 5), at(p)); });
  const [a, b, d, e] = pts; // caños colectores entre la raíz y la punta
  for (const f of [0.25, 0.5, 0.75]) for (const v of [-1, 1]) k.bar('metal', at([a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f], v * t), at([b[0] + (d[0] - b[0]) * f, b[1] + (d[1] - b[1]) * f], v * t), r * 0.45, 4);
}
const flip = (pts) => pts.map(([x, z]) => [-x, z]);

// Cada nave reparte su geometría en k (estructura) y P (piezas desmontables: motor, tanque, oxigeno, bodega, cabina).
function colibri(k, _, P) {
  // Módulo de mando: cono presurizado con puerto de acople
  k.skin('dark', [[0.5, -8.42], [0.5, -8.5], [0.62, -8.5], [0.62, -8.2], [0.74, -8.16], [0.74, -7.9]]).tube('metal', 0.5, 0.5, -8.4, -8.34).ring('metal', 0.3, 0.025, -8.41);
  for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * 2.0944; k.box('metal', 0.06, 0.2, 0.2, Math.cos(a) * 0.55, Math.sin(a) * 0.55, -8.4, [0, 0, a - Math.PI / 2]); }
  k.skin('hull', [[0.74, -7.9], [1.55, -5.2], [1.6, -5], [1.6, -3]], 0, 0, 56).skin('gold', [[1.6, -3], [1.32, -2.6], [0, -2.6]], 0, 0, 56).skin('accent', [[1.6, -3.42], [1.625, -3.4], [1.625, -3.12], [1.6, -3.1]], 0, 0, 56).skin('accent', [[0.875, -7.5], [0.9, -7.5], [0.95, -7.33], [0.92, -7.33]], 0, 0, 56);
  // Puesto de pilotaje: parabrisas facetado sobre el cono
  const m = ([x, y, z]) => [-x, y, z], A = [0.42, 1.06, -7], B = [0.5, 1.95, -5.5], C = [1.12, 1.15, -5.5], D = [0.55, 1.95, -3.9], E = [1.2, 1.18, -3.7], F = [0.45, 1.57, -3], O = [0, 0.9, -4.8];
  const inner = (p) => p.map((v, i) => O[i] + (v - O[i]) * 0.985), bars = (list, r) => { for (const [p, q] of list) { k.bar('dark', p, q, r, 8); k.add('dark', new THREE.SphereGeometry(r, 8, 6), p).add('dark', new THREE.SphereGeometry(r, 8, 6), q); } };
  k.pane('hull', [B, m(B), m(D), D], O).pane('hull', [D, m(D), m(F), F], O);
  const panes = [[A, m(A), m(B), B]];
  for (const f of [(p) => p, m]) {
    k.pane('hull', [D, E, F].map(f), O); for (const [p, q] of [[A, C], [C, E], [E, F]]) k.pane('hull', [p, q, [q[0], q[1] - 0.4, q[2]], [p[0], p[1] - 0.4, p[2]]].map(f), O); // zócalo hasta el casco
    panes.push([A, C, B].map(f), [C, E, D, B].map(f));
    bars([[A, B], [B, C], [A, C], [B, D], [C, E], [D, E], [D, F], [E, F]].map((l) => l.map(f)), 0.045);
    k.bar('metal', f([0.62, 2.02, -5.2]), f([0.65, 2.02, -4.1]), 0.022).bar('metal', f([0.62, 2.02, -5.2]), f([0.55, 1.93, -5.2]), 0.022).bar('metal', f([0.65, 2.02, -4.1]), f([0.57, 1.93, -4.1]), 0.022);
  }
  bars([[A, m(A)], [B, m(B)], [D, m(D)], [[0, 1.06, -7], [0, 1.95, -5.5]], [F, m(F)]], 0.045); k.pane('hull', [A, m(A), [-0.42, 0.66, -7], [0.42, 0.66, -7]], O).pane('hull', [F, m(F), [-0.45, 1.1, -3], [0.45, 1.1, -3]], O);
  for (const p of panes) { k.pane('dark', p.map(inner), O); P.cabina.pane('glass', p, O); }
  P.cabina.box('metal', 0.5, 0.05, 0.16, 0, 1.99, -5.3).box('lit', 0.34, 0.06, 0.03, 0, 1.99, -5.39); // luces de acople
  // Escotilla, pasamanos, propulsores de maniobra y vientre aislado
  k.add('dark', new THREE.CylinderGeometry(0.5, 0.5, 0.06, 28), [-1.58, 0.02, -4.2], [0, 0, Math.PI / 2]).add('hull', new THREE.CylinderGeometry(0.42, 0.42, 0.06, 28), [-1.61, 0.02, -4.2], [0, 0, Math.PI / 2]).add('glass', new THREE.CylinderGeometry(0.13, 0.13, 0.04, 20), [-1.635, 0.14, -4.2], [0, 0, Math.PI / 2]).bar('accent', [-1.67, -0.2, -4.36], [-1.67, -0.2, -4.04], 0.025);
  for (const s of [-1, 1]) {
    for (const z of [-4.85, -3.62]) k.bar('accent', [s * 1.68, -0.45, z], [s * 1.68, 0.5, z], 0.02).bar('accent', [s * 1.68, -0.45, z], [s * 1.5, -0.45, z], 0.02).bar('accent', [s * 1.68, 0.5, z], [s * 1.5, 0.5, z], 0.02);
    k.rcs(s * 1.32, -0.98, -4.6, 0.26, s).box('dark', 0.2, 0.1, 1.3, s * 0.72, -1.42, -4.2);
  }
  k.add('glass', new THREE.CylinderGeometry(0.26, 0.26, 0.05, 24), [1.59, 0.1, -4.2], [0, 0, Math.PI / 2]).add('dark', new THREE.TorusGeometry(0.28, 0.04, 8, 24), [1.6, 0.1, -4.2], [0, Math.PI / 2, 0]);
  // Columna de reticulado entre la cabina y el marco de empuje, con las cunas de cada pieza a la vista
  k.tube('metal', 1.18, 1.18, -2.6, -2.44).truss('metal', 0.42, -2.45, 3.2, 0.942, 0.045).tube('metal', 1.22, 1.22, 3.18, 3.34).ring('dark', 1.22, 0.07, 3.26).ring('dark', 1.18, 0.06, -2.52);
  for (const s of [-1, 1]) {
    for (const z of [-1.35, 2.15]) { // media luna que abraza al tanque
      k.add('dark', new THREE.TorusGeometry(0.79, 0.05, 8, 20, Math.PI), [s * 1.32, 0.1, z], [0, 0, s * Math.PI / 2]);
      for (const y of [-0.4, 0.4]) k.bar('metal', [s * 0.42, y, z], [s * 0.72, 0.1 + y * 1.15, z], 0.04);
    }
    k.bar('dark', [s * 0.45, -0.58, -1.75], [s * 0.45, -0.58, 2.35], 0.045, 8);
    for (const z of [-1.5, 0.3, 2.1]) k.bar('metal', [s * 0.42, -0.42, z], [s * 0.45, -0.58, z], 0.045).box('accent', 0.16, 0.1, 0.2, s * 0.45, -0.61, z);
    // Brazos del marco de empuje: tren de aterrizaje, propulsores y luces de posición
    k.bar('metal', [s * 0.9, 0.25, 3.26], [s * 2.35, -0.3, 3.3], 0.07, 10).bar('metal', [s * 0.9, -0.5, 3.26], [s * 2.35, -0.55, 3.3], 0.09, 10).box('hull', 0.46, 0.62, 1.05, s * 2.5, -0.45, 3.3).box('dark', 0.5, 0.08, 1.09, s * 2.5, -0.45, 3.3).box('dark', 0.34, 0.1, 0.8, s * 2.5, -0.78, 3.3).rcs(s * 2.76, -0.12, 3.3, 0.22, s);
  }
  k.box('dark', 0.98, 0.05, 2.75, 0, 0.49, -0.85); for (const x of [-0.41, 0.41]) for (const z of [-1.75, -0.85, 0.05]) k.add('metal', new THREE.TorusGeometry(0.22, 0.035, 6, 18), [x, 0.56, z], [Math.PI / 2, 0, 0]);
  k.box('hull', 0.95, 0.42, 1.2, 0, 0.67, 1.35).box('dark', 1, 0.05, 1.24, 0, 0.7, 1.35); for (let i = 0; i < 5; i++) k.box('metal', 0.7, 0.05, 0.05, 0, 0.9, 0.95 + i * 0.2);
  k.bar('metal', [0, 0.42, 2.55], [0, 1.75, 2.55], 0.05, 10).bar('metal', [0, 0.42, 3.05], [0, 1.2, 2.55], 0.03).add('hull', new THREE.SphereGeometry(1.1, 32, 8, 0, 6.2832, 0, 0.72), [0, 2.75, 2.1], [Math.PI - 0.42, 0, 0]).add('dark', new THREE.SphereGeometry(0.08, 12, 8), [0, 2.35, 2.27]).bar('metal', [0, 1.72, 2.55], [0, 2.35, 2.27], 0.02);
  k.lights = [[-2.76, 0.12, 3.3, 0xff3020], [2.76, 0.12, 3.3, 0x30ff60], [0, 0.98, 1.35, 0xffffff]];

  // Tanques de deuterio y helio-3
  for (const s of [-1, 1]) {
    P.tanque.add('gold', new THREE.CapsuleGeometry(0.73, 3.3, 10, 32), [s * 1.32, 0.1, 0.4], [Math.PI / 2, 0, 0]);
    for (const z of [-1.35, 2.15]) P.tanque.ring('metal', 0.745, 0.028, z, s * 1.32, 0.1, 32, 6);
    P.tanque.tube('hull', 0.75, 0.75, -0.35, 0.55, s * 1.32, 0.1, 40).tube('accent', 0.757, 0.757, 0.12, 0.3, s * 1.32, 0.1, 40).tube('metal', 0.16, 0.2, -2.12, -1.9, s * 1.32, 0.1, 16).tube('metal', 0.2, 0.14, 2.7, 2.95, s * 1.32, 0.1, 16).bar('metal', [s * 1.32, 0.1, 2.9], [s * 0.7, 0.1, 3.2], 0.05, 8);
  }
  // Oxígeno: seis botellones a presión con su colector
  for (const x of [-1, 1]) for (const z of [-1.75, -0.85, 0.05]) P.oxigeno.add('oxy', new THREE.SphereGeometry(0.36, 28, 18), [x * 0.41, 0.93, z]).add('metal', new THREE.TorusGeometry(0.363, 0.018, 6, 28), [x * 0.41, 0.93, z], [Math.PI / 2, 0, 0]).add('metal', new THREE.CylinderGeometry(0.05, 0.07, 0.1, 10), [x * 0.41, 1.32, z]).bar('metal', [x * 0.41, 1.35, z], [0, 1.35, z], 0.02);
  P.oxigeno.bar('metal', [0, 1.35, -1.75], [0, 1.35, 0.45], 0.03, 8).bar('metal', [0, 1.35, 0.45], [0, 0.6, 0.6], 0.03, 8).box('accent', 0.16, 0.16, 0.16, 0, 1.35, 0.42);
  P.bodega.crate(1.5, 1.02, 3.9, 0, -1.17, 0.3);
  // Motor: escudo de radiación, cámara, tobera magnética y dos radiadores
  P.motor.skin('dark', [[0, 3.36], [1.1, 3.36], [1.1, 3.56], [0.86, 3.72], [0, 3.72]]).fusion(1.7, 3.6, 8.5);
  const w = [[1.95, 3.95], [4.6, 5.1], [4.6, 7.9], [1.95, 7.35]];
  for (const s of [-1, 1]) {
    radiator(P.motor, s > 0 ? w : flip(w), 0.07, s * 0.1, 0.045);
    P.motor.bar('metal', [s * 0.7, 0, 3.6], [s * 1.95, s * 0.02 + 0.18, 4.05], 0.07, 10).bar('metal', [s * 1.6, 0, 7.25], [s * 1.95, 0.19, 7.2], 0.06, 10).bar('metal', [s * 1.35, 0, 6.6], [s * 1.95, 0.19, 5.6], 0.045, 8);
  }
  P.anchors = { motor: [0, 1.3, 6.4], tanque: [1.7, 0.75, 0.6], oxigeno: [0, 1.35, -0.85], bodega: [0.75, -1.2, 0.3], cabina: [0, 1.5, -6.2] };
}

function hornero(k, _, P) {
  k.skin('dark', [[0.8, -18.4], [0.8, -18.5], [0.98, -18.5], [0.98, -18], [1.15, -17.9], [1.15, -17.5]]).tube('metal', 0.8, 0.8, -18.38, -18.3).ring('metal', 0.5, 0.04, -18.4);
  k.skin('hull', [[1.15, -17.5], [2.55, -15.3], [2.6, -15], [2.6, -9.9]], 0, 0, 64).skin('gold', [[2.6, -9.9], [1.9, -9.1], [0, -9.1]], 0, 0, 64).tube('accent', 2.63, 2.63, -10.7, -10.2, 0, 0, 64).tube('dark', 2.62, 2.62, -12.95, -12.85, 0, 0, 64).ring('dark', 2.6, 0.05, -15, 0, 0, 64);
  // Ventanal del puente sobre el cono, con sus marcos
  const cone = (a, z, up = 0) => { const r = 1.15 + (z + 17.5) / 2.2 * 1.4 + up; return [Math.sin(a) * r, Math.cos(a) * r, z - up * 0.6]; };
  for (let i = 0; i < 7; i++) {
    const a = (i - 3.5) * 0.36, b = a + 0.36; k.pane('dark', [cone(a, -17.1, 0.015), cone(b, -17.1, 0.015), cone(b, -15.55, 0.015), cone(a, -15.55, 0.015)], [0, 0, -14]);
    P.cabina.pane('glass', [cone(a, -17.1, 0.05), cone(b, -17.1, 0.05), cone(b, -15.55, 0.05), cone(a, -15.55, 0.05)], [0, 0, -14]);
    k.bar('metal', cone(a, -17.1, 0.05), cone(b, -17.1, 0.05), 0.05).bar('metal', cone(a, -15.55, 0.05), cone(b, -15.55, 0.05), 0.05);
    k.bar('metal', cone(a, -17.1, 0.05), cone(a, -15.55, 0.05), 0.05); if (i === 6) k.bar('metal', cone(b, -17.1, 0.05), cone(b, -15.55, 0.05), 0.05);
  }
  for (const s of [-1, 1]) {
    for (const z of [-14.2, -13.4]) k.add('dark', new THREE.CylinderGeometry(0.33, 0.33, 0.1, 20), [s * 2.56, 0.75, z], [0, 0, Math.PI / 2 + s * 0.28]).add('lit', new THREE.CylinderGeometry(0.23, 0.23, 0.12, 20), [s * 2.56, 0.75, z], [0, 0, Math.PI / 2 + s * 0.28]);
    for (const z of [-12.4, -11.2]) k.bar('accent', [s * 2.72, -0.6, z], [s * 2.72, 1, z], 0.03).bar('accent', [s * 2.72, -0.6, z], [s * 2.5, -0.6, z], 0.03).bar('accent', [s * 2.72, 1, z], [s * 2.4, 1, z], 0.03);
    k.add('dark', new THREE.CylinderGeometry(0.75, 0.75, 0.12, 28), [s * 2.58, 0.1, -11.8], [0, 0, Math.PI / 2]).add('hull', new THREE.CylinderGeometry(0.63, 0.63, 0.14, 28), [s * 2.6, 0.1, -11.8], [0, 0, Math.PI / 2]);
    k.rcs(s * 1.95, 1.8, -10.45, 0.42, s).rcs(s * 1.95, -1.8, -14, 0.42, s);
    // Brazo robótico plegado
    const e = [s * 3.7, -1.9, -11.4], h = [s * 2.9, -2.2, -16.4];
    k.box('dark', 0.8, 0.7, 0.9, s * 2.45, -1.15, -9.95).add('dark', new THREE.SphereGeometry(0.36, 16, 12), [s * 2.95, -1.2, -9.9]).bar('accent', [s * 2.95, -1.2, -9.9], e, 0.17, 12).add('dark', new THREE.SphereGeometry(0.3, 16, 12), e).bar('hull', e, h, 0.14, 12).add('dark', new THREE.SphereGeometry(0.22, 14, 10), h);
    for (const u of [-1, 1]) k.box('metal', 0.07, 0.16, 0.6, h[0] + u * 0.16, h[1], h[2] - 0.45, [0, u * -0.18, 0]);
  }
  k.box('hull', 1.1, 0.5, 3.6, 0, 2.7, -12.4).box('dark', 1.16, 0.06, 3.66, 0, 2.74, -12.4); for (let i = 0; i < 6; i++) k.box('metal', 0.8, 0.08, 0.1, 0, 2.97, -13.7 + i * 0.5);
  // Columna, cunas y marco de empuje
  k.tube('metal', 1.8, 1.8, -9.1, -8.85).truss('metal', 1.02, -8.85, 9.8, 1.865, 0.1);
  for (const z of [-7.75, -6.1]) k.ring('metal', 1.48, 0.07, z);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), q = a + Math.PI / 4, C = Math.cos(q), S = Math.sin(q);
    for (const z of [-4.3, -2.7, -1.1]) k.box('accent', 0.16, 1.7, 0.22, c * 1.16, s * 1.16, z, [0, 0, a]);
    for (const u of [-0.75, 0.75]) k.bar('dark', [c * 1.2 - s * u, s * 1.2 + c * u, -5], [c * 1.2 - s * u, s * 1.2 + c * u, -0.4], 0.07, 8);
    for (const z of [2, 7]) k.add('dark', new THREE.TorusGeometry(1.58, 0.09, 8, 24, Math.PI), [C * 3.1, S * 3.1, z], [0, 0, q + Math.PI / 2]).bar('metal', [C * 1.4, S * 1.4, z], [C * 1.65, S * 1.65, z], 0.14, 8);
  }
  k.tube('hull', 1.7, 2.6, 9.5, 10).tube('hull', 2.6, 2.6, 10, 10.9).tube('accent', 2.63, 2.63, 10.3, 10.6).ring('dark', 2.6, 0.08, 10.9);
  for (const s of [-1, 1]) { // paneles solares
    k.bar('metal', [s * 2.4, 0, 10.4], [s * 5.4, 0, 10.4], 0.14, 10).box('dark', 0.5, 0.5, 0.7, s * 4.1, 0, 10.4);
    for (let i = 0; i < 3; i++) { const x = s * (6.1 + i * 3.1); k.box('solar', 2.9, 0.06, 4.4, x, 0, 10.4).box('metal', 3.02, 0.04, 4.52, x, -0.05, 10.4).box('metal', 0.08, 0.1, 4.52, x, -0.1, 10.4); if (i < 2) for (const z of [9, 11.8]) k.box('dark', 0.24, 0.12, 0.2, x + s * 1.55, 0, z); }
  }
  k.bar('metal', [0, 2.6, -10.9], [0, 4.6, -10], 0.07, 8).add('hull', new THREE.SphereGeometry(1.5, 32, 8, 0, 6.2832, 0, 0.75), [0, 6.1, -9.6], [Math.PI - 0.25, 0, 0]).bar('metal', [0, 4.6, -10], [0, 5.6, -9.75], 0.03).add('dark', new THREE.SphereGeometry(0.12, 12, 8), [0, 5.6, -9.75]);
  k.lights = [[-13.85, 0, 10.4, 0xff3020], [13.85, 0, 10.4, 0x30ff60], [0, 3.1, -11, 0xffffff], [0, -2.7, -13, 0xffffff]];

  for (const z of [-7.75, -6.1]) for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3, x = Math.cos(a) * 2.28, y = Math.sin(a) * 2.28; P.oxigeno.add('oxy', new THREE.SphereGeometry(0.75, 18, 12), [x, y, z]).ring('metal', 0.755, 0.03, z, x, y, 18, 4); if (z < -7) P.oxigeno.bar('metal', [x * 1.18, y * 1.18, z], [x * 1.18, y * 1.18, z + 1.65], 0.05); }
  P.oxigeno.ring('accent', 1.62, 0.06, -6.92);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, q = a + Math.PI / 4, x = Math.cos(q) * 3.1, y = Math.sin(q) * 3.1;
    P.bodega.crate(1.85, 2.15, 4.4, Math.cos(a) * 2.24, Math.sin(a) * 2.24, -2.7, a, i % 2 ? 'accent' : 'hull');
    P.tanque.add('gold', new THREE.CapsuleGeometry(1.5, 5, 8, 28), [x, y, 4.5], [Math.PI / 2, 0, 0]).tube('hull', 1.52, 1.52, 3.6, 5.4, x, y, 40).tube('accent', 1.535, 1.535, 4.7, 5, x, y, 40).tube('metal', 0.3, 0.36, 0.38, 0.8, x, y, 16).tube('metal', 0.36, 0.28, 8.2, 8.65, x, y, 16).bar('metal', [x, y, 8.6], [x * 0.55, y * 0.55, 9.7], 0.1, 8);
    for (const z of [2, 7]) P.tanque.ring('metal', 1.515, 0.05, z, x, y, 32, 6);
  }
  P.motor.skin('dark', [[0, 10.94], [2.4, 10.94], [2.4, 11.3]]).skin('hull', [[2.4, 11.3], [2.95, 11.7], [2.95, 13], [2.3, 13.5], [0, 13.5]], 0, 0, 56).tube('accent', 2.98, 2.98, 12.1, 12.5, 0, 0, 56);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P.motor.box('dark', 0.16, 0.3, 1.5, Math.cos(a) * 2.97, Math.sin(a) * 2.97, 12.3, [0, 0, a]); }
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2.0944; P.motor.fusion(1.45, 13.3, 18.5, Math.cos(a) * 1.85, Math.sin(a) * 1.85, false); }
  const w = [[3.5, 11.6], [8.6, 13.1], [8.6, 17.4], [3.5, 16.2]];
  for (const t of [Math.PI / 4, Math.PI * 3 / 4]) { radiator(P.motor, w, 0.12, t, 0.08); for (const z of [12, 13]) P.motor.bar('metal', [Math.cos(t) * 2.7, Math.sin(t) * 2.7, z], [Math.cos(t) * 3.5, Math.sin(t) * 3.5, z], 0.11, 10); }
  P.anchors = { motor: [0, 2.9, 12.8], tanque: [2.9, 2.9, 4.5], oxigeno: [0, 2.6, -6.9], bodega: [3.2, 0.2, -2.7], cabina: [0, 2.1, -16.3] };
}

function condor(k, ring, P) {
  // Escudo contra micrometeoritos, sostenido por delante del módulo de mando
  k.add('hull', new THREE.SphereGeometry(8, 40, 6, 0, 6.2832, 0, 0.95), [0, 0, -46.5], [-Math.PI / 2, 0, 0]).ring('dark', 6.5, 0.28, -51.15, 0, 0, 48, 6).tube('accent', 5.05, 5.45, -52.72, -52.38, 0, 0, 64, true);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.bar('metal', [Math.cos(a) * 6.4, Math.sin(a) * 6.4, -51.1], [Math.cos(a) * 2.6, Math.sin(a) * 2.6, -46.4], 0.16, 8); }
  k.tube('metal', 0.9, 0.9, -53.5, -46).ring('metal', 3.4, 0.14, -48.6).skin('hull', [[1, -47], [2.6, -47], [4.2, -44], [4.2, -31]], 0, 0, 48).skin('hull', [[4.2, -31], [3, -29.5], [0, -29.5]], 0, 0, 48).tube('accent', 4.25, 4.25, -34, -33, 0, 0, 48).tube('dark', 4.23, 4.23, -39.85, -39.65, 0, 0, 48).tube('dark', 4.23, 4.23, -36.1, -35.9, 0, 0, 48);
  for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * 6.2832; for (const z of [-41.5, -37.9]) if (z > -40 || Math.cos(a) < 0.75) k.box('dark', 1, 0.1, 1.15, Math.sin(a) * 4.17, Math.cos(a) * 4.17, z, [0, 0, -a]).box('lit', 0.7, 0.1, 0.85, Math.sin(a) * 4.2, Math.cos(a) * 4.2, z, [0, 0, -a]); }
  // Puente: domo vidriado con costillas
  k.add('dark', new THREE.SphereGeometry(1.8, 18, 10), [0, 3.7, -43], [0.1, 0, 0], [1.16, 0.77, 1.56]).add('dark', new THREE.TorusGeometry(1.8, 0.09, 6, 32), [0, 3.72, -43], [Math.PI / 2 + 0.1, 0, 0], [1.21, 1.61, 1]);
  P.cabina.add('glass', new THREE.SphereGeometry(1.8, 24, 14), [0, 3.7, -43], [0.1, 0, 0], [1.2, 0.8, 1.6]);
  for (const z of [-1, 0, 1]) P.cabina.add('metal', new THREE.TorusGeometry(1.8 * Math.sqrt(1 - z * z * 0.25), 0.05, 4, 28), [0, 3.7 - z * 0.14, -43 + z * 1.44], [0.1, 0, 0], [1.21, 0.81, 1]);
  for (const s of [-1, 1]) k.rcs(s * 4.3, 0, -45 + 2.2, 0.8, s).rcs(s * 4.3, 0, -32, 0.8, s).bar('metal', [s * 2.4, 0, 35], [s * 8, 0, 35], 0.18, 8).box('dark', 0.9, 0.7, 0.9, s * 8, 0, 35);
  k.box('hull', 2, 0.9, 6, 0, 4.3, -36.6).box('dark', 2.1, 0.1, 6.1, 0, 4.4, -36.6); for (let i = 0; i < 7; i++) k.box('metal', 1.4, 0.12, 0.18, 0, 4.8, -39 + i * 0.8);
  k.tube('dark', 3, 3, -29.5, -23).truss('metal', 2.4, -23, 37, 5, 0.24);
  ring.add('hull', new THREE.TorusGeometry(17, 2.1, 14, 64)).ring('dark', 17, 0.16, -2.06, 0, 0, 72, 5).ring('dark', 17, 0.16, 2.06, 0, 0, 72, 5);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.17, p = (r, z = 0) => [Math.cos(a) * r, Math.sin(a) * r, z];
    ring.bar('hull', p(3), p(15.4), 0.8, 12).add('dark', new THREE.CylinderGeometry(1.15, 1.15, 0.8, 20), p(14.6), [0, 0, a - Math.PI / 2]).add('accent', new THREE.TorusGeometry(17, 2.14, 16, 4, 0.24), [0, 0, 0], [0, 0, a - 0.12]);
    for (const z of [-1, 1]) ring.bar('dark', p(3.3, z * 1.4), p(15, z * 1.5), 0.12);
  }
  for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832; ring.box('lit', 0.12, 0.9, 0.7, Math.cos(a) * 14.93, Math.sin(a) * 14.93, 0, [0, 0, a]); if (i % 2) ring.box('dark', 0.3, 0.5, 2.4, Math.cos(a) * 19.05, Math.sin(a) * 19.05, 0, [0, 0, a]); }
  ring.tube('dark', 3.5, 3.5, -1.6, 1.6).ring('accent', 3.5, 0.15, -1.6, 0, 0, 32, 5).ring('accent', 3.5, 0.15, 1.6, 0, 0, 32, 5);
  // Cunas
  for (const z of [-19.5, -15.8]) k.ring('metal', 3.5, 0.16, z);
  for (const a of [0, Math.PI / 2, Math.PI]) for (const u of [-1.5, 1.5]) { const c = Math.cos(a), s = Math.sin(a); k.bar('dark', [c * 2.75 - s * u, s * 2.75 + c * u, -13], [c * 2.75 - s * u, s * 2.75 + c * u, 0.4], 0.16, 8); for (const z of [-12.4, -6.3, -0.2]) k.box('accent', 0.4, 0.5, 0.6, c * 2.6 - s * u, s * 2.6 + c * u, z, [0, 0, a]); }
  for (const z of [6, 15.5]) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); k.add('dark', new THREE.TorusGeometry(1.9, 0.18, 5, 20), [c * 3.05, s * 3.05, z], [0, c ? Math.PI / 2 : 0, 0].map((v, j) => (j === 0 && s ? Math.PI / 2 : v))); for (const u of [-1.6, 1.6]) k.bar('metal', [c * 2.4 - s * u, s * 2.4 + c * u, z], [c * 3.05 - s * u, s * 3.05 + c * u, z], 0.18); }
  k.skin('hull', [[2.6, 35.5], [4, 36.5], [4, 38.6], [0, 38.6]], 0, 0, 40).tube('accent', 4.05, 4.05, 37.2, 37.9, 0, 0, 40).ring('dark', 4, 0.14, 38.6, 0, 0, 40);
  for (const s of [-1, 1]) for (const v of [-1, 1]) k.box('dark', 0.9, 0.9, 1.6, s * 2.6, v * 2.6, 28, [0, 0, Math.PI / 4]);
  k.lights = [[-8.6, 0, 35, 0xff3020], [8.6, 0, 35, 0x30ff60], [0, 4.6, -33.5, 0xffffff], [0, -4.6, -40, 0xffffff]];

  for (const z of [-19.5, -15.8]) for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4, x = Math.cos(a) * 5.15, y = Math.sin(a) * 5.15; P.oxigeno.add('oxy', new THREE.SphereGeometry(1.6, 16, 10), [x, y, z]).ring('metal', 1.61, 0.06, z, x, y, 16, 3); if (z < -19) P.oxigeno.bar('metal', [x * 1.2, y * 1.2, z], [x * 1.2, y * 1.2, z + 3.7], 0.1); }
  P.oxigeno.ring('accent', 3.75, 0.14, -17.65);
  for (const [i, a] of [0, Math.PI / 2, Math.PI].entries()) for (const [j, z] of [-9.4, -3.1].entries()) P.bodega.crate(3.6, 4.4, 5.9, Math.cos(a) * 4.8, Math.sin(a) * 4.8, z, a, (i + j) % 2 ? 'accent' : 'hull');
  for (const z of [6, 15.5]) for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, x = Math.cos(a) * 6.9, y = Math.sin(a) * 6.9; P.tanque.add('gold', new THREE.SphereGeometry(4.1, 24, 16), [x, y, z]).ring('metal', 4.08, 0.16, z, x, y, 24, 4).ring('accent', 3.9, 0.12, z + 1.3, x, y, 24, 4).ring('metal', 3.9, 0.08, z - 1.3, x, y, 24, 3);
    if (z < 7) P.tanque.bar('metal', [x * 1.05, y * 1.05, z + 4], [x * 1.05, y * 1.05, z + 5.6], 0.35, 12); else P.tanque.bar('metal', [x, y, z + 4], [Math.cos(a) * 2.6, Math.sin(a) * 2.6, z + 6.5], 0.25, 10);
  }
  for (let i = 0; i < 4; i++) {
    const t = Math.PI / 4 + i * Math.PI / 2 + (i % 2 ? 0.18 : -0.18), c = Math.cos(t), s = Math.sin(t);
    for (let j = 0; j < 3; j++) { const x0 = 5.6 + j * 6.7; radiator(P.motor, [[x0, 21], [x0 + 6.3, 21], [x0 + 6.3, 34.4], [x0, 34.4]], 0.22, t, 0.13); }
    for (const z of [24, 32]) P.motor.bar('metal', [c * 3.2, s * 3.2, 28], [c * 5.6, s * 5.6, z], 0.24, 8); P.motor.bar('metal', [c * 3, s * 3, 28], [c * 25.4, s * 25.4, 28], 0.28, 8);
    const a = Math.PI / 4 + i * Math.PI / 2; P.motor.fusion(2.7, 44.6, 54.5, Math.cos(a) * 4.1, Math.sin(a) * 4.1, false);
  }
  P.motor.skin('dark', [[0, 38.7], [3.7, 38.7], [3.7, 39.4]]).skin('hull', [[3.7, 39.4], [6.2, 41], [6.2, 44], [5.4, 45], [0, 45]], 0, 0, 40).tube('accent', 6.26, 6.26, 41.8, 42.6, 0, 0, 40);
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; P.motor.box('dark', 0.4, 0.7, 3.2, Math.cos(a) * 6.25, Math.sin(a) * 6.25, 42.4, [0, 0, a]); }
  P.anchors = { motor: [0, 6.3, 42.4], tanque: [0, 10.8, 10.7], oxigeno: [4.3, 4.3, -17.6], bodega: [6.8, 0.5, -6.3], cabina: [0, 5.2, -43] };
}

/** Tren de aterrizaje: patas desde el casco hasta el suelo. top: altura de la que cuelga */
const LEGS = {
  colibri: { top: -0.7, r: 0.11, pad: 0.42, legs: [[0, -4.6, 0, -5.4], [-2.5, 3.3, -3.2, 3.8], [2.5, 3.3, 3.2, 3.8]] },
  hornero: { top: -2.2, r: 0.2, pad: 0.85, legs: [[-1.5, -12.5, -3, -13.4], [1.5, -12.5, 3, -13.4], [-1.2, 10.45, -4.4, 11.6], [1.2, 10.45, 4.4, 11.6]] },
  condor: { top: -2.4, r: 0.55, pad: 2.6, legs: [[-2.6, -38, -8, -41], [2.6, -38, 8, -41], [-2.4, -4, -9, -4], [2.4, -4, 9, -4], [-3, 37.6, -10, 40], [3, 37.6, 10, 40]] },
};
function gearKit(id, ground) {
  const { top, r, pad, legs } = LEGS[id], k = new Kit(), foot = -ground + pad * 0.16;
  for (const [x, z, X, Z] of legs) {
    const mid = [x + (X - x) * 0.55, (top + foot) * 0.52, z + (Z - z) * 0.55];
    k.bar('metal', [x, top, z], mid, r * 1.35, 14).bar('hull', mid, [X, foot, Z], r * 0.85, 14).add('dark', new THREE.SphereGeometry(r * 1.6, 14, 10), mid);
    k.bar('metal', [x * 0.4, top * 1.02, z + Math.sign(z) * r * 9], mid, r * 0.55, 8);
    k.add('dark', new THREE.CylinderGeometry(pad * 0.72, pad, pad * 0.32, 20), [X, foot, Z]);
  }
  return k;
}

const COLD = new THREE.Color(0xb9bcc2), HOT = new THREE.Color(0x4a2f2a);
export const PARTS = ['motor', 'tanque', 'oxigeno', 'bodega', 'cabina'];

/**
 * Devuelve un grupo (en metros) con update(potencia, tiempo, patas) y las piezas desmontables:
 * parts y anchors por nombre, setPart(nombre, visible) y highlight(nombre | null)
 */
export function buildHull(id) {
  const spec = HULLS.find((h) => h.id === id) || HULLS[0], L = spec.length, panel = L < 20 ? 0.7 : L < 50 ? 1 : 1.9;
  const std = (p) => new THREE.MeshStandardMaterial(p);
  const mats = {
    hull: plated({ color: 0xd9d7d0, roughness: 0.55, metalness: 0.15 }, panel), accent: plated({ color: 0xe0801f, roughness: 0.55, metalness: 0.1 }, panel),
    gold: plated({ color: 0xb98a3a, roughness: 0.35, metalness: 0.35 }, panel * 0.6), dark: std({ color: 0x2a2c31, roughness: 0.7, metalness: 0.2 }),
    metal: std({ color: 0x8b8f96, roughness: 0.45, metalness: 0.35 }), nozzle: std({ color: 0x4a4644, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }),
    glass: std({ color: 0x0b1420, roughness: 0.08, metalness: 0.2, emissive: 0x16202a, emissiveIntensity: 0.6 }), oxy: std({ color: 0x8fb9cf, roughness: 0.35, metalness: 0.2 }),
    solar: plated({ color: 0x1a2c5e, roughness: 0.3, metalness: 0.3 }, 0.55), radiator: plated({ color: 0xb9bcc2, roughness: 0.7, metalness: 0.05, emissive: 0xff3a0c, emissiveIntensity: 0 }, L < 50 ? 0.5 : 1.2),
    lit: new THREE.MeshBasicMaterial({ color: 0xffdf9e }), hot: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  };
  const kit = new Kit(), ringKit = new Kit(), P = Object.fromEntries(PARTS.map((n) => [n, new Kit()]));
  ({ colibri, hornero, condor })[spec.id](kit, ringKit, P);
  const group = kit.build(mats), parts = {};
  for (const n of PARTS) { parts[n] = P[n].build(mats); parts[n].name = n; group.add(parts[n]); }
  let ring = null;
  if (Object.keys(ringKit.parts).length) { ring = ringKit.build(mats); ring.position.z = -26; group.add(ring); }
  const gear = gearKit(spec.id, spec.ground).build(mats); group.add(gear);
  const plume = plumeMaterial(), jets = P.motor.engines.map(([x, y, , r]) => { // todos los chorros, en una sola malla
    const len = r * 9, g = new THREE.CylinderGeometry(r * 0.1, r * 0.74, len, 20, 8, true);
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.uv.array.length }, (_, i) => (i % 2 ? 1 - (g.attributes.position.getY((i - 1) / 2) + len / 2) / len : 0)), 2));
    return g.translate(0, len / 2, 0).rotateX(Math.PI / 2).translate(x, y, 0);
  });
  const jet = new THREE.Mesh(mergeGeometries(jets), plume); jet.position.z = P.motor.engines[0][2] - P.motor.engines[0][3] * 0.75; jet.renderOrder = 5; parts.motor.add(jet);
  jets.forEach((g) => g.dispose());
  // Luces: las dos de posición quedan fijas; las blancas destellan
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true }), lights = [kit.lights.slice(0, 2), kit.lights.slice(2)].map((list) => {
    const m = new THREE.Mesh(mergeGeometries(list.map(([x, y, z, c]) => {
      const g = new THREE.SphereGeometry(Math.max(0.07, L * 0.0032), 10, 8).translate(x, y, z), k = new THREE.Color(c), n = g.attributes.position.count;
      return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [k.r, k.g, k.b][i % 3]), 3));
    })), lamp); group.add(m); return m;
  });
  group.traverse((o) => { o.frustumCulled = false; });
  const lens = new Map(); let lit = null; // copias ámbar de los materiales, solo si se resalta algo
  const amber = (m) => {
    if (!lens.has(m)) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.emissive.set(0xffb454); c.emissiveIntensity = 0.24; c.color.lerp(c.emissive, 0.5); lens.set(m, c); }
    return lens.get(m);
  };
  group.spec = spec; group.parts = parts;
  group.anchors = Object.fromEntries(PARTS.map((n) => [n, new THREE.Vector3(...P.anchors[n])]));
  group.setPart = (n, on) => { if (parts[n]) parts[n].visible = !!on; };
  group.highlight = (n) => {
    if (lit === (n || null)) return;
    if (lit) for (const o of parts[lit].children) if (o.userData.base) o.material = o.userData.base;
    lit = parts[n] ? n : null;
    if (lit) for (const o of parts[lit].children) if (o.material.emissive) { o.userData.base = o.material; o.material = amber(o.material); }
  };
  group.update = (power, time, legs = 0) => {
    gear.visible = legs > 0.01; gear.scale.set(0.55 + 0.45 * legs, Math.max(0.05, legs), 1);
    plume.uniforms.uPower.value = power; plume.uniforms.uTime.value = time; jet.visible = power > 0.002;
    mats.hot.color.setRGB(0.04 + power * 0.75, 0.025 + power * 0.8, 0.02 + power);
    mats.radiator.emissiveIntensity = 0.4 * power; mats.radiator.color.copy(COLD).lerp(HOT, Math.min(1, power * 3)); // al rojo cuando trabaja
    lights[1].visible = time % 1.6 < 0.09;
    if (ring) ring.rotation.z = time * 0.35;
  };
  group.dispose = () => { group.traverse((o) => o.geometry?.dispose()); for (const m of [...Object.values(mats), ...lens.values(), plume, lamp]) m.dispose(); };
  return group;
}
