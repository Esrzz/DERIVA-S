// Relieve: altura del suelo en cualquier punto de un mundo, en km. Sin dependencias: corre igual
// en el juego (choques y aterrizaje), en los workers que arman la malla y en las pruebas.
// Parte de un mapa de altura (medido, o generado a partir del aspecto del mundo) y le suma detalle fractal y cráteres.

export async function decodeRelief(buffer) {
  const v = new DataView(buffer);
  if (v.getUint32(0) !== 0x524c4631) throw new Error('No es un mapa de relieve');
  const w = v.getUint16(4, true), h = v.getUint16(6, true), q = v.getFloat32(8, true) / 1000, n = w * h;
  const raw = new Uint8Array(await new Response(new Blob([new Uint8Array(buffer, 12)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const data = new Int16Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, prev = 0; x < w; x++, i++) {
    const z = raw[i] | (raw[n + i] << 8);
    data[i] = prev += (z >>> 1) ^ -(z & 1);
  }
  return { w, h, q, data };
}

/**
 * Completa las zonas que ninguna sonda midió (valen 0 exacto y vienen en manchas): continúa con suavidad
 * las alturas del borde y les suma, de a poco, el relieve simulado `sim`.
 */
export function fillGaps(dem, sim) {
  const { w, h, q, data } = dem, n = w * h, gap = new Uint8Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (data[i]) continue;
    let zeros = 0; // un 0 suelto es una altura legítima
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) zeros += data[clampRow(y + b, h) * w + (x + a + w) % w] === 0;
    gap[i] = zeros >= 6 ? 1 : 0;
  }
  // Los ceros pegados a una mancha también son parte de ella (esquinas del borde)
  for (let more = true, t = 0; more && t < 8; t++) {
    more = false;
    for (let i = 0; i < n; i++) if (!gap[i] && !data[i]) { const x = i % w, r = i - x; if (gap[r + (x + 1) % w] || gap[r + (x + w - 1) % w] || gap[i - w] || gap[i + w]) gap[i] = more = 1; }
  }
  // Pirámide: promedios de lo medido, cada vez más gruesos
  const levels = [{ w, h, v: Float32Array.from(data), k: Float32Array.from(gap, (g) => 1 - g) }];
  while (levels.at(-1).h > 1) {
    const p = levels.at(-1), W = p.w >> 1, H = p.h >> 1, v = new Float32Array(W * H), k = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, t = 0;
      for (const j of [y * 2 * p.w + x * 2, y * 2 * p.w + x * 2 + 1, (y * 2 + 1) * p.w + x * 2, (y * 2 + 1) * p.w + x * 2 + 1]) { s += p.v[j] * p.k[j]; t += p.k[j]; }
      v[y * W + x] = t ? s / t : 0; k[y * W + x] = Math.min(1, t);
    }
    levels.push({ w: W, h: H, v, k });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const p = levels[l], c = levels[l + 1];
    for (let y = 0, i = 0; y < p.h; y++) for (let x = 0; x < p.w; x++, i++) {
      if (p.k[i] >= 1) continue;
      const X = (x - 0.5) / 2, Y = (y - 0.5) / 2, a = Math.floor(X), b = Math.floor(Y), f = X - a, g = Y - b, at = (m, o) => c.v[clampRow(o, c.h) * c.w + (m + c.w) % c.w];
      p.v[i] = p.v[i] * p.k[i] + (1 - p.k[i]) * ((at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g);
    }
  }
  // Distancia (en celdas) a lo medido
  const far = Float32Array.from(gap, (g) => (g ? 1e6 : 0));
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) far[i] = Math.min(far[i], far[y * w + (x + w - 1) % w] + 1, y ? far[i - w] + 1 : 1e6);
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; far[i] = Math.min(far[i], far[y * w + (x + 1) % w] + 1, y < h - 1 ? far[i + w] + 1 : 1e6); }
  }
  const edge = [], v = levels[0].v; // la franja junto al borde se relaja hasta empalmar
  for (let i = 0; i < n; i++) if (far[i] > 0 && far[i] < 24) edge.push(i);
  for (let t = 0; t < 40; t++) for (const i of edge) { const x = i % w, r = i - x; v[i] = (v[r + (x + 1) % w] + v[r + (x + w - 1) % w] + (i >= w ? v[i - w] : v[i]) + (i < n - w ? v[i + w] : v[i])) / 4; }
  let filled = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (!gap[i]) continue;
    const s = sim ? sim.data[Math.floor((y + 0.5) / h * sim.h) * sim.w + Math.floor((x + 0.5) / w * sim.w)] * sim.q / q : 0;
    data[i] = Math.max(-32000, Math.min(32000, v[i] + s * smooth(0, w / 40, far[i]))) || 1; filled++;
  }
  return filled / n;
}
// Tierras bajo el nivel del mar que no están inundadas: Qattara, lago Eyre, Danakil, mar Muerto, chotts de Argelia, Salton y Turfán
const DRY = [[29.3, 26.8], [-28.6, 137.2], [14.4, 40.3], [31.5, 35.5], [34.4, 6.1], [33.2, -115.6], [42.7, 89.3]];
/** Cuencas cerradas de la Tierra: 1 = seca, 2 = Caspio, 0 = el resto */
export function basins({ w, h, data }) {
  const out = new Uint8Array(w * h), edge = [];
  const flood = (lat, lon, to) => {
    const [x, y, z] = latLon(lat, lon), u = Math.atan2(z, -x) / (2 * Math.PI), X = Math.floor((u < 0 ? u + 1 : u) * w), Y = Math.floor(Math.acos(y) / Math.PI * h), stack = [];
    let i0 = -1; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const i = (Y + b) * w + X + a; if (data[i] < 0 && (i0 < 0 || data[i] < data[i0])) i0 = i; } // el punto más hondo de alrededor
    if (i0 < 0) return;
    out[i0] = to; stack.push(i0);
    while (stack.length) { const i = stack.pop(), x = i % w, r = i - x; for (const j of [r + (x + 1) % w, r + (x + w - 1) % w, i - w, i + w]) if (!out[j]) { if (data[j] < 0) { out[j] = to; stack.push(j); } else edge.push(j, to); } }
  };
  for (const [lat, lon] of DRY) flood(lat, lon, 1);
  flood(41, 50.5, 2);
  for (let k = 0; k < edge.length; k += 2) { const i = edge[k], x = i % w, r = i - x; for (const j of [i, r + (x + 1) % w, r + (x + w - 1) % w, i - w, i + w]) if (!out[j] && data[j] >= 0) out[j] = edge[k + 1]; } // un margen, para que la orilla no quede cortada
  return out;
}
const LEVEL = [0, -99, -0.028]; // nivel del agua (km) de cada una
const clampRow = (y, h) => Math.max(0, Math.min(h - 1, y));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const hash = (x, y, z, s) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + s) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 852482161);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// Ruido de valor con derivada analítica
let nv = 0, nx = 0, ny = 0, nz = 0;
function noise(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
  const U = u * u * u * (u * (u * 6 - 15) + 10), V = v * v * v * (v * (v * 6 - 15) + 10), W = w * w * w * (w * (w * 6 - 15) + 10);
  const a = hash(i, j, k, s), b = hash(i + 1, j, k, s), c = hash(i, j + 1, k, s), d = hash(i + 1, j + 1, k, s);
  const e = hash(i, j, k + 1, s), f = hash(i + 1, j, k + 1, s), g = hash(i, j + 1, k + 1, s), h = hash(i + 1, j + 1, k + 1, s);
  const k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  nv = 2 * (a + k1 * U + k2 * V + k3 * W + k4 * U * V + k5 * V * W + k6 * W * U + k7 * U * V * W) - 1;
  const p = 60 * u * u * (u * (u - 2) + 1), q = 60 * v * v * (v * (v - 2) + 1), r = 60 * w * w * (w * (w - 2) + 1);
  nx = p * (k1 + k4 * V + k6 * W + k7 * V * W); ny = q * (k2 + k5 * W + k4 * U + k7 * W * U); nz = r * (k3 + k6 * U + k5 * V + k7 * U * V);
}

// Caras del cubo: normal, U y V, con U × V = normal
export const FACES = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
export function faceDir(face, a, b, out) {
  const [N, U, V] = FACES[face], s = Math.tan(a * Math.PI / 4), t = Math.tan(b * Math.PI / 4), l = 1 / Math.sqrt(1 + s * s + t * t);
  out[0] = (N[0] + U[0] * s + V[0] * t) * l; out[1] = (N[1] + U[1] * s + V[1] * t) * l; out[2] = (N[2] + U[2] * s + V[2] * t) * l;
  return out;
}
/** Latitud y longitud (grados, este positivo) → dirección en el marco del cuerpo */
export const latLon = (lat, lon) => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)]; };

export const SEG = 64, VERTS = (SEG + 1) ** 2 + 4 * (SEG + 1), FINEST = 0.0012; // km entre vértices en el nivel más fino

export class Relief {
  /** radius (km) · dem {w,h,q,data} · sea: lo que queda bajo 0 es líquido · craters 0..1 · rough: aspereza del detalle · erode: crestas talladas por agua, hielo o viento · flats [{dir,r}] explanadas (km) */
  constructor({ radius, dem, sea = false, craters = 0, rough = 1, erode = 0, mesa = 0, seed = 1, flats = [], rug, heights, dry }) {
    Object.assign(this, { radius, dem, sea, craters, rough, erode, mesa, dry, seed: Math.floor(seed * 1013) | 0 });
    this.cell = dem.cube ? radius * Math.PI / 2 / dem.cube : 2 * Math.PI * radius / dem.w;
    this.first = this.cell * 2.4;
    this.buildRugged(rug);
    this.levels = Math.max(0, Math.ceil(Math.log2(radius * Math.PI / 2 / SEG / FINEST)));
    this.flats = [];
    this.flats = flats.map((f, i) => { const c = heights ? heights[i] : Math.max(this.height(...f.dir, 0.05), sea ? 0.012 : -Infinity); return { ...f, h: c, cos: Math.cos(f.r * 6 / radius) }; });
  }
  /** Desnivel local del mapa: donde el terreno real es quebrado, el detalle también lo es */
  buildRugged(done) {
    if (this.dem.cube) { this.rug = done; return; }
    const { w, h, q, data } = this.dem, W = this.rw = w >> 2, H = this.rh = h >> 2;
    if (done) { this.rug = done; return; }
    const out = this.rug = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, ss = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = data[(y * 4 + j) * w + x * 4 + i] * q; s += v; ss += v * v; }
      out[y * W + x] = Math.sqrt(Math.max(0, ss / 16 - (s / 16) ** 2));
    }
  }
  sampleRug(u, v) {
    const W = this.rw, H = this.rh, x = u * W - 0.5, y = v * H - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    const a = Math.max(j, 0) * W, b = Math.min(j + 1, H - 1) * W, l = (i + W) % W, r = (i + 1) % W;
    return (this.rug[a + l] * (1 - f) + this.rug[a + r] * f) * (1 - g) + (this.rug[b + l] * (1 - f) + this.rug[b + r] * f) * g;
  }
  sampleDem(u, v) { // Catmull-Rom
    const { w, h, q, data } = this.dem, x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    let sum = 0;
    for (let m = -1; m < 3; m++) {
      const t = Math.abs(m - g), wy = t < 1 ? 1.5 * t * t * t - 2.5 * t * t + 1 : -0.5 * t * t * t + 2.5 * t * t - 4 * t + 2;
      let r = j + m, off = 0;
      if (r < 0) { r = -1 - r; off = w >> 1; } else if (r >= h) { r = 2 * h - 1 - r; off = w >> 1; } // al otro lado del polo
      let row = 0;
      for (let k = -1; k < 3; k++) {
        const s = Math.abs(k - f), wx = s < 1 ? 1.5 * s * s * s - 2.5 * s * s + 1 : -0.5 * s * s * s + 2.5 * s * s - 4 * s + 2;
        row += wx * data[r * w + (i + k + off + 2 * w) % w];
      }
      sum += wy * row;
    }
    return sum * q;
  }
  /** Mapa por caras de cubo (ver geography.js): altura en `ch` y desnivel local en `cr` */
  sampleCube(x, y, z) {
    const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), f = a >= b && a >= c ? (x > 0 ? 0 : 1) : b >= c ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5, [N, U, V] = FACES[f], m = N[0] * x + N[1] * y + N[2] * z, K = 2 / Math.PI;
    const u = Math.atan((U[0] * x + U[1] * y + U[2] * z) / m) * K + 0.5, v = Math.atan((V[0] * x + V[1] * y + V[2] * z) / m) * K + 0.5, { cube: n, q, data } = this.dem, w = n + 3;
    const X = Math.min(Math.max(u * n, 0), n), Y = Math.min(Math.max(v * n, 0), n), i = Math.min(Math.floor(X), n - 1), j = Math.min(Math.floor(Y), n - 1), s = X - i, t = Y - j;
    const x0 = ((-0.5 * s + 1) * s - 0.5) * s, x1 = (1.5 * s - 2.5) * s * s + 1, x2 = ((-1.5 * s + 2) * s + 0.5) * s, x3 = (0.5 * s - 0.5) * s * s;
    let p = (f * w + j) * w + i; const row = () => { const r = x0 * data[p] + x1 * data[p + 1] + x2 * data[p + 2] + x3 * data[p + 3]; p += w; return r; };
    const r0 = row(), r1 = row(), r2 = row(), r3 = row();
    this.ch = (r0 * ((-0.5 * t + 1) * t - 0.5) * t + r1 * ((1.5 * t - 2.5) * t * t + 1) + r2 * ((-1.5 * t + 2) * t + 0.5) * t + r3 * (0.5 * t - 0.5) * t * t) * q;
    const R = this.rug, k = R.n, g = X / n * k, e = Y / n * k, I = Math.min(Math.floor(g), k - 1), J = Math.min(Math.floor(e), k - 1), G = g - I, E = e - J, o = (f * (k + 1) + J) * (k + 1) + I;
    this.cr = (R.v[o] * (1 - G) + R.v[o + 1] * G) * (1 - E) + (R.v[o + k + 1] * (1 - G) + R.v[o + k + 2] * G) * E;
  }
  crater(x, y, z, size, w) {
    const f = this.radius / size, X = x * f, Y = y * f, Z = z * f, i0 = Math.floor(X - 0.5), j0 = Math.floor(Y - 0.5), k0 = Math.floor(Z - 0.5), s = this.seed + 77;
    let sum = 0;
    for (let i = i0; i < i0 + 2; i++) for (let j = j0; j < j0 + 2; j++) for (let k = k0; k < k0 + 2; k++) {
      const a = hash(i, j, k, s);
      if (a > 0.62) continue;
      const b = hash(i, j, k, s + 1), c = hash(i, j, k, s + 2), cx = i + 0.25 + 0.5 * b, cy = j + 0.25 + 0.5 * c, cz = k + 0.25 + 0.5 * hash(i, j, k, s + 3);
      const off = Math.sqrt(cx * cx + cy * cy + cz * cz) - f;
      if (off > 0.3 || off < -0.3) continue;
      const dx = X - cx, dy = Y - cy, dz = Z - cz, R = 0.1 + 0.32 * (a / 0.62) ** 2, d2 = dx * dx + dy * dy + dz * dz - off * off, r = Math.sqrt(Math.max(d2, 0)) / R;
      if (r > 1.6) continue;
      const age = 0.25 + 0.75 * hash(i, j, k, s + 4), rim = 0.075 * age;
      sum += R * (r < 1 ? Math.max(rim + (r * r - 1) * 0.36 * age, -0.2 * age + 0.03 * r * r) : rim * ((1.6 - r) / 0.6) ** 2);
    }
    return sum * size * w;
  }
  /** Altura en km sobre el radio medio. spacing: detalle más fino que vale la pena calcular (km). */
  height(x, y, z, spacing = FINEST) {
    let h, rug; const first = this.first;
    if (this.dem.cube) { this.sampleCube(x, y, z); h = this.ch; rug = this.cr; } else {
      let u = Math.atan2(z, -x) / (2 * Math.PI); if (u < 0) u += 1;
      const v = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI;
      h = this.sampleDem(u, v); rug = this.sampleRug(u, v);
    }
    let hills = 1; // en los mundos generados hay comarcas llanas y otras de sierras
    if (this.dem.cube) { const f = this.radius / (first * 7); noise(x * f - 7, y * f + 3, z * f, this.seed + 60); const a = nv; noise(x * f * 2.7, y * f * 2.7, z * f * 2.7 + 5, this.seed + 61); hills = 0.4 + (this.erode ? 9 : 2.6) * smooth(-0.15, 0.6, a + nv * 0.6); }
    let amp = Math.min(rug * (this.dem.cube ? 0.9 : 0.6) + first * 0.0022 * hills, first * 0.05) * this.rough, lam = first, dx = 0, dy = 0, dz = 0;
    const calm = this.sea ? 0.25 + 0.75 * smooth(0.01, 0.35, Math.abs(h) + rug) : 1; // costas y llanuras, más suaves
    amp *= calm;
    const cut = this.erode * smooth(0.12, 0.6, rug + (hills - 1) * 0.07); // cordilleras: crestas afiladas y laderas empinadas
    for (let i = 0; lam > spacing * 2 && i < 26; i++) {
      const f = this.radius / lam, w = smooth(2, 4, lam / spacing);
      noise(x * f + i * 17.3, y * f - i * 9.1, z * f + i * 5.7, this.seed + i);
      // Cresta de lomo redondeado. La pendiente se acumula sin plegar: si cambiara de signo en la cumbre, partiría el suelo.
      if (cut) nv = nv * (1 - cut) + (0.62 - 2 * Math.sqrt(nv * nv + 0.0036)) * cut;
      const k = amp / lam * (1 + cut); dx += nx * k; dy += ny * k; dz += nz * k;
      h += w * amp * nv / (1 + 5 * (dx * dx + dy * dy + dz * dz));
      amp *= lam > 0.4 ? 0.53 + 0.17 * cut : 0.455; lam *= 0.4931;
    }
    if (this.mesa && h > 0) { // mesetas y escalones de roca dura
      const f = this.radius / (first * 0.8); noise(x * f + 31, y * f, z * f, this.seed + 71);
      const k = smooth(-0.15, 0.3, nv) * smooth(0, 0.15, h) * this.mesa, t = h / 0.42 + nv * 0.7, i = Math.floor(t), e = t - i;
      h += k * 0.42 * (smooth(0.38, 0.62, e) - e) * 0.9;
    }
    if (this.craters) for (let s = Math.min(first * 1.6, this.radius * 0.3); s > 0.006 && s * 0.25 > spacing; s *= 0.37) h += this.crater(x, y, z, s, this.craters * smooth(0.25, 0.5, s * 0.25 / spacing * 0.5));
    for (const p of this.flats) {
      const c = x * p.dir[0] + y * p.dir[1] + z * p.dir[2];
      if (c < p.cos) continue;
      const d = Math.hypot(x - p.dir[0], y - p.dir[1], z - p.dir[2]) * this.radius;
      h = p.h + (h - p.h) * smooth(p.r, p.r * 5.5, d);
    }
    return h;
  }
  /** Altura de lo que se pisa: suelo o superficie del mar */
  ground(x, y, z, spacing) { const h = this.height(x, y, z, spacing); return this.sea ? Math.max(h, this.level(x, y, z)) : h; }
  /** Nivel del agua en un lugar: 0, salvo en las cuencas cerradas */
  level(x, y, z) {
    if (!this.dry) return 0;
    const { w, h } = this.dem; let u = Math.atan2(z, -x) / (2 * Math.PI); if (u < 0) u += 1;
    return LEVEL[this.dry[Math.min(h - 1, Math.floor(Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI * h)) * w + Math.floor(u * w) % w]];
  }
  /** ¿Hay agua en la superficie? */
  water(x, y, z) { return this.sea && this.height(x, y, z) <= this.level(x, y, z); }

  /** Malla de una celda del cubo. Posiciones respecto de su centro, en km. */
  chunk(face, level, ix, iy) {
    const n = SEG, R = this.radius, size = 2 / 2 ** level, a0 = -1 + ix * size, b0 = -1 + iy * size, spacing = R * Math.PI / 2 / 2 ** level / n;
    const mid = faceDir(face, a0 + size / 2, b0 + size / 2, [0, 0, 0]), hm = this.ground(...mid, spacing), center = mid.map((c) => c * (R + hm));
    const m = n + 3, P = new Float64Array(m * m * 3), H = new Float64Array(m * m), d = [0, 0, 0];
    let lo = Infinity, hi = -Infinity;
    for (let j = 0, i = 0; j < m; j++) for (let k = 0; k < m; k++, i++) {
      faceDir(face, a0 + size * (k - 1) / n, b0 + size * (j - 1) / n, d);
      const h = this.height(d[0], d[1], d[2], spacing), L = this.sea ? this.level(d[0], d[1], d[2]) : 0, g = this.sea ? Math.max(h, L) : h;
      H[i] = L < -9 ? Math.max(h, 0) + 0.05 : h - L; lo = Math.min(lo, g); hi = Math.max(hi, g);
      P[i * 3] = d[0] * (R + g) - center[0]; P[i * 3 + 1] = d[1] * (R + g) - center[1]; P[i * 3 + 2] = d[2] * (R + g) - center[2];
    }
    const pos = new Float32Array(VERTS * 3), nor = new Int16Array(VERTS * 4), uv = new Float32Array(VERTS * 2), alt = new Float32Array(VERTS);
    let u0 = Math.atan2(mid[2], -mid[0]) / (2 * Math.PI), radius = 0;
    if (u0 < 0) u0 += 1;
    const put = (o, k, j, drop) => {
      const i = (j + 1) * m + k + 1, X = P[i * 3], Y = P[i * 3 + 1], Z = P[i * 3 + 2];
      const ax = P[i * 3 + 3] - P[i * 3 - 3], ay = P[i * 3 + 4] - P[i * 3 - 2], az = P[i * 3 + 5] - P[i * 3 - 1];
      const q = (i + m) * 3, r = (i - m) * 3, bx = P[q] - P[r], by = P[q + 1] - P[r + 1], bz = P[q + 2] - P[r + 2];
      let mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx; const l = 32767 / Math.hypot(mx, my, mz); mx *= l; my *= l; mz *= l;
      const wx = X + center[0], wy = Y + center[1], wz = Z + center[2], len = Math.hypot(wx, wy, wz), s = drop / len;
      pos[o * 3] = X - wx * s; pos[o * 3 + 1] = Y - wy * s; pos[o * 3 + 2] = Z - wz * s;
      nor[o * 4] = mx; nor[o * 4 + 1] = my; nor[o * 4 + 2] = mz;
      let u = Math.atan2(wz, -wx) / (2 * Math.PI); u -= Math.round(u - u0);
      uv[o * 2] = u; uv[o * 2 + 1] = 1 - Math.acos(Math.max(-1, Math.min(1, wy / len))) / Math.PI;
      alt[o] = H[i]; radius = Math.max(radius, Math.hypot(X, Y, Z) + drop);
    };
    let o = 0;
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) put(o++, k, j, 0);
    const skirt = spacing * 3 + R * (1 - Math.cos(size * Math.PI / 4 / n)) * 4; // faldón: tapa las grietas entre niveles
    for (let e = 0; e < 4; e++) for (let k = 0; k <= n; k++) put(o++, e === 0 ? k : e === 1 ? n : e === 2 ? n - k : 0, e === 0 ? 0 : e === 1 ? k : e === 2 ? n : n - k, skirt);
    return { center, pos, nor, uv, alt, lo, hi, radius, rocks: spacing < FINEST * 2.05 ? this.rocks(face, level, ix, iy, P, H, m, spacing, center) : null };
  }
  /** Piedras sueltas: posición, giro y tamaño (matrices 4×4 por columnas) */
  rocks(face, level, ix, iy, P, H, m, spacing, center) {
    const near = this.flats.find((f) => Math.hypot(center[0] - f.dir[0] * (this.radius + f.h), center[1] - f.dir[1] * (this.radius + f.h), center[2] - f.dir[2] * (this.radius + f.h)) < f.r + 0.2);
    const out = [], list = [], count = Math.round(130 * this.stones() * (spacing / FINEST) ** 2);
    for (let i = 0; i < count; i++) {
      const r = (k) => hash(ix * 31 + face, iy * 17 + level, i, this.seed + 900 + k), a = 1 + r(0) * SEG, b = 1 + r(1) * SEG, k = Math.floor(a), j = Math.floor(b), q = j * m + k, f = a - k, g = b - j;
      if (this.sea && H[q] < 0.002) continue;
      const at = (c) => (P[q * 3 + c] * (1 - f) + P[q * 3 + 3 + c] * f) * (1 - g) + (P[(q + m) * 3 + c] * (1 - f) + P[(q + m) * 3 + 3 + c] * f) * g;
      if (near && Math.hypot(...[0, 1, 2].map((c) => at(c) + center[c] - near.dir[c] * (this.radius + near.h))) < near.r * 0.75) continue; // la base está limpia
      const s = 0.00012 + 0.0011 * r(2) ** 7 + 0.0002 * r(6), w = r(3) * 6.283, x = r(4) * 6.283, cw = Math.cos(w), sw = Math.sin(w), cx = Math.cos(x), sx = Math.sin(x), t = s * (0.55 + 0.5 * r(5));
      list.push([s, cw * s, sw * s, 0, 0, -sw * cx * s, cw * cx * s, sx * s, 0, sw * sx * t, -cw * sx * t, cx * t, 0, at(0), at(1), at(2), 1]);
    }
    list.sort((a, b) => b[0] - a[0]); // de mayor a menor: de lejos se dibujan solo las primeras
    for (const [, ...m4] of list) out.push(...m4);
    return new Float32Array(out);
  }
  stones() { return 0.35 + this.craters * 0.65; }
}

/** Índices comunes a todas las celdas */
export function chunkIndex() {
  const n = SEG, w = n + 1, out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i; out.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  for (let e = 0, s = w * w; e < 4; e++, s += w) for (let k = 0; k < n; k++) {
    const at = (t) => (e === 0 ? t : e === 1 ? t * w + n : e === 2 ? n * w + n - t : (n - t) * w), a = at(k), b = at(k + 1);
    out.push(a, s + k, b, b, s + k, s + k + 1);
  }
  return new Uint16Array(out);
}

export const SOILS = { regolito: 0, arena: 1, roca: 2, pasto: 3, olas: 4, lomas: 5 };
/** Texturas repetibles (una capa por tipo de suelo, más el oleaje y las lomas que se ven de lejos): tono, normal XY y altura */
export function groundTextures(size = 512) {
  const n = size * size, out = new Uint8Array(n * 4 * 6), wrap = (a, p) => ((a % p) + p) % p;
  const per = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), H = (a, b) => hash(wrap(a, p), wrap(b, p), p, s);
    return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; };
  const fbm = (X, Y, p, s, oct, gain) => { let v = 0, a = 0.5; for (let k = 0; k < oct; k++, p *= 2, a *= gain) v += a * (per(X * p, Y * p, p, s + k) - 0.5); return v; };
  /** Puntos en celdas: distancia a los dos más cercanos y azar del primero */
  const cell = (X, Y, p, s) => { const x = X * p, y = Y * p, i0 = Math.floor(x), j0 = Math.floor(y); let a = 9, b = 9, id = 0; for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const I = wrap(i, p), J = wrap(j, p), d = Math.hypot(x - i - 0.15 - 0.7 * hash(I, J, p, s), y - j - 0.15 - 0.7 * hash(I, J, p, s + 1)); if (d < a) { b = a; a = d; id = hash(I, J, p, s + 2); } else if (d < b) b = d; } return [a, b, id]; };
  const swell = Array.from({ length: 64 }, (_, i) => { const k = 3 + 44 * (i / 64) ** 1.6, a = 0.9 + 2.3 * ((i * 0.618034) % 1 - 0.5), kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)); return [kx * 2 * Math.PI, ky * 2 * Math.PI, (i * 0.754878 % 1) * 6.283, 0.26 / (4 + Math.hypot(kx, ky)) ** 1.1]; });
  const kinds = [
    (X, Y) => { const s0 = fbm(X, Y, 5, 40, 7, 0.56), w = fbm(X, Y, 32, 48, 4, 0.6); let s = s0; for (const [p, amt] of [[23, 0.3], [61, 0.2]]) { const [d, , id] = cell(X + w * 0.5 / p, Y - w * 0.5 / p, p, 3), r = 0.34 * id ** 4 * (1 + 1.1 * w); if (d < r) s = Math.max(s, s * 0.5 + amt * r * (1.1 - (d / r) ** 3) + 0.12 * w); } return s; }, // polvo con piedritas irregulares
    (X, Y) => { const w = fbm(X, Y, 3, 60, 4, 0.5) * 1.5, t = Y * 22 + X * 4 + w * 3.2, r = t - Math.floor(t); return 0.08 * (r < 0.7 ? r / 0.7 : (1 - r) / 0.3) * (0.55 + per(X * 4, Y * 4, 4, 66)) + 0.5 * w * 0.5 + 0.03 * (per(X * 256, Y * 256, 256, 67) - 0.5); }, // médanos chicos, con la cara de sotavento más empinada
    (X, Y) => { const w = fbm(X, Y, 4, 80, 4, 0.5) * 0.12, [a, b, id] = cell(X + w, Y - w, 7, 83), [c, d, ie] = cell(X - w, Y + w, 19, 87); return 0.2 * (id - 0.5) - 0.13 * Math.max(0, 1 - (b - a) / 0.1) * (0.2 + id) + 0.1 * (ie - 0.5) - 0.05 * Math.max(0, 1 - (d - c) / 0.16) + 0.75 * fbm(X, Y, 8, 90, 6, 0.62); }, // bloques fracturados
    (X, Y) => { const [a, , id] = cell(X, Y, 26, 100), [c, , ie] = cell(X, Y, 61, 104); return 0.2 * Math.max(0, 0.75 - a) * (0.4 + id) + 0.16 * Math.max(0, 0.7 - c) * (0.4 + ie) + 0.55 * fbm(X, Y, 6, 108, 6, 0.6); }, // matas
    (X, Y) => { let s = 0; for (const [kx, ky, p, a] of swell) s += a * (2 * Math.exp(Math.sin(X * kx + Y * ky + p) - 1) - 0.93); return s; }, // olas de cresta afilada
    (X, Y) => { let v = 0, a = 0.42; for (let k = 0, p = 4; k < 7; k++, p *= 2, a *= 0.52) v += a * (0.5 - Math.abs(2 * per(X * p, Y * p, p, 120 + k) - 1)); return v * 0.8; }, // lomas y cárcavas
  ];
  for (let L = 0, o = 0; L < 6; L++) {
    const h = new Float32Array(n), at = (x, y) => h[wrap(y, size) * size + wrap(x, size)], k = [0.032, 0.036, 0.03, 0.04, 0.16, 0.034][L];
    for (let i = 0; i < n; i++) h[i] = kinds[L]((i % size) / size, Math.floor(i / size) / size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
      const gx = (at(x - 1, y) - at(x + 1, y)) * size * k, gy = (at(x, y - 1) - at(x, y + 1)) * size * k, l = 1 / Math.sqrt(1 + gx * gx + gy * gy), v = at(x, y);
      out[o] = Math.max(0, Math.min(255, 128 + v * 330)); out[o + 1] = 127.5 + 127.5 * gx * l; out[o + 2] = 127.5 + 127.5 * gy * l; out[o + 3] = Math.max(0, Math.min(255, 110 + v * 400));
    }
  }
  return out;
}
