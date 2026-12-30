// Arma las mallas del terreno fuera del hilo principal, para no trabar el juego.
import { Relief, decodeRelief, fillGaps, basins, groundTextures } from './relief.js';
import { geography, flatMap, PREVIEW, FULL } from './geography.js';

let relief = null, world = 0;
/** Relieve de un mundo: medido (url), generado (geo) o medido con huecos que se completan con lo generado */
async function prepare({ id, url, spec, geo }) {
  try {
    const g = geo && geography(geo, url ? PREVIEW : FULL);
    if (url) {
      const r = await fetch(url); if (!r.ok) throw new Error(`no se pudo bajar (${r.status})`);
      spec.dem = await decodeRelief(await r.arrayBuffer());
      if (g) fillGaps(spec.dem, flatMap(g.dem));
      if (spec.sea) spec.dry = basins(spec.dem);
    } else Object.assign(spec, { dem: g.dem, rug: g.rug });
    const r = new Relief(spec), paint = url ? null : { a: g.a, b: g.b, n: g.n, range: g.range, kind: g.kind };
    postMessage({ type: 'ready', id, dem: r.dem, rug: r.rug, dry: r.dry, heights: r.flats.map((f) => f.h), paint }, [r.dem.data.buffer, (r.rug.v || r.rug).buffer, ...(paint ? [g.a.buffer, g.b.buffer] : [])]);
  } catch (e) { postMessage({ type: 'failed', id, why: e.message }); }
}
onmessage = ({ data: m }) => {
  if (m.type === 'world') { world = m.world; relief = new Relief(m.spec); return; }
  if (m.type === 'prepare') return prepare(m);
  if (m.type === 'paint') { const { a, b, n, range, kind } = geography(m.geo, PREVIEW); return postMessage({ type: 'ready', id: m.id, a, b, n, range, kind }, [a.buffer, b.buffer]); }
  if (m.type === 'texture') { const t = groundTextures(); return postMessage({ type: 'texture', t }, [t.buffer]); }
  if (m.world !== world) return postMessage({ type: 'skip', key: m.key, world: m.world });
  const c = relief.chunk(m.face, m.level, m.x, m.y);
  postMessage({ type: 'chunk', key: m.key, world, c }, [c.pos.buffer, c.nor.buffer, c.uv.buffer, c.alt.buffer, ...(c.rocks ? [c.rocks.buffer] : [])]);
};
