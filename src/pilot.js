// Astronauta sentado en su butaca, en metros. Mira hacia −Z y el origen son sus ojos. Quieto, o vivo: mueve brazos y palancas según el mando.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit } from './hulls.js';

/** Reflejo inventado para el visor: espacio arriba, ventanas claras al frente y el tablero cálido abajo */
function reflection() {
  const w = 128, h = 64, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, g = 0.5 + 0.5 * Math.cos((u - 0.25) * 6.2832), win = v > 0.52 && v < 0.74 && Math.abs(((u * 9) % 1) - 0.5) < 0.38 ? 0.35 + 0.65 * g : 0, dash = Math.exp(-(((v - 0.38) / 0.05) ** 2)) * g;
    const c = [0.1 + 0.12 * v + win * 0.85 + dash * 0.9, 0.1 + 0.13 * v + win * 0.92 + dash * 0.6, 0.12 + 0.16 * v + win + dash * 0.25];
    for (let i = 0; i < 3; i++) d[(y * w + x) * 4 + i] = Math.min(255, c[i] * 255);
    d[(y * w + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, w, h); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Manga del traje entre dos articulaciones, con pliegues en las puntas */
function sleeve(k, mat, a, b, r0, r1, folds = 3) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length(), pts = [], n = 22;
  for (let i = 0; i <= n; i++) { const t = i / n, edge = Math.max(0, 1 - Math.min(t, 1 - t) / 0.34); pts.push(new THREE.Vector2(r0 + (r1 - r0) * t + Math.sin(Math.PI * t) * r0 * 0.07 + edge * r0 * 0.075 * Math.sin(t * Math.PI * 2 * folds * 3), t * L)); }
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), g = new THREE.LatheGeometry(pts, 18).applyQuaternion(q);
  k.add(mat, g, a); k.add(mat, new THREE.SphereGeometry(r0 * 1.02, 16, 10), a); k.add(mat, new THREE.SphereGeometry(r1 * 1.02, 16, 10), b);
  k.cuff = (m, t, w, extra = 0.006) => { const r = r0 + (r1 - r0) * t + Math.sin(Math.PI * t) * r0 * 0.07 + extra; k.add(m, new THREE.CylinderGeometry(r, r, w, 20).applyQuaternion(q), A.clone().addScaledVector(d, L * t).toArray()); return k; };
  return k;
}
const strap = (k, mat, pts, w, t = 0.008) => { // cinta plana que sigue un camino, con el ancho sobre X
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = 18, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n), T = c.getTangent(i / n), X = new THREE.Vector3(1, 0, 0).addScaledVector(T, -T.x).normalize(), N = X.clone().cross(T).normalize();
    for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) pos.push(...p.clone().addScaledVector(X, u * w / 2).addScaledVector(N, v * t / 2));
    if (i) for (let j = 0; j < 4; j++) { const a = (i - 1) * 4 + j, b = (i - 1) * 4 + (j + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); k.add(mat, g);
};
const hose = (k, mat, pts, r) => k.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 18, r, 8));

/** Puntos donde apoyan las manos: ahí la cabina pone sus palancas */
export const HANDS = [[-0.48, -0.325, -0.55], [0.48, -0.325, -0.55]];

/** Pie de cada palanca, donde pivotea */
export const PIVOTS = HANDS.map(([x, y, z]) => [x, y - 0.165, z]);
/**
 * Dónde queda cada palanca según el mando h {x: guiñada, y: cabeceo (1 = nariz arriba), roll, power}, todos de −1 a 1.
 * i: 0 izquierda (potencia y alabeo), 1 derecha (dirección). Devuelve {pos, quat} de la palanca respecto de los ojos
 */
export function grip({ x = 0, y = 0, roll = 0, power = 0 }, i, out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }) {
  const p = PIVOTS[i]; out.pos.set(p[0], p[1], p[2] + (i ? 0 : 0.03 - power * 0.05));
  _e.set(i ? y * 0.34 : 0.14 - power * 0.36, i ? -roll * 0.4 : 0, i ? -x * 0.36 : -roll * 0.3, 'YXZ'); out.quat.setFromEuler(_e); return out;
}
const _e = new THREE.Euler(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), BACK = new THREE.Vector3(0, 0, -1);
const MATS = () => {
  const std = (p) => new THREE.MeshStandardMaterial(p);
  return {
    suit: std({ color: 0xe6e4de, roughness: 0.82 }), orange: std({ color: 0xdf701a, roughness: 0.7 }), grey: std({ color: 0x9a9da3, roughness: 0.5, metalness: 0.35 }),
    dark: std({ color: 0x24262b, roughness: 0.78, side: THREE.DoubleSide }), shell: std({ color: 0xf1f0ec, roughness: 0.32, side: THREE.DoubleSide }),
  };
};

/**
 * head = false deja afuera casco y cabeza, para la vista en primera persona.
 * live = true separa los brazos y la butaca: g.pose({x, y, roll, power}) lleva las manos con las palancas; g.chair es la butaca; g.body, lo demás
 */
export function buildPilot({ head = true, live = false } = {}) {
  let k = new Kit(); const main = k, arms = []; const std = (p) => new THREE.MeshStandardMaterial(p), box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.25 && r > 0.03 ? 3 : 1, r), p, rot);
  const mats = MATS();
  // Torso rígido, cadera y mochila de soporte vital
  box('suit', 0.43, 0.42, 0.27, 0.1, [0, -0.375, 0.085], [-0.06, 0, 0]); box('suit', 0.38, 0.2, 0.27, 0.09, [0, -0.6, 0.1]); box('suit', 0.4, 0.2, 0.3, 0.09, [0, -0.72, 0.09]);
  k.add('grey', new THREE.TorusGeometry(0.17, 0.014, 8, 40), [0, -0.575, 0.095], [Math.PI / 2, 0, 0], [1.12, 0.82, 1]);
  box('suit', 0.46, 0.6, 0.2, 0.05, [0, -0.36, 0.325]); box('orange', 0.465, 0.05, 0.205, 0.02, [0, -0.17, 0.325]); box('grey', 0.3, 0.1, 0.16, 0.03, [0, -0.045, 0.335]);
  // Módulo de control del pecho, mangueras y arneses
  box('grey', 0.2, 0.13, 0.07, 0.018, [0, -0.41, -0.075], [-0.12, 0, 0]); box('dark', 0.13, 0.045, 0.02, 0.006, [-0.02, -0.385, -0.112], [-0.12, 0, 0]);
  for (let i = 0; i < 3; i++) k.add(i === 1 ? 'orange' : 'dark', new THREE.CylinderGeometry(0.013, 0.013, 0.022, 14), [-0.055 + i * 0.05, -0.445, -0.108], [Math.PI / 2 - 0.12, 0, 0]);
  hose(k, 'dark', [[-0.085, -0.43, -0.08], [-0.17, -0.47, -0.12], [-0.235, -0.36, -0.02], [-0.24, -0.27, 0.16], [-0.17, -0.22, 0.27]], 0.017); hose(k, 'orange', [[0.085, -0.43, -0.08], [0.17, -0.49, -0.11], [0.235, -0.42, 0], [0.24, -0.36, 0.16], [0.19, -0.33, 0.27]], 0.013);
  for (const s of [-1, 1]) {
    strap(k, 'dark', [[s * 0.13, -0.13, 0.26], [s * 0.13, -0.142, 0.12], [s * 0.128, -0.2, -0.045], [s * 0.115, -0.32, -0.072], [s * 0.1, -0.47, -0.07], [s * 0.05, -0.6, -0.058]], 0.045);
    box('grey', 0.055, 0.035, 0.016, 0.005, [s * 0.121, -0.275, -0.078], [-0.1, 0, 0]);
    hose(k, 'dark', [[s * 0.03, -0.625, -0.062], [s * 0.13, -0.635, -0.055], [s * 0.2, -0.65, 0.03], [s * 0.23, -0.7, 0.14]], 0.014);
    // Brazos: hombro, codo, muñeca. La mano envuelve la palanca
    const H = HANDS[s < 0 ? 0 : 1], sh = [s * 0.235, -0.27, 0.085], el = [s * 0.36, -0.475, -0.15], wr = [H[0] + s * 0.004, H[1] - 0.035, H[2] + 0.135];
    k.add('suit', new THREE.SphereGeometry(0.098, 22, 16), sh);
    if (live) { // cada tramo aparte, a lo largo de −Z desde su articulación
      const A = _v.set(...el).distanceTo(_w.set(...sh)), B = _v.distanceTo(_w.set(...wr)), up = new Kit(), fore = new Kit(), hand = new Kit(), P = PIVOTS[s < 0 ? 0 : 1];
      sleeve(up, 'suit', [0, 0, 0], [0, 0, -A], 0.084, 0.07).cuff('orange', 0.45, 0.035); sleeve(fore, 'suit', [0, 0, 0], [0, 0, -B], 0.068, 0.052).cuff('orange', 0.6, 0.022).cuff('grey', 0.96, 0.034, 0.008); glove(hand, H.map((v, i) => v - P[i]), s);
      arms.push({ A, B, sh: new THREE.Vector3(...sh), wr: new THREE.Vector3(...wr).sub(new THREE.Vector3(...P)), pole: new THREE.Vector3(s * 0.75, -0.8, 0.3), up: up.build(mats), fore: fore.build(mats), hand: hand.build(mats) });
    } else { sleeve(k, 'suit', sh, el, 0.084, 0.07).cuff('orange', 0.45, 0.035); sleeve(k, 'suit', el, wr, 0.068, 0.052).cuff('orange', 0.6, 0.022).cuff('grey', 0.96, 0.034, 0.008); glove(k, H, s); }
    // Piernas y botas
    const hip = [s * 0.105, -0.735, 0.04], kn = [s * 0.17, -0.665, -0.43], an = [s * 0.17, -1.08, -0.5];
    sleeve(k, 'suit', hip, kn, 0.104, 0.084).cuff('orange', 0.62, 0.035); sleeve(k, 'suit', kn, an, 0.082, 0.066).cuff('orange', 0.42, 0.03); box('grey', 0.12, 0.11, 0.05, 0.022, [s * 0.17, -0.655, -0.497], [0.35, 0, 0]);
    k.add('shell', new THREE.CylinderGeometry(0.074, 0.078, 0.13, 22), [s * 0.17, -1.075, -0.5]).add('grey', new THREE.TorusGeometry(0.075, 0.01, 8, 24), [s * 0.17, -1.015, -0.498], [Math.PI / 2, 0, 0]);
    box('shell', 0.125, 0.1, 0.27, 0.045, [s * 0.172, -1.15, -0.56]); box('dark', 0.132, 0.034, 0.285, 0.014, [s * 0.172, -1.198, -0.562]); box('orange', 0.129, 0.02, 0.1, 0.008, [s * 0.172, -1.135, -0.5]);
  }
  box('orange', 0.075, 0.055, 0.028, 0.012, [0, -0.622, -0.066]); // hebilla
  // Parche del brazo y del pecho
  box('orange', 0.06, 0.035, 0.012, 0.004, [0.13, -0.33, -0.058 - 0.03], [-0.06, 0, 0]);
  if (live) k = new Kit(); const seat = k;
  // Butaca: respaldo hueco para la mochila, asiento y pedestal
  box('dark', 0.56, 0.78, 0.07, 0.03, [0, -0.42, 0.47]); box('dark', 0.38, 0.26, 0.08, 0.035, [0, 0.07, 0.46]); box('dark', 0.5, 0.1, 0.56, 0.04, [0, -0.875, 0.06], [0.06, 0, 0]);
  for (const s of [-1, 1]) { box('shell', 0.05, 0.72, 0.17, 0.02, [s * 0.285, -0.45, 0.41]); box('shell', 0.05, 0.13, 0.56, 0.02, [s * 0.265, -0.85, 0.08]); k.bar('grey', [s * 0.09, 0.0, 0.5], [s * 0.09, -0.5, 0.52], 0.016, 10).bar('grey', [s * 0.2, -0.93, 0.28], [s * 0.2, -1.2, 0.34], 0.022, 10).bar('grey', [s * 0.2, -0.93, -0.12], [s * 0.2, -1.2, -0.06], 0.022, 10); box('grey', 0.06, 0.025, 0.7, 0.01, [s * 0.2, -1.205, 0.12]); }
  box('orange', 0.12, 0.03, 0.092, 0.01, [0, 0.155, 0.46]);
  k = main; let env = null;
  if (head) {
    const c = [0, 0.005, 0.075];
    k.add('grey', new THREE.TorusGeometry(0.135, 0.02, 10, 40), [0, -0.165, 0.08], [Math.PI / 2 - 0.05, 0, 0]).add('orange', new THREE.TorusGeometry(0.142, 0.012, 8, 40), [0, -0.143, 0.08], [Math.PI / 2 - 0.05, 0, 0]);
    // Casco: esfera con la boca del visor recortada, y el visor apenas por fuera de ella
    k.add('shell', new THREE.SphereGeometry(0.172, 44, 30), c, [0, 0, 0], [1, 1.04, 1.04]);
    k.add('visor', new THREE.SphereGeometry(0.1785, 40, 24, Math.PI * 1.5 - 1.12, 2.24, 1.02, 1.0), c, [0, 0, 0], [1, 1.04, 1.05]);
    const rim = (t) => { const a = t * 6.2832, x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.45, y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.45, th = 1.52 - y * 0.5, ph = x * 1.12; return new THREE.Vector3(c[0] + 0.178 * Math.sin(th) * Math.sin(ph), c[1] + 0.178 * 1.04 * Math.cos(th), c[2] - 0.178 * 1.05 * Math.sin(th) * Math.cos(ph)); };
    k.add('grey', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => rim(i / 48)), true), 96, 0.0075, 8, true));
    for (const s of [-1, 1]) { k.add('grey', new THREE.CylinderGeometry(0.04, 0.046, 0.024, 24), [s * 0.178, -0.005, 0.09], [0, 0, Math.PI / 2]).add('orange', new THREE.CylinderGeometry(0.022, 0.022, 0.03, 18), [s * 0.18, -0.005, 0.09], [0, 0, Math.PI / 2]); box('dark', 0.035, 0.04, 0.075, 0.008, [s * 0.152, 0.118, 0.035], [0, 0, s * -0.6]); k.add('lamp', new THREE.CircleGeometry(0.012, 14).rotateY(Math.PI), [s * 0.152, 0.118, -0.004]); }
    k.add('orange', new THREE.TorusGeometry(0.1765, 0.009, 6, 40, 2.2), [0, 0.012, 0.075], [0, Math.PI / 2, -0.2]);
    env = reflection();
    mats.visor = new THREE.MeshPhongMaterial({ color: 0xe09a30, emissive: 0x2a1604, specular: 0xffe0a0, shininess: 220, envMap: env, combine: THREE.MixOperation, reflectivity: 0.42, side: THREE.DoubleSide }); mats.lamp = new THREE.MeshBasicMaterial({ color: 0xfff2d0 });
  }
  let g = k.build(mats);
  if (live) {
    const body = g; g = new THREE.Group(); g.add(body, g.chair = seat.build(mats)); g.body = body; for (const a of arms) g.add(a.up, a.fore, a.hand);
    const t = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }, aim = (o, a, b) => { o.position.copy(a); o.quaternion.setFromUnitVectors(BACK, _w.copy(b).sub(a).normalize()); };
    g.arms = arms; g.pose = (h) => arms.forEach((a, i) => { // la mano sigue a la palanca y el codo se acomoda solo
      grip(h, i, t); a.hand.position.copy(t.pos); a.hand.quaternion.copy(t.quat);
      const W = _v.copy(a.wr).applyQuaternion(t.quat).add(t.pos), d = W.clone().sub(a.sh), L = Math.min(d.length(), (a.A + a.B) * 0.999); d.normalize();
      const c = (a.A * a.A + L * L - a.B * a.B) / (2 * L), p = a.pole.clone().addScaledVector(d, -a.pole.dot(d)).normalize(), E = a.sh.clone().addScaledVector(d, c).addScaledVector(p, Math.sqrt(Math.max(0, a.A * a.A - c * c)));
      aim(a.up, a.sh, E); aim(a.fore, E, W);
    });
    g.pose({});
  }
  g.name = 'piloto';
  g.dispose = () => { g.traverse((o) => o.geometry?.dispose()); for (const m of Object.values(mats)) m.dispose(); env?.dispose(); };
  return g;
}

/** Guante cerrado sobre una palanca vertical que pasa por H. s: −1 izquierda, 1 derecha */
function glove(k, H, s) {
  const [x, y, z] = H, at = (a, b, c) => [x + s * a, y + b, z + c];
  k.add('grey', new RoundedBoxGeometry(0.055, 0.105, 0.1, 2, 0.024), at(0.036, -0.012, 0.05), [0, s * 0.3, 0]);
  for (let i = 0; i < 4; i++) { // dedos: rodean la palanca por delante
    const b = 0.03 - i * 0.026, r = 0.0152 - i * 0.0008, p = [at(0.046, b, 0.012), at(0.036, b, -0.028), at(0.004, b, -0.038), at(-0.024, b, -0.02)];
    for (let j = 1; j < 4; j++) k.bar('dark', p[j - 1], p[j], r, 8); for (const q of p) k.add('dark', new THREE.SphereGeometry(r * 1.05, 8, 6), q);
    k.add('orange', new THREE.SphereGeometry(r * 0.95, 8, 6), at(0.05, b, -0.006));
  }
  const t = [at(0.012, 0.02, 0.045), at(-0.012, 0.046, 0.022), at(-0.016, 0.054, -0.01)]; // pulgar
  for (let j = 1; j < 3; j++) k.bar('dark', t[j - 1], t[j], 0.0145, 8); for (const q of t) k.add('dark', new THREE.SphereGeometry(0.015, 8, 6), q);
}

/** Materiales de las herramientas de mano, además de los del traje */
const TOOL_MATS = () => ({ ...MATS(), amber: new THREE.MeshStandardMaterial({ color: 0xe89a2c, roughness: 0.5 }), sky: new THREE.MeshStandardMaterial({ color: 0x5fb4dc, roughness: 0.45 }), red: new THREE.MeshStandardMaterial({ color: 0xc23a26, roughness: 0.5 }), steel: new THREE.MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.3, metalness: 0.8 }), light: new THREE.MeshBasicMaterial({ color: 0xffc479 }), cool: new THREE.MeshBasicMaterial({ color: 0x8fd3e8 }), hot: new THREE.MeshBasicMaterial({ color: 0xff5a30 }) });
/**
 * Guantes y antebrazos para caminar, con los ojos en el origen y mirando a −Z.
 * tool: null (lector de mano) | 'cable' | 'cano' | 'tubo' | 'quitar' | cualquier otra cosa: tableta para ubicar máquinas
 */
export function buildHands(tool = null) {
  const k = new Kit(), mats = TOOL_MATS(), R = [0.27, -0.25, -0.56], L = [-0.25, -0.265, -0.54], box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, 2, r), p, rot);
  const arm = (H, s) => { const wr = [H[0] + s * 0.004, H[1] - 0.035, H[2] + 0.135], el = [H[0] + s * 0.13, H[1] - 0.19, H[2] + 0.42]; sleeve(k, 'suit', wr, el, 0.05, 0.072).cuff('grey', 0.05, 0.034, 0.008).cuff('orange', 0.3, 0.024); glove(k, H, s); k.bar('dark', [H[0], H[1] - 0.075, H[2]], [H[0], H[1] + 0.05, H[2]], 0.019, 12); };
  const cyl = (m, r, h, p, rot, r2 = r) => k.add(m, new THREE.CylinderGeometry(r2, r, h, 20), p, rot), X = [0, 0, Math.PI / 2], Z = [Math.PI / 2, 0, 0], [x, y, z] = R, [u, v, w] = L;
  arm(R, 1);
  if (tool === 'cable') { // pinza de crimpar y carrete
    box('dark', 0.05, 0.06, 0.15, 0.014, [x, y + 0.078, z - 0.02]); box('amber', 0.053, 0.03, 0.08, 0.008, [x, y + 0.092, z - 0.02]); for (const s of [-1, 1]) box('steel', 0.03, 0.013, 0.07, 0.004, [x, y + 0.078 + s * 0.014, z - 0.125], [s * 0.12, 0, 0]);
    arm(L, -1); cyl('dark', 0.095, 0.012, [u - 0.005, v + 0.115, w - 0.045], X); cyl('dark', 0.095, 0.012, [u + 0.085, v + 0.115, w - 0.045], X); for (let i = 0; i < 5; i++) k.add(i % 2 ? 'amber' : 'dark', new THREE.TorusGeometry(0.066, 0.0095, 8, 28), [u + 0.008 + i * 0.016, v + 0.115, w - 0.045], [0, Math.PI / 2, 0]); cyl('steel', 0.02, 0.13, [u + 0.04, v + 0.115, w - 0.045], X);
    k.add('amber', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[u + 0.05, v + 0.18, w - 0.04], [u + 0.15, v + 0.2, w - 0.1], [x - 0.06, y + 0.03, z - 0.18], [x, y + 0.078, z - 0.15]].map((p) => new THREE.Vector3(...p))), 24, 0.006, 8));
  } else if (tool === 'cano') { // llave y tramo de caño
    k.bar('steel', [x, y + 0.03, z], [x - 0.02, y + 0.17, z - 0.07], 0.014, 12); box('red', 0.034, 0.06, 0.03, 0.008, [x - 0.011, y + 0.1, z - 0.035], [0.45, 0, 0.12]); box('steel', 0.07, 0.03, 0.035, 0.008, [x - 0.028, y + 0.19, z - 0.08], [0.45, 0, 0.12]); box('steel', 0.022, 0.04, 0.03, 0.005, [x + 0.0, y + 0.213, z - 0.069], [0.45, 0, 0.12]); box('steel', 0.022, 0.04, 0.03, 0.005, [x - 0.054, y + 0.22, z - 0.067], [0.45, 0, 0.12]);
    arm(L, -1); k.bar('sky', [u - 0.02, v + 0.062, w + 0.1], [u + 0.1, v + 0.12, w - 0.34], 0.027, 18); for (const t of [0.08, 0.92]) k.bar('steel', [u - 0.02 + 0.12 * (t - 0.03), v + 0.062 + 0.058 * (t - 0.03), w + 0.1 - 0.44 * (t - 0.03)], [u - 0.02 + 0.12 * (t + 0.03), v + 0.062 + 0.058 * (t + 0.03), w + 0.1 - 0.44 * (t + 0.03)], 0.034, 18);
  } else if (tool === 'tubo') { // tramo de tubo neumático y pistola de juntas
    box('dark', 0.052, 0.07, 0.13, 0.016, [x, y + 0.08, z - 0.01]); cyl('steel', 0.016, 0.07, [x, y + 0.085, z - 0.1], Z); box('light', 0.03, 0.012, 0.004, 0.0015, [x, y + 0.1, z + 0.057]);
    arm(L, -1); const a = [u - 0.03, v + 0.095, w + 0.06], b = [u + 0.1, v + 0.15, w - 0.32], at = (t) => a.map((q, i) => q + (b[i] - q) * t); k.bar('shell', a, b, 0.052, 24); for (const t of [0.04, 0.5, 0.96]) k.bar(t === 0.5 ? 'orange' : 'grey', at(t - 0.03), at(t + 0.03), 0.059, 24); k.bar('dark', at(-0.004), at(0), 0.045, 20);
  } else if (tool === 'quitar') { // cortadora
    box('red', 0.058, 0.075, 0.17, 0.018, [x, y + 0.085, z - 0.03]); box('dark', 0.062, 0.03, 0.07, 0.008, [x, y + 0.075, z + 0.015]); cyl('steel', 0.013, 0.09, [x, y + 0.085, z - 0.15], Z); cyl('dark', 0.052, 0.008, [x, y + 0.085, z - 0.195], X); cyl('steel', 0.058, 0.004, [x, y + 0.085, z - 0.195], X); box('hot', 0.03, 0.012, 0.004, 0.0015, [x, y + 0.105, z + 0.055]);
  } else if (tool) { // tableta con el plano
    arm(L, -1); const T = [0, -0.185, -0.58], r = [-0.75, 0, 0]; box('dark', 0.36, 0.225, 0.016, 0.007, T, r); box('orange', 0.365, 0.03, 0.02, 0.007, [0, T[1] - 0.075, T[2] + 0.07], r);
    let up = 0.0085; const put = (m, a, b, W, H) => { up += 0.0001; k.add(m, new THREE.PlaneGeometry(W, H), [a, T[1] + b * Math.cos(0.75) + up * Math.sin(0.75), T[2] - b * Math.sin(0.75) + up * Math.cos(0.75)], r); };
    put('dark', 0, 0.012, 0.32, 0.17); for (let i = 0; i <= 6; i++) put('cool', -0.09 + i * 0.03, 0.012, 0.0012, 0.15); for (let i = 0; i <= 5; i++) put('cool', 0, -0.063 + i * 0.03, 0.18, 0.0012); put('light', -0.03, 0.027, 0.058, 0.058); for (let i = 0; i < 4; i++) put(i ? 'cool' : 'light', 0.125, 0.07 - i * 0.034, 0.05, 0.02);
  } else { // lector de mano
    box('dark', 0.075, 0.115, 0.034, 0.012, [x, y + 0.118, z - 0.02], [-0.35, 0, 0]); box('orange', 0.08, 0.022, 0.038, 0.008, [x, y + 0.172, z - 0.04], [-0.35, 0, 0]); k.add('cool', new THREE.PlaneGeometry(0.056, 0.05), [x, y + 0.128, z - 0.005], [-0.35, 0, 0]); for (let i = 0; i < 3; i++) box(i === 1 ? 'light' : 'grey', 0.013, 0.009, 0.006, 0.002, [x - 0.02 + i * 0.02, y + 0.085, z + 0.01], [-0.35, 0, 0]); cyl('steel', 0.012, 0.04, [x, y + 0.165, z - 0.075], Z);
  }
  const g = k.build(mats); g.name = 'manos'; return g;
}
