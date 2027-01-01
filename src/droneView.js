// Sondas a la vista durante todo el viaje: tres modelos, un recorrido continuo y una cámara para seguirlas.
// El recorrido sale de d.phase y d.t (horas): cada etapa arranca donde terminó la anterior. Lo que hace falta recordar va en d.path.
// Marcos: «rel» es km desde el centro del mundo sin girar con él; lo que toca el suelo se guarda en el marco del mundo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from './hulls.js';
import { grime } from './grime.js';
import { CRATE, Mine, crateGeo, reel } from './mineView.js';
import { PHASES, telemetry } from './fleet.js';
import { gmOf, surfaceGravity } from './gravity.js';
import { orbitRadius } from './rules.js';
import { isSolid } from './solid.js';
import { clamp, smooth } from './util.js';

const M = 0.001, TAU = Math.PI * 2, ORDER = ['caida', 'entrada', 'trabajo', 'subida', 'cita', 'espera'], MOST = 8, TRAIL = 72;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------ modelos
// color, rugosidad, metal, dibujo (1 placas, 2 celdas solares, 3 losetas térmicas, 4 luz, 5 tela, 6 manta dorada, 7 metal cepillado, 8 vidrio)
const PAINT = {
  hull: ['#e9e6de', 0.5, 0.05, 1], dark: ['#26282d', 0.8, 0.1, 0], accent: ['#e0801f', 0.55, 0, 0], yellow: ['#e8b51c', 0.5, 0, 1], gold: ['#d09a35', 0.28, 0.85, 6], metal: ['#8b8f96', 0.38, 0.75, 7], eye: ['#9fe6ff', 0.4, 0, 4], brown: ['#5f4a39', 0.7, 0, 1], grey: ['#7d8288', 0.55, 0.2, 1],
  panel: ['#1c3566', 0.25, 0.35, 2], tile: ['#3a2c25', 0.95, 0, 3], lamp: ['#fff2d0', 0.5, 0, 4], red: ['#ff4630', 0.5, 0, 4], glass: ['#0a1420', 0.06, 0.6, 8], white: ['#f3f0ea', 0.8, 0, 5], orange: ['#e2601c', 0.8, 0, 5],
};
const LEG = 1, PANEL = 2, ARM = 3, SCOOP = 5; // articulaciones: el valor de uA mueve todas las del mismo tipo; la 4 gira con uSpin (ruedas, volantes)
/** Junta todo en una sola malla: el color y la articulación van en cada vértice, así cada sonda es una llamada de dibujo */
export class Rig extends Kit {
  constructor() { super(); this.joint(0); this.all = []; }
  joint(kind, amp = 0, pivot = [0, 0, 0], axis = [0, 1, 0]) { this.j = { kind, amp, pivot, axis }; return this; }
  add(mat, ...a) {
    super.add(mat, ...a); const g = this.parts[mat].at(-1), n = g.attributes.position.count, [c, r, m, k] = PAINT[mat], C = new THREE.Color(c), j = this.j;
    const fill = (name, v) => { const f = new Float32Array(n * v.length); for (let i = 0; i < f.length; i++) f[i] = v[i % v.length]; g.setAttribute(name, new THREE.BufferAttribute(f, v.length)); };
    fill('color', [C.r, C.g, C.b]); fill('pbr', [r, m, k]); fill('hp', j.pivot); fill('hx', j.axis); fill('hk', [j.kind, j.amp]); g.deleteAttribute('uv'); this.all.push(g); return this;
  }
  /** Pata con amortiguador y plato. a: ángulo; se pliega hacia arriba contra el cuerpo */
  leg(a, r0, y0, r1, y1, w, fold) {
    const c = Math.cos(a), s = Math.sin(a), at = (r, y, t = 0) => [c * r - s * t, y, s * r + c * t];
    this.joint(LEG, fold, at(r0, y0), [-s, 0, c]).bar('metal', at(r0, y0), at(r1, y1), w, 10).bar('dark', at(r0 + (r1 - r0) * 0.12, y0 + (y1 - y0) * 0.12), at(r0 + (r1 - r0) * 0.55, y0 + (y1 - y0) * 0.55), w * 1.55, 10);
    for (const t of [-1, 1]) this.bar('metal', at(r0, y0 - (y0 - y1) * 0.42, t * w * 5), at(r0 + (r1 - r0) * 0.72, y0 + (y1 - y0) * 0.72), w * 0.55, 6);
    for (const t of [-1, 1]) this.bar('metal', at(r0, y0 - (y0 - y1) * 0.42, t * w * 5), at(r0 * 0.7, y0 + w, t * w * 2), w * 0.55, 6); // el tensor nace en el casco
    this.add('dark', new THREE.CylinderGeometry(w * 2.6, w * 3.4, w * 1.1, 18), at(r1, y1 + w * 0.5)).add('metal', new THREE.SphereGeometry(w * 1.5, 12, 8), at(r1, y1 + w * 1.3));
    const m = (t, up = 0) => at(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t + up);
    for (const t of [0.12, 0.55, 0.88]) this.add('dark', new THREE.SphereGeometry(w * (t > 0.6 ? 1.35 : 1.75), 10, 8), m(t), [0, -a, 0], [1, 0.55, 1]);
    this.pipe('dark', [m(0.04, w * 2), m(0.3, w * 3.4), m(0.58, w * 2), m(0.86, w * 1.6)], w * 0.26, 5);
    return this.joint(0);
  }
  /** Ala solar con bastidor: sale de x0 hacia el lado s y se pliega hacia arriba */
  wing(s, x0, y, z, len, wide, r = 0.03) {
    this.joint(PANEL, s * Math.PI / 2, [s * x0, y, z], [0, 0, 1]); const mid = s * (x0 + 0.18 + len / 2);
    this.bar('metal', [s * x0, y, z], [s * (x0 + 0.2), y, z], r * 1.6, 8).box('panel', len, r * 0.9, wide, mid, y, z);
    for (const d of [-1, 1]) { this.box('metal', len + r * 2, r * 1.5, r * 1.5, mid, y, z + d * wide / 2); this.box('metal', r * 1.5, r * 1.5, wide, mid + d * len / 2, y, z); }
    this.box('metal', r, r * 1.3, wide, mid, y, z);
    for (const d of [-0.25, 0.25]) this.box('metal', r * 0.6, r * 1.15, wide, mid + d * len, y, z);
    for (const d of [-1, 1]) { this.bar('dark', [s * (x0 + 0.05), y, z], [mid - s * len * 0.3, y - r * 2, z + d * wide * 0.42], r * 0.35, 5); this.add('dark', new THREE.CylinderGeometry(r * 1.8, r * 1.8, r * 3, 10), [s * (x0 + 0.2), y, z + d * wide * 0.25], [Math.PI / 2, 0, 0]); }
    return this.joint(0);
  }
  nozzle(x, y, z, r) { (this.jets ||= []).push([x, y - r * 1.9, z, r, 0]); this.add('metal', new THREE.CylinderGeometry(r * 0.42, r, r * 1.9, 20, 1, true), [x, y - r * 0.95, z]).add('dark', new THREE.CylinderGeometry(r * 0.4, r * 0.93, r * 1.8, 20, 1, true), [x, y - r * 0.95, z]).add('dark', new THREE.CylinderGeometry(r * 0.6, r * 0.6, r * 0.7, 16), [x, y + r * 0.2, z]);
    for (const [t, q] of [[0.3, 0.58], [0.65, 0.79], [0.98, 1.0]]) this.add('metal', new THREE.TorusGeometry(r * q, r * 0.045, 6, 28), [x, y - r * 1.9 * t, z], [Math.PI / 2, 0, 0]);
    this.add('metal', new THREE.CylinderGeometry(r * 0.72, r * 0.72, r * 0.14, 20), [x, y - r * 0.02, z]);
    for (const d of [-1, 1]) this.pipe('gold', [[x + d * r * 0.5, y + r * 0.4, z], [x + d * r * 0.85, y - r * 0.05, z], [x + d * r * 0.55, y - r * 0.6, z]], r * 0.09, 5);
    return this; }
  collar(y, r) { this.bolts(y + 0.01, r * 1.02, 16, r * 0.05); return this.add('metal', new THREE.CylinderGeometry(r, r * 1.12, 0.16, 28), [0, y - 0.08, 0]).add('dark', new THREE.TorusGeometry(r * 0.82, r * 0.12, 8, 28), [0, y, 0], [Math.PI / 2, 0, 0]); }
  /** Caño o cable curvo que pasa por los puntos */
  pipe(mat, pts, r, seg = 6) { return this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), pts.length * 8, r, seg, false)); }
  /** Bloque de propulsores de maniobra: cuatro toberitas en cruz. n: hacia dónde sobresale (horizontal) */
  thruster(x, y, z, s, n) {
    const a = Math.atan2(n[0], n[2]), at = (u, v, w) => [x + Math.cos(a) * u + Math.sin(a) * w, y + v, z - Math.sin(a) * u + Math.cos(a) * w];
    this.add('hull', new THREE.BoxGeometry(s, s, s * 0.6), at(0, 0, 0), [0, a, 0]);
    for (const [u, v, rz, rx] of [[0, 1, 0, 0], [0, -1, Math.PI, 0], [1, 0, -Math.PI / 2, 0], [-1, 0, Math.PI / 2, 0]]) this.add('dark', new THREE.CylinderGeometry(s * 0.24, s * 0.1, s * 0.4, 10, 1, true), at(u * s * 0.68, v * s * 0.68, s * 0.05), [rx, a, rz], [1, 1, 1]);
    return this;
  }
  /** Bulones en ronda alrededor del eje vertical */
  bolts(y, r, n, size) { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; this.add('metal', new THREE.CylinderGeometry(size, size, size * 1.2, 6), [Math.cos(a) * r, y, Math.sin(a) * r]); } return this; }
  /** Baranda de sujeción: de a hasta b, separada del casco según off */
  rail(a, b, off, r = 0.018) { const o = (p) => p.map((v, i) => v + off[i]); this.bar('yellow', o(a), o(b), r, 8); for (const t of [0, 0.5, 1]) { const p = a.map((v, i) => v + (b[i] - v) * t); this.bar('metal', p, o(p), r * 0.8, 6); } return this; }
  /** Antena de látigo con bobina */
  whip(a, b, r) { return this.bar('metal', a, b, r, 5).add('dark', new THREE.CylinderGeometry(r * 3, r * 3.6, r * 10, 10), a).add('metal', new THREE.SphereGeometry(r * 2.2, 8, 6), b); }
  /** Antena parabólica: de base a hub, mirando hacia dir, con su trípode y alimentador */
  dish(base, hub, dir, r) {
    const n = V(...dir).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n), e = new THREE.Euler().setFromQuaternion(q), rot = [e.x, e.y, e.z];
    const at = (x, y, z) => V(x, y, z).applyQuaternion(q).add(V(...hub)).toArray(), bowl = [0.001, 0.25, 0.5, 0.75, 1].map((t) => new THREE.Vector2(t * r, t * t * r * 0.32));
    this.bar('metal', base, hub, r * 0.09, 8).add('dark', new THREE.SphereGeometry(r * 0.17, 12, 8), base).add('white', new THREE.LatheGeometry(bowl, 30), hub, rot).add('metal', new THREE.TorusGeometry(r, r * 0.035, 6, 32).rotateX(Math.PI / 2), at(0, r * 0.32, 0), rot);
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; this.bar('metal', at(Math.cos(a) * r * 0.93, r * 0.28, Math.sin(a) * r * 0.93), at(0, r * 0.75, 0), r * 0.022, 5); }
    return this.add('gold', new THREE.CylinderGeometry(r * 0.09, r * 0.12, r * 0.18, 10), at(0, r * 0.75, 0), rot);
  }
  /** Cabezal de cámaras sobre su mástil: dos lentes con parasol, mirando hacia adelante (−Z) */
  eyes(base, head, s) {
    const [x, y, z] = head, side = [Math.PI / 2, 0, 0];
    this.bar('metal', base, head, s * 0.16, 10).add('dark', new THREE.CylinderGeometry(s * 0.28, s * 0.34, s * 0.3, 12), base).add('white', new THREE.BoxGeometry(s * 1.9, s * 0.75, s * 0.7), head).box('gold', s * 1.94, s * 0.12, s * 0.74, x, y + s * 0.4, z);
    for (const d of [-0.55, 0.55]) this.add('dark', new THREE.CylinderGeometry(s * 0.27, s * 0.27, s * 0.34, 16, 1, true), [x + d * s, y, z - s * 0.48], side).add('glass', new THREE.SphereGeometry(s * 0.2, 14, 8), [x + d * s, y, z - s * 0.37], [0, 0, 0], [1, 1, 0.5]).add('metal', new THREE.TorusGeometry(s * 0.27, s * 0.035, 6, 20), [x + d * s, y, z - s * 0.65]);
    return this.add('red', new THREE.SphereGeometry(s * 0.07, 8, 6), [x, y + s * 0.16, z - s * 0.37]);
  }
  merge() { return occlude(mergeGeometries(this.all)); }
}

/**
 * Sombra de contacto horneada por vértice (atributo occ): las partes fijas se marcan en una grilla y cada vértice mira cuánto tiene tapado
 * alrededor de su normal. Se calcula una sola vez por modelo; las partes que se mueven no hacen sombra
 */
function occlude(g) {
  g.computeBoundingBox(); const P = g.attributes.position.array, N = g.attributes.normal.array, J = g.attributes.hk.array, n = g.attributes.position.count, box = g.boundingBox, size = box.getSize(V());
  const cell = Math.max(size.x, size.y, size.z) / 64, o = box.min, nx = Math.ceil(size.x / cell) + 1, ny = Math.ceil(size.y / cell) + 1, nz = Math.ceil(size.z / cell) + 1, grid = new Uint8Array(nx * ny * nz);
  const filled = (x, y, z) => { const i = Math.floor((x - o.x) / cell), j = Math.floor((y - o.y) / cell), k = Math.floor((z - o.z) / cell); return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 0 : grid[i + nx * (j + ny * k)]; };
  for (let t = 0; t < n; t += 3) {
    if (J[t * 2]) continue;
    const a = t * 3, b = a + 3, c = a + 6, longest = Math.max(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), m = Math.max(1, Math.ceil(longest / cell * 1.5));
    for (let u = 0; u <= m; u++) for (let v = 0; u + v <= m; v++) { const p = u / m, q = v / m, x = P[a] + (P[b] - P[a]) * p + (P[c] - P[a]) * q, y = P[a + 1] + (P[b + 1] - P[a + 1]) * p + (P[c + 1] - P[a + 1]) * q, z = P[a + 2] + (P[b + 2] - P[a + 2]) * p + (P[c + 2] - P[a + 2]) * q;
      grid[Math.floor((x - o.x) / cell) + nx * (Math.floor((y - o.y) / cell) + ny * Math.floor((z - o.z) / cell))] = 1; }
  }
  // direcciones parejas en la esfera; cada vértice usa las de su hemisferio, pesadas por el coseno
  const D = Array.from({ length: 16 }, (_, i) => { const y = 1 - (i + 0.5) / 8, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), occ = new Float32Array(n), seen = new Map();
  for (let v = 0; v < n; v++) {
    const i = v * 3, x = P[i], y = P[i + 1], z = P[i + 2], ax = N[i], ay = N[i + 1], az = N[i + 2], key = ((((Math.round(x * 500) + 8192) * 16384 + Math.round(y * 500) + 8192) * 16384 + Math.round(z * 500) + 8192) * 125) + (Math.round(ax * 2) + 2) * 25 + (Math.round(ay * 2) + 2) * 5 + Math.round(az * 2) + 2; // posición y normal en un número
    let value = seen.get(key);
    if (value === undefined) {
      let hit = 0, all = 0; const sx = x + ax * cell * 1.8, sy = y + ay * cell * 1.8, sz = z + az * cell * 1.8;
      for (const [dx, dy, dz] of D) { const w = dx * ax + dy * ay + dz * az; if (w <= 0.2) continue; all += w; for (let r = 1; r <= 6; r++) if (filled(sx + dx * cell * r * 1.4, sy + dy * cell * r * 1.4, sz + dz * cell * r * 1.4)) { hit += w * (1 - (r - 1) / 7); break; } }
      seen.set(key, value = all ? hit / all : 0);
    }
    occ[v] = value;
  }
  g.setAttribute('occ', new THREE.BufferAttribute(occ, 1)); return g;
}

const BUILD = {
  // Chica: chasis de seis lados, cuatro tanques dorados y dos alas solares
  chingolo() {
    const k = new Rig();
    k.add('hull', new THREE.CylinderGeometry(0.66, 0.78, 0.95, 6), [0, 0.15, 0]).add('accent', new THREE.CylinderGeometry(0.69, 0.69, 0.1, 6), [0, 0.5, 0]).add('dark', new THREE.CylinderGeometry(0.98, 0.9, 0.14, 6), [0, -0.42, 0]).collar(1.15, 0.36);
    k.bar('metal', [0, 0.6, 0], [0, 1.05, 0], 0.2, 16);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      k.add('gold', new THREE.SphereGeometry(0.39, 26, 18), [c * 0.92, 0.12, s * 0.92]).add('metal', new THREE.TorusGeometry(0.395, 0.022, 6, 30), [c * 0.92, 0.12, s * 0.92], [Math.PI / 2, 0, 0]).bar('metal', [c * 0.5, 0.52, s * 0.5], [c * 0.92, 0.5, s * 0.92], 0.035, 8);
      k.leg(a, 0.86, -0.36, 1.75, -1.72, 0.05, 2.15); }
    for (const s of [-1, 1]) k.wing(s, 0.84, -0.42, 0, 1.45, 1.05);
    k.nozzle(0, -0.45, 0, 0.3);
    k.dish([0.28, 0.6, -0.34], [0.52, 0.82, -0.7], [0.35, 0.65, -0.68], 0.34).eyes([-0.34, 0.62, -0.36], [-0.34, 0.98, -0.42], 0.14);
    // manta dorada en la etapa de abajo, radiador en la espalda y visor de estrellas
    k.add('gold', new THREE.CylinderGeometry(0.762, 0.795, 0.25, 6, 1, true), [0, -0.225, 0]);
    k.box('white', 0.44, 0.34, 0.03, -0.01, 0.2, 0.68); for (let i = 0; i < 6; i++) k.box('metal', 0.022, 0.34, 0.035, -0.185 + i * 0.07, 0.2, 0.695);
    k.add('dark', new THREE.CylinderGeometry(0.085, 0.055, 0.2, 14, 1, true), [0.36, 0.74, 0.04], [0, 0, -0.6]).add('glass', new THREE.SphereGeometry(0.045, 10, 8), [0.33, 0.7, 0.04]).box('grey', 0.13, 0.09, 0.13, 0.31, 0.65, 0.04);
    k.bar('metal', [-0.45, 0.6, 0.3], [-0.45, 1.12, 0.3], 0.012, 5).add('red', new THREE.SphereGeometry(0.045, 10, 8), [-0.45, 1.12, 0.3]).box('dark', 0.2, 0.14, 0.08, 0.3, -0.3, -0.84).box('dark', 0.2, 0.14, 0.08, -0.3, -0.3, -0.84).box('lamp', 0.13, 0.07, 0.03, 0.3, -0.3, -0.89).box('lamp', 0.13, 0.07, 0.03, -0.3, -0.3, -0.89);
    // detalle: tapas, cañerías entre tanques, propulsores de maniobra, cajas de equipo
    k.bolts(0.57, 0.6, 12, 0.022).bolts(-0.34, 0.86, 18, 0.024);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a), b = a + Math.PI / 2;
      k.pipe(i % 2 ? 'metal' : 'gold', [[c * 0.92, -0.25, s * 0.92], [Math.cos(a + 0.35) * 0.86, -0.34, Math.sin(a + 0.35) * 0.86], [Math.cos(b - 0.35) * 0.86, -0.34, Math.sin(b - 0.35) * 0.86], [Math.cos(b) * 0.92, -0.25, Math.sin(b) * 0.92]], 0.022);
      k.add('dark', new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), [c * 0.92, 0.52, s * 0.92]).add('metal', new THREE.TorusGeometry(0.395, 0.012, 5, 30), [c * 0.92, 0.12, s * 0.92], [0, -a, 0]); }
    for (const s of [-1, 1]) { k.thruster(s * 0.62, 0.34, -0.42, 0.13, [s * 0.83, 0, -0.55]).thruster(s * 0.62, 0.34, 0.42, 0.13, [s * 0.83, 0, 0.55]); }
    k.box('grey', 0.34, 0.3, 0.09, 0.2, 0.12, -0.66).box('dark', 0.26, 0.03, 0.02, 0.2, 0.18, -0.715).box('dark', 0.26, 0.03, 0.02, 0.2, 0.1, -0.715).box('dark', 0.26, 0.03, 0.02, 0.2, 0.02, -0.715);
    k.pipe('dark', [[-0.38, 0.68, -0.34], [-0.2, 0.6, -0.5], [0.05, 0.5, -0.66], [0.2, 0.26, -0.7]], 0.016, 5).pipe('accent', [[-0.45, 0.62, 0.3], [-0.2, 0.75, 0.25], [0, 0.9, 0.18]], 0.014, 5);
    k.whip([0.35, 0.62, 0.35], [0.72, 1.35, 0.72], 0.008);
    return { k, S: 2, top: 1.15, foot: 1.72, shield: 1.55, shieldY: -0.95 };
  },
  // Robusta: cápsula cónica de panza ancha, pecho amarillo, cuatro motores y brazo con balde
  benteveo() {
    const k = new Rig(), ring = (m, r0, r1, y0, y1, seg = 40) => k.add(m, new THREE.CylinderGeometry(r1, r0, y1 - y0, seg), [0, (y0 + y1) / 2, 0]);
    ring('dark', 1.75, 1.95, -0.95, -0.7); ring('yellow', 1.95, 1.72, -0.7, 0.05); ring('dark', 1.74, 1.7, 0.05, 0.14); ring('hull', 1.7, 0.95, 0.14, 1.25); ring('brown', 0.95, 0.8, 1.25, 1.5); k.collar(1.72, 0.55); ring('metal', 0.6, 0.5, 1.5, 1.62);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, c = Math.cos(a), s = Math.sin(a); k.bar('grey', [c * 1.73, 0.14, s * 1.73], [c * 0.98, 1.25, s * 0.98], 0.035, 5); }
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      k.leg(a, 1.86, -0.45, 2.75, -2.2, 0.1, 2.35).nozzle(c * 1.05, -0.9, s * 1.05, 0.32); k.add('white', new THREE.CapsuleGeometry(0.2, 0.5, 6, 14), [c * 1.7, 0.42, s * 1.7], [0, -a, 0]); for (const d of [-0.2, 0.2]) k.add('metal', new THREE.TorusGeometry(0.205, 0.018, 5, 22), [c * 1.7, 0.42 + d, s * 1.7], [Math.PI / 2, 0, 0]); }
    for (const s of [-1, 1]) { k.wing(s, 1.95, -0.55, 0, 1.75, 1.7, 0.045); k.add('glass', new THREE.CylinderGeometry(0.17, 0.17, 0.08, 20), [s * 0.45, 0.72, -1.3], [Math.PI / 2 - 0.6, 0, 0]).add('metal', new THREE.TorusGeometry(0.18, 0.035, 8, 22), [s * 0.45, 0.74, -1.33], [-0.6, 0, 0]); }
    // Brazo con balde: el antebrazo barre el suelo y, en vuelo, queda cruzado contra el frente
    k.add('metal', new THREE.CylinderGeometry(0.2, 0.24, 0.3, 18), [1.0, -0.4, -1.8]).bar('yellow', [1.0, -0.35, -1.82], [1.05, 0.72, -2.0], 0.1, 12).add('metal', new THREE.SphereGeometry(0.16, 16, 12), [1.05, 0.72, -2.0]);
    k.joint(ARM, 1, [1.05, 0.72, -2.0], [0, 0.58, -0.81]).bar('yellow', [1.05, 0.72, -2.0], [1.05, -1.3, -3.4], 0.08, 12).bar('metal', [1.05, 0.5, -2.32], [1.05, -0.9, -3.28], 0.04, 8);
    k.pipe('dark', [[1.18, 0.7, -2.0], [1.22, 0.1, -2.55], [1.18, -0.75, -2.98], [1.14, -1.3, -3.4]], 0.022, 5).add('dark', new THREE.CylinderGeometry(0.11, 0.11, 0.3, 14), [1.05, -1.32, -3.4], [0, 0, Math.PI / 2]);
    { // balde: media caña abierta, tapas, filo y dientes
      const at = [1.05, -1.6, -3.52], turn = [0, 0, Math.PI / 2];
      k.add('grey', new THREE.CylinderGeometry(0.3, 0.3, 0.62, 22, 1, true, Math.PI, Math.PI), at, turn).add('dark', new THREE.CylinderGeometry(0.28, 0.28, 0.6, 22, 1, true, Math.PI, Math.PI), at, turn);
      for (const d of [-0.31, 0.31]) k.add('grey', new THREE.CircleGeometry(0.3, 16, Math.PI, Math.PI), [at[0] + d, at[1], at[2]], [0, Math.PI / 2, 0]);
      k.box('metal', 0.66, 0.05, 0.09, 1.05, -1.6, -3.82);
      for (let i = 0; i < 5; i++) k.add('metal', new THREE.ConeGeometry(0.035, 0.18, 6), [0.81 + i * 0.12, -1.6, -3.95], [-Math.PI / 2, 0, 0]); }
    k.joint(0).bar('metal', [-0.6, 1.1, 0.5], [-0.75, 1.62, 0.6], 0.02, 6).add('red', new THREE.SphereGeometry(0.07, 10, 8), [-0.75, 1.62, 0.6]);
    for (const s of [-1, 1]) k.box('dark', 0.36, 0.22, 0.1, s * 0.7, -0.2, -1.71, [0, s * 0.35, 0]).box('lamp', 0.26, 0.12, 0.04, s * 0.72, -0.2, -1.765, [0, s * 0.35, 0]);
    // detalle: bulones, escotilla, barandas, maniobra, cañerías y sensores
    k.bolts(0.16, 1.72, 48, 0.026).bolts(-0.69, 1.93, 40, 0.03).bolts(1.27, 0.94, 24, 0.022);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      if (i !== 3) k.thruster(c * 1.42, 0.72, s * 1.42, 0.2, [c, 0, s]);
      k.pipe('gold', [[Math.cos(a + 0.3) * 1.8, -0.9, Math.sin(a + 0.3) * 1.8], [Math.cos(a + 0.7) * 1.98, -0.82, Math.sin(a + 0.7) * 1.98], [Math.cos(a + 1.25) * 1.82, -0.9, Math.sin(a + 1.25) * 1.82]], 0.04);
      k.add('gold', new THREE.SphereGeometry(0.34, 24, 16), [c * 1.38, -0.95, s * 1.38]).add('metal', new THREE.TorusGeometry(0.345, 0.018, 6, 30), [c * 1.38, -0.95, s * 1.38], [Math.PI / 2, 0, 0]); }
    for (const s of [-1, 1]) { k.rail([s * 0.95, 0.24, -1.44], [s * 0.6, 1.08, -0.95], [s * 0.04, 0.07, -0.1], 0.022); }
    { // escotilla apoyada en la pared inclinada del costado izquierdo
      const n = V(-1.11, 0.75, 0).normalize(), at = (d) => V(-1.325, 0.695, 0.1).addScaledVector(n, d).toArray(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n)), q = [e.x, e.y, e.z];
      const ring = new THREE.TorusGeometry(0.28, 0.028, 8, 34).rotateX(Math.PI / 2);
      k.add('grey', new THREE.CylinderGeometry(0.27, 0.27, 0.07, 30), at(0.02), q).add('metal', ring, at(0.06), q).bar('dark', V(...at(0.08)).add(V(0, 0, -0.1)).toArray(), V(...at(0.08)).add(V(0, 0, 0.1)).toArray(), 0.02, 8); }
    k.pipe('dark', [[-0.75, 1.15, 0.55], [-1.05, 0.95, 0.75], [-1.3, 0.62, 0.72], [-1.5, 0.3, 0.75]], 0.028, 5).whip([0.5, 1.4, 0.45], [0.95, 2.35, 0.85], 0.012);
    k.add('dark', new THREE.CylinderGeometry(0.14, 0.18, 0.22, 16), [0.55, 1.34, -0.62], [-0.7, 0, -0.3]).add('glass', new THREE.SphereGeometry(0.1, 16, 10), [0.59, 1.43, -0.69]);
    k.dish([-0.5, 1.18, -0.72], [-0.88, 1.42, -1.12], [-0.45, 0.6, -0.66], 0.42).eyes([0.02, 1.25, -0.9], [0.02, 1.58, -1.06], 0.17);
    // radiadores de aletas sobre el faldón, manta dorada bajo la franja y caja de muestras con su tolva
    for (const a of [0.16, Math.PI - 0.16, Math.PI + 0.42]) { const c = Math.cos(a), s = Math.sin(a), at = (r, t) => [c * r - s * t, -0.32, s * r + c * t];
      k.add('dark', new THREE.BoxGeometry(0.06, 0.52, 0.62), at(1.86, 0), [0, -a, 0]); for (let i = 0; i < 7; i++) k.add('metal', new THREE.BoxGeometry(0.13, 0.5, 0.022), at(1.93, -0.27 + i * 0.09), [0, -a, 0]); }
    k.add('gold', new THREE.CylinderGeometry(1.765, 1.94, 0.2, 40, 1, true), [0, -0.84, 0]);
    k.box('grey', 0.46, 0.34, 0.34, 0.55, 0.42, -1.55).add('metal', new THREE.CylinderGeometry(0.17, 0.08, 0.17, 18, 1, true), [0.55, 0.68, -1.55]).add('dark', new THREE.TorusGeometry(0.17, 0.018, 6, 22), [0.55, 0.765, -1.55], [Math.PI / 2, 0, 0]);
    return { k, S: 3.4, top: 1.72, foot: 2.2, shield: 2.5, shieldY: -1.62 };
  },
  // Grande: cuerpo sustentador con alas, panza de losetas y dos bocas que tragan atmósfera
  carancho() {
    const k = new Rig(), plan = (pts, t) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: t, bevelEnabled: true, bevelSize: t * 0.5, bevelThickness: t * 0.4, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    const Z = [[-5.4, 0.12, 0.1], [-5, 0.55, 0.42], [-4, 1.05, 0.8], [-2.4, 1.45, 1.1], [0, 1.65, 1.25], [2.6, 1.6, 1.2], [4.2, 1.35, 1.0]];
    const section = (z) => { let i = 1; while (i < Z.length - 1 && z > Z[i][0]) i++; const a = Z[i - 1], b = Z[i], t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), p = Z[Math.max(0, i - 2)], q = Z[Math.min(Z.length - 1, i + 1)];
      const f = (j) => { const h = b[0] - a[0], m0 = (b[j] - p[j]) / (b[0] - p[0]) * h, m1 = (q[j] - a[j]) / (q[0] - a[0]) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * m1; };
      return [f(1), f(2)]; };
    const skin = (z, a, out = 0) => { const [w, h] = section(z), n = Math.sin(a); return [Math.cos(a) * (w + out), n > 0 ? n * (h + out) : -((-n) ** 0.55) * (h + out) * 0.55, z]; };
    const shell = (a0, a1, z0, z1, na, nz, out = 0) => { const pos = [], idx = []; for (let i = 0; i <= nz; i++) for (let j = 0; j <= na; j++) pos.push(...skin(z0 + (z1 - z0) * i / nz, a0 + (a1 - a0) * j / na, out));
      for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) { const p = i * (na + 1) + j, q = p + na + 1; idx.push(p, q + 1, p + 1, p, q, q + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
    const body = (top) => shell(top ? 0 : Math.PI, top ? Math.PI : TAU, -5.4, 4.2, 28, 40);
    k.add('hull', body(true)).add('tile', body(false)).add('dark', new THREE.CylinderGeometry(1.0, 1.0, 0.1, 28), [0, 0.12, 4.22], [Math.PI / 2, 0, 0], [1.3, 1, 0.8]);
    for (const s of [-1, 1]) { const f = (p) => (s > 0 ? p : p.map(([x, z]) => [-x, z]).reverse());
      k.add('brown', plan(f([[1.2, -2.2], [5.6, 2.9], [5.6, 4.1], [1.2, 3.9]]), 0.16), [0, -0.22, 0]).add('tile', plan(f([[1.2, -2.15], [5.55, 2.95], [5.55, 4.05], [1.2, 3.85]]), 0.06), [0, -0.34, 0]).add('accent', plan(f([[4.7, 1.86], [5.62, 2.9], [5.62, 4.12], [4.7, 4.06]]), 0.17), [0, -0.2, 0]);
      k.add('hull', plan([[0, 0], [2.0, 1.4], [2.0, 2.1], [0, 1.9]].map(([x, z]) => [s * x, z]), 0.1), [s * 1.0, 0.75, 2.2], [0, 0, s * 0.95]); // cola en V
      // Bocas de recolección: se abren hacia los costados
      k.joint(SCOOP, -s * 0.9, [s * 1.3, -0.5, 0], [0, 0, 1]); const X = s * 2.75, Y = -0.95;
      k.add('grey', new THREE.CylinderGeometry(0.62, 0.95, 3.4, 30, 1, true), [X, Y, 0.3], [Math.PI / 2, 0, 0]).add('dark', new THREE.CylinderGeometry(0.6, 0.9, 3.36, 30, 1, true), [X, Y, 0.3], [Math.PI / 2, 0, 0]).add('accent', new THREE.TorusGeometry(0.95, 0.09, 10, 36), [X, Y, -1.4]).add('metal', new THREE.TorusGeometry(0.62, 0.06, 8, 30), [X, Y, 2.0]).add('dark', new THREE.SphereGeometry(0.62, 22, 12), [X, Y, 2.0], [0, 0, 0], [1, 1, 0.6]);
      for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, blade = new THREE.BoxGeometry(0.57, 0.17, 0.025).rotateX(0.7).translate(0.5, 0, 0).rotateZ(a); k.add('metal', blade, [X, Y, -0.95]); }
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; k.box('dark', 0.045, 0.85, 0.07, X + Math.cos(a) * 0.43, Y + Math.sin(a) * 0.43, -1.22, [0, 0, a + Math.PI / 2]); }
      k.add('grey', new THREE.ConeGeometry(0.23, 0.55, 20), [X, Y, -1.22], [-Math.PI / 2, 0, 0]).add('metal', new THREE.SphereGeometry(0.22, 14, 10), [X, Y, -0.95], [0, 0, 0], [1, 1, 1.2]).bar('metal', [s * 1.3, -0.5, -0.4], [s * 1.95, -0.85, -0.4], 0.14, 10).bar('metal', [s * 1.3, -0.5, 1.2], [s * 1.95, -0.85, 1.2], 0.14, 10).joint(0);
      for (const z of [-2.2, 2.9]) k.nozzle(s * 0.75, -0.42, z, 0.36);
      k.add('metal', new THREE.CylinderGeometry(0.52, 0.3, 0.9, 24, 1, true), [s * 0.62, 0.15, 4.65], [Math.PI / 2, 0, 0]); k.jets.push([s * 0.62, 0.15, 5.1, 0.5, 1]);
      k.box('lamp', 0.3, 0.12, 0.1, s * 0.42, 0.05, -4.85); k.add('red', new THREE.SphereGeometry(0.09, 10, 8), [s * 5.6, -0.1, 3.5]);
      k.leg(s > 0 ? 0.55 : Math.PI - 0.55, 1.1, -0.5, 2.5, -2.7, 0.13, -2.3).leg(s > 0 ? -0.75 : Math.PI + 0.75, 1.1, -0.5, 2.5, -2.7, 0.13, -2.3);
    }
    // parabrisas: tres paños que siguen la curva del morro, con su marco
    const H = Math.PI / 2, Wz = [-4.35, -3.45], cuts = [H - 0.78, H - 0.27, H + 0.27, H + 0.78];
    k.add('glass', shell(cuts[0], cuts[3], Wz[0], Wz[1], 18, 8, 0.028));
    for (const a of cuts) k.pipe('dark', [0, 0.25, 0.5, 0.75, 1].map((t) => skin(Wz[0] + (Wz[1] - Wz[0]) * t, a, 0.035)), 0.035, 6);
    for (const z of Wz) k.pipe('dark', Array.from({ length: 9 }, (_, i) => skin(z, cuts[0] + (cuts[3] - cuts[0]) * i / 8, 0.035)), 0.04, 6);
    // tapa negra del morro, franja de servicio y bordes de ataque
    k.add('tile', shell(0, TAU, -5.42, -4.82, 40, 6, 0.018)).add('tile', shell(0, TAU, 3.95, 4.2, 40, 2, 0.012));
    for (const [a0, a1] of [[0.2, 0.3], [Math.PI - 0.3, Math.PI - 0.2]]) { k.add('accent', shell(a0, a1, -3.2, 3.7, 3, 30, 0.014)); k.add('dark', shell(a0 - 0.05, a0 - 0.02, -3.2, 3.7, 2, 30, 0.014)); }
    for (const s of [-1, 1]) { k.bar('dark', [s * 1.25, -0.14, -2.22], [s * 5.62, -0.14, 2.9], 0.09, 10).bar('dark', [s * 5.62, -0.14, 2.9], [s * 5.62, -0.14, 4.1], 0.07, 8);
      // elevones: la ranura y las bisagras
      k.bar('dark', [s * 1.75, -0.015, 3.25], [s * 5.45, -0.015, 3.45], 0.022, 6); for (const x of [1.75, 3.55, 5.45]) k.bar('dark', [s * x, -0.015, 3.25 + (x - 1.75) * 0.054], [s * x, -0.015, 3.95 + (x - 1.75) * 0.05], 0.02, 5);
      for (const x of [2.5, 4.4]) k.box('metal', 0.12, 0.07, 0.28, s * x, 0.0, 3.25 + (x - 1.75) * 0.054);
      // bocas de maniobra en el morro
      for (const [z, a] of [[-4.6, 0.75], [-4.4, 0.75], [-4.2, 0.75], [-4.5, 0.4]]) { const p = skin(z, Math.PI / 2 - s * (Math.PI / 2 - a), 0.022); k.add('dark', new THREE.SphereGeometry(0.075, 10, 6), p, [0, 0, 0], [0.5, 1, 1]); } }
    // juntas entre losetas y pintura, escotillas, barandas, maniobra, antenas
    for (const a of [0, Math.PI]) k.pipe('dark', [-5.3, -4.6, -3.6, -2.4, -1, 0.5, 2, 3.2, 4.15].map((z) => skin(z, a, 0.012)), 0.035, 6);
    for (const z of [-2.9, -0.7, 1.4, 3.4]) k.pipe('grey', Array.from({ length: 13 }, (_, i) => skin(z, 0.06 + (Math.PI - 0.12) * i / 12, 0.004)), 0.016, 5);
    for (const s of [-1, 1]) { const a = H - s * 0.62;
      k.rail(skin(-2.7, a), skin(-1.2, a), [s * 0.09, 0.11, 0], 0.024).rail(skin(-0.3, a), skin(1.2, a), [s * 0.09, 0.11, 0], 0.024);
      k.thruster(...skin(-3.9, H - s * 1.28, 0.05), 0.24, [s, 0, -0.35]).thruster(...skin(3.7, H - s * 1.15, 0.08), 0.28, [s, 0, 0.2]);
      k.pipe('metal', [skin(0.4, H - s * 1.3, 0.06), skin(1.6, H - s * 1.24, 0.1), skin(2.8, H - s * 1.34, 0.08), skin(3.9, H - s * 1.28, 0.05)], 0.04);
      for (let i = 0; i < 4; i++) k.box('dark', 0.5, 0.035, 0.08, s * 0.62, skin(2.2, H)[1] - 0.12, 1.75 + i * 0.17); }
    k.add('grey', new THREE.CylinderGeometry(0.4, 0.4, 0.08, 30), [0, skin(-1.9, H)[1], -1.9], [-0.13, 0, 0]).add('metal', new THREE.TorusGeometry(0.41, 0.035, 8, 34), [0, skin(-1.9, H)[1] + 0.04, -1.9], [H - 0.13, 0, 0]);
    k.whip([0.25, 1.15, 2.9], [0.25, 2.2, 3.35], 0.016).box('grey', 0.07, 0.34, 0.6, -0.3, 1.32, 3.1);
    k.collar(1.62, 0.7).add('metal', new THREE.CylinderGeometry(0.72, 0.9, 0.4, 28), [0, 1.3, 0]);
    k.dish([-0.55, 1.05, 0.9], [-0.62, 1.38, 0.9], [-0.2, 1, -0.35], 0.34).box('dark', 0.5, 0.12, 2.2, 0, 1.22, 2.0);
    return { k, S: 6, top: 1.62, foot: 2.7, shield: 3.6, shieldY: -1.7 };
  },
};
/** Módulos comprados (d.mods): dónde va cada uno en cada modelo */
const SPOT = {
  chingolo: { tank: [[0, 0.16, -1.02, 0.24, 0.72, 'x']], rim: [0.98, 1.13, -0.3, -0.52], arm: [[0.4, 0.6, 0.38], [0.86, 1.02, 0.62], [1.12, 0.36, 1.2], 0.05] },
  benteveo: { tank: [[-1.5, 0.78, 0, 0.27, 0.95, 'z'], [1.5, 0.78, 0, 0.27, 0.95, 'z']], rim: [1.96, 2.13, -0.72, -1.02], arm: [[-1.0, -0.3, -1.86], [-1.2, 0.8, -2.15], [-1.1, -0.55, -3.1], 0.085] },
  carancho: { tank: [[-1.12, 1.12, -1.9, 0.3, 1.3, 'z'], [1.12, 1.12, -1.9, 0.3, 1.3, 'z']], arm: [[0.1, 0.95, -2.7], [0.95, 1.42, -3.3], [1.7, 0.2, -4.6], 0.09] },
};
const MODS = {
  taladro() {}, // se ve en la perforadora: caja más grande y reforzada, y bomba en el carretel (mineView.js)
  tanque(k, p) { for (const [x, y, z, r, L, ax] of p.tank) { const q = ax === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0], at = (d) => (ax === 'x' ? [x + d, y, z] : [x, y, z + d]), side = ax === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]; k.add('white', new THREE.CapsuleGeometry(r, L, 8, 24), [x, y, z], q); for (const d of [-0.32, 0.32]) k.add('metal', new THREE.TorusGeometry(r * 1.02, r * 0.09, 6, 26), at(d * L), side); k.add('orange', new THREE.CylinderGeometry(r * 1.015, r * 1.015, L * 0.2, 24, 1, true), [x, y, z], q).add('dark', new THREE.CylinderGeometry(r * 0.26, r * 0.32, r * 0.4, 12), at(L / 2 + r), q); const c = [x * 0.55, y - r * 0.6, z * 0.6]; for (const d of [-0.32, 0.32]) { const e = at(d * L); k.bar('metal', e, [c[0] + (ax === 'x' ? d * L : 0), c[1], c[2] + (ax === 'z' ? d * L : 0)], r * 0.16, 6); } } },
  escudo(k, p) { // loseta negra a la vista con su aro dorado
    if (p.rim) { const [r0, r1, y0, y1] = p.rim, n = 16; k.add('tile', new THREE.LatheGeometry([[r0, y0], [r1, (y0 + y1) / 2], [r1 * 0.985, y1], [r0 * 0.96, y1]].map((v) => new THREE.Vector2(...v)).reverse(), 48)).add('gold', new THREE.TorusGeometry(r1, r1 * 0.018, 8, 56), [0, (y0 + y1) / 2, 0], [Math.PI / 2, 0, 0]); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; k.box('metal', r1 * 0.05, (y0 - y1) * 0.5, r1 * 0.03, Math.cos(a) * (r0 + r1) / 2, y0 - (y0 - y1) * 0.12, Math.sin(a) * (r0 + r1) / 2, [0, -a, 0]); } }
    else { k.add('tile', new THREE.SphereGeometry(1, 28, 18), [0, -0.12, -4.75], [0, 0, 0], [0.86, 0.5, 1.0]).add('gold', new THREE.TorusGeometry(0.82, 0.05, 8, 40), [0, -0.12, -4.5], [0, 0, 0], [1.02, 0.6, 1]); for (const s of [-1, 1]) k.bar('tile', [s * 1.25, -0.16, -2.1], [s * 5.62, -0.16, 2.9], 0.19, 12).bar('gold', [s * 1.25, 0.03, -1.96], [s * 5.55, 0.03, 3.0], 0.035, 6); } },
  brazo(k, p) { // manipulador de tres tramos con pinza
    const [a, b, c, r] = p.arm, d = [c[0] + (c[0] - b[0]) * 0.08, c[1] - r * 3.2, c[2] + (c[2] - b[2]) * 0.12]; k.add('metal', new THREE.CylinderGeometry(r * 1.9, r * 2.3, r * 2.4, 18), [a[0], a[1] - r * 0.4, a[2]]).joint(ARM, 0.22, a, [0, 1, 0]);
    k.bar('white', a, b, r, 14).bar('orange', a.map((v, i) => v + (b[i] - v) * 0.42), a.map((v, i) => v + (b[i] - v) * 0.58), r * 1.06, 14).bar('white', b, c, r * 0.84, 14).bar('dark', c, d, r * 0.7, 12); for (const [q, w] of [[a, 1.5], [b, 1.5], [c, 1.2]]) k.add('dark', new THREE.SphereGeometry(r * w, 18, 12), q);
    k.bar('metal', b.map((v, i) => v + (c[i] - v) * 0.12 + (i === 1 ? r * 1.5 : 0)), b.map((v, i) => v + (c[i] - v) * 0.7 + (i === 1 ? r * 1.2 : 0)), r * 0.3, 8); for (let i = 0; i < 3; i++) { const t = i / 3 * TAU, u = Math.cos(t) * r * 1.5, v = Math.sin(t) * r * 1.5; k.bar('metal', d, [d[0] + u, d[1] - r * 1.4, d[2] + v], r * 0.3, 8).bar('accent', [d[0] + u, d[1] - r * 1.4, d[2] + v], [d[0] + u * 0.35, d[1] - r * 3, d[2] + v * 0.35], r * 0.26, 8); } k.box('lamp', r * 0.9, r * 0.6, r * 0.6, c[0], c[1] + r * 1.4, c[2]).joint(0); },
};
const modsOf = (d) => (Array.isArray(d.mods) && d.mods.length ? Object.keys(MODS).filter((m) => d.mods.includes(m)).join() : '');
function shieldGeo(r) { // escudo desechable: cono romo con losetas y revés de estructura
  const k = new Rig(), p = [[0.001, -0.42], [0.25, -0.38], [0.5, -0.27], [1, 0]].map(([x, y]) => new THREE.Vector2(x * r, y * r));
  k.add('tile', new THREE.LatheGeometry(p, 48)).add('brown', new THREE.LatheGeometry(p.map((v) => new THREE.Vector2(v.x * 0.985, v.y + 0.05 * r)).reverse(), 48)).add('metal', new THREE.TorusGeometry(r, r * 0.022, 8, 56), [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; k.bar('metal', [c * 0.2, -0.3 * r, s * 0.2], [c * 0.97, 0.03 * r, s * 0.97], r * 0.02, 5); }
  return k.merge();
}
function chuteGeo() { // paracaídas de disco y banda; radio 1, cuerdas de 3,2
  const k = new Rig(), n = 24, L = 3.2;
  for (let i = 0; i < n; i++) { const a = i / n * TAU, w = TAU / n, m = i % 2 ? 'white' : 'orange';
    k.add(m, new THREE.SphereGeometry(1, 3, 8, a, w, 0.16, 1.05), [0, L - 0.42, 0]).add(i % 2 ? 'orange' : 'white', new THREE.SphereGeometry(1, 3, 2, a, w, 1.29, 0.24), [0, L - 0.42, 0]);
    if (i % 2) k.bar('dark', [Math.cos(a) * 0.985, L - 0.27, Math.sin(a) * 0.985], [0, 0, 0], 0.005, 4); }
  return k.merge();
}
function flameGeo(jets) { // un cono por tobera; el largo lo pone el shader
  const pos = [], uv = [], ax = [], n = 18, h = 8;
  for (const [x, y, z, r, rear] of jets) { const at = (i, j) => { const a = i / n * TAU, v = j / h, w = r * 0.86 * (1 + 0.5 * Math.sin(v * 2.4)) * (1 - v * v * 0.86), c = Math.cos(a) * w, s = Math.sin(a) * w; pos.push(...(rear ? [x + c, y + s, z] : [x + c, y, z + s])); uv.push(i / n, v); ax.push(rear, r * 9); };
    for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) { at(i, j); at(i + 1, j); at(i + 1, j + 1); at(i, j); at(i + 1, j + 1); at(i, j + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('ax', new THREE.Float32BufferAttribute(ax, 2)); return g;
}

/** Metal, pintura y losetas. El Sol va por uniforme: la sonda puede estar de noche con la nave al sol */
export function skinMaterial() {
  const u = { uA: { value: [0, 0, 0, 0, 0, 0] }, uSpin: { value: 0 }, uSun: { value: new THREE.Color(3, 3, 3) }, uAmb: { value: new THREE.Color(0, 0, 0) }, uHeat: { value: 0 }, uGlow: { value: 1 }, uBlink: { value: 0 }, uGrime: { value: grime() },
    uDust: { value: new THREE.Vector3(0.23, 0.17, 0.12) }, uFloor: { value: 0 }, uSettle: { value: 0 } }; // color del polvo, altura del suelo del modelo y cuánto se asienta arriba
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 pbr, hp, hx; attribute vec2 hk; attribute float occ; uniform float uA[6], uSpin; varying vec3 vPbr, vRest, vRestN; varying float vOcc;
      vec3 spin(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
      float turn() { return hk.x > 3.5 && hk.x < 4.5 ? uSpin : hk.x > 0.5 ? uA[int(hk.x + 0.5)] * hk.y : 0.0; }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = spin(normal, hx, turn());')
      .replace('#include <begin_vertex>', `vec3 transformed = hk.x > 0.5 ? spin(position - hp, hx, turn()) + hp : position;
        vPbr = pbr; vOcc = occ; vRest = position; vRestN = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uSun, uAmb, uDust; uniform float uHeat, uGlow, uBlink, uFloor, uSettle; uniform sampler2D uGrime; float wRough = 0.0, wMetal = 0.0, wH = 0.0;
      vec4 tri(vec3 q, vec3 w) { vec3 a = dFdx(q), b = dFdy(q); // las caras planas, que son casi todas, leen una sola vez
    if (w.x > 0.96) return textureGrad(uGrime, q.zy, a.zy, b.zy); if (w.y > 0.96) return textureGrad(uGrime, q.xz, a.xz, b.xz); if (w.z > 0.96) return textureGrad(uGrime, q.xy, a.xy, b.xy);
    return textureGrad(uGrime, q.zy, a.zy, b.zy) * w.x + textureGrad(uGrime, q.xz, a.xz, b.xz) * w.y + textureGrad(uGrime, q.xy, a.xy, b.xy) * w.z; }
      varying vec3 vPbr, vRest, vRestN; varying float vOcc;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
      float seam(vec2 p, float w0) { vec2 f = fract(p), w = fwidth(p) + w0, e = smoothstep(vec2(0.0), w, f) * smoothstep(vec2(0.0), w, 1.0 - f); return mix(1.0, e.x * e.y, smoothstep(0.7, 0.15, max(fwidth(p.x), fwidth(p.y)))); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kind = floor(vPbr.z + 0.5); vec3 an = abs(vRestN); vec2 fp = an.y > an.x && an.y > an.z ? vRest.xz : vec2(an.x > an.z ? vRest.z : vRest.x, vRest.y);
        float near = smoothstep(0.02, 0.003, length(fwidth(vRest))), mid = smoothstep(0.07, 0.015, length(fwidth(vRest)));
        if (kind == 1.0) { // placas: cada una con su tono y brillo, juntas hundidas, remaches y alguna reemplazada
          vec2 p = fp / vec2(0.62, 0.38); p.x += 0.5 * mod(floor(p.y), 2.0); vec2 id = floor(p), f = fract(p), e = min(f, 1.0 - f) * vec2(0.62, 0.38); float tone = hh(id), sm = seam(p, 0.015);
          diffuseColor.rgb *= (0.88 + 0.14 * tone) * mix(0.5, 1.0, sm); if (hh(id + 7.3) > 0.9 && diffuseColor.g > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.46), 0.35);
          vec2 q = vec2(e.x < e.y ? e.x - 0.028 : mod(f.x * 0.62, 0.085) - 0.0425, e.x < e.y ? mod(f.y * 0.38, 0.085) - 0.0425 : e.y - 0.028); float riv = (1.0 - smoothstep(0.006, 0.011, length(q))) * near;
          diffuseColor.rgb *= 1.0 - 0.28 * riv; wH += 0.0035 * riv + 0.004 * smoothstep(0.0, 0.018, min(e.x, e.y)) * mid; wRough += (hh(id + 3.1) - 0.5) * 0.22; }
        else if (kind == 2.0) { vec2 p = vRest.xz / 0.17, id = floor(p); float sm = seam(p, 0.05);
          diffuseColor.rgb = mix(vec3(0.5, 0.52, 0.57), diffuseColor.rgb * (0.7 + 0.6 * hh(id)), sm); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.65, 0.7), (1.0 - smoothstep(0.0, 0.05, abs(fract(p.y * 3.0) - 0.5))) * sm * near * 0.35);
          wH += 0.002 * sm * mid; wRough += (hh(id + 1.7) - 0.5) * 0.16; }
        else if (kind == 3.0) { vec2 p = fp / 0.24, id = floor(p); float sm = seam(p, 0.05), t = hh(id);
          diffuseColor.rgb *= (0.6 + 0.75 * t) * mix(0.3, 1.0, sm); if (hh(id + 5.1) > 0.94) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.34, 0.27), 0.6);
          wH += (0.006 + 0.003 * hh(id + 9.0)) * sm * mid; wRough += (t - 0.5) * 0.18; }
        if (kind != 4.0) { vec3 w3 = an * an; w3 *= w3; w3 /= max(w3.x + w3.y + w3.z, 1e-4); vec4 A = tri(vRest * 0.31, w3), B = tri(vRest * 1.6 + 0.37, w3), F = tri(vRest * 7.0 + 0.71, w3); float g = A.r * 0.45 + B.r * 0.55, solid = max(step(kind, 1.5), step(abs(kind - 7.0), 0.5)), worn = kind == 8.0 ? 0.25 : 1.0;
          float dust = smoothstep(0.4, -1.6, vRest.y - uFloor) * smoothstep(0.32, 0.7, g + 0.2 * F.r) * (kind == 5.0 ? 0.0 : 1.0), scr = B.b * smoothstep(0.35, 0.6, A.g + 0.4 * (A.r - 0.3)) * near * solid, chip = near * solid * smoothstep(0.62, 0.8, B.a * 0.5 + F.r * 0.45) * step(vPbr.y, 0.3);
          diffuseColor.rgb *= 1.0 + worn * (-0.22 + 0.4 * g + 0.14 * (F.g - 0.5) * near); diffuseColor.rgb *= 1.0 - 0.18 * smoothstep(0.5, 0.8, B.a) * solid;
          // chorreaduras: el mismo ruido muy estirado a lo alto, sólo en las paredes
          float wall = (1.0 - smoothstep(0.35, 0.7, an.y)) * (kind == 2.0 || kind == 8.0 ? 0.0 : 1.0), drip = texture2D(uGrime, vec2((vRest.x + vRest.z) * 0.9, vRest.y * 0.09)).r, run = smoothstep(0.52, 0.82, drip) * smoothstep(0.3, 0.65, A.r + 0.25 * B.g) * wall;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.47, 0.4), 0.6 * run);
          // hollín de los motores: panza y parte baja
          float soot = smoothstep(0.1, -0.9, vRest.y) * smoothstep(0.38, 0.72, A.g * 0.5 + B.r * 0.5) * (0.5 + 0.5 * step(vRestN.y, -0.2)) * (kind == 8.0 ? 0.0 : 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.03, 0.028), 0.55 * soot);
          diffuseColor.rgb = mix(diffuseColor.rgb, uDust, 0.5 * dust * worn);
          diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.8 + 0.5 * B.g), uSettle * smoothstep(0.55, 0.95, vRestN.y) * smoothstep(0.3, 0.75, A.r * 0.6 + B.r * 0.4) * worn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.33, 0.35), clamp(chip * 0.6 + scr * 0.35, 0.0, 0.75));
          // picaduras de micrometeoritos
          float pit = smoothstep(0.83, 0.93, F.r * 0.6 + B.g * 0.4) * near * solid; diffuseColor.rgb *= 1.0 - 0.5 * pit;
          wRough += worn * ((g - 0.5) * 0.4 + 0.2 * dust + 0.25 * soot + 0.12 * run - 0.12 * scr); wMetal = 0.5 * chip; wH += (B.r * 0.003 + F.g * 0.0007) * near * worn - 0.004 * pit;
          if (kind == 6.0) { // manta térmica arrugada: pliegues grandes y chicos, y costuras de cinta
            vec4 C = tri(vRest * 0.9 + 0.13, w3), D = tri(vRest * 2.7 + 0.53, w3); float fold = abs(C.r - 0.5) * 2.0, fine = abs(D.r - 0.5) * 2.0;
            wH += (fold * 0.011 + fine * 0.0025) * mid; diffuseColor.rgb *= 0.8 + 0.28 * C.g + 0.2 * fold + 0.1 * fine; wRough += (D.g - 0.5) * 0.25;
            float tape = 1.0 - smoothstep(0.012, 0.02, abs(fract(vRest.y / 0.34 + 0.31) - 0.5) * 0.34); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.56, 0.58), 0.55 * tape * mid); wH += 0.002 * tape * mid; }
          if (kind == 7.0) { float br = texture2D(uGrime, vec2(fp.x * 0.35, fp.y * 9.0)).g; diffuseColor.rgb *= 0.86 + 0.3 * br; wRough += (br - 0.5) * 0.3 * mid; }
          if (kind == 5.0) wH += abs(B.r - 0.5) * 0.014 * mid; }
        float open = kind == 4.0 ? 1.0 : 1.0 - 0.72 * smoothstep(0.08, 0.85, vOcc); diffuseColor.rgb *= open;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vPbr.x + wRough, 0.05, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = min(1.0, vPbr.y + wMetal);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition); float k = length(a) / max(length(dFdx(vRest)), 1e-9); a /= k; b /= k; vec3 r1 = cross(b, normal), r2 = cross(normal, a); float det = dot(a, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(wH) * r1 + dFdy(wH) * r2)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uAmb * (0.65 + 0.35 * normal.y);
        { // reflejo fingido de cielo y suelo (no hay mapa de entorno): sin esto, los metales se ven negros
          vec3 V0 = normalize(vViewPosition), R = reflect(-V0, normal); float gloss = 1.0 - roughnessFactor, fr = pow(1.0 - clamp(dot(normal, V0), 0.0, 1.0), 5.0);
          float band = smoothstep(-0.25, 0.65, R.y), glint = pow(max(0.0, sin(R.x * 3.1 + R.z * 2.3) * sin(R.y * 2.7 - R.x * 1.9)), 3.0);
          vec3 env = uAmb * (0.5 + 2.2 * band) + uSun * (0.018 + 0.14 * glint + 0.04 * band);
          totalEmissiveRadiance += env * open * gloss * mix(vec3(0.04 + 0.5 * fr), diffuseColor.rgb * 1.6, metalnessFactor); }
        if (kind == 3.0) totalEmissiveRadiance += vec3(1.0, 0.32, 0.07) * uHeat * uHeat * 2.4 * (0.6 + 0.5 * hh(floor(fp / 0.24)));
        if (kind == 4.0) totalEmissiveRadiance += diffuseColor.rgb * (diffuseColor.g < 0.3 ? uBlink * 3.0 : uGlow * 1.6);
        if (kind == 5.0) totalEmissiveRadiance += diffuseColor.rgb * uSun * 0.09;`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color = uSun;'));
  };
  m.customProgramCacheKey = () => 'sonda';
  return m;
}
const LOG_V = '#include <common>\n#include <logdepthbuf_pars_vertex>\n', LOG_F = '#include <common>\n#include <logdepthbuf_pars_fragment>\n';
const glow = (uniforms, vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: LOG_V + vertexShader, fragmentShader: LOG_F + fragmentShader, ...extra });
const flameMaterial = () => glow({ uP: new THREE.Vector2(), uTime: 0, uAir: 0 }, `
  attribute vec2 ax; uniform vec2 uP; uniform float uTime; varying float vK, vP; varying vec3 vN, vV;
  void main() { float p = ax.x > 0.5 ? uP.y : uP.x, l = ax.y * p * (0.94 + 0.06 * sin(uTime * 47.0 + ax.y)); vK = uv.y; vP = p; vec3 q = position; if (ax.x > 0.5) q.z += uv.y * l; else q.y -= uv.y * l;
    float a = uv.x * 6.28318; vec4 m = modelViewMatrix * vec4(q, 1.0); vN = normalize(normalMatrix * (ax.x > 0.5 ? vec3(cos(a), sin(a), 0.0) : vec3(cos(a), 0.0, sin(a)))); vV = normalize(m.xyz); gl_Position = projectionMatrix * m;
    #include <logdepthbuf_vertex>
  }`, `uniform float uTime, uAir; varying float vK, vP; varying vec3 vN, vV;
  void main() {
    #include <logdepthbuf_fragment>
    float c = pow(abs(dot(normalize(vN), normalize(vV))), 1.6), k = 1.0 - vK, dia = 0.75 + 0.45 * uAir * pow(0.5 + 0.5 * cos(vK * 44.0), 3.0);
    vec3 col = mix(mix(vec3(0.32, 0.45, 1.0), vec3(1.0, 0.42, 0.12), uAir), vec3(1.0, 0.95, 0.88), pow(k, 3.0));
    gl_FragColor = vec4(col * pow(k, 1.5) * c * dia * vP * 1.7 * (0.9 + 0.1 * sin(uTime * 61.0 + vK * 30.0)), 1.0);
  }`);
/** Plasma: capa brillante delante del escudo y estela que se pierde hacia atrás */
const plasmaMaterial = () => glow({ uHeat: 0, uTime: 0, uCol: new THREE.Color(1, 0.4, 0.12) }, `
  uniform float uHeat, uTime; varying float vK, vA; varying vec3 vN, vV;
  void main() { vK = uv.y; vA = uv.x; vec3 q = position; q.xz *= 1.0 + 0.09 * vK * sin(uTime * 23.0 + vK * 9.0 + uv.x * 25.13); q.y = q.y > 0.0 ? q.y * (0.35 + 0.65 * uHeat) : q.y; vec4 m = modelViewMatrix * vec4(q, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(m.xyz); gl_Position = projectionMatrix * m;
    #include <logdepthbuf_vertex>
  }`, `uniform float uHeat, uTime; uniform vec3 uCol; varying float vK, vA; varying vec3 vN, vV;
  float h1(vec2 p) { return fract(sin(dot(p, vec2(41.3, 17.7))) * 9123.7); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(1.0, 0.0); float P = 22.0; vec2 j = vec2(mod(i.x + 1.0, P), i.y); i.x = mod(i.x, P); return mix(mix(h1(i), h1(j), f.x), mix(h1(i + o.yx), h1(j + o.yx), f.x), f.y); }
  void main() {
    #include <logdepthbuf_fragment>
    float f = abs(dot(normalize(vN), normalize(vV))), streak = n2(vec2(vA * 22.0, vK * 7.0 - uTime * 9.0)) * 0.65 + n2(vec2(vA * 22.0, vK * 26.0 - uTime * 21.0)) * 0.35;
    float nose = smoothstep(0.34, 0.0, vK), tail = pow(1.0 - vK, 2.2) * smoothstep(0.05, 0.22, vK) * (0.18 + 1.25 * streak * streak);
    vec3 c = mix(uCol, vec3(1.0, 0.86, 0.68), nose * 0.65 + 0.25 * streak * (1.0 - vK));
    gl_FragColor = vec4(c * (nose * (0.25 + 1.0 * pow(1.0 - f, 1.3)) * smoothstep(0.0, 0.12, f) + tail * 1.7 * f * f) * uHeat * 1.5, 1.0);
  }`);
/** Polvo del aterrizaje, tierra del taladro o nubes que pasan: todo sale de la hora y de una semilla, sin guardar partículas */
const puffMaterial = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uMode: { value: 0 }, uAmt: { value: 0 }, uTime: { value: 0 }, uS: { value: 1 }, uG: { value: 3.7 }, uPx: { value: 1 }, uBore: { value: V() }, uCol: { value: new THREE.Color() } },
  vertexShader: LOG_V + `attribute vec4 seed; uniform float uMode, uAmt, uTime, uS, uG, uPx; uniform vec3 uBore; varying float vA, vR;
    void main() { float a = seed.x * 6.28318, t, size; vec3 q; vR = seed.w * 6.28;
      if (uMode < 0.5) { t = fract(uTime * (0.35 + 0.3 * seed.y) + seed.z); float d = uS * (0.5 + 5.5 * pow(t, 0.7) * (0.6 + 0.6 * seed.w)); q = vec3(cos(a) * d, uS * (0.05 + 0.75 * t * seed.y), sin(a) * d); size = uS * (0.35 + 1.5 * t); vA = uAmt * 0.85 * smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.5); }
      else if (uMode < 1.5) { float up = (1.2 + 1.6 * seed.y) * min(1.0, uG * 0.35 + 0.35), T = 2.0 * up / uG, k = min(T, 3.5); t = fract(uTime / k + seed.z) * k; float v = 0.35 + 0.8 * seed.w; q = uBore + vec3(cos(a) * v * t, max(up * t - 0.5 * uG * t * t, 0.0), sin(a) * v * t); size = 0.05 + 0.16 * seed.y * (0.6 + t); vA = uAmt * 0.75 * smoothstep(k, k * 0.6, t); }
      else { float z = fract(seed.z + uTime * 0.16 * (0.8 + 0.4 * seed.y)); q = vec3((seed.x - 0.5) * 1100.0, -20.0 - 210.0 * seed.w * seed.w + 30.0 * (seed.y - 0.5), (z - 0.62) * 2400.0); size = 130.0 + 220.0 * seed.y; vA = uAmt * 0.34 * smoothstep(0.0, 0.2, z) * smoothstep(1.0, 0.8, z); }
      vec4 m = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * m; float s = size * 0.001 * uPx / max(-m.z, 1e-6); gl_PointSize = min(s, 900.0); if (uMode > 1.5) vA *= smoothstep(40.0, 260.0, -m.z * 1000.0);
      #include <logdepthbuf_vertex>
    }`, fragmentShader: LOG_F + `uniform vec3 uCol; uniform float uMode; varying float vA, vR;
    void main() {
      #include <logdepthbuf_fragment>
      vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x) + vR, e = r + 0.07 * sin(a * 2.0 + vR) + 0.05 * sin(a * 5.0 - vR); float k = smoothstep(1.0, uMode > 1.5 ? 0.0 : 0.25, e) * vA; if (k < 0.004) discard;
      gl_FragColor = vec4(uCol * (1.0 - 0.18 * p.y), k);
      #include <colorspace_fragment>
    }` });

// ------------------------------------------------------------ recorrido
const _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _y = V(), _z = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const spin = (v, axis, a) => v.applyQuaternion(_q.setFromAxisAngle(axis, a));
const ease = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
/** Separación de la nave: al principio casi nada, después crece de golpe. 0 a 1, con llegada suave */
const part = (x) => 1 - (1 - clamp(x, 0, 1) ** 6) ** 2;
const gapOf = (T) => Math.min(0.25, T * 0.4); // horas durante las que se la ve irse o llegar
const drop = (h) => { const s = h * 60; return s * s * 0.9 / (1 + 0.02 * s) + s * 0.25; }, TILT = 0.17; // metros hasta la nave · desvío de costado (radianes)
const homeGap = (T) => Math.min(0.4, T * 0.4), close = (h) => { const s = h * 60; return s * s * 0.35 / (1 + 0.02 * s) + s * 0.15; }; // la llegada es más lenta: unos 12 segundos reales con la nave a la vista
/** Reparto parejo de 0 a 1: acelera en el primer quinto, frena en el último */
const share = (x, a = 0.2) => { x = clamp(x, 0, 1); return x < a ? x * x / (2 * a * (1 - a)) : x > 1 - a ? 1 - (1 - x) ** 2 / (2 * a * (1 - a)) : (x - a / 2) / (1 - a); };
/** Radianes que recorre la entrada: lo que alcanza con la velocidad que trae */
const reach = (b, T) => { const far = v0Of(b) * T * 3600 / b.radius; return [far, Math.min(isSolid(b) ? 0.3 : 0.5, far * 0.32)]; };
const v0Of = (b) => Math.sqrt(gmOf(b) / b.radius);
const inv = (b) => _q2.copy(b.quat).invert();
/** Gira de a hacia b (direcciones unitarias) una parte k del ángulo */
function toward(a, b, k, out) { const s = _x.crossVectors(a, b).length(), ang = Math.atan2(s, a.dot(b)); if (s < 1e-12) return out.copy(a); _x.divideScalar(s); return out.copy(a).applyQuaternion(_q.setFromAxisAngle(_x, ang * k)); }
const groundAt = (b, dir) => (isSolid(b) && b.relief ? b.relief.ground(dir.x, dir.y, dir.z) : 0);
function normalAt(b, dir, step = 0.004) {
  if (!isSolid(b) || !b.relief) return dir.clone();
  const e = V(0, 1, 0); if (Math.abs(dir.y) > 0.9) e.set(1, 0, 0); e.cross(dir).normalize(); const n = dir.clone().cross(e), k = step / b.radius, h = (v, s) => groundAt(b, _a.copy(dir).addScaledVector(v, s * k).normalize());
  return dir.clone().addScaledVector(e, (h(e, -1) - h(e, 1)) / (2 * step)).addScaledVector(n, (h(n, -1) - h(n, 1)) / (2 * step)).normalize();
}
/** Lugar llano y seco cerca de donde iba a caer */
function flat(b, dir) {
  if (!isSolid(b) || !b.relief) return dir;
  const e = V(0, 1, 0); if (Math.abs(dir.y) > 0.9) e.set(1, 0, 0); e.cross(dir).normalize(); const n = dir.clone().cross(e); let best = dir, low = Infinity;
  for (let i = 0; i < 70; i++) {
    const r = 0.9 * Math.sqrt(i) / b.radius, a = i * 2.39996, p = dir.clone().addScaledVector(e, Math.cos(a) * r).addScaledVector(n, Math.sin(a) * r).normalize();
    const wet = b.relief.sea && b.relief.height(p.x, p.y, p.z) <= b.relief.level(p.x, p.y, p.z), s = normalAt(b, p, 0.012).angleTo(p) + 0.5 * normalAt(b, p, 0.004).angleTo(p) + (wet ? 9 : 0) + i * 2e-4;
    if (s < low) { low = s; best = p; }
  }
  return best;
}
/** Altura (km) durante la entrada: la telemetría de la sonda, sin esquinas. scale: mundos chicos, donde se orbita bajo */
function sink(b, x, scale) {
  const w = Math.min(0.04, x * 0.5, (1 - x) * 0.3), f = (y) => telemetry(b, clamp(y, 0, 1)).alt; let h = 0; for (let i = -2; i <= 2; i++) h += f(x + w * i / 2) / 5;
  const s0 = (f(0) - f(0.02)) / 0.02; if (x < 0.12) h += s0 * x * (1 - x / 0.12) ** 2; // entra horizontal, como venía
  return h * scale;
}
/** Elipse desde el punto más alto (radio ra) hasta el opuesto (rp). x: parte del tiempo. Da [ángulo, radio] */
function ellipse(ra, rp, x) {
  const a = (ra + rp) / 2, e = Math.abs(ra - rp) / (ra + rp), m = Math.PI * (1 + clamp(x, 0, 1)); let E = m; for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  return [2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)) - Math.PI, a * (1 - e * Math.cos(E))];
}

export class DroneView {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.state = new Map(); this.kinds = {}; this.views = new Map(); this.stamp = -1; this.jd = 0; this.dt = 0; this.pace = 1; }

  // ---------------------------------------- dónde está cada una
  /** Calcula dónde está cada sonda. Llamalo después de mover la nave y antes de la cámara; update() lo hace si faltó */
  // jd: el reloj con que trabajan las sondas · pace: cuánto más rápido va que el del cielo y el de la nave
  tick({ ship, fleet, bodyOf, time, jd, pace = 1 }) {
    if (this.stamp === time && this.fleet === fleet) return;
    this.dt = this.stamp < 0 ? 0 : clamp(time - this.stamp, 0, 0.1); this.jd = jd ?? this.jd + clamp(time - Math.max(this.stamp, 0), 0, 1) * 60 / 86400; this.stamp = time; this.ship = ship; this.fleet = fleet; this.pace = pace;
    this.shipQ = (this.shipQ || new THREE.Quaternion()).copy(ship.body).multiply(_q.setFromEuler(_e.set(ship.parked ? 0 : ship.bank.y * 0.12, 0, ship.roll || 0)));
    for (const id of this.state.keys()) if (!fleet.get(id)) this.state.delete(id);
    fleet.list.forEach((d, i) => {
      let s = this.state.get(d.id); if (!s) this.state.set(d.id, s = { q: new THREE.Quaternion(), rel: V(), up: V(0, 1, 0), head: V(0, 0, 1), vel: V(), old: V(), oldB: V(), trail: [], slip: null, fresh: true });
      s.i = i; s.spec = this.kind(d.model); s.d = d;
      if (d.phase === 'nave') this.stay(s, d, ship); else { const b = bodyOf(d.body); if (b) this.fly(s, d, b, ship); else s.body = null; }
    });
  }
  /** Lugar de acople, en metros desde el centro de la nave, y centro de la sonda colgada de ahí */
  dock(s, out) {
    const D = this.ship.model.docks, k = s.spec; if (D?.length) { const p = D[s.i % D.length]; out.set(p.x, p.y, p.z); }
    else { const L = this.ship.hull.length, r = Math.floor(s.i / 2); out.set((s.i % 2 ? 1 : -1) * (this.fleet.list.length > 1 ? k.S * 0.75 : 0), -L * 0.115, L * (0.04 + 0.2 * r)); }
    out.y -= k.top; return out;
  }
  /** Se aparta a m metros del acople: abajo, adelante y a un costado, donde se la ve */
  leave(L, m, p) { const free = smooth(3, 30, m); L.y -= m * 0.62; L.x -= p.side * m * 0.5 * free; L.z -= m * 0.75 * free; return L; }
  stay(s, d, ship) {
    if (d.path) delete d.path;
    s.body = ship.ref; s.phase = 'nave'; s.fresh = true; s.slip = null; s.trail.length = 0; s.q.copy(this.shipQ); s.rel.copy(ship.rel).addScaledVector(this.dock(s, _a).applyQuaternion(this.shipQ), M);
    s.up.copy(ship.rel).normalize(); s.head.set(0, 0, -1).applyQuaternion(ship.quat).addScaledVector(s.up, -s.up.dot(s.head)).normalize(); s.alt = ship.ref ? ship.rel.length() - ship.ref.radius : 0; s.speed = ship.speed; s.text = 'Acoplada a la nave';
    Object.assign(s, { heat: 0, power: 0, rear: 0, leg: 0, panel: 0, drill: 0, scoop: 0, shield: 0, chute: 0, dust: 0, away: 0, cut: 0, gone: 0 });
  }
  /** ¿La nave está en la órbita de estacionamiento de ese mundo? */
  here(b, ship, r0) { const r = ship.rel.length(), v = ship.vel.length(); return ship.ref === b && Math.abs(r / r0 - 1) < 0.05 && v > 0 && Math.abs(ship.vel.dot(ship.rel)) / r < v * 0.2; }
  /** Posición prevista de la nave: su órbita al largar la sonda */
  circle(p, out) { return spin(out.fromArray(p.u), _c.fromArray(p.n), p.w * (this.jd - p.jd) * 24).multiplyScalar(p.r); }
  launch(d, b, ship, back) {
    const r0 = orbitRadius(b), near = this.here(b, ship, r0), u = near ? ship.rel.clone() : V(1, 0, 0).applyAxisAngle(V(0, 1, 0), d.n * 2.4 + d.id), n = near ? ship.rel.clone().cross(ship.vel).normalize() : V(0.12, 1, 0.05).normalize();
    if (!near) u.addScaledVector(n, -u.dot(n)); const r = near ? u.length() : r0, w = (near ? ship.vel.length() : Math.sqrt(gmOf(b) / r)) / r * 3600 / this.pace; u.normalize(); if (back) spin(u, n, -w * back);
    return { k: d.n, z: this.pace, ph: 'caida', here: near, jd: this.jd - back / 24, u: u.toArray(), n: n.toArray(), r, w, side: n.dot(ship.sunDir) < 0 ? -1 : 1, err: [0, 0, 0] };
  }
  /** Prepara la etapa ph desde el punto rel (y la velocidad vel, km/h) */
  begin(p, ph, d, b, rel, vel, ship) {
    p.ph = ph; const T = d.plan[ph], dir = rel.clone().normalize(), n = V().fromArray(p.n), body = inv(b).clone(), giant = !isSolid(b), v0 = v0Of(b);
    if (ph === 'entrada') {
      const go = n.clone().cross(dir).normalize(), axis = dir.clone().cross(go).applyQuaternion(body).normalize(), from = dir.clone().applyQuaternion(body), [far, th0] = reach(b, T); let th = th0, site;
      if (d.dir) { const S = this.aim(p, d, b).S.applyQuaternion(body), side = from.clone().cross(S); th = Math.max(1e-3, Math.atan2(side.length(), from.dot(S))); if (giant) { axis.set(0, side.y < 0 ? -1 : 1, 0); site = S; } else { if (side.lengthSq() > 1e-12) axis.copy(side).normalize(); site = flat(b, S); } }
      p.from = from.toArray(); p.m = Math.max(2.2, far / th); p.h0 = rel.length() - b.radius; p.ax = axis.toArray(); p.th = th; p.site = (site || flat(b, spin(from.clone(), axis, th))).toArray();
    } else if (ph === 'trabajo') { p.site ||= dir.clone().applyQuaternion(body).toArray(); p.ax ||= n.clone().applyQuaternion(body).toArray(); }
    else if (ph === 'subida') {
      const go = n.clone().cross(dir); if (go.length() < 0.05) go.set(1, 0, 0).cross(dir); go.normalize();
      p.from = dir.clone().applyQuaternion(body).toArray(); p.ax = dir.clone().cross(go).applyQuaternion(body).normalize().toArray(); p.h0 = rel.length() - b.radius; p.th = v0 * T * 3600 / b.radius / 2.6; p.h1 = Math.min(d.air || giant ? Math.max(90, b.radius * 0.008) : 18, (p.r - b.radius) * 0.4);
    } else if (ph === 'cita') {
      const G = this.goal(p, b, ship, V()), g = G.length(), u = G.clone().normalize(), N = this.gn, t = N.clone().cross(u), lon = Math.atan2(dir.dot(t), dir.dot(u)), w = p.w, near = rel.distanceTo(G);
      let want = near < p.r * 0.35 ? 0 : Math.PI + 0.5 * w - w * T; want = -want; // ángulo de atraso natural de una transferencia
      p.d0 = lon + TAU * Math.round((want - lon) / TAU); p.b0 = Math.asin(clamp(dir.dot(N), -1, 1)); p.r1 = rel.length(); p.far = Math.min(1, near / 600);
      const h = 1e-4, q = rel.clone().addScaledVector(vel, h), g2 = spin(u.clone(), N, w * h); p.vr = clamp((q.length() - p.r1) / h, -900, 900); p.va = clamp((Math.atan2(q.dot(N.clone().cross(g2)), q.dot(g2)) - lon) / h, -9, 9); if (!vel.lengthSq()) p.vr = p.va = 0; p.vb = d.dir && vel.lengthSq() ? clamp((Math.asin(clamp(q.normalize().dot(N), -1, 1)) - p.b0) / h, -3, 3) : 0;
    }
  }
  /**
   * Lugar que eligió el jugador (d.dir, en el marco del mundo; en un gigante, solo la latitud). Da S, el destino sin girar con el mundo, y el punto
   * donde tiene que empezar la entrada, medido sobre la órbita: lon y lat, con el rumbo con que se llega (dlon, dlat). Cerca de los polos de la órbita se entra de costado
   */
  aim(p, d, b) {
    const n = V().fromArray(p.n), u = V().fromArray(p.u), t = n.clone().cross(u), [, th] = reach(b, d.plan.entrada), S = V().fromArray(d.dir).normalize();
    if (!isSolid(b)) { const y = S.y, e = spin(u.clone(), n, Math.PI + th).applyQuaternion(inv(b)), h = Math.hypot(e.x, e.z) || 1, c = Math.sqrt(Math.max(0, 1 - y * y)); S.set(e.x / h * c, y, e.z / h * c); }
    S.applyQuaternion(b.quat); const high = Math.asin(clamp(S.dot(n), -1, 1)), turn = smooth(0.85, 1.4, Math.abs(high)) * Math.PI / 2 * Math.sign(high), E = n.clone().cross(S); if (E.length() < 1e-4) E.copy(t); E.normalize();
    const to = E.clone().multiplyScalar(Math.cos(turn)).addScaledVector(S.clone().cross(E), Math.sin(turn)), F = S.clone().multiplyScalar(Math.cos(th)).addScaledVector(to, -Math.sin(th)), go = to.multiplyScalar(Math.cos(th)).addScaledVector(S, Math.sin(th));
    const lat = Math.asin(clamp(F.dot(n), -1, 1)), c = Math.max(Math.cos(lat), 1e-3), e = n.clone().cross(F).divideScalar(c); let lon = Math.atan2(F.dot(t), F.dot(u));
    if (p.lon === undefined) { if (lon < 0) lon += TAU; if (lon < 1.3) lon += TAU; } else lon += TAU * Math.round((p.lon - lon) / TAU); // la vuelta se elige una vez: la que menos cambia la velocidad
    p.lon = lon; return { S, lon, lat, dlon: go.dot(e) / c, dlat: go.dot(F.clone().cross(e)) };
  }
  /** Punto de encuentro: la nave si está en órbita, o donde estaría */
  goal(p, b, ship, out) {
    this.gn ||= V(); if (p.here) { this.gn.crossVectors(ship.rel, ship.vel).normalize(); return out.copy(ship.rel); }
    this.gn.fromArray(p.n); return this.circle(p, out);
  }
  /** Posición (km, sin girar con el mundo) en la etapa p.ph a las t horas */
  at(p, d, b, s, t, ship, out) {
    const T = d.plan[p.ph], x = T ? clamp(t / T, 0, 1) : 1, giant = !isSolid(b), n = _d.fromArray(p.n), R = b.radius, k = s.spec, foot = giant ? 0 : k.foot * M;
    if (p.ph === 'caida') {
      const C = this.circle(p, V()), w = part(t / gapOf(T)), h0 = this.entry(p, d, b), [a0, r] = ellipse(p.r, R + h0, x), way = p.w * t, late = ease((x - 0.6) / 0.35), own = way + (a0 - way) * late + (Math.PI - p.w * T) * x * x * (1 - late), lean = p.side * TILT * Math.sin(own / 2) ** 2; let ang = own, tilt = lean;
      if (d.dir) { const g = this.aim(p, d, b), k = share((x - 0.08) / 0.92), q = x ** 3 * (x - 1), v = (Math.PI - ellipse(p.r, R + h0, 0.999)[0]) * 1000; ang += (g.lon - Math.PI) * k + (g.dlon - 1) * v * q; tilt = lean * (1 - k) + g.lat * k + g.dlat * v * q; } // cambio de plano repartido en toda la caída, y llega con el rumbo de la entrada
      const E = spin(V().fromArray(p.u), n, ang).multiplyScalar(Math.cos(tilt)).addScaledVector(n, Math.sin(tilt)).multiplyScalar(r); // se adelanta por abajo, y se corre a un costado para no quedar tapada por la nave
      out.fromArray(p.err); const L = this.leave(this.dock(s, _a), drop(t) * Math.max(1, k.S / 3), p); out.addScaledVector(L.applyQuaternion(this.shipQ), M);
      return out.multiplyScalar(1 - w).add(C).addScaledVector(E.sub(C), w);
    }
    if (p.ph === 'entrada') {
      const F = _a.fromArray(p.from), S = _b.fromArray(p.site), drift = giant ? this.skim(b) * T * x : 0, z = 1 - (1 - x) ** p.m, dir = toward(F, S, z, out); if (drift) spin(dir, _c.fromArray(p.ax), drift);
      const g = groundAt(b, S), here = giant || x > 0.9999 ? g : groundAt(b, dir), low = giant ? R * 0.0015 : 0, h = giant ? low + (p.h0 - low) * (1 - ease(x * 1.15)) : sink(b, x, this.scale(p, b)) + (p.h0 - g - foot - this.entry(p, d, b)) * (1 - x) ** 5;
      return out.multiplyScalar(R + Math.max(g + h, here + h * 0.35) + foot).applyQuaternion(b.quat);
    }
    if (p.ph === 'trabajo') {
      const S = out.fromArray(p.site); if (giant) { spin(S, _c.fromArray(p.ax), this.skim(b) * (d.plan.entrada + t)); return S.multiplyScalar(R * (1.0015 + 0.0001 * Math.sin(t * 40))).applyQuaternion(b.quat); }
      return S.multiplyScalar(R + groundAt(b, S) + foot).applyQuaternion(b.quat);
    }
    if (p.ph === 'subida') {
      const S = spin(out.fromArray(p.from), _c.fromArray(p.ax), p.th * x ** 2.6 + (giant ? this.skim(b) * t * (1 - x * 0.5) : 0)), h = p.h0 + (p.h1 - p.h0) * x * x * (3 - 2 * x);
      return S.multiplyScalar(R + Math.max(h, giant ? 0 : Math.min(p.h0, h) + 0)).applyQuaternion(b.quat);
    }
    // Encuentro: alcanza a la nave por abajo, la pasa, sube y la espera adelante; los últimos segundos va derecho a su lugar
    const G = this.goal(p, b, ship, V()), g = G.length(), u = G.clone().divideScalar(g), N = this.gn.clone(), L = this.dock(s, V());
    if (p.ph === 'espera') { if (p.here) L.add(_a.set(0, -45 - k.S * 4, 60)); return out.copy(G).addScaledVector(L.applyQuaternion(p.here ? this.shipQ : _q.identity()), M); }
    const left = Math.max(0, T - t), T0 = homeGap(T), W = 1 - (1 - Math.min(1, left / T0) ** 8) ** 2, y = clamp(t / Math.max(T - T0 * 0.8, 1e-6), 0, 1), c = 1 - ease(y), slack = (1 - y) ** 3 * t, far = p.far ?? 1;
    const lag = (p.d0 * c + p.va * slack + 75 * far / g * (1 - c)) * W, side = (p.b0 * c + (p.vb || 0) * slack + p.side * 30 * far / g * (1 - c)) * W, rise = Math.max(((p.r1 - g) * (1 - ease(y ** 1.25)) + p.vr * slack - 36 * far * (1 - c)) * W, R * 1.002 - g);
    this.leave(L, close(left) * Math.max(1, k.S / 3), p).applyQuaternion(this.shipQ).multiplyScalar(M * (1 - W));
    const tan = _a.crossVectors(N, u);
    return out.copy(u).multiplyScalar(Math.cos(lag) * Math.cos(side)).addScaledVector(tan, Math.sin(lag) * Math.cos(side)).addScaledVector(N, Math.sin(side)).multiplyScalar(g + rise).add(L);
  }
  scale(p, b) { return Math.min(1, (p.r - b.radius) * 0.4 / telemetry(b, 0).alt); }
  /** Altura a la que termina la caída y empieza la entrada */
  entry(p, d, b) { return isSolid(b) ? telemetry(b, 0).alt * this.scale(p, b) : b.radius * 0.006; }
  skim(b) { return 0.7 * 3600 / b.radius; } // radianes por hora de vuelo rasante

  fly(s, d, b, ship) {
    let p = d.path; const hours = (this.jd - (s.jd ?? this.jd)) * 24; s.jd = this.jd; s.b2 = b;
    if (!p || p.k !== d.n || (p.z || 1) !== this.pace) { p = d.path = this.launch(d, b, ship, d.phase === 'caida' ? d.t : d.spent || 0); if (d.t < 0.02 && d.phase === 'caida') s.q.copy(this.shipQ); s.trail.length = 0; s.fresh = true; }
    const is = this.here(b, ship, p.r); let jump = false;
    if (is !== p.here) { p.here = is; jump = !is || ['cita', 'espera'].includes(p.ph); }
    if (s.map !== b.relief) { if (s.map !== undefined && b.relief) jump = true; s.map = b.relief || null; } // recién llegó el relieve de ese mundo
    if (is && d.phase === 'caida') { this.circle(p, _a); p.err = _b.copy(ship.rel).sub(_a).toArray(); }
    if (p.ph !== d.phase) { // cambio de etapa: se arranca del final de la anterior, o de donde está si le cambiaron la orden
      const end = V(), off = ['caida', 'entrada'].includes(p.ph) && ['cita', 'espera'].includes(d.phase) && !(d.got > 0), last = p.last ? V().fromArray(p.last) : null;
      for (let i = 0; i < 7 && p.ph !== d.phase; i++) {
        let go = off && !s.fresh ? s.vel : V(), was = V();
        if (off || (p.ph === 'trabajo' && last)) end.copy(last || this.at(p, d, b, s, 0, ship, end)); else { const T = d.plan[p.ph] ?? 0; this.at(p, d, b, s, T - 1e-4, ship, was); this.at(p, d, b, s, T, ship, end); go = was.subVectors(end, was).multiplyScalar(1e4); }
        this.begin(p, off ? d.phase : ORDER[ORDER.indexOf(p.ph) + 1], d, b, end, go, ship);
      }
      jump = true;
    }
    const rel = this.at(p, d, b, s, d.t, ship, V());
    if (jump && p.last && !s.fresh) { // lo que falte para empalmar se reparte en unos segundos
      const L = V().fromArray(p.last), moved = L.addScaledVector(s.vel, hours), a = L.length(), ax = _a.crossVectors(rel, L), k = ax.length(), ang = Math.atan2(k, rel.dot(L));
      s.slip = k > 0 && (ang * a > 1e-5 || Math.abs(a - rel.length()) > 1e-5) ? { ax: ax.divideScalar(k).clone(), ang, ratio: moved.length() / rel.length(), t: 0, T: ang > 0.05 ? 7 : 2.5 } : null;
    }
    if (s.slip) { s.slip.t += this.dt; const k = 1 - ease(s.slip.t / s.slip.T); if (k <= 0) s.slip = null; else spin(rel, s.slip.ax, s.slip.ang * k).multiplyScalar(s.slip.ratio ** k); }
    // Velocidad: por diferencia, en los dos marcos
    const relB = _b.copy(rel).applyQuaternion(inv(b)).clone(), n = V().fromArray(p.n), up = rel.clone().normalize();
    if (hours > 1e-9 && hours < 0.2 && !s.fresh && s.body === b) { s.vel.copy(rel).sub(s.old).divideScalar(hours); s.velB.copy(relB).sub(s.oldB).divideScalar(hours); }
    else if (s.fresh || !s.velB) { s.vel.copy(n).cross(up).multiplyScalar(p.w * p.r); s.velB = s.vel.clone().applyQuaternion(inv(b)); }
    s.old.copy(rel); s.oldB.copy(relB); s.rel.copy(rel); s.up.copy(up); s.body = b; s.phase = d.phase; p.last = rel.toArray();
    this.pose(s, d, p, b, n); this.mark(s, rel, b); s.fresh = false;
  }
  /** Orientación, motor, patas y todo lo que se mueve en el modelo, más los datos para el mapa */
  pose(s, d, p, b, n) {
    const T = d.plan[d.phase] || 1, x = clamp(d.t / T, 0, 1), giant = !isSolid(b), air = !!d.air, R = b.radius, r = s.rel.length(), gm = gmOf(b), dir = s.oldB.clone().normalize(), ground = groundAt(b, dir), k = s.spec, sec = d.t * 3600, v0 = v0Of(b);
    const orbital = Math.sqrt(gm * Math.max(2 / r - 2 / (p.r + R), 0)); s.alt = Math.max(0, r - R - (giant ? 0 : ground + k.foot * M)); s.low = giant ? Infinity : s.alt; s.text = PHASES[d.phase]; s.x = x; s.giant = giant;
    const o = { heat: 0, power: 0, rear: 0, leg: 0, panel: 0, drill: 0, scoop: 0, shield: 0, chute: 0, dust: 0, away: 0, cut: 0, gone: 0 }, y = V(), x1 = n.clone().negate(), vI = s.vel.clone().normalize(), vB = s.velB.clone().applyQuaternion(b.quat).normalize(), nor = s.low < 0.05 ? normalAt(b, dir).applyQuaternion(b.quat) : s.up; let rate = 3.5, ship = 0;
    if (d.phase === 'caida') {
      const g = gapOf(T), h = d.t / g; ship = 1 - smooth(0.16, 0.3, h); y.copy(vI).negate(); o.power = 0.75 * smooth(0.3, 0.4, h) * smooth(1.15, 1, h); o.panel = smooth(1.2, 1.5, h) * smooth(0.95, 0.85, x); o.shield = air ? 0.35 * smooth(0, 0.1, h) + 0.65 * smooth(0.86, 0.95, x) : 0; s.speed = orbital;
    } else if (d.phase === 'entrada') {
      const tm = telemetry(b, x); s.speed = tm.speed; s.text = tm.text;
      if (giant) { s.text = x < 0.6 ? 'Frena contra las nubes altas' : 'Abre las bocas y nivela'; s.speed = v0 * (1 - 0.6 * ease(x)); o.heat = smooth(0.02, 0.15, x) * smooth(0.75, 0.45, x); y.copy(vB).negate().lerp(s.up, 0.35 + 0.65 * smooth(0.5, 0.75, x)); if (x > 0.3) x1.copy(vB).cross(s.up); o.scoop = smooth(0.75, 0.95, x); o.rear = 0.8 * smooth(0.7, 0.85, x); }
      else if (air) {
        o.heat = smooth(0.01, 0.11, x) * smooth(0.47, 0.27, x); o.chute = smooth(0.57, 0.6, x); o.cut = Math.max(0, x - 0.88) * T * 3600; o.gone = Math.max(0, x - 0.72) * T * 3600; o.shield = 1; o.power = x > 0.88 && x < 0.9985 ? 0.75 : 0; o.leg = smooth(0.8, 0.9, x);
        y.copy(vB).negate(); if (x > 0.5) y.lerp(s.up, smooth(0.5, 0.75, x)); y.lerp(nor, smooth(0.05, 0.002, s.low));
      } else { o.power = x < 0.9985 ? smooth(0, 0.03, x) * (0.95 - 0.35 * smooth(0.75, 0.95, x)) : 0; o.leg = smooth(0.45, 0.7, x); y.copy(vB).negate().lerp(s.up, 0.12 + 0.88 * smooth(0.55, 0.93, x)); y.lerp(nor, smooth(0.05, 0.002, s.low)); }
      o.dust = o.power * smooth(0.05 * Math.max(1, k.S / 3), 0.004, s.low);
    } else if (d.phase === 'trabajo') {
      s.speed = giant ? 0.7 : 0; y.copy(giant ? s.up : nor); if (giant) { x1.copy(vB).cross(s.up); o.scoop = 1; o.rear = 0.7; y.addScaledVector(x1, 0.09 * Math.sin(this.stamp * 0.5)); s.text = 'Vuelo rasante: junta gas entre las nubes'; } else {
        o.leg = 1; o.panel = smooth(20, 200, sec) * smooth(T * 3600, T * 3600 - 90, sec); o.drill = smooth(60, 260, sec) * smooth(T * 3600, T * 3600 - 90, sec); o.dig = o.drill; s.text = PHASES.trabajo; }
    } else if (d.phase === 'subida') {
      s.speed = v0 * x ** 1.5; o.power = giant ? 0 : smooth(1, 0.93, x); if (giant) o.rear = 1; o.leg = giant ? 0 : 1 - smooth(0.12, 0.3, x); o.scoop = giant ? 1 - smooth(0, 0.2, x) : 0;
      if (giant) { y.copy(s.up); x1.copy(vB).cross(s.up); } else y.copy(nor).lerp(vB, 0.95 * smooth(0.02, 0.35, x)); o.dust = o.power * smooth(0.06 * Math.max(1, k.S / 3), 0.004, s.low);
    } else { // encuentro y espera
      const left = T - d.t, h = d.phase === 'espera' ? 1 : left / homeGap(T); s.speed = d.phase === 'espera' ? p.w * p.r / 3600 : orbital; // en espera va a la par de la nave
      ship = 1 - smooth(0.3, 0.6, h); y.copy(vI).lerp(s.up, 0.02);
      if (d.phase === 'cita') { o.power = 0.8 * Math.max(smooth(0, 0.01, x) * smooth(0.09, 0.07, x), smooth(0.66, 0.68, x) * smooth(0.78, 0.76, x)) + 0.22 * ship * Math.max(0, Math.sin(this.stamp * 5)) * smooth(0.06, 0.2, h); o.panel = smooth(0.1, 0.16, x) * smooth(0.5, 0.75, h); if (h < 0.3) s.text = 'Se acopla'; } else { o.panel = 1; ship = p.here ? 1 : 0; y.copy(s.up); }
    }
    if (y.lengthSq() < 1e-6) y.copy(s.up); y.normalize(); x1.addScaledVector(y, -x1.dot(y)); if (x1.lengthSq() < 1e-4) x1.set(1, 0, 0).addScaledVector(y, -y.x); x1.normalize();
    _q.setFromRotationMatrix(_m.makeBasis(x1, y, _z.crossVectors(x1, y))); if (ship > 0) _q.slerp(this.shipQ, ship);
    if (d.phase === 'cita' && T - d.t < homeGap(T) * 0.12) rate = 14; if (s.fresh && d.t > 0.02) s.q.copy(_q); else s.q.slerp(_q, 1 - Math.exp(-this.dt * rate));
    // Hacia dónde mira la cámara: el rumbo sobre el horizonte, sin sacudirse cuando la sonda casi no avanza
    const f = _a.copy(s.low < 60 ? vB : vI), sp = s.low < 60 ? s.velB.length() : 1e4, flatv = f.addScaledVector(s.up, -f.dot(s.up)).length(); s.head.addScaledVector(s.up, -s.head.dot(s.up)).normalize();
    s.sep = this.ship.ref === b ? s.rel.distanceTo(this.ship.rel) : Infinity; const by = ship > 0 && s.sep < 30 ? _b.copy(this.ship.rel).sub(s.rel).addScaledVector(s.up, -s.up.dot(_b)) : null; // junto a la nave, la cámara la mira a ella
    if (by) { if (by.length() > 0.004) toward(s.head, by.normalize(), 1 - Math.exp(-this.dt * 1.6), s.head); } else if (flatv > 0.05 && sp > 60) s.fresh ? s.head.copy(f).normalize() : toward(s.head, f.normalize(), 1 - Math.exp(-this.dt * 1.5), s.head);
    s.speed *= this.pace; Object.assign(s, o); // sus motores también van multiplicados
  }
  /** Rastro para verla de lejos: puntos del recorrido, sin girar con el mundo */
  mark(s, rel, b) { const L = s.trail, l = L.at(-1); if (!l || l.distanceTo(rel) > b.radius * 0.006) { L.push(rel.clone()); if (L.length > TRAIL - 1) L.shift(); } }

  /** Para el mapa: {body, rel (km desde el centro, sin girar con el mundo), alt (km), speed (km/s), text} o null */
  where(d) { const s = d && this.state.get(d.id); return s?.body ? { body: s.body, rel: s.rel, alt: s.alt, speed: s.speed, text: s.text } : null; }
  /** Cámara detrás de la sonda. yaw y pitch en radianes (0, 0: hacia adelante; desde lo alto baja sola la vista para que se vea el mundo); dist: 1 es la distancia normal */
  cameraFrom(cam, camera, d, yaw = 0, pitch = -0.25, dist = 1) {
    const s = d && this.state.get(d.id), b = s?.body; if (!b) return false;
    const L = this.ship.length, sep = s.phase === 'nave' ? 0 : s.sep ?? Infinity, by = ['nave', 'caida', 'cita', 'espera'].includes(s.phase) ? smooth(2, 0.15, sep) : 0, tight = by * smooth(0.09, 0.015, sep), rise = by && sep > 1e-6 ? Math.asin(clamp(_c.copy(this.ship.rel).sub(s.rel).dot(s.up) / sep, -1, 1)) : 0;
    const dip = 0.5 * Math.acos(clamp(b.radius / s.rel.length(), 0, 1)) * (1 - 0.7 * by) - by * (1 - tight) * clamp(rise, -0.6, 0.8) * 0.8, q = camera.quaternion.setFromRotationMatrix(_m.lookAt(_a.set(0, 0, 0), s.head, s.up)).multiply(_q.setFromEuler(_e.set(clamp(pitch - dip, -1.55, 1.55), yaw, 0, 'YXZ'))), open = s.chute * smooth(120, 10, s.cut * 6), base = s.spec.S * (3.1 + 8.5 * open + 0.7 * s.drill) * M, far = (base + Math.max(0, L * 1.3 + sep * 0.8 - base) * tight) * dist, look = _c.copy(s.rel).addScaledVector(s.up, (s.spec.S * 3.9 * open - s.spec.foot * 0.75 * s.drill) * M).clone().lerp(this.ship.rel, 0.45 * tight), p = V(0, 0, far).applyQuaternion(q).add(look); // con el paracaídas abierto, entra entero
    if (by) { const away = _a.copy(p).sub(this.ship.rel), m = away.length(); if (m < L * 0.85) p.copy(this.ship.rel).addScaledVector(away, L * 0.85 / Math.max(m, 1e-6)); } // ni metida en la nave
    if (isSolid(b) && b.relief) { // nunca bajo el suelo, ni con una loma en el medio
      const local = p.clone().applyQuaternion(inv(b)), r = local.length(), min = b.radius + groundAt(b, local.normalize()) + 0.0022;
      if (r < min) { p.multiplyScalar(min / r); q.setFromRotationMatrix(_m.lookAt(p, look, s.up)); }
    }
    cam.copy(b.upos).addVec(p); return true;
  }
  /** Datos para terrain.update: si la cámara está junto a una sonda baja, la sombra, el polvo y el foco son los de ella */
  ground(env, cam) {
    let best = null, near = 6; for (const s of this.state.values()) if (s.body && s.phase !== 'nave' && !s.giant && s.low < 1.5) { const D = s.body.upos.sub(cam, _a).add(s.rel).length(); if (D < near) { near = D; best = s; this.fake ||= { mesh: { position: V(), quaternion: new THREE.Quaternion(), visible: true }, length: 0 }; this.fake.mesh.position.copy(_a); } }
    if (!best) return env; const f = this.fake; f.length = best.spec.S * 1.5 * M; _x.copy(best.up).cross(best.head).normalize(); f.mesh.quaternion.setFromRotationMatrix(_m.makeBasis(_x.negate(), best.up, _y.copy(best.head).negate()));
    const sun = best.up.dot(this.ship.sunDir), night = smooth(0.08, -0.02, sun); f.mesh.position.addScaledVector(best.up, night * best.spec.S * 3.5 * M); f.mesh.quaternion.multiply(_q.setFromAxisAngle(_x.set(1, 0, 0), -0.55 * night)); // de noche alumbra desde arriba
    return { ...env, ship: f, inside: false, dust: best.dust, lamp: 0.6 * night * smooth(1.5, 0.4, best.low) };
  }

  // ---------------------------------------- dibujo
  kind(id, mods = '') {
    const key = mods ? `${id}+${mods}` : id; if (this.kinds[key]) return this.kinds[key];
    const { k, ...o } = BUILD[id](), heavy = mods.split(',').includes('taladro'), crate = CRATE[id]; reel(k, crate, heavy); if (mods) for (const m of mods.split(',')) MODS[m](k, SPOT[id]); o.heavy = heavy; o.bore = [0, crate.land]; return (this.kinds[key] = { ...o, id, geo: null, make: () => { const s = this.kinds[key]; s.geo ||= k.merge(); s.hot ||= shieldGeo(o.shield); s.fire ||= flameGeo(k.jets); s.box ||= crateGeo(new Rig(), crate.size * (heavy ? 1.25 : 1), heavy); return s; } });
  }
  view(d, k) {
    let v = this.views.get(d.id); if (v && v.model === d.model && v.from === d.mods && v.count === (d.mods?.length || 0)) return v; const mods = modsOf(d); if (v) { this.group.remove(v.g); for (const o of [v.mat, v.flame.material, v.plasma.material, v.mine]) o.dispose(); } if (mods) k = this.kind(d.model, mods);
    k.make(); this.cloth ||= chuteGeo(); const mat = skinMaterial(), mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; };
    v = { model: d.model, from: d.mods, count: d.mods?.length || 0, g: new THREE.Group(), mat, body: mesh(k.geo, mat), shield: mesh(k.hot, mat), flame: mesh(k.fire, flameMaterial()), plasma: null, chute: mesh(this.cloth, mat) };
    this.shell ||= new THREE.LatheGeometry([[0.02, -0.5], [0.45, -0.44], [0.85, -0.24], [1.08, 0.05], [1.12, 0.5], [1.0, 1.6], [0.82, 3.4], [0.6, 6], [0.38, 9], [0.1, 13]].map(([x, y]) => new THREE.Vector2(x, y)), 44);
    v.plasma = mesh(this.shell, plasmaMaterial()); v.plasma.renderOrder = 3; v.flame.renderOrder = 2; v.mine = new Mine(d.model, k.heavy, k.box, skinMaterial()); v.g.add(v.body, v.shield, v.flame, v.plasma, v.chute, v.mine.group); v.g.scale.setScalar(M); this.group.add(v.g); this.views.set(d.id, v); return v;
  }
  /** Luz del Sol en la sonda, con la sombra del mundo */
  lit(s, sun) { const b = s.body; if (!b || b.kind === 'star') return 1; const along = -s.rel.dot(sun); return along > 0 ? smooth(b.radius * 0.99, b.radius * 1.015, Math.sqrt(Math.max(0, s.rel.lengthSq() - along * along))) : 1; }
  /** on: si se ven. sunDir: hacia el Sol. system: el sistema que se está dibujando. Llamalo con todo lo demás ya puesto respecto de la cámara */
  update({ ship, fleet, bodyOf, camera, time, on = true, sunDir = ship.sunDir, jd, pace, system }) {
    this.tick({ ship, fleet, bodyOf, time, jd, pace }); const out = on && fleet.out.length > 0; if (this.far) this.far.dots.visible = this.far.lines.visible = out; if (this.puffs) this.puffs.visible = false;
    for (const [id, v] of this.views) if (!on || !this.state.has(id)) v.g.visible = false; if (!on) return;
    let best = null, near = 3; const seen = [], tan = 2 * Math.tan(camera.fov * Math.PI / 360);
    for (const s of this.state.values()) {
      const d = s.d, docked = s.phase === 'nave', b = s.body, v = this.views.get(d.id);
      if (docked ? !ship.mesh.visible || (!ship.model.docks && (ship.parked || ship.legs > 0.02)) : !b?.view || (system !== undefined && b.system !== system)) { if (v) v.g.visible = false; continue; }
      const pos = (s.pos ||= V()); if (docked) pos.copy(this.dock(s, _a)).applyQuaternion(ship.mesh.quaternion).multiplyScalar(M).add(ship.mesh.position); else pos.copy(b.view).add(s.rel);
      const D = pos.length(), size = s.spec.S * M / D / tan; s.size = size; if (!docked) seen.push(s); // parte del alto de la pantalla
      if (size < 0.0012) { if (v) v.g.visible = false; continue; }
      this.draw(this.view(d, s.spec), s, pos, sunDir, time); if (!docked && D < near) { near = D; best = s; }
    }
    if (best) this.dust(best, camera, time, sunDir, tan);
    if (seen.length) this.drawFar(seen, camera, time, sunDir);
  }
  draw(v, s, pos, sun, time) {
    const u = v.mat.userData.u, k = s.spec, S = k.S, l = s.phase === 'nave' ? this.ship.light : this.lit(s, sun), dark = 1 - l; v.g.visible = true; v.g.position.copy(pos); v.g.quaternion.copy(s.q);
    u.uA.value[LEG] = 1 - s.leg; u.uA.value[PANEL] = 1 - s.panel; u.uA.value[SCOOP] = 1 - s.scoop; u.uA.value[ARM] = (1 - s.drill) * 1.57 + (s.dig ? 0.4 * Math.sin(time * 0.7) * s.drill : 0); u.uSpin.value = 0;
    u.uSun.value.setRGB(1, 1, 1).multiplyScalar(2.8 * l); const a = 0.1 + (s.low < 1.5 ? 0.24 : 0.06) * dark + s.power * 0.05 + s.heat * 0.12; u.uAmb.value.setRGB(a, a * 0.96, a * 0.88); u.uHeat.value = s.heat; u.uGlow.value = 0.25 + dark; u.uBlink.value = time * 0.8 % 1 < 0.12 ? 1 : 0.06;
    v.mine.update(s.drill, s.dig > 0, k.foot, s.d.res, time, u.uSun.value, u.uAmb.value); // en un gigante drill queda en 0: la caja no sale
    // Escudo: se abre antes de entrar y cae cuando ya no hace falta
    const fall = s.gone > 0 ? 0.9 * s.gone ** 2 + 2 * s.gone : 0; v.shield.visible = s.shield > 0.01 && fall < 900; v.shield.scale.setScalar(Math.max(s.shield, 0.01)); v.shield.position.set(fall * 0.12, k.shieldY - fall, 0); v.shield.rotation.set(s.gone * 0.35, 0, s.gone * 0.2);
    // Paracaídas: se infla y, con los motores prendidos, se suelta
    const lift = s.cut > 0 ? 6 * s.cut + s.cut ** 2 : 0, c = v.chute, w = S * 2.3; c.visible = s.chute > 0.01 && lift < 900; if (c.visible) { const o = 0.12 + 0.88 * s.chute, wob = 0.04 * Math.sin(time * 1.7); c.scale.set(w * o * (1 + wob), w * (0.75 + 0.25 * s.chute), w * o * (1 - wob)); c.position.set(lift * 0.35, k.top + lift, 0); c.rotation.set(0.05 * Math.sin(time * 1.1), 0, 0.06 * Math.sin(time * 0.8) - Math.min(0.9, lift * 0.01)); }
    const f = v.flame, fu = f.material.uniforms; f.visible = s.power > 0.01 || s.rear > 0.01; fu.uP.value.set(s.power, s.rear); fu.uTime.value = time; fu.uAir.value = s.body?.look?.atmo && s.alt < s.body.radius * 0.02 ? 1 : 0;
    const p = v.plasma; p.visible = s.heat > 0.01; if (p.visible) { const g = s.giant, R = g ? S * 0.95 : k.shield * 1.04; p.scale.set(R, R * (g ? 0.9 : 1.25), R); p.position.y = g ? -0.1 : k.shieldY; if (s.velB) { _a.copy(s.velB).applyQuaternion(s.body.quat).normalize().negate().applyQuaternion(_q.copy(s.q).invert()); p.quaternion.setFromUnitVectors(_b.set(0, 1, 0), _a); } const h = p.material.uniforms; h.uHeat.value = s.heat; h.uTime.value = time; h.uCol.value.set(this.glowOf(s)); }
  }
  glowOf(s) { return s.giant ? '#b07cff' : s.body.id === 'titan' ? '#c98cff' : '#ff8a48'; }
  dust(s, camera, time, sun, tan) {
    const mode = s.giant && ['trabajo', 'entrada'].includes(s.phase) && s.x > (s.phase === 'entrada' ? 0.6 : -1) ? 2 : s.dust > 0.01 ? 0 : s.dig > 0.01 && s.phase === 'trabajo' ? 1 : -1; if (mode < 0) return;
    if (!this.puffs) { const g = new THREE.BufferGeometry(), n = 260, f = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('seed', new THREE.BufferAttribute(f, 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.puffs = new THREE.Points(g, puffMaterial()); this.puffs.frustumCulled = false; this.puffs.renderOrder = 1; this.group.add(this.puffs); }
    const P = this.puffs, u = P.material.uniforms, b = s.body, k = s.spec, L = 0.24 + 0.76 * Math.max(0, this.lit(s, sun) * smooth(-0.1, 0.35, s.up.dot(sun))), look = b.look.ground || b.look, c = look.colors?.[mode === 2 ? 2 : 1] || look.tint || '#8f8a82';
    P.visible = true; P.geometry.setDrawRange(0, mode === 2 ? 90 : mode === 1 ? 110 : 260); P.position.copy(s.pos); P.quaternion.copy(s.q); if (mode === 2) P.quaternion.setFromRotationMatrix(_m.makeBasis(_x.copy(s.head).cross(s.up).normalize(), s.up, _y.copy(s.head).negate())); else P.position.addScaledVector(s.up, -(s.low + k.foot * M));
    P.scale.setScalar(M); u.uMode.value = mode; u.uAmt.value = mode === 0 ? s.dust : mode === 1 ? s.dig : s.phase === 'entrada' ? smooth(0.6, 0.9, s.x) : 1; u.uTime.value = time % 3600; u.uS.value = k.S * 0.55; u.uG.value = clamp(surfaceGravity(b), 0.6, 12); u.uPx.value = this.high() / tan; u.uBore.value.set(k.bore[0], 0.02, k.bore[1]);
    u.uCol.value.set(b.id === 'mars' ? '#b9805a' : b.id === 'moon' ? '#a5a19a' : c).multiplyScalar(L * (mode === 2 ? 1 : mode ? 0.85 : 1.15)); if (mode === 2) u.uCol.value.lerp(_w.setRGB(L, L, L), 0.35);
  }
  high() { return globalThis.innerHeight * Math.min(globalThis.devicePixelRatio || 1, 2); }
  /** De lejos: un punto con halo y la estela del recorrido. Una llamada para los puntos y otra para las estelas */
  drawFar(list, camera, time, sun) {
    if (!this.far) {
      const g = new THREE.BufferGeometry(), at = (n, c, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
      g.setAttribute('position', at(MOST, 0, 3)); g.setAttribute('col', at(MOST, 0, 4)); g.setAttribute('size', at(MOST, 0, 1));
      const dots = new THREE.Points(g, glow({}, `attribute vec4 col; attribute float size; varying vec4 vC; void main() { vC = col; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = size;
        #include <logdepthbuf_vertex>
        }`, `varying vec4 vC; void main() {
        #include <logdepthbuf_fragment>
        float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard; float c = smoothstep(0.24, 0.1, r), h = exp(-r * 5.0) * (1.0 - r); gl_FragColor = vec4((mix(vC.rgb, vec3(1.0), 0.75) * c + vC.rgb * h) * vC.a, 1.0); }`));
      const lg = new THREE.BufferGeometry(), N = MOST * TRAIL * 2, idx = []; for (const [n, k] of [['position', 3], ['next', 3], ['col', 4], ['side', 1]]) lg.setAttribute(n, at(N, 0, k));
      for (let j = 0; j < MOST; j++) for (let i = 0; i < TRAIL - 1; i++) { const a = (j * TRAIL + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } lg.setIndex(idx); for (let i = 0; i < N; i++) lg.attributes.side.array[i] = i % 2 ? 1 : -1;
      const lines = new THREE.Mesh(lg, glow({ uView: new THREE.Vector2(1, 1) }, `attribute vec3 next; attribute vec4 col; attribute float side; uniform vec2 uView; varying vec4 vC; varying float vS;
        void main() { vC = col; vS = side; vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0), b = projectionMatrix * modelViewMatrix * vec4(next, 1.0); vec2 d = (b.xy / max(b.w, 1e-6) - a.xy / max(a.w, 1e-6)) * uView; d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
        if (a.w <= 0.0 || b.w <= 0.0) vC.a = 0.0; gl_Position = a; gl_Position.xy += vec2(-d.y, d.x) * side * (1.4 + 2.2 * step(1.0, col.a)) / uView * a.w * 2.0;
        #include <logdepthbuf_vertex>
        }`, `varying vec4 vC; varying float vS; void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(vC.rgb * min(vC.a, 1.6) * (1.0 - vS * vS), 1.0); }`));
      dots.frustumCulled = lines.frustumCulled = false; dots.renderOrder = 5; lines.renderOrder = 4; this.group.add(lines, dots); this.far = { dots, lines };
    }
    const { dots, lines } = this.far, g = dots.geometry.attributes, a = lines.geometry.attributes, px = Math.min(globalThis.devicePixelRatio || 1, 2); lines.material.uniforms.uView.value.set(globalThis.innerWidth * px, this.high()); let n = 0;
    for (const s of list.slice(0, MOST)) {
      const hot = s.heat, C = _w.set(hot > 0.05 ? this.glowOf(s) : s.phase === 'entrada' || s.power > 0.3 ? '#ffc27a' : '#8fc4ff'), far = smooth(0.014, 0.004, s.size), down = s.phase === 'trabajo' && !s.giant, A = far * (down ? (time % 1.6 < 0.25 ? 1 : 0.35) : 1.5 + 0.8 * hot);
      const f = 1 - 4e-4; g.position.setXYZ(n, s.pos.x * f, s.pos.y * f, s.pos.z * f); g.col.setXYZW(n, C.r, C.g, C.b, A); g.size.setX(n, px * (down ? 9 : 18 + 20 * hot + 6 * s.power));
      const L = s.trail, B = s.body.view, m = L.length, off = s.phase === 'nave' || down ? 0 : 1, at = (i) => (i < m ? _a.copy(L[i]).add(B) : _a.copy(s.pos)).multiplyScalar(f);
      for (let i = 0; i < TRAIL; i++) {
        const j = Math.max(0, i - (TRAIL - 1 - m)), k = (n * TRAIL + i) * 2, P = at(j), age = j / Math.max(m, 1), D = P.length(), al = off * age ** 1.6 * smooth(20, 260, D) * (hot > 0.05 ? 0.35 + hot * 1.3 * smooth(0.8, 1, age) : 0.5);
        for (const e of [0, 1]) { a.position.setXYZ(k + e, P.x, P.y, P.z); a.col.setXYZW(k + e, C.r, C.g, C.b, al); } const Q = at(Math.min(j + 1, m)); if (j >= m) Q.multiplyScalar(2).sub(at(m - 1)); for (const e of [0, 1]) a.next.setXYZ(k + e, Q.x, Q.y, Q.z);
      }
      n++;
    }
    dots.geometry.setDrawRange(0, n); lines.geometry.setDrawRange(0, n * (TRAIL - 1) * 6); for (const t of [...Object.values(g), a.position, a.next, a.col]) t.needsUpdate = true;
  }
}
const _w = new THREE.Color();
