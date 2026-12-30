// Geografía de los mundos sin mapas: placas, continentes, cordilleras, ríos, cráteres y clima.
// Se calcula una sola vez por mundo, en un worker, y siempre da lo mismo para la misma semilla. De acá salen
// tanto el relieve que se pisa como los mapas que pintan la esfera lejana y el terreno cercano.
import { FACES, hash } from './relief.js';

export const KINDS = { roca: 0, vivo: 1, desierto: 2, hielo: 3, lava: 4 };
export const PREVIEW = 128, FULL = 512, START = 64; // celdas por lado de cada cara del cubo

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const bell = (x) => Math.exp(-x * x);

// Ruido de gradiente, −1..1
function grad(i, j, k, s, x, y, z) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + s) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = (h ^ (h >>> 16)) & 15;
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}
export function noise(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
  const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
  const p = grad(i, j, k, s, a, b, c), q = grad(i, j + 1, k, s, a, b - 1, c), r = grad(i, j, k + 1, s, a, b, c - 1), t = grad(i, j + 1, k + 1, s, a, b - 1, c - 1);
  const l = p + u * (grad(i + 1, j, k, s, a - 1, b, c) - p), m = q + u * (grad(i + 1, j + 1, k, s, a - 1, b - 1, c) - q);
  const n = r + u * (grad(i + 1, j, k + 1, s, a - 1, b, c - 1) - r), o = t + u * (grad(i + 1, j + 1, k + 1, s, a - 1, b - 1, c - 1) - t);
  const d = l + v * (m - l), e = n + v * (o - n);
  return d + w * (e - d);
}
function fbm(x, y, z, s, oct, gain = 0.5) {
  let sum = 0, a = 1, t = 0;
  for (let i = 0; i < oct; i++) { sum += a * noise(x, y, z, s + i * 101); t += a; a *= gain; x = x * 2.03 + 5.2; y = y * 2.03 - 1.7; z = z * 2.03 + 3.1; }
  return sum / t * 1.6;
}

// ------------------------------------------------------------- grilla
// Nodos repartidos en las seis caras de un cubo. Los de las aristas son únicos, así el agua cruza de una cara
// a otra y el relieve no tiene costuras. `idx` lleva cada casilla (con un borde de una celda) a su nodo.
const grids = new Map();
export function grid(n) {
  if (grids.has(n)) return grids.get(n);
  const w = n + 3, idx = new Int32Array(6 * w * w), count = 6 * n * n + 2, X = new Float64Array(count), Y = new Float64Array(count), Z = new Float64Array(count), home = new Int32Array(count);
  const tan = Float64Array.from({ length: n + 1 }, (_, i) => (i * 2 === n ? 0 : i ? i === n ? 1 : Math.tan((i / n * 2 - 1) * Math.PI / 4) : -1)), edge = new Map(), c = [0, 0, 0];
  let next = 0;
  const at = (f, i, j) => (f * w + j + 1) * w + i + 1;
  const key = (f, i, j) => { const [N, U, V] = FACES[f]; for (let d = 0; d < 3; d++) c[d] = N[d] * n + U[d] * (2 * i - n) + V[d] * (2 * j - n); return ((c[0] + n) * 4096 + c[1] + n) * 4096 + c[2] + n; };
  for (let f = 0; f < 6; f++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const border = !i || !j || i === n || j === n, k = border ? key(f, i, j) : 0;
    let id = border ? edge.get(k) : undefined;
    if (id === undefined) {
      id = next++; if (border) edge.set(k, id);
      const [N, U, V] = FACES[f], s = tan[i], t = tan[j], l = 1 / Math.sqrt(1 + s * s + t * t);
      X[id] = (N[0] + U[0] * s + V[0] * t) * l; Y[id] = (N[1] + U[1] * s + V[1] * t) * l; Z[id] = (N[2] + U[2] * s + V[2] * t) * l; home[id] = at(f, i, j);
    }
    idx[at(f, i, j)] = id;
  }
  // Borde: la primera fila de la cara vecina (en las esquinas del cubo, la esquina misma)
  const over = (f, i, j) => {
    const [N, U, V] = FACES[f], a = clamp(i, 0, n), b = clamp(j, 0, n);
    if (a !== i && b !== j) return idx[at(f, a, b)];
    for (let d = 0; d < 3; d++) c[d] = N[d] * (n - 2) + U[d] * (2 * a - n) + V[d] * (2 * b - n);
    for (let g = 0; g < 6; g++) { if (g === f) continue; const [M, P, Q] = FACES[g], dot = (A) => A[0] * c[0] + A[1] * c[1] + A[2] * c[2]; if (dot(M) === n && (a !== i ? dot(M) && (M[0] * U[0] + M[1] * U[1] + M[2] * U[2]) : M[0] * V[0] + M[1] * V[1] + M[2] * V[2])) return idx[at(g, (dot(P) + n) / 2, (dot(Q) + n) / 2)]; }
    return idx[at(f, a, b)];
  };
  for (let f = 0; f < 6; f++) for (let k = -1; k <= n + 1; k++) for (const [i, j] of [[-1, k], [n + 1, k], [k, -1], [k, n + 1]]) idx[at(f, i, j)] = over(f, i, j);
  const g = { n, w, idx, count, X, Y, Z, home, off: [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1] };
  if (n <= PREVIEW) grids.set(n, g); // las grandes ocupan mucho: se rehacen
  return g;
}
/** Pasa un campo a la grilla del doble de resolución */
function finer(g, G, src) {
  const out = new Float32Array(G.count), { w, idx } = g, W = G.w;
  for (let f = 0; f < 6; f++) for (let j = 0; j <= G.n; j++) for (let i = 0, o = (f * W + j + 1) * W + 1; i <= G.n; i++, o++) {
    const p = (f * w + (j >> 1) + 1) * w + (i >> 1) + 1, a = src[idx[p]];
    out[G.idx[o]] = i & 1 ? j & 1 ? (a + src[idx[p + 1]] + src[idx[p + w]] + src[idx[p + w + 1]]) / 4 : (a + src[idx[p + 1]]) / 2 : j & 1 ? (a + src[idx[p + w]]) / 2 : a;
  }
  return out;
}
/** Suaviza: cada nodo se acerca una fracción k al promedio de sus cuatro vecinos. where: solo donde da verdadero */
function relax(g, h, k, times = 1, where) {
  const { idx, home, w, count } = g;
  for (let t = 0, src = h; t < times; t++) {
    const old = src.slice();
    for (let i = 0; i < count; i++) { if (where && !where(i)) continue; const p = home[i]; h[i] = old[i] + k * ((old[idx[p + 1]] + old[idx[p - 1]] + old[idx[p + w]] + old[idx[p - w]]) / 4 - old[i]); }
  }
  return h;
}
const quantile = (a, q) => { const step = Math.max(1, Math.floor(a.length / 20000)), s = []; for (let i = 0; i < a.length; i += step) s.push(a[i]); s.sort((x, y) => x - y); return s[clamp(Math.floor(q * s.length), 0, s.length - 1)]; };

// ------------------------------------------------------------- agua
/** Hacia dónde escurre cada nodo: se inunda el mundo desde las zonas bajas (h ≤ 0) hacia arriba, sin dejar pozos. */
function drainage(g, h) {
  const { idx, home, off, count } = g, rec = new Int32Array(count).fill(-1), order = new Int32Array(count), level = new Float32Array(count), heap = new Int32Array(count + 1), pit = new Int32Array(count);
  let size = 0, n = 0, ph = 0, pt = 0;
  const push = (i) => { let c = ++size; const v = level[i]; while (c > 1) { const p = c >> 1; if (level[heap[p]] <= v) break; heap[c] = heap[p]; c = p; } heap[c] = i; };
  const pop = () => {
    const top = heap[1], last = heap[size--], v = level[last]; let c = 1;
    for (;;) { let k = c * 2; if (k > size) break; if (k < size && level[heap[k + 1]] < level[heap[k]]) k++; if (level[heap[k]] >= v) break; heap[c] = heap[k]; c = k; }
    heap[c] = last; return top;
  };
  for (let i = 0; i < count; i++) if (h[i] <= 0) {
    rec[i] = i; const p = home[i];
    for (let k = 0; k < 8; k++) if (h[idx[p + off[k]]] > 0) { push(i); break; }
  }
  while (size || ph < pt) {
    const c = ph < pt ? pit[ph++] : pop(), p = home[c], lc = level[c];
    if (rec[c] !== c) order[n++] = c;
    for (let k = 0; k < 8; k++) {
      const b = idx[p + off[k]]; if (rec[b] >= 0) continue;
      rec[b] = c;
      if (h[b] <= lc) { level[b] = lc; pit[pt++] = b; } else { level[b] = h[b]; push(b); }
    }
  }
  const area = new Float32Array(count).fill(1);
  for (let i = n - 1; i >= 0; i--) { const c = order[i]; area[rec[c]] += area[c]; }
  return { rec, order: order.subarray(0, n), area };
}
/** Levanta el terreno y lo talla según el caudal: cuanta más agua junta un cauce, más hondo y tendido queda. */
function carve(g, h, lift, rate, times, soft) {
  const { rec, order, area } = drainage(g, h);
  for (let t = 0; t < times; t++) {
    for (let i = 0; i < order.length; i++) { const c = order[i], F = rate * Math.sqrt(area[c]); h[c] = (h[c] + lift[c] + F * h[rec[c]]) / (1 + F); }
    if (soft) relax(g, h, soft, 1, (i) => h[i] > 0);
  }
  return area;
}

// ----------------------------------------------------------- cráteres
/** Reparte cráteres por tamaño (muchos chicos, pocos grandes), del más viejo al más nuevo: cada uno tapa lo anterior. */
function craterList(rand, { most, least, cover, young = 0.1 }) {
  const list = [];
  for (let a = most; a > least; a /= 1.35) {
    const k = cover * 4 / (a * a) * 0.11, count = Math.min(60000, Math.floor(k + rand()));
    for (let i = 0; i < count; i++) {
      const z = rand() * 2 - 1, o = rand() * 2 * Math.PI, s = Math.sqrt(1 - z * z), age = rand();
      list.push({ x: s * Math.cos(o), y: z, z: s * Math.sin(o), a: a * (0.87 + 0.26 * rand()), age, fresh: age < young && a < 0.09 ? 1 - age / young : 0, order: age + Math.min(0.6, a * 3) * rand() });
    }
  }
  return list.sort((p, q) => q.order - p.order);
}
function stampCraters(g, h, tone, list, o) {
  const { n, w, idx, X, Y, Z } = g, { radius, deep, turn, top, wear = 0, seed, jag } = o;
  for (const c of list) {
    const reach = c.fresh > 0.55 && c.a > 0.012 ? Math.min(6, Math.max(2.1, 1.2 / c.a)) : 2.1, A = c.a * reach, cosA = Math.cos(A), D = 2 * c.a * radius, big = smooth(0.8, 2.2, D / turn);
    const full = 0.2 * Math.min(D, turn * (D / turn) ** 0.42), d = full / (1 + full / top) * deep * (1 - 0.72 * c.age) * (1 - wear), rim = d * 0.23, old = 0.35 + 0.65 * (1 - c.age);
    let base = null;
    for (let f = 0; f < 6; f++) {
      const [N, U, V] = FACES[f], cn = c.x * N[0] + c.y * N[1] + c.z * N[2];
      if (cn < Math.cos(Math.min(Math.PI, 0.9554 + A))) continue; // la esquina de la cara está a 54,7° de su centro
      // Rectángulo de la cara que contiene al cráter
      let i0 = 0, i1 = n, j0 = 0, j1 = n; const K = n * 2 / Math.PI, sinA = Math.sin(A);
      const cu = c.x * U[0] + c.y * U[1] + c.z * U[2], cv = c.x * V[0] + c.y * V[1] + c.z * V[2], du = sinA / Math.hypot(cn, cu), dv = sinA / Math.hypot(cn, cv);
      if (du < 1) { const m = Math.atan2(cu, cn) + Math.PI / 4, e = Math.asin(du); i0 = Math.max(0, Math.floor((m - e) * K)); i1 = Math.min(n, Math.ceil((m + e) * K)); }
      if (dv < 1) { const m = Math.atan2(cv, cn) + Math.PI / 4, e = Math.asin(dv); j0 = Math.max(0, Math.floor((m - e) * K)); j1 = Math.min(n, Math.ceil((m + e) * K)); }
      for (let j = j0; j <= j1; j++) for (let i = i0, q = (f * w + j + 1) * w + i0 + 1; i <= i1; i++, q++) {
        const e = idx[q], dot = X[e] * c.x + Y[e] * c.y + Z[e] * c.z;
        if (dot < cosA || o.seen[e] === c.id) continue;
        o.seen[e] = c.id;
        const dx = X[e] - c.x, dy = Y[e] - c.y, dz = Z[e] - c.z, r0 = Math.sqrt(dx * dx + dy * dy + dz * dz) / c.a, r = r0 * (1 + 0.16 * jag[e]);
        if (base === null) base = o.level(c);
        if (r < 1) {
          const bowl = (r * r - 1) * d, flat = -d * (1 - smooth(0.62, 1, r)) + (r < 0.22 ? d * 0.42 * (1 - r / 0.22) ** 1.4 : 0), z = base + rim + mix(bowl, flat, big);
          h[e] = mix(h[e], z, old * smooth(1.02, 0.9, r) * 0.9 + 0.1 * old);
          if (c.fresh) tone[e] = Math.max(tone[e], 0.5 + 0.4 * c.fresh * (0.6 + 0.4 * r));
        } else if (r < 2.1) h[e] += rim * old * ((2.1 - r) / 1.1) ** 3;
        if (c.fresh > 0.55 && r > 0.95 && r0 < reach) { // material claro despedido en rayos
          const k = 7 / (r0 * c.a), v = noise(dx * k + c.x * 9, dy * k + c.y * 9, dz * k + c.z * 9, seed + 5);
          tone[e] += (1 - tone[e]) * 0.85 * c.fresh * smooth(-0.02, 0.45, v + 0.35 * (1.6 - r0)) * (1 - r0 / reach) ** 1.3;
        }
      }
    }
  }
}

// ------------------------------------------------------------- mundos
/** Placas: a qué placa pertenece cada nodo, cuánto falta para el borde y si ahí chocan (+) o se separan (−) */
function plates(g, rand, seed, k) {
  const P = Array.from({ length: k }, () => {
    const dir = () => { const z = rand() * 2 - 1, a = rand() * 2 * Math.PI, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), z, s * Math.sin(a)]; };
    return { p: dir(), spin: dir(), speed: 0.4 + 0.6 * rand(), land: rand() };
  });
  const { count, X, Y, Z } = g, own = new Uint8Array(count), next = new Uint8Array(count), edge = new Float32Array(count), push = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = X[i], y = Y[i], z = Z[i];
    const wx = x + 0.3 * fbm(x * 1.9, y * 1.9, z * 1.9, seed + 1, 4), wy = y + 0.3 * fbm(x * 1.9 + 9, y * 1.9, z * 1.9, seed + 2, 4), wz = z + 0.3 * fbm(x * 1.9, y * 1.9 + 9, z * 1.9, seed + 3, 4);
    let a = 0, b = 0, da = 1e9, db = 1e9;
    for (let t = 0; t < k; t++) { const q = P[t].p, d = (wx - q[0]) ** 2 + (wy - q[1]) ** 2 + (wz - q[2]) ** 2; if (d < da) { b = a; db = da; a = t; da = d; } else if (d < db) { b = t; db = d; } }
    const A = P[a], B = P[b], nx = B.p[0] - A.p[0], ny = B.p[1] - A.p[1], nz = B.p[2] - A.p[2], l = Math.hypot(nx, ny, nz) || 1;
    const vel = (Q) => { const s = Q.spin, m = Q.speed; return ((s[1] * z - s[2] * y) * nx + (s[2] * x - s[0] * z) * ny + (s[0] * y - s[1] * x) * nz) * m / l; };
    own[i] = a; next[i] = b; edge[i] = (db - da) / (2 * l); push[i] = clamp((vel(A) - vel(B)) * 1.6, -1, 1);
  }
  return { P, own, next, edge, push };
}

/** Continentes y océanos: corteza, cordilleras donde chocan las placas, dorsales y rifts donde se separan. Alturas para un relieve de referencia de 8 km. */
function continents(g, o, rand, seed) {
  const { count, X, Y, Z } = g, { P, own, next, edge, push } = plates(g, rand, seed, o.plates), crust = new Float32Array(count), h = new Float32Array(count), lift = new Float32Array(count);
  const size = 0.95 + 0.7 * rand(), bias = (k) => (P[k].land < 0.55 ? 0.26 : -0.26);
  for (let i = 0; i < count; i++) {
    const x = X[i], y = Y[i], z = Z[i], e = edge[i], t = 0.5 + 0.5 * smooth(0, 0.16, e);
    const wx = x + 0.22 * noise(x * 2.3, y * 2.3, z * 2.3, seed + 21), wy = y + 0.22 * noise(x * 2.3 + 7, y * 2.3, z * 2.3, seed + 22), wz = z + 0.22 * noise(x * 2.3, y * 2.3 + 7, z * 2.3, seed + 23);
    crust[i] = fbm(wx * size, wy * size, wz * size, seed + 31, 6, 0.52) + bias(own[i]) * t + bias(next[i]) * (1 - t) + 0.2 * push[i] * bell(e / 0.1);
  }
  const cut = quantile(crust, 1 - o.land), wide = Math.max(0.05, quantile(crust, 0.98) - cut), low = Math.max(0.05, cut - quantile(crust, 0.02));
  for (let i = 0; i < count; i++) {
    const x = X[i], y = Y[i], z = Z[i], e = edge[i], c = crust[i] - cut, clash = Math.max(0, push[i]), split = Math.max(0, -push[i]);
    const along = clamp(0.75 + 0.9 * noise(x * 4.1, y * 4.1, z * 4.1, seed + 41), 0.1, 1.5);
    const belt = clash * along * (bell((e - 0.045) / 0.05) + 0.45 * bell((e - 0.15) / 0.05) * smooth(0.45, 0.9, clash));
    if (c > 0) { // tierra firme: interior bajo, mesetas detrás de las cordilleras, sierras viejas y rifts
      const old = smooth(0.8, 0.97, 1 - Math.abs(noise(x * 1.7 + 3, y * 1.7, z * 1.7, seed + 51))) * smooth(0, 0.35, noise(x * 1.3, y * 1.3 + 5, z * 1.3, seed + 52));
      const table = smooth(0.12, 0.3, fbm(x * 2.6, y * 2.6, z * 2.6, seed + 61, 3)) * 0.9 + clash * smooth(0.55, 0.9, clash) * bell((e - 0.16) / 0.09) * 1.7;
      const in_ = smooth(0, 0.18, c / wide);
      h[i] = 0.03 + 0.5 * smooth(0, 1, c / wide) + table * in_ - split * 0.55 * bell(e / 0.02) * in_ + 0.12 * noise(x * 9, y * 9, z * 9, seed + 71);
      lift[i] = 0.012 + 0.5 * belt + 0.13 * old + split * 0.07 * bell((e - 0.045) / 0.02);
      if (h[i] < 0.02) h[i] = 0.02;
    } else { // plataforma poco profunda, talud y llanura abisal con dorsales, fosas y arcos de islas
      const s = -c / low, arc = clash * bell((e - 0.05) / 0.022) * smooth(0.05, 0.45, noise(x * 11, y * 11, z * 11, seed + 81) + 0.2);
      h[i] = -0.16 * smooth(0, 0.05, s) - 3.4 * smooth(0.05, 0.22, s) - 0.9 * smooth(0.2, 0.9, s) + split * 1.5 * bell(e / 0.07) * smooth(0.1, 0.3, s) - clash * 2.2 * bell(e / 0.016) * smooth(0.08, 0.25, s)
        + 0.35 * fbm(x * 6, y * 6, z * 6, seed + 91, 3) * smooth(0.05, 0.3, s) + 4.6 * arc * smooth(0.05, 0.25, s) - 0.005;
      lift[i] = h[i] > 0 ? 0.15 * arc : 0;
    }
  }
  // Puntos calientes: cadenas de volcanes que se achican al alejarse
  for (let k = Math.floor(3 + rand() * 9); k > 0; k--) {
    let p = Math.floor(rand() * count), x = X[p], y = Y[p], z = Z[p], tall = 3.4 + 3 * rand(); const a = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    for (let m = 3 + Math.floor(rand() * 6); m > 0; m--) {
      const r = 0.035 + 0.012 * tall;
      for (let i = 0; i < count; i++) { const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2 + (Z[i] - z) ** 2; if (d < r * r) { const v = (1 - Math.sqrt(d) / r) ** 1.6; if (h[i] < 0) h[i] += tall * 1.25 * v; else { h[i] += tall * 0.3 * v; lift[i] += 0.1 * v; } } }
      x += a[0] * 0.13; y += a[1] * 0.13; z += a[2] * 0.13; const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; tall *= 0.8;
    }
  }
  return { h, lift };
}

/** Humedad: el viento junta agua sobre el mar y la deja en tierra, sobre todo al subir montañas */
function rain(g, h, o) {
  const { count, X, Y, Z, idx, home, off } = g, from = new Int32Array(count), wet = new Float32Array(count).fill(0.5), out = new Float32Array(count), old = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = X[i], y = Y[i], z = Z[i], c = Math.sqrt(Math.max(1e-6, 1 - y * y)); let ex, ey, ez;
    if (o.locked) { ex = 1 - x * x; ey = -x * y; ez = -x * z; const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l; } // hacia donde siempre es mediodía
    else { const lat = Math.abs(Math.asin(y)) * 57.3 + 9 * noise(x * 3, y * 3, z * 3, 5), a = smooth(22, 38, lat), b = smooth(52, 68, lat), m = -1 + 2 * a - 2 * b, v = (-0.45 + 0.8 * a - 0.65 * b) * Math.sign(y); ex = z / c * m - x * y / c * v; ey = c * v; ez = -x / c * m - z * y / c * v; }
    let best = i, bd = -2; const p = home[i];
    for (let k = 0; k < 8; k++) { const b = idx[p + off[k]], dx = X[b] - x, dy = Y[b] - y, dz = Z[b] - z, d = -(dx * ex + dy * ey + dz * ez) / (Math.hypot(dx, dy, dz) || 1); if (d > bd) { bd = d; best = b; } }
    from[i] = best;
  }
  for (let t = 0; t < 46; t++) {
    old.set(wet);
    for (let i = 0; i < count; i++) {
      const u = from[i], q = old[u];
      if (h[i] <= 0) { wet[i] = q + (1 - q) * 0.3; out[i] = 0.09; } else { const up = Math.max(0, h[i] - Math.max(0, h[u])), fall = q * Math.min(0.75, 0.035 + up * 0.5); wet[i] = q - fall * 0.8; out[i] = fall; }
    }
  }
  relax(g, out, 0.7, 3);
  for (let i = 0; i < count; i++) {
    const lat = Math.abs(Math.asin(Y[i])) * 57.3, band = o.locked ? 0.5 + 0.5 * smooth(0.1, 0.8, X[i]) : 0.34 + 0.75 * bell(lat / 15) + 0.55 * bell((lat - 52) / 17);
    out[i] = clamp((out[i] / 0.055) ** 0.7 * band * o.wet, 0, 1);
  }
  return out;
}

/** Temperatura a nivel del mar, en °C */
export function warmth(x, y, o) {
  const mean = o.T - 273 + (o.air ? 32 : 0);
  if (o.locked) return mean + (o.air ? 34 : 90) * (Math.max(-0.35, x) - 0.28);
  return mean + (o.air ? 1 : 1.6) * (17 - 50 * y * y);
}

/**
 * o: { kind, seed, radius (km), relief (km), T (K), locked, air, land 0..1, wet, craters 0..1, turn (km), style } · n: celdas por lado de cara.
 * Devuelve el relieve (`dem`, `rug`: ver Relief) y dos juegos de seis imágenes RGBA para las tarjetas: ver `paint`.
 */
export function geography(o, n = FULL) {
  const seed = Math.floor(o.seed * 1013) | 0, S = o.relief / 8, kind = KINDS[o.kind]; let turnN = 0;
  const rand = () => hash(turnN++, 11, 17, seed);
  let g = grid(Math.min(n, START)), h, lift = null, area = null, wet = null, tone = null, sea = o.kind === 'vivo';
  const fluid = o.kind === 'vivo' || o.kind === 'desierto' || o.kind === 'lava', { X, Y, Z } = g;
  if (fluid) {
    ({ h, lift } = continents(g, { plates: 7 + Math.floor(rand() * 9), land: o.land }, rand, seed));
    for (let t = 0; t < 14; t++) area = carve(g, h, lift, 0.035, 2, 0.06);
    if (o.kind === 'vivo') wet = rain(g, h, o);
  } else {
    h = new Float32Array(g.count); // sin aire: tierras altas y bajas, de a poco más finas
    const s = 0.8 + 0.6 * rand(), k = o.soft ? 1.2 : (o.style === 'tersa' ? 0.5 : 2.6) * (o.radius < 300 ? 1.7 : 1);
    for (let i = 0; i < g.count; i++) h[i] = k * fbm(X[i] * s + 3, Y[i] * s, Z[i] * s, seed + 7, 5, 0.5) + k * 0.35 * (1 - 2 * Math.abs(noise(X[i] * 2.1, Y[i] * 2.1, Z[i] * 2.1, seed + 8)));
  }
  // Cada vez más fino: se agrega detalle proporcional a lo quebrado del lugar y se vuelve a tallar
  while (g.n < n) {
    const G = grid(g.n * 2), H = finer(g, G, h); if (lift) lift = finer(g, G, lift); if (wet) wet = finer(g, G, wet);
    const f = G.n * 0.32, k = fluid ? 1 : o.style === 'tersa' ? 0.18 : 0.5;
    for (let i = 0; i < G.count; i++) {
      const x = G.X[i] * f, y = G.Y[i] * f, z = G.Z[i] * f, v = noise(x, y, z, seed + G.n) + 0.5 * noise(x * 2.1, y * 2.1, z * 2.1, seed + G.n + 1);
      if (!fluid) { H[i] += k * v * 22 / G.n * 2; continue; }
      const c = H[i], up = lift[i];
      if (c > 0) H[i] = Math.max(0.004, c + v * (5 / G.n + up * 1.5 * (128 / G.n) ** 0.5 + Math.min(c, 1.5) * 9 / G.n)); else H[i] = c > -0.35 ? c + v * 0.22 * (128 / G.n) ** 0.7 : c + v * 14 / G.n;
    }
    g = G; h = H;
    if (fluid) area = carve(g, h, lift, 0.035, g.n >= 256 ? 3 : 5, g.n >= 256 ? 0.1 : 0.07);
  }
  const N = g.count; tone = new Float32Array(N).fill(0.5);
  // El mar sube un poco al final y se mete en los valles: costas recortadas, con rías e islas
  if (sea) { const rise = 0.035 + 0.05 * rand(); for (let i = 0; i < N; i++) h[i] -= rise; }
  else if (fluid) for (let i = 0; i < N; i++) if (h[i] < 1.2) h[i] += (0.4 * fbm(g.X[i] * 7, g.Y[i] * 7, g.Z[i] * 7, seed + 94, 6, 0.6) - 0.15) * smooth(1.2, 0.3, h[i]);
  if (o.kind === 'desierto') { // cuencas secas: fondos planos, algunos con sal
    const flat = -0.4 - rand(); for (let i = 0; i < N; i++) if (h[i] < 0.06) { const d = smooth(0.06, -0.7, h[i]); h[i] = mix(h[i], flat + 0.25 * (h[i] - flat), d); tone[i] = 0.5 + 0.36 * smooth(0.55, 1, d) * smooth(-0.05, 0.5, fbm(g.X[i] * 4, g.Y[i] * 4, g.Z[i] * 4, seed + 95, 6, 0.6)); }
    // Provincias de roca más clara y más oscura
    for (let i = 0; i < N; i++) tone[i] = clamp(tone[i] + 0.55 * fbm(g.X[i] * 1.8, g.Y[i] * 1.8, g.Z[i] * 1.8, seed + 93, 7, 0.58) * (h[i] > 0 ? 1 : 0.5), 0.05, 1);
  }
  if (o.grooves) for (let i = 0; i < N; i++) { const x = g.X[i], y = g.Y[i], z = g.Z[i], t = z * 0.8 + x * 0.25 + y * 0.35 + 0.05 * noise(x * 3, y * 3, z * 3, seed + 260), m = smooth(-0.05, 0.3, noise(x * 1.9, y * 1.9, z * 1.9, seed + 261) + 0.1); h[i] -= 0.7 * m * smooth(0.55, 1, Math.sin(t * 75)); tone[i] -= 0.06 * m * smooth(0.55, 1, Math.sin(t * 75)); }
  if (o.kind === 'hielo' || o.rifts) ice(g, h, tone, o, rand, seed);
  // Las cumbres más altas se aplanan: ninguna montaña crece sin límite
  for (let i = 0; i < N; i++) h[i] = S * (h[i] > 4 ? 4 + 4 * (1 - Math.exp((4 - h[i]) / 4)) : h[i]);
  if (o.craters > 0) impacts(g, h, tone, o, rand, seed);
  // Ningún accidente se aparta mucho de lo que dicta la gravedad del mundo
  { const L = o.relief * 0.75; for (let i = 0; i < N; i++) { const v = Math.abs(h[i]); if (v > L) h[i] = Math.sign(h[i]) * (L + (v - L) / (1 + (v - L) / (0.6 * o.relief))); } }
  if (o.kind === 'lava') { // mares de lava con costra partida, ríos incandescentes y tierras rajadas. El tono es el calor: 0,5 = roca fría
    for (let i = 0; i < N; i++) {
      const x = g.X[i], y = g.Y[i], z = g.Z[i], w = 0.35 * noise(x * 11, y * 11, z * 11, seed + 97), crack = cracks(x * 9 + w, y * 9 + w, z * 9 - w, seed + 96);
      const pool = smooth(0.02 * S, -0.3 * S, h[i]), river = smooth(6.5, 10, Math.log2(area[i] * (128 / g.n) ** 2 + 1)) * smooth(2.4, 0.3, h[i] / S), deep = smooth(-0.6 * S, -3.5 * S, h[i]);
      if (h[i] < 0) h[i] = Math.max(h[i] * 0.12, -0.25 * S) - 0.02 * S * smooth(0.12, 0, crack);
      tone[i] = 0.5 + 0.5 * clamp(Math.max(pool * (0.1 + 0.3 * deep + 0.85 * smooth(0.1, 0.005, crack)), river * 0.8, smooth(0.05, 0, crack) * 0.65 * smooth(1.3, 0.1, h[i] / S) * smooth(-0.1, 0.4, w * 3)), 0, 1);
    }
  }
  if (o.kind === 'vivo') for (let i = 0; i < N; i++) { const r = h[i] > 0 ? smooth(7.5, 12, Math.log2(area[i] * (512 / g.n) ** 2)) : 0; tone[i] = 0.5 - 0.45 * r; wet[i] = clamp(wet[i] + 0.3 * r + 0.1 * noise(g.X[i] * 14, g.Y[i] * 14, g.Z[i] * 14, seed + 98), 0, 1); }
  return paint(g, h, tone, wet, o, kind);
}

/** Mundos helados: grietas largas (arcos que cruzan medio mundo), cañones, zonas surcadas y terreno roto */
function ice(g, h, tone, o, rand, seed) {
  const { count, X, Y, Z } = g, thin = 1.1 * Math.PI / 2 / g.n, dir = () => { const z = rand() * 2 - 1, a = rand() * 6.283, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), z, s * Math.sin(a)]; };
  const arc = (len, w, rift) => { const c = dir(), d = dir(), n = [c[1] * d[2] - c[2] * d[1], c[2] * d[0] - c[0] * d[2], c[0] * d[1] - c[1] * d[0]], l = Math.hypot(...n) || 1; return { c, n: n.map((v) => v / l), end: Math.cos(len), w, rift, bend: 0.3 + rand() }; };
  const L = [...Array.from({ length: o.style === 'tersa' ? 26 : o.kind === 'hielo' ? 5 : 0 }, () => arc(0.35 + 1.3 * rand() ** 2, 0.0022 + 0.005 * rand() ** 3, 0)), ...Array.from({ length: o.rifts }, () => arc(0.25 + 0.75 * rand(), 0.012 + 0.03 * rand() ** 2, 0.7 + 1.5 * rand()))];
  const cells = o.style === 'surcos' ? Array.from({ length: 13 }, () => ({ p: dir(), on: rand() < 0.5, f: 70 + 70 * rand() })) : null, k0 = o.style === 'tersa' ? 0.35 : 1;
  for (let i = 0; i < count; i++) {
    const x = X[i], y = Y[i], z = Z[i], b = noise(x * 2.2, y * 2.2, z * 2.2, seed + 201) * 0.2, c = noise(x * 8, y * 8, z * 8, seed + 202) * 0.035 + noise(x * 31, y * 31, z * 31, seed + 203) * 0.006;
    let dark = 0;
    if (cells) { // coronas: crestas paralelas al borde de cada bloque, como en Miranda
      let a = null, da = 9, db = 9; const wx = x + b + c, wy = y + c, wz = z - b + c;
      for (const q of cells) { const d = (wx - q.p[0]) ** 2 + (wy - q.p[1]) ** 2 + (wz - q.p[2]) ** 2; if (d < da) { db = da; da = d; a = q; } else if (d < db) db = d; }
      const e = Math.sqrt(db) - Math.sqrt(da), m = a.on ? smooth(0.012, 0.05, e) * smooth(0.42, 0.2, e) : 0;
      if (m) { const s = Math.sin(e * a.f + 9 * c), t = Math.sin(e * a.f * 2.63 + 20 * c); h[i] = h[i] * (1 - 0.5 * m) + m * (0.45 * s + 0.25 * t - 0.5); tone[i] += m * (0.1 + 0.13 * s + 0.07 * t); }
      if (a.on) { const v = bell((e - 0.012) / 0.012); h[i] -= 1.1 * v; dark = 0.35 * v; }
    }
    for (const l of L) {
      const along = x * l.c[0] + y * l.c[1] + z * l.c[2]; if (along < l.end) continue;
      const w = Math.max(l.w, thin * 1.2) * (0.45 + 0.55 * smooth(l.end, 1, along)), d = Math.abs(x * l.n[0] + y * l.n[1] + z * l.n[2] + (b + c) * l.bend) / w; if (d > 4) continue;
      const m = smooth(l.end, l.end + 0.08, along);
      if (l.rift) { h[i] -= m * l.rift * (1 - smooth(0.45, 1.15, d)) - 0.3 * m * bell((d - 1.5) / 0.45); tone[i] += 0.1 * m * bell((d - 0.95) / 0.3); dark = Math.max(dark, 0.3 * m * smooth(0.7, 0.3, d)); }
      else { h[i] += k0 * m * (0.3 * bell(d - 1.2) - 0.3 * bell(d * 1.7)); dark = Math.max(dark, m * bell(d * 0.75) * (o.style === 'tersa' ? 0.8 : 0.35)); }
    }
    tone[i] -= 0.45 * dark;
    if (o.style === 'tersa') { const v = smooth(0.28, 0.42, noise(x * 3.3 + c * 3, y * 3.3, z * 3.3 + c * 3, seed + 240)); if (v) { h[i] += v * 0.3 * noise(x * 40, y * 40, z * 40, seed + 241); tone[i] -= v * (0.16 + 0.12 * noise(x * 40, y * 40, z * 40, seed + 241)); } }
    if (o.stain) { const v = smooth(-0.15, 0.4, fbm(x * 1.4, y * 1.4, z * 1.4, seed + 250, 5) + (o.stain > 1 ? 0.1 : -0.12)); tone[i] = mix(tone[i], 0.14, v * 0.85); }
  }
}
/** Distancia a las grietas de un suelo partido en bloques: 0 en la grieta */
function cracks(x, y, z, s) {
  const i0 = Math.floor(x - 0.5), j0 = Math.floor(y - 0.5), k0 = Math.floor(z - 0.5); let a = 9, b = 9;
  for (let i = i0; i < i0 + 2; i++) for (let j = j0; j < j0 + 2; j++) for (let k = k0; k < k0 + 2; k++) { const d = (x - i - 0.25 - 0.5 * hash(i, j, k, s)) ** 2 + (y - j - 0.25 - 0.5 * hash(i, j, k, s + 1)) ** 2 + (z - k - 0.25 - 0.5 * hash(i, j, k, s + 2)) ** 2; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return Math.sqrt(b) - Math.sqrt(a);
}

function impacts(g, h, tone, o, rand, seed) {
  const cell = Math.PI / 2 / g.n, N = g.count, jag = new Float32Array(N), seen = new Int32Array(N), f = 11;
  for (let i = 0; i < N; i++) jag[i] = noise(g.X[i] * f, g.Y[i] * f, g.Z[i] * f, seed + 300) + 0.6 * noise(g.X[i] * f * 3, g.Y[i] * f * 3, g.Z[i] * f * 3, seed + 301);
  const near = (c) => { // altura media del lugar, para apoyar el cráter
    const at = (x, y, z) => h[nodeAt(g, x, y, z)], e = c.a * 1.1; let s = 0;
    for (let k = 0; k < 6; k++) { const v = [c.x, c.y, c.z], b = [0, 0, 0]; b[(k >> 1)] = k & 1 ? e : -e; s += at(v[0] + b[0], v[1] + b[1], v[2] + b[2]); }
    return s / 6;
  };
  const most = o.soft ? 0.03 : o.big || (o.radius < 300 ? 0.5 : o.air ? 0.09 : 0.3), wear = o.wear ?? (o.air ? 0.45 : 0), list = craterList(rand, { most, least: 0.008, cover: o.craters * (o.air ? 0.35 : 1), young: o.air ? 0 : o.young ?? 0.05 }), opt = { radius: o.radius, deep: o.radius < 300 ? 0.8 : 1, turn: o.turn, top: o.relief * 1.3, wear, seed, jag, seen, level: near };
  if (o.one) { const [a, p, ring] = o.one, l = Math.hypot(...p); list.push({ x: p[0] / l, y: p[1] / l, z: p[2] / l, a, age: 0.12, fresh: 0, ring }); }
  let id = 0; for (const c of list) c.id = ++id;
  const fits = (c) => c.a > cell * 2.4, old = list.filter((c) => fits(c) && c.a > 0.09), rest = list.filter((c) => fits(c) && c.a <= 0.09);
  stampCraters(g, h, tone, old, opt);
  if (o.maria) { // las cuencas más hondas se llenaron de lava oscura
    const level = quantile(h, o.maria), S = o.relief / 8;
    for (let i = 0; i < N; i++) { const d = smooth(level + 0.25 * S, level - 0.12 * S, h[i] + 0.3 * S * jag[i]); if (d) { h[i] = mix(h[i], level + 0.06 * S * jag[i], d); tone[i] = mix(tone[i], 0.12, d); } }
  }
  stampCraters(g, h, tone, rest, opt);
  // Sales claras en el fondo de algunos cráteres (Ceres) y el anillo de Wunda (Umbriel)
  for (const c of [...(o.spots ? rest.filter((q) => q.a > 0.02 && q.a < 0.08).slice(-o.spots) : []).map((q) => ({ ...q, a: q.a * 0.3 })), ...list.filter((q) => q.ring)]) for (let i = 0; i < N; i++) {
    const d = Math.hypot(g.X[i] - c.x, g.Y[i] - c.y, g.Z[i] - c.z) / c.a * (1 + 0.5 * jag[i]); if (d > 1.6) continue;
    tone[i] = mix(tone[i], 1, c.ring ? 0.9 * bell((d - 0.55) / 0.18) : smooth(1.4, 0.3, d));
  }
}
const nodeAt = (g, x, y, z) => g.idx[slot(g, x, y, z)];
function slot(g, x, y, z) {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), f = a >= b && a >= c ? (x > 0 ? 0 : 1) : b >= c ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5, [N, U, V] = FACES[f], m = N[0] * x + N[1] * y + N[2] * z, k = 2 / Math.PI;
  const i = Math.round((Math.atan((U[0] * x + U[1] * y + U[2] * z) / m) * k + 0.5) * g.n), j = Math.round((Math.atan((V[0] * x + V[1] * y + V[2] * z) / m) * k + 0.5) * g.n);
  return (f * g.w + clamp(j, 0, g.n) + 1) * g.w + clamp(i, 0, g.n) + 1;
}

/** Alturas a bytes con más precisión cerca de 0 (la costa) */
export const pack = (h, range) => Math.round(128 + 127 * Math.sign(h) * Math.sqrt(Math.min(1, Math.abs(h) / range)));
/**
 * Seis imágenes seguidas, una por cara, de (n+1)² nodos: `a` = altura (ver pack), temperatura (−100..100 °C), humedad, tono (0,5 = normal);
 * `b` = normal en ejes del mundo y hondonada (más de 0,5: fondo de valle).
 */
function paint(g, h, tone, wet, o, kind) {
  const { n, w, idx, home, count, X, Y, Z } = g, m = n + 1, R = o.radius;
  let top = 1e-6, land = 0, lo = 0, hi = 0;
  for (let i = 0; i < count; i++) { const v = h[i]; if (v > hi) hi = v; if (v < lo) lo = v; if (v > 0) land++; }
  top = Math.max(hi, -lo, 1e-6);
  const A = new Uint8Array(count * 4), B = new Uint8Array(count * 4), step = Math.PI / 2 / n * R, sea = o.kind === 'vivo';
  // Exageración para que el relieve de miles de km se lea desde el espacio, igual en mundos de cualquier tamaño
  const boost = clamp(0.045 * R / o.relief, 1, [2, 13, 10, 6, 9][kind]);
  for (let i = 0; i < count; i++) {
    const p = home[i], e = idx[p + 1], q = idx[p - 1], s = idx[p + w], t = idx[p - w], c = h[i], z = (k) => (sea ? Math.max(h[k], 0) : h[k]);
    A[i * 4] = pack(c, top); A[i * 4 + 1] = clamp(Math.round(127.5 + warmth(X[i], Y[i], o) * 1.275), 0, 255); A[i * 4 + 2] = Math.round(255 * (wet ? wet[i] : 0)); A[i * 4 + 3] = Math.round(255 * clamp(tone[i], 0, 1));
    // Pendiente a lo largo de las dos direcciones de la grilla
    const ax = X[e] - X[q], ay = Y[e] - Y[q], az = Z[e] - Z[q], bx = X[s] - X[t], by = Y[s] - Y[t], bz = Z[s] - Z[t], la = ax * ax + ay * ay + az * az, lb = bx * bx + by * by + bz * bz;
    const da = (z(e) - z(q)) / R / la * boost, db = (z(s) - z(t)) / R / lb * boost, nx = X[i] - ax * da - bx * db, ny = Y[i] - ay * da - by * db, nz = Z[i] - az * da - bz * db, l = 127.5 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    B[i * 4] = Math.round(127.5 + nx * l); B[i * 4 + 1] = Math.round(127.5 + ny * l); B[i * 4 + 2] = Math.round(127.5 + nz * l);
    B[i * 4 + 3] = clamp(Math.round(127.5 + ((z(e) + z(q) + z(s) + z(t)) / 4 - z(i)) / step * boost * 420), 0, 255);
  }
  const faces = (src) => { const out = new Uint32Array(6 * m * m), S = new Uint32Array(src.buffer); for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j < m; j++) for (let i = 0, p = (f * w + j + 1) * w + 1; i < m; i++, p++, k++) out[k] = S[idx[p]]; return new Uint8Array(out.buffer); };
  // Relieve para pisar. El borde se corrige porque las filas de la cara vecina se abren en abanico.
  const q = top / 32000, data = new Int16Array(6 * w * w), half = n / 2;
  for (let i = 0; i < data.length; i++) data[i] = Math.round(h[idx[i]] / q);
  const fan = Math.tan((1 + 2 / n) * Math.PI / 4);
  for (let f = 0; f < 6; f++) for (let k = 0; k <= n; k++) {
    const u = (Math.atan(Math.tan((k / n * 2 - 1) * Math.PI / 4) / fan) * 4 / Math.PI + 1) * half, i = Math.min(n - 1, Math.floor(u)), t = u - i;
    for (const [o0, d] of [[(f * w) * w + 1, 1], [(f * w + n + 2) * w + 1, 1], [(f * w + 1) * w, w], [(f * w + 1) * w + n + 2, w]]) data[o0 + k * d] = Math.round((h[idx[o0 + i * d]] * (1 - t) + h[idx[o0 + (i + 1) * d]] * t) / q);
  }
  // Desnivel local: donde el mapa es quebrado, el detalle también
  const rough = new Float32Array(count);
  for (let i = 0; i < count; i++) { const p = home[i]; let s1 = h[i], s2 = h[i] * h[i]; for (let k = 0; k < 8; k++) { const v = h[idx[p + g.off[k]]]; s1 += v; s2 += v * v; } rough[i] = Math.sqrt(Math.max(0, s2 / 9 - (s1 / 9) ** 2)); }
  relax(g, rough, 0.8, 2);
  const every = n >= 256 ? 4 : 2, rn = n / every, rug = new Float32Array(6 * (rn + 1) ** 2);
  for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j <= rn; j++) for (let i = 0; i <= rn; i++, k++) rug[k] = rough[idx[(f * w + j * every + 1) * w + i * every + 1]] * 1.2;
  return { n, range: top, kind, land: land / count, a: faces(A), b: faces(B), dem: { cube: n, q, data }, rug: { n: rn, v: rug } };
}

/** El relieve de la grilla como mapa de latitud y longitud */
export function flatMap({ cube, q, data }, h = 512) {
  const w = h * 2, out = new Int16Array(w * h), g = { n: cube, w: cube + 3 };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = (x + 0.5) / w * 2 * Math.PI, t = (y + 0.5) / h * Math.PI; out[i] = data[slot(g, -Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t))]; }
  return { w, h, q, data: out };
}
