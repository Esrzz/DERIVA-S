// SpaceMaps en la pantalla central de la cabina: vista general de la ruta y vista de viaje, con las rocas y los desvíos.
import { bend, deep, guide, place, project, VIEW } from './spacemaps.js';
import { SEE } from './rocks.js';
import { con, dist } from './format.js';

const FONT = '"Segoe UI", sans-serif', PI = Math.PI, W = 512, H = 288;
const BACK = '#0e141a', GRID = '#18222b', ROUTE = '#38b8ea', EDGE = '#0c3d52', GRAY = '#66737f', TEXT = '#eef3f6', DIM = '#a3b0ba', BAD = '#ff7a5c', PIN = '#ffb454', CARD = 'rgb(20 28 36 / .92)';
const TOP = 100, ROAD = 1.9, END = project(0, 0, 100).x, line = (y) => END - (TOP - y) * 0.47; // hasta dónde llega el tramo con rocas, medio ancho de la ruta y cómo sigue hacia el horizonte
const TONE = Array.from({ length: 9 }, (_, i) => { const u = (i - 4) / 4, a = [56, 184, 234], b = u > 0 ? [196, 240, 255] : [16, 84, 116]; return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * Math.abs(u) * 0.9)).join(' ')})`; }); // la ruta: clara donde sube, oscura donde baja
const _p = {}, _q = {}, _w = [0, 0], _rocks = [], near = (a, b) => b.t - a.t;
/** Nave de la vista 3D: vértices (derecha, arriba, adelante) y caras de atrás hacia adelante */
const HULL = [[0, 0, 5.2], [-3.4, 0, -3.2], [3.4, 0, -3.2], [0, 1.7, -2.2]], FACES = [[0, 1, 2, '#8d9aa5'], [1, 2, 3, '#b9c4cc'], [0, 1, 3, '#ffffff'], [0, 2, 3, '#dfe6ea']], _h = HULL.map(() => ({}));

export class SpaceMaps {
  /** canvas: de 1024×576; se dibuja en una grilla de 512×288 */
  constructor(canvas) { this.x = canvas.getContext('2d'); this.k = canvas.width / W; }
  text(t, x, y, size, color = TEXT, { bold = false, align = 'left', max = 200, halo = false } = {}) { const c = this.x; c.font = `${bold ? '600 ' : ''}${size}px ${FONT}`; c.textAlign = align; if (halo) { c.strokeStyle = BACK; c.lineWidth = 5; c.lineJoin = 'round'; c.strokeText(t, x, y, max); } c.fillStyle = color; c.fillText(t, x, y, max); c.textAlign = 'left'; }
  wrap(t, x, y, size, color, max, n = 3) { const c = this.x; c.font = `${size}px ${FONT}`; const rows = ['']; for (const w of String(t).split(' ')) { const i = rows.length - 1, s = rows[i] ? `${rows[i]} ${w}` : w; if (rows[i] && rows.length < n && c.measureText(s).width > max) rows.push(w); else rows[i] = s; } rows.forEach((r, i) => this.text(r, x, y + i * size * 1.22, size, color, { max })); }
  path(list, color, width, dash = null) { const c = this.x; c.strokeStyle = color; c.lineWidth = width; c.lineCap = c.lineJoin = 'round'; c.setLineDash(dash || []); c.beginPath(); for (const [x, y] of list) c.lineTo(x, y); c.stroke(); c.setLineDash([]); }
  route(list) { this.path(list, EDGE, 13); this.path(list, ROUTE, 8); }
  ship(x, y, a) { const c = this.x; c.save(); c.translate(x, y); c.fillStyle = 'rgb(56 184 234 / .25)'; c.beginPath(); c.arc(0, 0, 19, 0, 7); c.fill(); c.rotate(a); c.fillStyle = '#fff'; c.strokeStyle = BACK; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  /** Marca del destino: un rombo con pie */
  pin(x, y) { const c = this.x; c.fillStyle = PIN; c.strokeStyle = BACK; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 10, y - 15); c.lineTo(x, y - 29); c.lineTo(x + 10, y - 15); c.closePath(); c.stroke(); c.fill(); c.fillStyle = BACK; c.beginPath(); c.arc(x, y - 15, 3.4, 0, 7); c.fill(); }
  rock(x, y, r, id, color) { const c = this.x; c.fillStyle = color; c.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI + id, q = r * (0.88 + 0.12 * Math.sin(id * 3.1 + i * 2.3)); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); }
  icon(what, x, y) {
    const c = this.x; c.save(); c.translate(x, y); if (what === 'roca') { this.rock(0, 0, 15, 2, BAD); c.restore(); return; } if (what === 'llegada') { this.pin(0, 15); c.restore(); return; }
    c.rotate({ der: PI / 2, izq: -PI / 2, abajo: PI }[what] || 0); c.strokeStyle = TEXT; c.lineWidth = 6; c.lineCap = c.lineJoin = 'round'; c.beginPath(); if (what === 'vuelta') { c.moveTo(9, 14); c.lineTo(9, -4); c.arc(0, -4, 9, 0, PI, true); c.lineTo(-9, 10); c.moveTo(-16, 4); c.lineTo(-9, 12); c.lineTo(-2, 4); } else { c.moveTo(0, 15); c.lineTo(0, -14); c.moveTo(-10, -4); c.lineTo(0, -14); c.lineTo(10, -4); } c.stroke(); c.restore();
  }
  card(x, y, w, h) { const c = this.x; c.fillStyle = CARD; c.beginPath(); c.roundRect(x, y, w, h, 10); c.fill(); }
  /** m: datos de main.js · mapModel. alert: aviso que tapa el pie */
  draw(m, alert) {
    const c = this.x; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.fillStyle = BACK; c.fillRect(0, 0, W, H); if (!m) return this.text('SpaceMaps', 14, 26, 19, DIM, { bold: true });
    if (!((m.preview || m.still || !m.target) && this.overview(m, alert))) this.travel(m, alert);
    if (m.nova) this.nova(m.nova); if (alert) this.alert(alert);
  }
  /** Vista general: el sistema desde arriba con la ruta marcada. Devuelve false si no hay un mapa útil */
  overview(m, alert) {
    const C = m.chart; if (!C) return false; const at = Math.hypot(C.ship.x, C.ship.y), G = m.arrived ? null : C.target, goal = G ? Math.hypot(G.x, G.y) : 0, far = Math.max(at, goal, G ? 0 : at * 1.6) * 1.12; if (!(far > 0)) return false;
    const coast = !m.nova && m.coast, c = this.x, X = 340, Y = 144, R = 134, put = (p) => { const r = Math.hypot(p.x, p.y), k = r ? Math.sqrt(r / far) * R / r : 0; return [X + p.x * k, Y - p.y * k]; }, s = put(C.ship), t = G && put(G); if (t && Math.hypot(t[0] - s[0], t[1] - s[1]) < 26) return false;
    const seen = C.bodies.map((b) => [b, Math.hypot(b.x, b.y)]).filter(([, r]) => r < far * 1.15); c.lineWidth = 1.5; for (const [, r] of seen) { c.strokeStyle = '#24313c'; c.beginPath(); c.arc(X, Y, Math.sqrt(r / far) * R, 0, 7); c.stroke(); }
    c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(X, Y, 7, 0, 7); c.fill();
    if (t) {
      const L = Math.hypot(t[0] - s[0], t[1] - s[1]), n = [-(t[1] - s[1]) / L, (t[0] - s[0]) / L], mid = [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2], out = Math.sign((mid[0] - X) * n[0] + (mid[1] - Y) * n[1]) || 1;
      if (m.coast) { const q = []; for (let i = 0; i <= 24; i++) { const u = i / 24, w = Math.sin(u * PI) * Math.min(60, L * 0.34) * out; q.push([s[0] + (t[0] - s[0]) * u + n[0] * w, s[1] + (t[1] - s[1]) * u + n[1] * w]); } this.path(q, '#3d4852', 6); }
      const line = [], stop = m.marks.filter((k) => k.kind === 'desvio'); for (let i = 0; i <= 40; i++) { const u = i / 40, p = put({ x: C.ship.x + (C.target.x - C.ship.x) * u, y: C.ship.y + (C.target.y - C.ship.y) * u }); let w = 0; for (const k of stop) w = Math.max(w, 13 * Math.exp(-(((u - k.km / m.total) / 0.08) ** 2))); line.push([p[0] + n[0] * w * out, p[1] + n[1] * w * out]); } this.route(line);
    }
    for (const [b] of seen) { const p = put(b), same = t && b.name === C.target.name, here = Math.hypot(p[0] - s[0], p[1] - s[1]) < 16; if (same) continue; c.fillStyle = '#8fa1ae'; c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.fill(); if (p[0] > 200 || p[1] > 60) this.text(b.name, p[0] + (p[0] > 430 ? -10 : 10), p[1] + (here ? 24 : 6), 16, DIM, { halo: true, max: 90, align: p[0] > 430 ? 'right' : 'left' }); }
    this.ship(...s, t ? Math.atan2(t[0] - s[0], s[1] - t[1]) : 0); if (t) { this.pin(...t); this.text(m.target, t[0] + (t[0] > 400 ? -14 : 14), t[1] - 12, 20, TEXT, { bold: true, halo: true, max: 110, align: t[0] > 400 ? 'right' : 'left' }); }
    this.text('SpaceMaps', 14, 26, 19, DIM, { bold: true }); if (alert) return true;
    if (!t) { this.card(8, 214, 190, 66); this.text(m.arrived || 'Sin destino', 20, 241, 21, TEXT, { bold: true, max: 168 }); this.text(m.arrived ? m.target : m.place || 'Elegí uno con Tab', 20, 267, 18, DIM, { max: 168 }); return true; }
    const h = 72 + (coast ? 30 : 0); this.card(8, 280 - h, 200, h); c.fillStyle = ROUTE; c.fillRect(18, 294 - h, 5, 46); this.text(m.eta || dist(m.km), 32, 308 - h, 24, TEXT, { bold: true, max: 168 }); this.text(`Más rápida, ${dist(m.km)}`, 32, 332 - h, 17, DIM, { max: 168 }); if (coast) { c.fillStyle = GRAY; c.fillRect(18, 252, 5, 18); this.text(`Sin motor: ${m.coast} (*)`, 32, 267, 17, DIM, { max: 168 }); }
    return true;
  }
  /** Línea en perspectiva entre dos puntos de la escena */
  edge(x, y, z, X, Y, Z) { const c = this.x; project(x, y, z, _p); project(X, Y, Z, _q); c.beginPath(); c.moveTo(_p.x, _p.y); c.lineTo(_q.x, _q.y); c.stroke(); }
  /** La nave en 3D, vista de atrás. aim: hacia dónde queda la ruta desde la proa */
  craft(aim) {
    const c = this.x, l = aim ? Math.hypot(aim.x, aim.y) || 1 : 1, g = aim ? Math.min(1.1, aim.ang) : 0, yaw = aim ? -aim.x / l * g : 0, pitch = aim ? -aim.y / l * g : 0, a = Math.cos(yaw), b = Math.sin(yaw), e = Math.cos(pitch), f = Math.sin(pitch);
    project(0, 0, 0, _p); c.fillStyle = 'rgb(56 184 234 / .25)'; c.beginPath(); c.ellipse(_p.x, _p.y, 34, 13, 0, 0, 7); c.fill();
    HULL.forEach(([x, y, z], i) => { const Y = y * e + z * f, Z = z * e - y * f; project(x * a + Z * b, Y + 1.2, Z * a - x * b, _h[i]); }); c.strokeStyle = BACK; c.lineWidth = 1.2; c.lineJoin = 'round';
    for (const [i, j, k, color] of FACES) { c.fillStyle = color; c.beginPath(); c.moveTo(_h[i].x, _h[i].y); c.lineTo(_h[j].x, _h[j].y); c.lineTo(_h[k].x, _h[k].y); c.closePath(); c.fill(); c.stroke(); }
  }
  /** Tramo de la ruta como una cinta, de lejos a cerca. flat: su sombra en el plano */
  road(m, S, flat) {
    const c = this.x; c.lineWidth = 1; let x = 0, y = 0, w = 0; for (let t = SEE; t >= 0; t -= 2) {
      bend(m.rocks, S, t, m.dir, _w); place(_w[0], _w[1], t, flat, _p); const W_ = (flat ? ROAD + 0.7 : ROAD) * _p.k; if (t < SEE) { c.fillStyle = c.strokeStyle = flat ? EDGE : TONE[4 + Math.max(-4, Math.min(4, Math.round(_w[1] / 16)))]; c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(_p.x + W_, _p.y); c.lineTo(_p.x - W_, _p.y); c.closePath(); c.fill(); c.stroke(); } x = _p.x; y = _p.y; w = W_;
    }
  }
  /** Vista de viaje en 3D: la nave abajo, el destino al fondo. Un minuto largo de camino en detalle y el resto comprimido hasta el horizonte.
   *  Cada roca lleva un poste hasta el plano de la ruta: muestra si viene por arriba o por abajo */
  travel(m, alert) {
    const c = this.x, G = guide(m), S = m.size || 14; c.strokeStyle = '#253440'; c.lineWidth = 1.5; for (let i = -5; i <= 5; i++) this.edge(i * 13, 0, -8, i * 13, 0, 100); for (const s of [0, 15, 30, 60, SEE]) { const z = deep(s); this.edge(-65, 0, z, 65, 0, z); if (s && s < SEE) { project(0, 0, z, _p); this.text(`${s} s`, 506, _p.y - 3, 13, '#5d6b76', { align: 'right' }); } }
    if (m.target) {
      const far = (km) => TOP - 8 - Math.sqrt(Math.min(1, km / m.total)) * 40; let last = 1e9, n = 0; const kinks = [];
      for (const k of m.marks) { const y = far(k.km); if (k.kind === 'desvio') { if (kinks.length < 2) kinks.push([y, k.name]); continue; } if (n > 1 || last - y < 17) continue; last = y; n++; c.strokeStyle = '#46586a'; c.lineWidth = 2; c.setLineDash([5, 5]); c.beginPath(); c.arc(line(y), y + 420, 420, -PI / 2 - 0.36, -PI / 2 + 0.36); c.stroke(); c.setLineDash([]); this.text(k.name, 506, y + 20, 14, DIM, { align: 'right', max: 110, halo: true }); }
      const bent = m.rocks.some((r) => r.hit), way = [[END, TOP + 1]]; for (let y = TOP - 2; y > 42; y -= 3) { let w = 0; for (const [q] of kinks) w = Math.max(w, 18 * Math.exp(-(((y - q) / 8) ** 2))); way.push([line(y) - w, y]); }
      if (bent) { c.setLineDash([2, 7]); c.strokeStyle = GRAY; c.lineWidth = 3; c.lineCap = 'round'; this.edge(0, 0, 0, 0, 0, 100); c.setLineDash([]); } if (kinks.length) this.path([[END, TOP], [line(44), 44]], GRAY, 3, [2, 7]);
      this.path(way, EDGE, 7); this.path(way, ROUTE, 4); this.road(m, S, true); this.road(m, S, false);
      if (bent) { c.strokeStyle = 'rgb(56 184 234 / .5)'; c.lineWidth = 1.5; for (let t = 3; t < SEE; t += 3) { bend(m.rocks, S, t, m.dir, _w); if (Math.abs(_w[1]) < 12) continue; place(_w[0], _w[1], t, false, _p); place(_w[0], _w[1], t, true, _q); c.beginPath(); c.moveTo(_p.x, _p.y); c.lineTo(_q.x, _q.y); c.stroke(); } }
      for (const [y, name] of kinks) { c.fillStyle = PIN; c.beginPath(); c.arc(line(y) + 4, y, 7, 0, 7); c.fill(); this.text(`Desvío: ${name}`, line(y) + 18, y + 6, 15, TEXT, { halo: true, max: 130 }); }
      this.pin(line(44), 44); this.text(m.target, line(44) + 18, 30, 21, TEXT, { bold: true, halo: true, max: 130 });
    }
    _rocks.length = 0; for (const r of m.rocks) _rocks.push(r); _rocks.sort(near); let shipped = false, used = 1e9; const ship = () => { shipped = true; this.craft(m.aim && m.target && !m.still ? m.aim : null); };
    for (const r of _rocks) {
      if (r.t < 0 && !shipped) ship(); place(r.x, r.y, r.t, true, _q); place(r.x, r.y, r.t, false, _p); const { x, y, k } = _p, q = Math.max(4, Math.min(26, (1.6 + r.r * 0.05) * k)), color = r.hit ? BAD : '#7d8a94'; if (x < 196 || x > W + 10 || y > H + 20) continue; c.globalAlpha = r.hit && r.t > 0 ? Math.max(0.55, r.show) : r.show;
      c.strokeStyle = color; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(_q.x, _q.y); c.stroke(); c.beginPath(); c.ellipse(_q.x, _q.y, q * 0.8, q * 0.3, 0, 0, 7); c.stroke(); this.rock(x, y, q, r.id, color);
      if (r.t > 0 && r.hit && Math.abs(used - y) >= 18) { used = y; const left = r.x > -4; this.text(`Roca, ${Math.ceil(r.t)} s`, x + (left ? q + 8 : -q - 8), y + 6, 17, BAD, { bold: true, halo: true, align: left ? 'left' : 'right', max: 120 }); } c.globalAlpha = 1;
    }
    if (!shipped) ship();
    c.fillStyle = CARD; c.fillRect(0, 0, 194, H); this.text('SpaceMaps', 14, 26, 19, DIM, { bold: true }); if (m.nova) return; this.icon(G.icon, 34, 66); this.wrap(G.text, 62, 62, 21, TEXT, 126, 2); this.wrap(G.more, 14, 124, 18, DIM, 172, 3);
    if (!m.target || alert) return; this.text(m.eta || dist(m.km), 14, 224, 28, ROUTE, { bold: true, max: 172 }); this.text(m.eta ? dist(m.km) : '', 14, 250, 18, DIM, { max: 172 }); this.text(m.auto ? 'Piloto automático' : m.hits > 1 ? `${m.hits} rocas en la ruta` : 'Ruta más rápida', 14, 274, 16, DIM, { max: 172 });
  }
  /** Nova se asoma en el mapa cuando cambia algo de la ruta */
  nova({ face, text, k }) { const c = this.x; c.save(); c.globalAlpha = k; c.translate(-24 * (1 - k), 0); this.card(8, 34, 200, 168); if (face) c.drawImage(face, 72, 37, 72, 72); this.wrap(text, 18, 126, 18, TEXT, 178, 4); c.restore(); }
  /** Aviso al pie, en hasta dos renglones */
  alert(t) { const c = this.x; c.font = `600 28px ${FONT}`; const rows = ['']; for (const w of String(t).split(' ')) { const n = rows[rows.length - 1], s = n ? `${n} ${w}` : w; if (n && rows.length < 2 && c.measureText(s).width > 456) rows.push(w); else rows[rows.length - 1] = s; } const h = 16 + rows.length * 32; c.fillStyle = '#b8331b'; c.fillRect(0, H - h, W, h); rows.forEach((r, i) => this.text(r, W / 2, H - h + 34 + i * 32, 28, '#fff', { bold: true, align: 'center', max: 480 })); }
}
