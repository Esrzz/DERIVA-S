// SpaceMaps: la ruta más corta al destino, los desvíos y lo que se cruza en el camino. Sin gráficos, para poder probarlo.
import { Vector3 } from 'three';
import { avoid, berth } from './autopilot.js';

/**
 * Ruta de la nave al destino, con distancias en km.
 * pos: lugar de la nave (UPos) · target: destino · bodies: cuerpos del sistema · sun: su estrella, o null
 * Devuelve {total, marks: [{km, kind: 'desvio' | 'orbita', name}]} ordenadas por distancia.
 * El desvío usa la misma cuenta que el piloto automático; la órbita marca dónde se cruza el camino de un planeta.
 */
export function routeTo(pos, target, bodies, sun = null) {
  const dir = target.upos.sub(pos, new Vector3()), total = dir.length(), marks = []; if (!(total > 0)) return { total: 0, marks }; dir.divideScalar(total); const around = target.kind === 'body' ? target.influence || target.radius * 20 : 0;
  for (const b of bodies) { if (b === target || b === sun) continue; b.upos.sub(pos, _v); const km = _v.dot(dir); if (km <= 0 || km > total) continue; if (avoid(_d.copy(dir), _v, berth(b), total)) marks.push({ km, kind: 'desvio', name: b.name }); }
  if (sun) {
    sun.upos.sub(pos, _v); const a = _v.dot(dir), miss = _v.lengthSq() - a * a; if (sun !== target && a > 0 && a < total && avoid(_d.copy(dir), _v, berth(sun), total)) marks.push({ km: a, kind: 'desvio', name: sun.name });
    for (const p of bodies) { // una órbita es, vista desde lejos, una esfera del radio que tiene hoy el planeta
      if (p.isMoon || p === target || p === sun || !p.upos || p.kind !== 'body' || p.label === 'Planeta enano') continue; const R = p.upos.sub(sun.upos, _d).length(), h = R * R - miss; if (h <= 0) continue;
      for (const km of [a - Math.sqrt(h), a + Math.sqrt(h)]) if (km > total * 0.01 && km < total - Math.max(around, total * 0.01)) marks.push({ km, kind: 'orbita', name: p.name });
    }
  }
  return { total, marks: marks.sort((x, y) => x.km - y.km) };
}
/** Días que tardaría una nave sin motor entre dos órbitas circulares (órbita de Hohmann). r1, r2: km a la estrella · gm: km³/s² */
export const coastDays = (r1, r2, gm) => Math.PI * Math.sqrt(((r1 + r2) / 2) ** 3 / gm) / 86400;
/** Cuánto se corre la ruta, en metros hacia la derecha, para pasar a los t segundos de camino. rocks: las del radar · way: 1 derecha, -1 izquierda, 0 lo que convenga */
export function bend(rocks, size, t, way = 0) {
  let out = 0; for (const r of rocks) { if (!r.hit) continue; const d = (r.x < 0 ? -1 : 1) * Math.hypot(r.x, r.y || 0), side = way || (d > 0 ? -1 : 1), need = r.r + size + 40 + side * d, u = (t - r.t) / 7, x = side * Math.max(0, need) * Math.exp(-u * u); if (Math.abs(x) > Math.abs(out)) out = x; } return out;
}
/** Indicación principal: {icon: 'recto' | 'der' | 'izq' | 'arriba' | 'abajo' | 'vuelta' | 'llegada' | 'roca', text, more}. m: datos de main.js · mapModel */
export function guide(m) {
  const rock = m.rocks.filter((r) => r.hit && r.t > 0).sort((a, b) => a.t - b.t)[0];
  if (rock && rock.t < 45) { const s = `${Math.ceil(rock.t)} s`; return { icon: 'roca', text: `Roca en ${s}`, more: m.auto ? 'La nave toma un desvío' : rock.t < 15 ? m.tip || 'Corré la nave' : 'Preparate para esquivar' }; }
  if (!m.target) return { icon: 'recto', text: 'Sin destino', more: 'Elegí uno con Tab o en el mapa' };
  if (m.still) return { icon: m.arrived ? 'llegada' : 'recto', text: m.arrived || 'Ruta lista', more: m.arrived ? m.target : m.place || '' };
  if (m.arrived) return { icon: 'llegada', text: m.arrived, more: m.target };
  if (m.aim && m.aim.ang > 0.12) { const g = Math.round(m.aim.ang * 57.3 / 5) * 5 || 5, w = m.aim.ang > 2.4 ? 'vuelta' : Math.abs(m.aim.x) > Math.abs(m.aim.y) ? (m.aim.x > 0 ? 'der' : 'izq') : m.aim.y > 0 ? 'arriba' : 'abajo'; return { icon: w, text: w === 'vuelta' ? 'Date vuelta' : `Girá ${{ der: 'a la derecha', izq: 'a la izquierda', arriba: 'hacia arriba', abajo: 'hacia abajo' }[w]}`, more: `${g}° hasta la ruta` }; }
  const next = m.marks.find((k) => k.kind === 'desvio'); if (next) return { icon: 'recto', text: `Desvío: ${next.name}`, more: 'La ruta lo rodea' };
  return { icon: 'recto', text: 'Seguí derecho', more: rock ? `Desvío por una roca, en ${Math.ceil(rock.t)} s` : m.rocks.some((r) => r.t > 0) ? 'Hay rocas cerca, ninguna en la ruta' : 'Camino libre' };
}
const _v = new Vector3(), _d = new Vector3();
