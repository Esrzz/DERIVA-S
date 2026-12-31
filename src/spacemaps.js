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
/**
 * Cuánto se corre la ruta para pasar a los t segundos de camino, en metros: [derecha, arriba].
 * rocks: las del radar · dir: {x, y} hacia dónde se esquiva; null aleja de cada roca por el lado más corto
 */
export function bend(rocks, size, t, dir = null, out = [0, 0]) {
  let most = 0; out[0] = out[1] = 0; for (const r of rocks) {
    if (!r.hit) continue; const y = r.y || 0, off = Math.hypot(r.x, y); let dx = off > 1 ? -r.x / off : 1, dy = off > 1 ? -y / off : 0; const l = dir ? Math.hypot(dir.x, dir.y) : 0; if (l > 0.01) { dx = dir.x / l; dy = dir.y / l; }
    const along = r.x * dx + y * dy, free = r.r + size + 40, u = (t - r.t) / 7, k = Math.max(0, along + Math.sqrt(Math.max(0, free * free - off * off + along * along))) * Math.exp(-u * u); if (k > most) { most = k; out[0] = dx * k; out[1] = dy * k; }
  } return out;
}
/** De qué lado está algo respecto de la ruta: 'arriba a la derecha', 'abajo'… '' si está de frente. near: metros que todavía son "de frente" */
export function sideName(x, y, near = 0) { const d = Math.hypot(x, y); if (d <= near) return ''; const v = Math.abs(y) > d * 0.38 ? (y > 0 ? 'arriba' : 'abajo') : '', h = Math.abs(x) > d * 0.38 ? (x > 0 ? 'a la derecha' : 'a la izquierda') : ''; return `${v}${v && h ? ' ' : ''}${h}`; }

// La vista de viaje es una cámara atrás, arriba y a la derecha de la nave, que mira hacia adelante: en diagonal se nota si la ruta sube o baja. Unidades de la escena: 100 = SEE segundos de camino
const HIGH = 26, BACK = 34, LONG = Math.hypot(HIGH, 72), FY = HIGH / LONG, FZ = 72 / LONG, F = 258, SKEW = -0.3;
export const VIEW = { x: 392, y: 141 };
/** Metros de costado → unidades, y segundos de camino → profundidad. Se comprimen para que entre lo cercano y lo lejano */
export const wide = (m) => (Math.min(900, m) / 900) ** 0.6 * 50, deep = (t) => (t < 0 ? t * 2 : (t / 80) ** 0.8 * 100);
/** Punto de la escena → pantalla. out: {x, y, k: píxeles por unidad} */
export function project(x, y, z, out = {}) { const h = y - HIGH, d = z + BACK, far = Math.max(8, d * FZ - h * FY); out.k = F / far; out.x = VIEW.x + (x + z * SKEW) * out.k; out.y = VIEW.y - (h * FZ + d * FY) * out.k; return out; }
/** Algo a (x, y) metros de la ruta y t segundos adelante → pantalla. flat: su sombra en el plano de la ruta */
export function place(x, y, t, flat = false, out = {}) { const m = Math.hypot(x, y), k = m > 0.01 ? wide(m) / m : 0; return project(x * k, flat ? 0 : y * k, deep(t), out); }
/** Indicación principal: {icon: 'recto' | 'der' | 'izq' | 'arriba' | 'abajo' | 'vuelta' | 'llegada' | 'roca', text, more}. m: datos de main.js · mapModel */
export function guide(m) {
  const rock = m.rocks.filter((r) => r.hit && r.t > 0).sort((a, b) => a.t - b.t)[0];
  if (rock && rock.t < 45) { const s = `${Math.ceil(rock.t)} s`; return { icon: 'roca', text: `Roca en ${s}`, more: m.auto ? `La nave la esquiva${m.dir ? ` ${toward(m.dir)}` : ''}` : rock.t < 15 ? m.tip || 'Corré la nave' : `Viene ${from(rock)}` }; }
  if (!m.target) return { icon: 'recto', text: 'Sin destino', more: 'Elegí uno con Tab o en el mapa' };
  if (m.still) return { icon: m.arrived ? 'llegada' : 'recto', text: m.arrived || 'Ruta lista', more: m.arrived ? m.target : m.place || '' };
  if (m.arrived) return { icon: 'llegada', text: m.arrived, more: m.target };
  if (m.aim && m.aim.ang > 0.12) { const g = Math.round(m.aim.ang * 57.3 / 5) * 5 || 5, w = m.aim.ang > 2.4 ? 'vuelta' : Math.abs(m.aim.x) > Math.abs(m.aim.y) ? (m.aim.x > 0 ? 'der' : 'izq') : m.aim.y > 0 ? 'arriba' : 'abajo'; return { icon: w, text: w === 'vuelta' ? 'Date vuelta' : `Girá ${{ der: 'a la derecha', izq: 'a la izquierda', arriba: 'hacia arriba', abajo: 'hacia abajo' }[w]}`, more: `${g}° hasta la ruta` }; }
  const next = m.marks.find((k) => k.kind === 'desvio'); if (next) return { icon: 'recto', text: `Desvío: ${next.name}`, more: 'La ruta lo rodea' };
  return { icon: 'recto', text: 'Seguí derecho', more: rock ? `Desvío por una roca, en ${Math.ceil(rock.t)} s` : m.rocks.some((r) => r.t > 0) ? 'Hay rocas cerca, ninguna en la ruta' : 'Camino libre' };
}
const from = (r) => { const s = sideName(r.x, r.y || 0, r.r * 0.35); return s ? `de ${s.replace(/^a la/, 'la')}` : 'de frente'; }, toward = (d) => { const s = sideName(d.x, d.y); return /^a la/.test(s) ? `por ${s.slice(2)}` : `por ${s}`; };
const _v = new Vector3(), _d = new Vector3();
