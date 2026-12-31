// Astronauta sentado en su butaca, en metros. Mira hacia −Z y el origen son sus ojos. Quieto, o vivo: mueve brazos y palancas según el mando.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit } from './hulls.js';
import { limb, blob, sculpt, mirror } from './sculpt.js';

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

// ------------------------------------------------------------------ traje
const CLOTH = 0xd6d2c7, SEAM = 0xa9a59b, BAND = 0xcf681c, RING = 0x8d9197, RUBBER = 0x2c2e33, PAD = 0xbdb9ae, KNUCKLE = 0x5b5e64; // tela, costura, franja, metal y guante
/** Tela, goma y plástico: relieve fino y suciedad, para las escenas con luces de Three. El interior de la nave usa su propio material */
function cloth(params) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, ...params });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj;
      float ch(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float cn(vec3 x) { vec3 i = floor(x), f = fract(x); f *= f * (3.0 - 2.0 * f); return mix(mix(mix(ch(i), ch(i + vec3(1,0,0)), f.x), mix(ch(i + vec3(0,1,0)), ch(i + vec3(1,1,0)), f.x), f.y), mix(mix(ch(i + vec3(0,0,1)), ch(i + vec3(1,0,1)), f.x), mix(ch(i + vec3(0,1,1)), ch(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float wrinkle = cn(vObj * vec3(38.0, 90.0, 38.0)) * 0.65 + cn(vObj * 210.0) * 0.35, stain = cn(vObj * 11.0) * 0.6 + cn(vObj * 47.0) * 0.4; diffuseColor.rgb *= 0.8 + 0.2 * smoothstep(0.2, 0.75, stain) + 0.1 * (wrinkle - 0.5);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + (stain - 0.5) * 0.25, 0.1, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px), ox = dFdx(vObj); float det = dot(px, r1), k = 0.0012 * length(px) / max(length(ox), 1e-9) * smoothstep(0.004, 0.0008, length(ox)); normal = normalize(abs(det) * normal - sign(det) * (dFdx(wrinkle) * r1 + dFdy(wrinkle) * r2) * k); }`);
  };
  m.customProgramCacheKey = () => 'tela'; return m;
}
const MATS = () => {
  const std = (p) => new THREE.MeshStandardMaterial(p);
  return {
    skin: cloth({ vertexColors: true }), suit: cloth({ color: CLOTH }), orange: std({ color: BAND, roughness: 0.6 }), grey: std({ color: 0x8b8e94, roughness: 0.42, metalness: 0.55 }),
    dark: std({ color: 0x2b2d32, roughness: 0.75, side: THREE.DoubleSide }), shell: std({ color: 0xe4e2db, roughness: 0.38, side: THREE.DoubleSide }),
  };
};
const BUILT = new Map(), once = (k, f) => { let g = BUILT.get(k); if (!g) BUILT.set(k, g = f()); return g; }; // lo modelado se hace una vez y se copia

/** Muñeca de cada pose, respecto del agarre (mano derecha; la izquierda es el espejo), y hacia dónde sale la palma */
const WRIST = [0.026, -0.03, 0.098], PALM = [0.12, 0.27, -0.955];
/**
 * Guante de una pieza, mano derecha. 'mando': puño alrededor de una barra vertical de 2 cm de radio que pasa por el origen; 'pinza': sostiene un canto
 * que llega desde −X, pulgar arriba y dedos abajo. Cada dedo es una cadena nudillo → falanges, fundida con la palma y la muñeca
 */
function hand(pose) {
  return once(`mano:${pose}`, () => {
    const fist = pose !== 'pinza', point = pose === 'dedo', P = [], W = WRIST, R = 0.0345, ring = (a, y, r = R) => [Math.sin(a) * r, y, Math.cos(a) * r], put = (...a) => P.push(limb(...a));
    const size = [[0.95, 0.0128], [1.06, 0.0132], [1, 0.0127], [0.82, 0.0115]];
    size.forEach(([len, r], i) => { // índice a meñique
      const y = 0.0255 - i * 0.0232, base = fist ? ring(1.62 + i * 0.05, y, 0.0405) : [0.03 - Math.abs(i - 1) * 0.003, -0.021 - (i > 2 ? 0.003 : 0), -0.03 + i * 0.0235], J = [base];
      if (point && !i) { let z = base[2]; for (const l of [0.046, 0.028, 0.02]) { z -= l * len; J.push([base[0] - 0.0022 * J.length, y + 0.0015 * J.length, z]); } } else if (fist) { let a = 1.62 + i * 0.05; for (const l of [0.046, 0.028, 0.02]) { a += 2 * Math.asin(l * len / 2 / R); J.push(ring(a, y - 0.0015 * J.length)); } } else { let x = base[0], h = base[1], t = 0.1; for (const l of [0.046, 0.028, 0.021]) { x -= Math.cos(t) * l * len; h += Math.sin(t) * l * len * 0.4; J.push([x, h, base[2] - 0.004 * J.length]); t += 0.28; } }
      const back = fist ? [W[0] + 0.012, W[1] + 0.022 - i * 0.0135, W[2] - 0.022] : [W[0] - 0.004, W[1] + 0.006, W[2] - 0.026 - 0.004 * (3 - i)];
      put(back, base, 0.0175, r + 0.0042, { k: 0.02, c: 1 }); // metacarpo
      put(J[0], J[1], r + 0.0022, r + 0.0008, { k: 0.007, c: 2, folds: [[0.86, 0.2, 0.0009, 7]] }); put(J[1], J[2], r + 0.0008, r, { k: 0.005, c: 2, folds: [[0.1, 0.3, 0.0008, 5]] }); put(J[2], J[3], r, r - 0.0012, { k: 0.004, c: 3 });
      P.push(blob(J[0].map((v, a) => v + (fist ? [0.0055, 0, -0.003][a] : [0.004, -0.006, 0][a])), [r + 0.003, r + 0.002, r + 0.003], { k: 0.008, c: 4 })); // nudillo reforzado
    });
    const T = fist ? [[0.004, -0.004, 0.066], [-0.02, 0.03, 0.043], [-0.0345, 0.047, 0.006], [-0.029, 0.0515, -0.0225]] : [[0.036, 0.008, 0.044], [0.014, 0.024, 0.018], [-0.018, 0.0235, -0.006], [-0.043, 0.0205, -0.02]];
    put(T[0], T[1], 0.021, 0.0165, { k: 0.02, c: 1 }); put(T[1], T[2], 0.0158, 0.0142, { k: 0.007, c: 2, folds: [[0.12, 0.25, 0.0009, 5]] }); put(T[2], T[3], 0.0142, 0.0125, { k: 0.005, c: 3 }); // pulgar: base carnosa y dos falanges
    if (fist) { P.push(blob([0.036, -0.012, 0.042], [0.016, 0.044, 0.044], { k: 0.022, c: 1 })); P.push(blob([0.012, -0.042, 0.062], [0.02, 0.02, 0.032], { k: 0.02, c: 1 })); } else P.push(blob([0.04, -0.012, 0.03], [0.03, 0.017, 0.042], { k: 0.022, c: 1 }));
    put(W, [W[0] + 0.004, W[1] + 0.012, W[2] - 0.03], 0.0335, 0.03, { k: 0.024, c: 1 });
    const C = [CLOTH, CLOTH, RUBBER, RUBBER, KNUCKLE];
    return sculpt(P, fist ? [-0.066, -0.095, point ? -0.118 : -0.066, 0.086, 0.085, 0.145] : [-0.12, -0.09, -0.08, 0.1, 0.06, 0.145], 0.0026, (x, y, z, n, p) => {
      if (p.c === 1) { const grip = fist ? Math.max(0.047 - Math.hypot(x, z), 0.004 - x - Math.max(0, z - 0.06) * 0.5) : Math.min(0.03 - x, y + 0.004 + x * 0.35, 0.062 - z), line = fist ? Math.abs(z - 0.07 - y * 0.12) : Math.abs(z - 0.074); return grip > -0.002 ? [PAD, RUBBER, (grip + 0.002) / 0.003] : [SEAM, PAD, (line - 0.001) / 0.002]; }
      return C[p.c];
    });
  });
}

const TIP = [0.034, 0.03, -0.1025], _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Quaternion(); // punta del índice en la mano 'dedo'
const LONG = 46, ROUND = 20, STUB = 0.034; // anillos a lo largo, lados, y cuánto entra la manga en el guante
/**
 * Brazo de una sola pieza del hombro a la palma: una malla que se dobla en codo y muñeca, con sus pliegues, el aro metálico y el arranque del guante.
 * Como la última parte vive adentro de la mano, entre las dos no puede quedar un hueco. bare: solo antebrazo, para las manos a pie
 */
class Sleeve {
  constructor(A, B, bare = false) {
    this.A = A; this.B = B; this.bare = bare; const L = A + B + STUB, n = LONG * (ROUND + 1), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [], C = new THREE.Color(); this.ring = []; this.edge = 0.052;
    const W = A + B, marks = [W - 0.1, W - 0.098, W - 0.074, W - 0.072, W - 0.033, W - 0.0325, W - 0.008, W - 0.0075, A * 0.44, A * 0.45, A * 0.57, A * 0.58], ts = [...Array.from({ length: LONG - marks.length }, (_, i) => i / (LONG - marks.length - 1) * L), ...marks].sort((a, b) => a - b); // los bordes de color caen justo en un anillo
    const wave = (a, b) => Math.sin(a * 2 + b * 31) * 0.5 + Math.sin(a * 3 - b * 47 + 1.7) * 0.5;
    ts.forEach((t, i) => {
      const up = t < A, w = t - W; let r = up ? 0.081 - 0.013 * t / A : 0.068 - 0.022 * Math.min(1, (t - A) / (B - 0.05)), c = CLOTH, f = 1;
      r += 0.004 * Math.sin(Math.PI * Math.min(1, t / A)); if (t > A * 0.445 && t < A * 0.575) { c = BAND; r += 0.0022; f = 0.3; } if (w > -0.099 && w < -0.073) { c = BAND; r += 0.002; f = 0.2; }
      if (w > -0.0326 && w < -0.0076) { c = RING; r = 0.0485; f = 0; } if (w >= -0.0076) { c = PAD; r = 0.0365 + 0.006 * Math.exp(-(((w + 0.004) / 0.008) ** 2)); f = 0.4; } if (w > 0.012) r = 0.031;
      const rr = Float32Array.from({ length: ROUND }, (_, j) => r + f * 0.0016 * wave(j / ROUND * 6.2832, t)); this.ring.push({ t, r: rr, f }); C.set(c);
      for (let j = 0; j <= ROUND; j++) { const o = i * (ROUND + 1) + j; col.set([C.r, C.g, C.b], o * 3); uv[o * 2] = j / ROUND; uv[o * 2 + 1] = t * 2.4 + 1; if (i && j < ROUND) { const a = o - ROUND - 1; idx.push(a, a + 1, o, a + 1, o + 1, o); } }
    });
    const g = this.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  }
  /** Dobla la malla: hombro S, codo E, muñeca W y rumbo de la palma H (unitario). Escribe en la geometría g */
  bend(S, E, W, H, g = this.geometry) {
    const { A, B, ring, edge } = this, P = g.attributes.position.array, N = g.attributes.normal.array, unit = N instanceof Int8Array ? 127 : 1, V = ROUND + 1; _u.copy(E).sub(S).normalize(); _f.copy(W).sub(E).normalize();
    const crook = Math.acos(Math.max(-1, Math.min(1, _u.dot(_f)))), twist = Math.acos(Math.max(-1, Math.min(1, _f.dot(H)))), inA = _i.copy(_f).sub(_u), inW = _j.copy(H).sub(_f); if (inA.lengthSq() > 1e-9) inA.normalize(); if (inW.lengthSq() > 1e-9) inW.normalize(); _x.set(0, 1, 0).addScaledVector(_u, -_u.y); if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0); _x.normalize();
    for (let i = 0; i < LONG; i++) {
      const { t, r, f } = ring[i], a = t - A, w = t - A - B, e2 = 0.02; // eje: recta, codo redondeado, recta, muñeca redondeada, palma
      if (a < -edge) { _o.copy(S).addScaledVector(_u, t); _t.copy(_u); } else if (a < edge) { const k = (a + edge) / (2 * edge); _o.copy(E).addScaledVector(_u, -edge * (1 - k) ** 2).addScaledVector(_f, edge * k * k); _t.copy(_u).multiplyScalar(1 - k).addScaledVector(_f, k).normalize(); } else if (w < -e2) { _o.copy(E).addScaledVector(_f, a); _t.copy(_f); } else { const k = Math.min(1, (w + e2) / (2 * e2)); _o.copy(W).addScaledVector(_f, -e2 * (1 - k) ** 2).addScaledVector(H, e2 * k * k + Math.max(0, w - e2)); _t.copy(_f).multiplyScalar(1 - k).addScaledVector(H, k).normalize(); }
      _x.addScaledVector(_t, -_x.dot(_t)).normalize(); _y.crossVectors(_t, _x); const nearA = Math.exp(-((a / 0.075) ** 2)), nearW = Math.exp(-(((w + 0.055) / 0.03) ** 2)), foldA = (0.0022 + 0.0052 * crook) * nearA * Math.sin(a * 190), foldW = (0.0016 + 0.004 * twist) * nearW * Math.sin(w * 300), top = 0.0025 * Math.exp(-((t / 0.05) ** 2)) * Math.sin(t * 210);
      const xa = _x.dot(inA), ya = _y.dot(inA), xw = _x.dot(inW), yw = _y.dot(inW);
      for (let j = 0; j <= ROUND; j++) {
        const q = j % ROUND, c = COS[q], s = SIN[q], ia = c * xa + s * ya, iw = c * xw + s * yw, R = r[q] + f * (foldA * (0.55 + 0.75 * Math.max(0, ia)) + foldW * (0.6 + 0.6 * Math.max(0, iw)) + top - 0.012 * crook * nearA * Math.max(0, ia) + 0.005 * crook * nearA * Math.max(0, -ia)), o = (i * V + j) * 3; // se aplasta por dentro del codo y estira por fuera
        P[o] = _o.x + (_x.x * c + _y.x * s) * R; P[o + 1] = _o.y + (_x.y * c + _y.y * s) * R; P[o + 2] = _o.z + (_x.z * c + _y.z * s) * R;
      }
    }
    for (let i = 0; i < LONG; i++) for (let j = 0; j <= ROUND; j++) { // normales por diferencia entre vecinos
      const a = (Math.min(LONG - 1, i + 1) * V + j) * 3, b = (Math.max(0, i - 1) * V + j) * 3, c = (i * V + (j + 1) % ROUND) * 3, d = (i * V + (j + ROUND - 1) % ROUND) * 3, lx = P[a] - P[b], ly = P[a + 1] - P[b + 1], lz = P[a + 2] - P[b + 2], rx = P[c] - P[d], ry = P[c + 1] - P[d + 1], rz = P[c + 2] - P[d + 2];
      const nx = ry * lz - rz * ly, ny = rz * lx - rx * lz, nz = rx * ly - ry * lx, l = unit / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), o = (i * V + j) * 3; N[o] = nx * l; N[o + 1] = ny * l; N[o + 2] = nz * l;
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; return g;
  }
}
const _u = new THREE.Vector3(), _f = new THREE.Vector3(), _i = new THREE.Vector3(), _j = new THREE.Vector3(), _o = new THREE.Vector3(), _t = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), COS = Float32Array.from({ length: ROUND }, (_, j) => Math.cos(j / ROUND * 2 * Math.PI)), SIN = Float32Array.from({ length: ROUND }, (_, j) => Math.sin(j / ROUND * 2 * Math.PI));
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _W = new THREE.Vector3(), _H = new THREE.Vector3(), _P = new THREE.Vector3(), _D = new THREE.Vector3(), _k = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
const UPPER = 0.31, FORE = 0.315; // largo del brazo y del antebrazo
/** Resuelve hombro → codo → muñeca. Si no llega, adelanta el hombro en vez de estirar el brazo */
function reach(a, W, H) {
  const top = (a.A + a.B) * 0.985; _S.copy(a.sh); let d = _D.copy(W).sub(_S).length(); if (d > top) { _S.addScaledVector(_D, (d - top) / d); d = _D.copy(W).sub(_S).length(); } _D.divideScalar(d);
  const c = (a.A * a.A + d * d - a.B * a.B) / (2 * d); _P.copy(a.pole).addScaledVector(_D, -a.pole.dot(_D)).normalize(); _E.copy(_S).addScaledVector(_D, c).addScaledVector(_P, Math.sqrt(Math.max(0, a.A * a.A - c * c))); a.sleeve.bend(_S, _E, W, H, a.skin.geometry);
}

/** Cuerpo sentado: torso, cadera, piernas y botas fundidos en una sola tela */
const torso = () => once('cuerpo', () => {
  const P = [limb([0, -0.25, 0.09], [0, -0.44, 0.075], 0.145, 0.142, { k: 0.07, c: CLOTH }), blob([0, -0.33, 0.08], [0.205, 0.17, 0.148], { k: 0.06, c: CLOTH }), blob([0, -0.545, 0.085], [0.178, 0.11, 0.14], { k: 0.06, c: CLOTH }), blob([0, -0.7, 0.095], [0.205, 0.13, 0.165], { k: 0.06, c: CLOTH }), limb([0, -0.14, 0.08], [0, -0.2, 0.08], 0.118, 0.15, { k: 0.06, c: CLOTH })];
  for (const s of [-1, 1]) {
    const hip = [s * 0.105, -0.735, 0.04], kn = [s * 0.17, -0.665, -0.43], an = [s * 0.17, -1.05, -0.5];
    P.push(blob([s * 0.222, -0.265, 0.085], [0.088, 0.092, 0.09], { k: 0.055, c: CLOTH }), limb(hip, kn, 0.113, 0.083, { k: 0.05, c: CLOTH, folds: [[0.1, 0.35, 0.006, 8], [0.95, 0.28, 0.006, 9]] }), limb(kn, an, 0.084, 0.066, { k: 0.035, c: CLOTH, folds: [[0.02, 0.24, 0.006, 8], [0.95, 0.22, 0.006, 8]] }), blob([s * 0.17, -0.71, -0.4], [0.075, 0.06, 0.07], { k: 0.04, c: CLOTH }));
    P.push(limb([s * 0.17, -1.03, -0.5], [s * 0.17, -1.12, -0.505], 0.074, 0.07, { k: 0.02, c: 0xc9c5ba }), blob([s * 0.172, -1.15, -0.5], [0.058, 0.055, 0.075], { k: 0.03, c: 0xc9c5ba }), blob([s * 0.174, -1.162, -0.615], [0.06, 0.047, 0.085], { k: 0.04, c: 0xc9c5ba }));
  }
  return sculpt(P, [-0.33, -1.225, -0.72, 0.33, -0.13, 0.28], 0.0125, (x, y, z, n, p) => { // costuras y franjas
    if (y > -0.99 && z < -0.3) { const t = (y + 0.665) / -0.385; if (t > 0.4 && t < 0.47) return BAND; if (Math.abs(Math.abs(x) - 0.17) < 0.008 && n.z > -0.2) return SEAM; } else if (z < -0.02 && y < -0.5 && y > -0.95) { const t = (z - 0.04) / -0.47; if (t > 0.55 && t < 0.625) return BAND; if (Math.abs(y + 0.735 - 0.07 * t) < 0.008) return SEAM; }
    if (Math.abs(y + 0.575) < 0.01 && z < 0.24) return SEAM; return p.c;
  });
});

/**
 * head = false deja afuera casco y cabeza, para la vista en primera persona.
 * live = true separa los brazos y la butaca: g.pose({x, y, roll, power}) lleva las manos con las palancas; g.chair es la butaca; g.body, lo demás
 */
export function buildPilot({ head = true, live = false } = {}) {
  let k = new Kit(); const main = k, arms = [], std = (p) => new THREE.MeshStandardMaterial(p), box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.25 && r > 0.03 ? 4 : 2, Math.min(r, w * 0.49, h * 0.49, d * 0.49)), p, rot), mats = MATS(), full = (g) => g.toNonIndexed();
  // Mochila de soporte vital: carcasa, tapas, válvulas y mangueras
  box('shell', 0.4, 0.56, 0.17, 0.07, [0, -0.36, 0.33]); box('shell', 0.44, 0.34, 0.12, 0.055, [0, -0.42, 0.315]); box('orange', 0.405, 0.03, 0.176, 0.012, [0, -0.17, 0.331]); box('grey', 0.26, 0.1, 0.13, 0.045, [0, -0.06, 0.33]); box('dark', 0.24, 0.2, 0.02, 0.009, [0, -0.38, 0.415]); for (let i = 0; i < 5; i++) box('grey', 0.19, 0.012, 0.012, 0.004, [0, -0.31 - i * 0.035, 0.427]); for (const s of [-1, 1]) k.add('grey', new THREE.CylinderGeometry(0.02, 0.024, 0.04, 16), [s * 0.12, -0.065, 0.33]).add('orange', new THREE.CylinderGeometry(0.014, 0.014, 0.03, 12), [s * 0.12, -0.035, 0.33]);
  k.add('grey', new THREE.TorusGeometry(0.17, 0.011, 8, 44), [0, -0.565, 0.085], [Math.PI / 2, 0, 0], [1.075, 0.86, 1]);
  // Módulo de control del pecho, mangueras y arneses
  box('grey', 0.19, 0.125, 0.06, 0.02, [0, -0.41, -0.082], [-0.12, 0, 0]); box('dark', 0.12, 0.042, 0.016, 0.006, [-0.02, -0.385, -0.113], [-0.12, 0, 0]);
  for (let i = 0; i < 3; i++) k.add(i === 1 ? 'orange' : 'dark', new THREE.CylinderGeometry(0.012, 0.014, 0.022, 16), [-0.055 + i * 0.05, -0.445, -0.113], [Math.PI / 2 - 0.12, 0, 0]);
  hose(k, 'dark', [[-0.085, -0.43, -0.09], [-0.17, -0.47, -0.125], [-0.245, -0.36, -0.03], [-0.25, -0.25, 0.16], [-0.17, -0.2, 0.28]], 0.016); hose(k, 'orange', [[0.085, -0.43, -0.09], [0.17, -0.49, -0.115], [0.245, -0.42, -0.01], [0.25, -0.34, 0.16], [0.19, -0.3, 0.28]], 0.012);
  for (const s of [-1, 1]) {
    strap(k, 'dark', [[s * 0.125, -0.13, 0.26], [s * 0.128, -0.125, 0.12], [s * 0.126, -0.185, -0.045], [s * 0.115, -0.31, -0.088], [s * 0.1, -0.45, -0.086], [s * 0.05, -0.6, -0.08]], 0.042);
    box('grey', 0.052, 0.034, 0.014, 0.005, [s * 0.119, -0.262, -0.085], [-0.2, 0, 0]);
    strap(k, 'dark', [[s * 0.02, -0.62, -0.074], [s * 0.1, -0.632, -0.066], [s * 0.18, -0.655, 0.01], [s * 0.215, -0.7, 0.13]], 0.03);
    const H = HANDS[s < 0 ? 0 : 1], P = PIVOTS[s < 0 ? 0 : 1], palm = (s > 0 ? hand('mando') : once('mano:izq', () => mirror(hand('mando')))), grab = H.map((v, i) => v - P[i]);
    arms.push({ A: UPPER, B: FORE, sh: new THREE.Vector3(s * 0.225, -0.27, 0.085), wr: new THREE.Vector3(grab[0] + s * WRIST[0], grab[1] + WRIST[1], grab[2] + WRIST[2]), dir: new THREE.Vector3(s * PALM[0], PALM[1], PALM[2]).normalize(), pole: new THREE.Vector3(s * 0.62, -0.85, 0.3), sleeve: new Sleeve(UPPER, FORE), palm, grab });
    // Rodillera, aro de la bota y suela
    box('grey', 0.105, 0.115, 0.04, 0.019, [s * 0.17, -0.655, -0.512], [0.32, 0, 0]); box('dark', 0.075, 0.075, 0.022, 0.01, [s * 0.17, -0.652, -0.532], [0.32, 0, 0]);
    k.add('grey', new THREE.TorusGeometry(0.074, 0.009, 8, 28), [s * 0.17, -1.03, -0.5], [Math.PI / 2, 0, 0]); box('dark', 0.122, 0.036, 0.265, 0.017, [s * 0.173, -1.2, -0.56]); box('dark', 0.108, 0.03, 0.05, 0.012, [s * 0.174, -1.165, -0.685]); strap(k, 'orange', [[s * 0.17 - 0.062, -1.17, -0.56], [s * 0.17 - 0.045, -1.13, -0.563], [s * 0.17, -1.112, -0.566], [s * 0.17 + 0.045, -1.13, -0.563], [s * 0.17 + 0.062, -1.17, -0.56]], 0.022);
  }
  box('orange', 0.066, 0.05, 0.022, 0.01, [0, -0.61, -0.078]); // hebilla
  box('orange', 0.055, 0.032, 0.008, 0.0035, [0.125, -0.345, -0.092], [-0.12, 0, 0]);
  k.add('skin', full(torso()));
  if (live) k = new Kit(); const seat = k;
  // Butaca: respaldo acolchado con hueco para la mochila, apoyacabeza, asiento y pedestal
  for (const [y, h] of [[-0.68, 0.24], [-0.43, 0.24], [-0.18, 0.24]]) box('dark', 0.5, h, 0.075, 0.034, [0, y, 0.465]); box('dark', 0.36, 0.23, 0.085, 0.04, [0, 0.075, 0.455]); box('dark', 0.47, 0.1, 0.3, 0.048, [0, -0.872, -0.07], [0.09, 0, 0]); box('dark', 0.47, 0.1, 0.27, 0.048, [0, -0.888, 0.215], [0.03, 0, 0]);
  for (const s of [-1, 1]) { box('shell', 0.05, 0.74, 0.15, 0.024, [s * 0.285, -0.45, 0.425]); box('shell', 0.05, 0.12, 0.56, 0.024, [s * 0.265, -0.87, 0.08]); k.bar('grey', [s * 0.09, 0.0, 0.51], [s * 0.09, -0.5, 0.53], 0.014, 12).bar('grey', [s * 0.2, -0.93, 0.28], [s * 0.2, -1.2, 0.34], 0.02, 12).bar('grey', [s * 0.2, -0.93, -0.12], [s * 0.2, -1.2, -0.06], 0.02, 12); box('grey', 0.055, 0.025, 0.7, 0.01, [s * 0.2, -1.205, 0.12]); for (const y of [-0.7, -0.2]) k.add('grey', new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8), [s * 0.313, y, 0.425], [0, 0, Math.PI / 2]); }
  box('orange', 0.11, 0.026, 0.092, 0.01, [0, 0.16, 0.455]); box('grey', 0.5, 0.05, 0.5, 0.02, [0, -0.945, 0.08]);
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
  if (!live) for (const [i, a] of arms.entries()) { // quieto: los brazos ya doblados, en la misma malla
    grip({}, i, _k); _H.copy(a.dir).applyQuaternion(_k.quat); a.skin = a.sleeve; reach(a, _W.copy(a.wr).applyQuaternion(_k.quat).add(_k.pos), _H); k.add('skin', full(a.sleeve.geometry)); const m = full(a.palm).translate(...a.grab).applyQuaternion(_k.quat); k.add('skin', m, _k.pos.toArray());
  }
  let g = k.build(mats);
  if (live) {
    const body = g; g = new THREE.Group(); g.add(body, g.chair = seat.build(mats)); g.body = body;
    for (const a of arms) { a.skin = new THREE.Mesh(a.sleeve.geometry, mats.skin); a.skin.frustumCulled = false; a.hand = new THREE.Group(); a.hand.add(new THREE.Mesh(a.palm.clone().translate(...a.grab), mats.skin)); g.add(a.skin, a.hand); }
    const R = arms[1]; R.finger = new THREE.Group(); R.finger.add(new THREE.Mesh(full(hand('dedo')), mats.skin)); g.add(R.finger); R.point = false; // la derecha también sabe tocar pantallas
    g.arms = arms; g.last = [9, 9, 9, 9]; g.pose = (h) => { // la mano sigue a la palanca; codo, muñeca y pliegues se acomodan solos
      const { x = 0, y = 0, roll = 0, power = 0 } = h, l = g.last; g.h = h; if (Math.abs(x - l[0]) + Math.abs(y - l[1]) + Math.abs(roll - l[2]) + Math.abs(power - l[3]) < 4e-4) return; l[0] = x; l[1] = y; l[2] = roll; l[3] = power;
      for (let i = 0; i < 2; i++) { const a = arms[i]; grip(h, i, _k); a.hand.position.copy(_k.pos); a.hand.quaternion.copy(_k.quat); reach(a, _W.copy(a.wr).applyQuaternion(_k.quat).add(_k.pos), _H.copy(a.dir).applyQuaternion(_k.quat)); }
    };
    /** Lleva el índice derecho de la palanca al punto T (null: vuelve a la palanca). e: cuánto del camino, 0..1 */
    g.touch = (T, e) => {
      R.point = !!T && e > 0.1; if (!T) { l9(); return; } grip(g.h || {}, 1, _k); const p0 = _t0.set(...R.grab).applyQuaternion(_k.quat).add(_k.pos), q = _t2.setFromUnitVectors(BACK, _t1.copy(T).sub(R.sh).normalize()), p1 = _t1.set(...TIP).applyQuaternion(q).negate().add(T);
      p0.lerp(p1, e); p0.y += 0.05 * Math.sin(Math.PI * e); q.slerp(_k.quat, 1 - e); R.finger.position.copy(p0); R.finger.quaternion.copy(q); R.hand.quaternion.copy(q); R.hand.position.set(...R.grab).applyQuaternion(q).negate().add(p0); l9(); reach(R, _W.set(...WRIST).applyQuaternion(q).add(p0), _H.set(...PALM).normalize().applyQuaternion(q));
    }; const l9 = () => { g.last[0] = 9; };
    g.pose({});
  }
  g.name = 'piloto';
  g.dispose = () => { g.traverse((o) => o.geometry?.dispose()); for (const m of Object.values(mats)) m.dispose(); env?.dispose(); };
  return g;
}

/** Dónde va la pantalla viva del lector de mano: centro, inclinación, ancho y alto */
export const SCAN = { pos: [0.27, -0.25 + 0.137 + 0.017 * Math.cos(0.35) + 0.0202 * Math.sin(0.35), -0.594 - 0.017 * Math.sin(0.35) + 0.0202 * Math.cos(0.35)], tilt: -0.35, w: 0.056, h: 0.048 };
/** Materiales de las herramientas de mano, además de los del traje */
const TOOL_MATS = () => ({ ...MATS(), amber: new THREE.MeshStandardMaterial({ color: 0xe89a2c, roughness: 0.5 }), sky: new THREE.MeshStandardMaterial({ color: 0x5fb4dc, roughness: 0.45 }), red: new THREE.MeshStandardMaterial({ color: 0xc23a26, roughness: 0.5 }), steel: new THREE.MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.3, metalness: 0.8 }), light: new THREE.MeshBasicMaterial({ color: 0xffc479 }), cool: new THREE.MeshBasicMaterial({ color: 0x8fd3e8 }), hot: new THREE.MeshBasicMaterial({ color: 0xff5a30 }),
  body: new THREE.MeshStandardMaterial({ color: 0x4d5148, roughness: 0.62, metalness: 0.15 }), rubber: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 }), screen: new THREE.MeshStandardMaterial({ color: 0x07100f, roughness: 0.18, metalness: 0.1 }), ink: new THREE.MeshBasicMaterial({ color: 0x24423f }), trace: new THREE.MeshBasicMaterial({ color: 0x7fc4b4 }), warn: new THREE.MeshBasicMaterial({ color: 0xd98a3a }) });
/**
 * Guantes y antebrazos para caminar, con los ojos en el origen y mirando a −Z.
 * tool: null (lector de mano) | 'cable' | 'cano' | 'tubo' | 'quitar' | cualquier otra cosa: tableta para ubicar máquinas
 */
export function buildHands(tool = null) {
  const k = new Kit(), mats = TOOL_MATS(), R = [0.27, -0.25, -0.56], L = [-0.25, -0.265, -0.54], box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, 2, r), p, rot);
  const arm = (H, s, pose = 'mando', M = null) => { // M: giro propio de la mano; el antebrazo sale siempre de su muñeca
    const q = M || new THREE.Quaternion(), wr = new THREE.Vector3(s * WRIST[0], WRIST[1], WRIST[2]).applyQuaternion(q).add(_o.set(...H)), dir = new THREE.Vector3(s * PALM[0], PALM[1], PALM[2]).normalize().applyQuaternion(q), a = { A: UPPER, B: FORE, sh: new THREE.Vector3(s * 0.225, -0.3, 0.05), pole: new THREE.Vector3(s * 0.7, -0.8, 0.25), sleeve: new Sleeve(UPPER, FORE) }; a.skin = a.sleeve; reach(a, wr, dir);
    const g = (s > 0 ? hand(pose) : once(`izq:${pose}`, () => mirror(hand(pose)))).toNonIndexed().applyQuaternion(q); k.add('skin', a.sleeve.geometry.toNonIndexed()).add('skin', g, H); if (pose === 'mando') k.bar('dark', [H[0], H[1] - 0.075, H[2]], [H[0], H[1] + 0.055, H[2]], 0.02, 16);
  };
  const cyl = (m, r, h, p, rot, r2 = r) => k.add(m, new THREE.CylinderGeometry(r2, r, h, 20), p, rot), X = [0, 0, Math.PI / 2], Z = [Math.PI / 2, 0, 0], [x, y, z] = R, [u, v, w] = L;
  if (!tool || ['cable', 'cano', 'tubo', 'quitar'].includes(tool)) arm(R, 1);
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
    const T = [0, -0.185, -0.58], r = [-0.75, 0, 0], tilt = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.sin(0.75), Math.cos(0.75)), new THREE.Vector3(0, -Math.cos(0.75), Math.sin(0.75))));
    for (const s of [-1, 1]) arm([s * 0.18, T[1] - 0.03 * Math.cos(0.75), T[2] + 0.03 * Math.sin(0.75)], s, 'pinza', tilt); /* una mano en cada canto */ box('dark', 0.36, 0.225, 0.016, 0.007, T, r); box('orange', 0.365, 0.03, 0.02, 0.007, [0, T[1] - 0.075, T[2] + 0.07], r);
    let up = 0.0085; const put = (m, a, b, W, H) => { up += 0.0001; k.add(m, new THREE.PlaneGeometry(W, H), [a, T[1] + b * Math.cos(0.75) + up * Math.sin(0.75), T[2] - b * Math.sin(0.75) + up * Math.cos(0.75)], r); };
    put('dark', 0, 0.012, 0.32, 0.17); for (let i = 0; i <= 6; i++) put('cool', -0.09 + i * 0.03, 0.012, 0.0012, 0.15); for (let i = 0; i <= 5; i++) put('cool', 0, -0.063 + i * 0.03, 0.18, 0.0012); put('light', -0.03, 0.027, 0.058, 0.058); for (let i = 0; i < 4; i++) put(i ? 'cool' : 'light', 0.125, 0.07 - i * 0.034, 0.05, 0.02);
  } else { // lector de mano: empuñadura, cuello y cabeza son una sola carcasa
    const T = -0.35, ct = Math.cos(T), st = Math.sin(T), C = [0, 0.137, -0.034], at = (u, v, d) => [x + u, y + C[1] + v * ct - d * st, z + C[2] + v * st + d * ct], rot = [T, 0, 0], on = (m, w, h, u, v, d = 0.0192) => k.add(m, new THREE.PlaneGeometry(w, h), at(u, v, d), rot), slab = (hx, hy, hz, r, o) => ({ k: 0.02, c: 0, ...o, f(X, Y, Z) { Y -= C[1]; Z -= C[2]; const a = Math.abs(X) - hx + r, b = Math.abs(Y * ct + Z * st) - hy + r, c = Math.abs(Z * ct - Y * st) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; } });
    k.add('body', once('lector', () => sculpt([limb([0, -0.08, 0.002], [0, 0.05, -0.002], 0.0215, 0.0205), limb([0, 0.04, -0.002], [0, 0.1, -0.024], 0.021, 0.026, { k: 0.026 }), slab(0.0385, 0.057, 0.0175, 0.009, { k: 0.026 }), limb([0, 0.172, -0.066], [0, 0.18, -0.098], 0.0165, 0.0145, { k: 0.014 })], [-0.06, -0.115, -0.13, 0.06, 0.215, 0.04], 0.0026)).toNonIndexed(), R);
    for (const s of [-1, 1]) box('rubber', 0.006, 0.084, 0.024, 0.0028, at(s * 0.0385, 0.004, 0), rot); box('rubber', 0.066, 0.006, 0.026, 0.0028, at(0, 0.0565, 0), rot); // paragolpes de goma
    box('rubber', 0.064, 0.058, 0.004, 0.0018, at(0, 0.017, 0.0168), rot); on('screen', 0.056, 0.048, 0, 0.017); // pantalla hundida: la imagen la pone interior.js en SCAN
    for (let i = 0; i < 3; i++) box('rubber', 0.013, 0.0075, 0.005, 0.002, at((i - 1) * 0.0185, -0.026, 0.0175), rot); box('rubber', 0.03, 0.009, 0.004, 0.0018, at(0, -0.04, 0.0172), rot); on('warn', 0.0055, 0.0014, 0, -0.026, 0.0204);
    k.add('steel', new THREE.TorusGeometry(0.0128, 0.0022, 8, 28), [x, y + 0.1815, z - 0.1125], [0.24, 0, 0]).add('screen', new THREE.CircleGeometry(0.0118, 24), [x, y + 0.1815, z - 0.1135], [Math.PI + 0.24, 0, 0]); for (const u of [-1, 1]) for (const v of [-1, 1]) k.add('steel', new THREE.CylinderGeometry(0.0021, 0.0021, 0.0016, 8), at(u * 0.0325, v * 0.05, 0.0176), [T + Math.PI / 2, 0, 0]); // boca del sensor y tornillos
    box('rubber', 0.011, 0.026, 0.012, 0.004, [x, y + 0.062, z - 0.03], [0.25, 0, 0]); k.bar('steel', [x + 0.024, y + 0.182, z - 0.058], [x + 0.024, y + 0.206, z - 0.066], 0.0032, 10); // gatillo y antena
  }
  const g = k.build(mats); g.name = 'manos'; return g;
}
