// Modelado con volúmenes: formas suaves que se funden entre sí, pasadas a malla una sola vez. Para guantes, traje y todo lo que no es una caja.
import * as THREE from 'three';

/** Cápsula de a hasta b con un radio en cada punta. o: {k: cuánto se funde con lo demás, c: color, folds: [[t, ancho, alto, vueltas]…] pliegues a lo largo} */
export function limb(a, b, r0, r1 = r0, o = {}) {
  const [x0, y0, z0] = a, dx = b[0] - x0, dy = b[1] - y0, dz = b[2] - z0, L = dx * dx + dy * dy + dz * dz || 1e-9, F = o.folds;
  return { k: 0.02, c: 0, ...o, f(x, y, z) {
    const u = x - x0, v = y - y0, w = z - z0, q = (u * dx + v * dy + w * dz) / L, t = q < 0 ? 0 : q > 1 ? 1 : q, p = u - dx * t, m = v - dy * t, n = w - dz * t; let r = r0 + (r1 - r0) * t;
    if (F) for (const [c, wide, h, turns] of F) { const e = (q - c) / wide; if (e > -1 && e < 1) { const s = 1 - e * e; r += h * s * s * Math.sin(q * turns * 6.2832 + 1.4 * Math.sin((p + m * 1.3 + n * 0.7) / r0 * 1.7)); } }
    return Math.sqrt(p * p + m * m + n * n) - r;
  } };
}
/** Elipsoide de centro c y semiejes r; rot: giro sobre X */
export function blob(c, r, o = {}) {
  const s = Math.min(...r), co = Math.cos(o.rot || 0), si = Math.sin(o.rot || 0);
  return { k: 0.03, c: 0, ...o, f(x, y, z) { x -= c[0]; y -= c[1]; z -= c[2]; const v = y * co + z * si, w = z * co - y * si, a = x / r[0], b = v / r[1], d = w / r[2], l = Math.sqrt(a * a + b * b + d * d), g = Math.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2); return g > 1e-9 ? l * (l - 1) / g : -s; } };
}
/** Funde las piezas y arma la malla. box: [x0, y0, z0, x1, y1, z1] · cell: tamaño de la celda · tint(x, y, z, n, pieza): color, o [color, color, parte] para un borde parejo */
export function sculpt(parts, box, cell, tint = null) {
  const B = 6, n = [0, 1, 2].map((i) => Math.ceil((box[i + 3] - box[i]) / cell / B) * B + 1), [X, Y, Z] = n, at = (i, j, k) => i + X * (j + Y * k), D = new Float32Array(X * Y * Z).fill(1), busy = [], R = cell * B * 0.87;
  const mix = (list, x, y, z) => { let d = 1e3; for (const p of list) { const e = p.f(x, y, z), k = p.k, h = k - Math.abs(d - e); d = Math.min(d, e); if (h > 0) d -= h * h / (4 * k); } return d; };
  for (let K = 0; K < Z; K += B) for (let J = 0; J < Y; J += B) for (let I = 0; I < X; I += B) { // por bloques: solo se calcula cerca de la superficie, y con las piezas que tocan
    const cx = box[0] + (I + B / 2 - 0.5) * cell, cy = box[1] + (J + B / 2 - 0.5) * cell, cz = box[2] + (K + B / 2 - 0.5) * cell, e = parts.map((p) => p.f(cx, cy, cz)), low = Math.min(...e), near = parts.filter((p, i) => e[i] < low + R * 2.2 + p.k), c = mix(near, cx, cy, cz), far = Math.abs(c) > R * 1.5 + cell;
    for (let k = K; k < Math.min(K + B, Z); k++) for (let j = J; j < Math.min(J + B, Y); j++) for (let i = I; i < Math.min(I + B, X); i++) D[at(i, j, k)] = far ? c : mix(near, box[0] + i * cell, box[1] + j * cell, box[2] + k * cell);
    if (!far) busy.push([I, J, K, near]);
  }
  const id = new Int32Array(D.length).fill(-1), pos = [], nor = [], col = [], idx = [], step = [1, X, X * Y], C = new THREE.Color(), v = new THREE.Vector3(), N = new THREE.Vector3(), hue = new Map();
  for (const [I, J, K, near] of busy) for (let k = K; k < Math.min(K + B, Z - 1); k++) for (let j = J; j < Math.min(J + B, Y - 1); j++) for (let i = I; i < Math.min(I + B, X - 1); i++) {
    const o = at(i, j, k); let m = 0; const q = _q; for (let c = 0; c < 8; c++) { q[c] = D[o + (c & 1) + (c >> 1 & 1) * X + (c >> 2) * X * Y]; if (q[c] < 0) m++; } if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, w = 0; for (const [a, b, ax] of EDGE) if (q[a] < 0 !== q[b] < 0) { const t = q[a] / (q[a] - q[b]); x += (a & 1) + (ax === 0 ? t : 0); y += (a >> 1 & 1) + (ax === 1 ? t : 0); z += (a >> 2) + (ax === 2 ? t : 0); w++; }
    v.set(box[0] + (i + x / w) * cell, box[1] + (j + y / w) * cell, box[2] + (k + z / w) * cell); N.set(q[1] + q[3] + q[5] + q[7] - q[0] - q[2] - q[4] - q[6], q[2] + q[3] + q[6] + q[7] - q[0] - q[1] - q[4] - q[5], q[4] + q[5] + q[6] + q[7] - q[0] - q[1] - q[2] - q[3]).normalize();
    let p = near[0], low = 1e3; for (const e of near) { const d = e.f(v.x, v.y, v.z); if (d < low) { low = d; p = e; } } const h = tint ? tint(v.x, v.y, v.z, N, p) : p.c, tone = (h) => { if (!hue.has(h)) hue.set(h, C.set(h).toArray()); return hue.get(h); };
    id[o] = pos.length / 3; pos.push(v.x, v.y, v.z); nor.push(N.x, N.y, N.z); if (Array.isArray(h)) { const A = tone(h[0]), b = tone(h[1]), t = Math.min(1, Math.max(0, h[2])); for (let a = 0; a < 3; a++) col.push(A[a] + (b[a] - A[a]) * t); } else col.push(...tone(h));
    for (let a = 0; a < 3; a++) { const s = step[(a + 1) % 3], t = step[(a + 2) % 3], in0 = q[0] < 0; if (in0 === q[1 << a] < 0) continue; const A = id[o], b = id[o - s], c = id[o - s - t], d = id[o - t]; if (Math.min(A, b, c, d) >= 0) in0 ? idx.push(A, b, c, A, c, d) : idx.push(A, c, b, A, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
const _q = new Float32Array(8), EDGE = [[0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0], [0, 2, 1], [1, 3, 1], [4, 6, 1], [5, 7, 1], [0, 4, 2], [1, 5, 2], [2, 6, 2], [3, 7, 2]];
/** Copia espejada en X, con las caras bien orientadas */
export function mirror(g) {
  const m = g.clone(), p = m.attributes.position.array, n = m.attributes.normal.array, i = m.index.array; for (let k = 0; k < p.length; k += 3) { p[k] *= -1; n[k] *= -1; } for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } return m;
}
