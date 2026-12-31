import { extendCatalog } from './companions.js';

const get = async (name) => {
  const r = await fetch(`data/${name}`);
  if (!r.ok) throw new Error(`Falta public/data/${name}. Ejecutá: npm run data`);
  return r;
};

export async function loadCatalog() {
  const [bin, txt, exo, solar, small, meta, clusters] = await Promise.all([
    get('stars.bin').then((r) => r.arrayBuffer()), get('stars.txt').then((r) => r.text()),
    get('exoplanets.json').then((r) => r.json()), get('solar.json').then((r) => r.json()),
    get('small.bin').then((r) => r.arrayBuffer()), get('meta.json').then((r) => r.json()), get('clusters.json').then((r) => r.json()),
  ]);
  const raw = new Float32Array(bin);
  const n = raw.length / 5;
  const pos = new Float32Array(n * 3), mag = new Float32Array(n), temp = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos.set(raw.subarray(i * 5, i * 5 + 3), i * 3);
    mag[i] = raw[i * 5 + 3];
    temp[i] = raw[i * 5 + 4];
  }
  const names = [], spect = [];
  for (const line of txt.split('\n')) {
    const [a, b] = line.split('\t');
    names.push(a); spect.push((b || '').trim());
  }
  const lower = names.map((s) => s.toLowerCase());
  let last = null;
  return extendCatalog({
    n, pos, mag, temp, names, spect, lower, exo, solar, small: new Float32Array(small), meta, clusters,
    /** Estrella más cercana a p (años luz) */
    nearest(p) {
      const { n, pos } = this;
      // Mientras la segunda más cercana de la última búsqueda no pueda haberle ganado, la respuesta es la misma
      if (last) { const j = last.idx * 3, d = Math.hypot(pos[j] - p.x, pos[j + 1] - p.y, pos[j + 2] - p.z); if (d <= last.next - Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)) return { idx: this.twin.get(last.idx) ?? last.idx, dist: d }; }
      let best = Infinity, next = Infinity, idx = 0;
      for (let i = 0, j = 0; i < n; i++, j += 3) {
        const dx = pos[j] - p.x, dy = pos[j + 1] - p.y, dz = pos[j + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < best) { next = best; best = d; idx = i; } else if (d < next) next = d;
      }
      last = { idx, next: Math.sqrt(next), x: p.x, y: p.y, z: p.z }; return { idx: this.twin.get(idx) ?? idx, dist: Math.sqrt(best) };
    },
  });
}
