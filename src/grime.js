// Ruido y suciedad en común para el casco, el interior, las sondas y el traje.
import * as THREE from 'three';

const PI = Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), seed = (n) => { let s = n * 7919 + 17; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** Ruido que se repite sin costura, en cuatro capas: R manchas en varias escalas · G grano fino · B rayones · A óxido y salpicaduras */
function make() {
  const n = 256, d = new Uint8Array(n * n * 4), s = (t) => t * t * (3 - 2 * t);
  const layer = (c, k) => { const rnd = seed(k), v = Float32Array.from({ length: c * c }, rnd), f = new Float32Array(n * n); for (let y = 0; y < n; y++) { const w = y * c / n, j = Math.floor(w), b = s(w - j), j0 = j * c, j1 = (j + 1) % c * c; for (let x = 0; x < n; x++) { const u = x * c / n, i = Math.floor(u), a = s(u - i), i1 = (i + 1) % c; f[y * n + x] = (v[j0 + i] * (1 - a) + v[j0 + i1] * a) * (1 - b) + (v[j1 + i] * (1 - a) + v[j1 + i1] * a) * b; } } return f; };
  const L4 = layer(4, 3), L8 = layer(8, 5), L16 = layer(16, 7), L32 = layer(32, 11), L64 = layer(64, 13), L128 = layer(128, 17), scr = new Float32Array(n * n), rnd = seed(23);
  for (let i = 0; i < 90; i++) { let x = rnd() * n, y = rnd() * n; const a = (rnd() - 0.5) * 1.1 + (rnd() < 0.25 ? PI / 2 : 0), L = 10 + rnd() * 70, w = 0.35 + rnd() * 0.65, bend = (rnd() - 0.5) * 0.006; for (let t = 0; t < L; t += 0.5) { const q = a + bend * t; x += Math.cos(q) * 0.5; y += Math.sin(q) * 0.5; const o = ((y | 0) & 255) * n + ((x | 0) & 255); scr[o] = Math.max(scr[o], w * Math.min(1, 4 * t / L, 4 * (1 - t / L))); } }
  for (let i = 0; i < n * n; i++) { const m = L4[i] * 0.3 + L8[i] * 0.3 + L16[i] * 0.22 + L32[i] * 0.18, blot = Math.abs(L8[i] - 0.5) * 0.9 + Math.abs(L16[i] - 0.5) * 0.6 + Math.abs(L32[i] - 0.5) * 0.5; d[i * 4] = clamp((m - 0.5) * 1.7 + 0.5, 0, 1) * 255; d[i * 4 + 1] = clamp((L64[i] * 0.45 + L128[i] * 0.4 + rnd() * 0.15 - 0.5) * 1.3 + 0.5, 0, 1) * 255; d[i * 4 + 2] = scr[i] * 255; d[i * 4 + 3] = clamp(blot * 1.35, 0, 1) * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}
let one = null;
/** La textura, una sola para todo el juego: no hay que liberarla */
export const grime = () => (one ||= make());
