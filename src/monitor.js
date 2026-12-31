// Pantallas de a bordo: el lector que lleva el astronauta, los dos monitores del costado de la cabina y la radio táctil.
import { CanvasTexture, SRGBColorSpace } from 'three';
import { MACH, ROOMS, LINES, S, floorOf, floorName, levelOf, colOf, realX } from './deck.js';
import { place, what } from './faults.js';
import { GOODS } from './resources.js';
import { HAUL } from './works.js';
import { cargoOf, useful } from './plano.js';
import { fmt, dist, speed, con, mins, kwh as energy } from './format.js';

const FONT = '"Segoe UI", sans-serif', INK = '#ffc479', DIM = '#a08b6c', COLD = '#9fd8ea', BAD = '#ff7a5c', OK = '#8fd09b', LINE_C = { cable: '#ffb454', cano: '#7cc4e6', tubo: '#e8e4da' };
/** Lo que puede mostrar cada monitor lateral */
export const PAGES = { mapa: 'Mapa', viaje: 'Viaje', sondas: 'Sondas', carga: 'Depósito', energia: 'Energía', nave: 'Nave', radar: 'Radar', video: 'YouTube', chat: 'Chat con Nova', avisos: 'Avisos' };
/** Lugar del video en su monitor cuando se ven los botones, en partes del ancho y del alto: [x0, y0, x1, y1]. Sin botones lo ocupa entero */
export const VIDEO = [0.16, 0.145, 0.84, 0.82];
const TUBE = ['anterior', 'atras', 'pausa', 'adelante', 'siguiente', 'menos', 'mas'];
/** Botón del reproductor en ese punto del monitor; '' si no hay ninguno */
export const tubeKey = (u, v) => (v < 0.86 ? '' : TUBE[Math.min(6, Math.max(0, Math.floor(u * 7)))]);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const turnPage = (page, step) => { const l = Object.keys(PAGES); return l[(Math.max(0, l.indexOf(page)) + step + l.length) % l.length]; };

/** Un lienzo con lo justo para escribir y dibujar barras */
class Pad {
  constructor(w, h) { this.c = document.createElement('canvas'); this.w = this.c.width = w; this.h = this.c.height = h; this.x = this.c.getContext('2d'); this.tex = new CanvasTexture(this.c); this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 8; this.tex.generateMipmaps = true; }
  clear() { this.x.fillStyle = '#0a0b0d'; this.x.fillRect(0, 0, this.w, this.h); this.tex.needsUpdate = true; }
  text(t, x, y, size, color = DIM, { max = this.w - x - 16, bold = false, align = 'left' } = {}) { const c = this.x; c.fillStyle = color; c.font = `${bold ? '600 ' : ''}${size}px ${FONT}`; c.textAlign = align; c.fillText(t, x, y, max); c.textAlign = 'left'; }
  /** Texto en hasta n renglones; devuelve dónde sigue */
  wrap(t, x, y, size, color, n = 2, max = this.w - x - 16) {
    const c = this.x; c.font = `${size}px ${FONT}`; const rows = ['']; for (const w of String(t).split(' ')) { const i = rows.length - 1, s = rows[i] ? `${rows[i]} ${w}` : w; if (rows[i] && rows.length < n && c.measureText(s).width > max) rows.push(w); else rows[i] = s; }
    rows.forEach((r, i) => this.text(r, x, y + i * size * 1.25, size, color, { max })); return y + rows.length * size * 1.25;
  }
  bar(v, x, y, w, h, color = INK) { const c = this.x; c.fillStyle = '#2a251d'; c.fillRect(x, y, w, h); c.fillStyle = color; c.fillRect(x, y, w * Math.min(1, Math.max(0, v || 0)), h); }
  /** Curva de los últimos valores, de 0 a top */
  plot(list, top, x, y, w, h, color) { const c = this.x; c.strokeStyle = '#2a251d'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x, y + h * i / 2); c.lineTo(x + w, y + h * i / 2); c.stroke(); } if (list.length < 2) return; c.strokeStyle = color; c.lineWidth = 3; c.beginPath(); list.forEach((v, i) => c.lineTo(x + w * (1 - (list.length - 1 - i) / (LONG - 1)), y + h * (1 - Math.min(1, Math.max(0, v / (top || 1)))))); c.stroke(); }
}
const LONG = 60;

// ------------------------------------------------------------------ lector de mano
/**
 * Qué mide el lector según lo que tiene adelante: {name, big, unit, k: 0..1 o null, color, note, bad}.
 * Sin nada adelante mide el aire, la temperatura y la energía de la nave: {rows}
 */
export function measure(craft, r, aim) {
  const D = craft.deck, m = aim?.item !== undefined && aim.item !== null ? (typeof aim.item === 'object' ? aim.item : D.get(aim.item)) : null, M = m && MACH[m.kind], sick = m && D.faults.find((f) => f.item === m.id);
  if (m && !M.stair) {
    const out = (name, big, k, note, bad = false, color = INK) => ({ id: `m${m.id}`, name: M.name, what: name, big, k, note: sick ? what(D, sick) : note, bad: bad || !!sick, color });
    if (M.use) { const k = r.k[m.id] || 0, why = r.why[m.id] || ''; return m.mode === 'off' ? out('Trabajo', 'Apagada', 0, 'No gasta energía') : out('Trabajo', `${fmt(k * 100, 0)} %`, k, why || `Gasta ${fmt(M.use * k, 0)} kW`, !!why && k < 0.995 && !/^(En espera|Tanque|Sin sondas)/.test(why), OK); }
    if (M.store) { const w = r.bat[m.id] || 0; return out('Carga', `${fmt((m.kwh || 0) / M.store * 100, 0)} %`, (m.kwh || 0) / M.store, w > 0.5 ? `Entran ${fmt(w, 0)} kW` : w < -0.5 ? `Salen ${fmt(-w, 0)} kW` : 'En reposo', false, OK); }
    if (M.gen) { const n = D.joined(m, 'cable').map((i) => r.nets[i]).filter(Boolean), load = n.reduce((a, x) => a + x.load, 0), cap = n.reduce((a, x) => a + x.supply, 0) || M.gen; return out('Entrega', `${fmt(load, 0)} kW`, load / cap, n.length ? `Puede dar ${fmt(cap, 0)} kW` : 'No tiene ningún cable', !n.length); }
    if (m.kind === 'valvula') return out('Combustible', `${fmt(craft.fuel, 1)} t`, craft.fuel / craft.spec.fuel, `De ${fmt(craft.spec.fuel, 0)} t`, craft.fuel < craft.spec.fuel * 0.15, COLD);
    if (m.kind === 'o2') return out('Oxígeno', mins(craft.air), craft.o2 / craft.spec.o2, `${fmt(craft.o2, 0)} kg en el tanque`, craft.o2 < craft.spec.o2 * 0.2, COLD);
    if (m.kind === 'silo') return out('Guardado', `${fmt(craft.load, 1)} t`, craft.load / craft.spec.hold, `Entran ${fmt(craft.spec.hold, 0)} t`, craft.load > craft.spec.hold * 0.98);
    if (m.kind === 'boca') { const l = D.links(m)[0]; return out('Espera en el módulo', craft.wait < 1 ? `${fmt(craft.wait * 1000, 0)} kg` : `${fmt(craft.wait, 1)} t`, craft.wait / craft.spec.bay, l.ok ? r.haul ? 'Pasando al depósito' : craft.wait > 1e-6 ? 'Depósito lleno' : 'Unido al depósito' : l.why, !l.ok); }
  }
  if (aim?.tile) for (const l of ['cable', 'cano', 'tubo']) for (const h of aim.high ? [2] : [0, -1]) {
    const key = `${aim.tile[0]},${aim.tile[1]}${h ? `,${h}` : ''}`; if (!D.lines[l].has(key)) continue; const n = D.nets(l).get(key), name = LINES[l].name, id = `${l}${n}`; if (n === undefined || !useful(D, l, n)) return { id, name, what: 'Señal', big: 'Nada', k: 0, note: 'No une nada', bad: true, color: LINE_C[l] };
    if (l === 'cable') { const x = r.nets[n], cap = x.supply + (x.extra || 0); return { id, name, what: 'Pasan', big: `${fmt(x.load, 0)} kW`, k: x.load / (cap || 1), note: `De ${fmt(cap, 0)} kW`, bad: x.load > cap * 0.99 && x.load > 0, color: LINE_C.cable }; }
    let flow = 0; const ends = D.grid(l)[n].ends; for (const m of new Set(ends.map((e) => e.m))) for (const e of D.links(m)) if (e.line === l && e.net === n && e.ok && e.dir === 'out') { const T = r.rec[m.id]?.out || {}; for (const g in T) if (e.res === g || (e.res === '#out' && GOODS[g].kind !== 'gas')) flow += T[g] * (r.k[m.id] || 0); }
    if (!flow) for (const m of new Set(ends.map((e) => e.m))) for (const e of D.links(m)) if (e.line === l && e.net === n && e.ok && e.dir === 'in') { const T = r.rec[m.id]?.in || {}; for (const g in T) if (e.res === g || (e.res === '#in' && GOODS[g].kind !== 'gas')) flow += T[g] * (r.k[m.id] || 0); }
    const g = D.grid(l)[n], bay = l === 'tubo' && g.bay && g.silo; if (bay) flow += r.haul || 0; const what = new Set([...cargoOf(D, l, n, r.rec), ...(bay ? Object.keys(craft.bay) : [])].map((g) => GOODS[g]?.name).filter(Boolean));
    return { id, name, what: 'Pasan por minuto', big: `${fmt(flow * 1000, flow > 0.1 ? 0 : 1)} kg`, k: flow * 1000 / (bay ? HAUL * 1000 : LINES[l].cap), note: [...what].join(', ') || 'Vacío', bad: false, color: LINE_C[l] };
  }
  const load = r.load, sup = r.supply; return { id: 'aire', name: aim?.room || 'Nave', rows: [['Oxígeno', mins(craft.air), craft.o2 / craft.spec.o2, craft.o2 < craft.spec.o2 * 0.2, COLD], ['Temperatura', `${fmt(craft.temp, 0)} °C`, (craft.temp - 10) / 50, craft.temp > 45, OK], ['Energía', `${fmt(load, 0)} de ${fmt(sup, 0)} kW`, load / (sup || 1), sup > 0 && load > sup * 0.98, INK]] };
}
export class Scanner extends Pad {
  constructor() { super(392, 336); this.past = []; this.id = ''; this.t = 0; }
  /** s: {craft, r, aim, fault: {name, d} | null} */
  draw(s, now) {
    const m = measure(s.craft, s.r, s.aim); if (m.id !== this.id) { this.id = m.id; this.past = []; } this.clear(); this.text(m.name, 18, 42, 30, INK, { bold: true, max: 330 }); this.x.fillStyle = Math.floor(now * 2) % 2 ? OK : '#22372a'; this.x.fillRect(362, 24, 14, 14); const foot = s.fault ? 288 : 336;
    if (m.rows) m.rows.forEach(([n, v, k, bad, color], i) => { const y = 82 + i * (foot - 78) / 3; this.text(n, 18, y + 6, 26); this.text(v, 374, y + 6, 28, bad ? BAD : INK, { align: 'right', bold: true, max: 210 }); this.bar(k, 18, y + 20, 356, 18, bad ? BAD : color); });
    else { this.past.push(m.k); if (this.past.length > LONG) this.past.shift(); this.text(m.what, 18, 78, 25); this.text(m.big, 18, 136, 58, m.bad ? BAD : INK, { bold: true }); this.bar(m.k, 18, 154, 356, 18, m.bad ? BAD : m.color); this.plot(this.past, 1, 18, 188, 356, foot - 188 - 44, m.bad ? BAD : m.color); this.text(m.note, 18, foot - 13, 24, m.bad ? BAD : DIM); }
    if (s.fault) { this.x.fillStyle = '#b8331b'; this.x.fillRect(0, 288, 392, 48); this.text(`${s.fault.name}${s.fault.d === null ? '' : ` a ${fmt(s.fault.d, 0)} m`}`, 18, 321, 25, '#fff', { bold: true, max: 356 }); }
  }
}

// ------------------------------------------------------------------ monitores del costado
const HEAD = 62;
export class Monitor extends Pad {
  constructor() { super(720, 450); this.past = []; }
  /** w: datos del juego (main.js · board) */
  draw(page, w, hover) {
    this.clear(); const c = this.x; c.fillStyle = '#17191d'; c.fillRect(0, 0, this.w, HEAD); (this[page] || this.nave).call(this, w, hover); if (page === 'video' && w.tube.on && !w.tube.panel) return; // el video ocupa toda la pantalla
    this.text(PAGES[page] || PAGES.nave, this.w / 2, 43, 32, INK, { bold: true, align: 'center', max: 400 }); for (const s of [-1, 1]) { const x = s < 0 ? 0 : this.w - 92, on = hover === s; c.fillStyle = on ? INK : '#262a31'; c.fillRect(x, 0, 92, HEAD); c.strokeStyle = on ? '#17120a' : INK; c.lineWidth = 5; c.beginPath(); c.moveTo(x + 46 - s * 8, 16); c.lineTo(x + 46 + s * 8, 31); c.lineTo(x + 46 - s * 8, 46); c.stroke(); }
  }
  row(y, name, value, color = INK, size = 27) { this.text(name, 26, y, size, DIM, { max: 400 }); this.text(value, this.w - 26, y, size, color, { align: 'right', bold: true, max: 290 }); }
  /** Charla con Nova, de abajo hacia arriba. w.chat: {log, busy, offer, key, yes} */
  chat(w) {
    const C = w.chat, c = this.x, max = 560, size = 25, step = 32, foot = this.h - 58; let y = foot - 18; if (!C.log.length) this.none('Preguntale lo que quieras: distancias, cómo está la nave, qué música poner…');
    for (let i = C.log.length - 1; i >= 0 && y > HEAD; i--) {
      const m = C.log[i]; if (m.who === 'juego') continue; const me = m.who === 'vos', rows = ['']; c.font = `${size}px ${FONT}`; for (const p of m.text.split(' ')) { const s = rows.at(-1) ? `${rows.at(-1)} ${p}` : p; if (rows.at(-1) && c.measureText(s).width > max) rows.push(p); else rows[rows.length - 1] = s; }
      if (m.link) rows.push(m.link.replace(/^https:\/\/www\./, '')); y -= rows.length * step; rows.forEach((r, j) => { const Y = y + j * step + size; if (Y > HEAD + size) this.text(r, me ? this.w - 26 : 26, Y, size, me ? DIM : m.link && j === rows.length - 1 ? COLD : INK, { max, align: me ? 'right' : 'left' }); }); y -= 14;
    }
    c.fillStyle = '#17191d'; c.fillRect(0, foot, this.w, 58); this.text(C.busy ? 'Nova está pensando…' : C.offer ? `¿Lo hago? ${C.key} para responder` : `${C.key} o un clic acá para escribir`, this.w / 2, this.h - 20, 25, C.offer ? INK : DIM, { align: 'center', max: 660 });
  }
  none(t) { this.wrap(t, 26, 130, 28, DIM, 4); }

  mapa(w) {
    const M = w.map?.(); if (!M) return this.none('Sin mapa del espacio entre estrellas.'); const c = this.x, X = this.w / 2, Y = (this.h + HEAD) / 2, far = Math.max(...M.bodies.map((b) => Math.hypot(b.x, b.y)), 1), near = Math.max(1, Math.min(...M.bodies.map((b) => Math.hypot(b.x, b.y)))), L = Math.log(far / near) || 1, at = (p) => { const d = Math.hypot(p.x, p.y) || 1e-9, k = d < near ? 0.14 * d / near : 0.14 + 0.86 * Math.min(1.04, Math.log(d / near) / L); return [X + p.x / d * k * 330, Y - p.y / d * k * 178]; };
    c.strokeStyle = '#33302a'; c.lineWidth = 2; for (const b of M.bodies) { const k = 0.14 + 0.86 * Math.log(Math.hypot(b.x, b.y) / near) / L; c.beginPath(); c.ellipse(X, Y, k * 330, k * 178, 0, 0, 7); c.stroke(); } c.fillStyle = '#ffe2a0'; c.beginPath(); c.arc(X, Y, 9, 0, 7); c.fill();
    const me = at(M.ship), to = M.target && at(M.target); if (to) { c.strokeStyle = INK; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(...me); c.lineTo(...to); c.stroke(); c.setLineDash([]); }
    for (const b of M.bodies) { const [x, y] = at(b), on = b.name === M.target?.name; c.fillStyle = on ? INK : COLD; c.beginPath(); c.arc(x, y, on ? 9 : 6, 0, 7); c.fill(); this.text(b.name, x, y - 13, 21, on ? INK : DIM, { align: 'center', max: 130, bold: on }); }
    c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(me[0], me[1], 14, 0, 7); c.stroke(); this.text('Tu nave', me[0], me[1] + 36, 22, '#fff', { align: 'center', max: 120, bold: true });
  }
  viaje(w) {
    const t = w.trip; if (!t.name) return this.none('Sin destino. Elegí uno con Tab, o en el mapa.'); this.text(t.name, 26, 122, 46, INK, { bold: true }); this.row(182, 'Distancia', dist(t.d)); this.row(228, 'Velocidad', speed(t.v)); this.row(274, 'Se acerca a', t.close > 0 ? speed(t.close) : 'No se acerca', t.close > 0 ? INK : DIM); this.row(320, t.auto ? 'Llega en' : 'Piloto automático', t.auto || 'Apagado', t.auto ? INK : DIM); if (t.back) this.row(366, `Volver ${con('a', t.back.name)}`, t.back.ok ? 'El combustible alcanza' : t.back.text, t.back.ok ? OK : BAD); this.bar(w.craft.fuel / w.craft.spec.fuel, 26, 396, this.w - 52, 18, COLD);
  }
  sondas(w) {
    const l = w.fleet.list; if (!l.length) return this.none('Todavía no tenés sondas.'); l.slice(0, 5).forEach((d, i) => { const y = 106 + i * 68, out = d.phase !== 'nave'; this.row(y, d.name, w.where(d), d.cargo ? BAD : out ? INK : DIM, 25); this.bar(!out ? d.charge : d.phase === 'espera' ? 1 : d.t / d.plan[d.phase], 26, y + 14, this.w - 52, 12, out ? INK : OK); }); if (l.length > 5) this.text(`y ${l.length - 5} más`, 26, 440, 22);
  }
  carga(w) {
    const c = w.craft, l = Object.entries(c.cargo).filter(([, t]) => t > 1e-5).sort((a, b) => b[1] - a[1]), kg = (t) => (t >= 1 ? `${fmt(t, 2)} t` : `${fmt(t * 1000, t < 0.01 ? 1 : 0)} kg`), full = c.load > c.spec.hold * 0.98; this.row(106, c.wait > 0.0005 ? `Ocupado · ${kg(c.wait)} en el módulo de sonda` : 'Ocupado', `${fmt(c.load, 2)} de ${fmt(c.spec.hold, 0)} t`, full ? BAD : INK); this.bar(c.load / c.spec.hold, 26, 122, this.w - 52, 16, full ? BAD : INK);
    if (!l.length) return this.wrap('El depósito está vacío.', 26, 190, 27, DIM); const top = l[0][1]; l.slice(0, 7).forEach(([g, t], i) => { const y = 180 + i * 38; this.text(GOODS[g].name, 26, y, 25, DIM, { max: 230 }); this.bar(t / top, 270, y - 17, 270, 16, COLD); this.text(kg(t), this.w - 26, y, 25, INK, { align: 'right', bold: true, max: 140 }); }); if (l.length > 7) this.text(`y ${l.length - 7} más`, 26, 442, 20);
  }
  energia(w) {
    const r = w.r, c = w.craft, bat = c.deck.items.filter((m) => MACH[m.kind].store), kwh = bat.reduce((a, m) => a + (m.kwh || 0), 0), all = bat.reduce((a, m) => a + MACH[m.kind].store, 0), hard = r.load > r.supply * 0.98 && r.load > 0;
    this.text(`${fmt(r.load, 0)} kW`, 26, 128, 54, hard ? BAD : INK, { bold: true, max: 300 }); this.text(`en uso, de ${fmt(r.supply, 0)} kW`, this.w - 26, 126, 27, DIM, { align: 'right', max: 340 }); this.bar(r.load / (r.supply || 1), 26, 146, this.w - 52, 18, hard ? BAD : INK); this.plot(w.power, Math.max(r.supply, 1), 26, 186, this.w - 52, 120, INK);
    this.row(352, 'Baterías', all ? `${energy(kwh)} de ${energy(all)} kWh` : 'No hay', all ? INK : DIM); this.row(394, 'Temperatura', `${fmt(c.temp, 0)} °C`, c.temp > 45 ? BAD : INK); this.row(434, 'Oxígeno', mins(c.air), c.o2 < c.spec.o2 * 0.2 ? BAD : INK);
  }
  nave(w) {
    const D = w.craft.deck, c = this.x, R = D.rooms.map((r) => ({ r, x: colOf(r), y: r.j, k: floorOf(r) })), ks = [...new Set(R.map((q) => q.k))].sort((a, b) => b - a), x0 = Math.min(...R.map((q) => q.x)), x1 = Math.max(...R.map((q) => q.x)), y1 = Math.max(...R.map((q) => q.y)), y0 = Math.min(...R.map((q) => q.y));
    // de costado: la proa a la izquierda, y los pisos uno al lado del otro
    const nw = y1 - y0 + 1, nh = x1 - x0 + 1, wide = (this.w - 40) / ks.length, s = Math.min((wide - 24) / nw, (this.h - HEAD - 90) / nh, 116); ks.forEach((k, n) => {
      const ox = 20 + wide * n + (wide - nw * s) / 2, oy = HEAD + 40 + (this.h - HEAD - 80 - nh * s) / 2, at = (x, z) => [ox + ((z - 2) / S - y0 + 0.5) * s, oy + (x1 - realX(x) / S + 0.5) * s]; if (ks.length > 1) this.text(floorName(k), 20 + wide * (n + 0.5), HEAD + 32, 23, DIM, { align: 'center', max: wide - 10 });
      for (const q of R) if (q.k === k) { const X = ox + (q.y - y0) * s, Y = oy + (x1 - q.x) * s; c.fillStyle = '#1b2a38'; c.fillRect(X + 2, Y + 2, s - 4, s - 4); c.strokeStyle = '#7d8591'; c.lineWidth = 3; c.strokeRect(X + 2, Y + 2, s - 4, s - 4); if (s > 60) this.text(ROOMS[q.r.type].name.replace('Sala de ', ''), X + s / 2, Y + s - 11, 18, DIM, { align: 'center', max: s - 12 }); }
      for (const m of D.items) if (levelOf(m.x) === k) { const M = MACH[m.kind], [x, y] = at(m.x, m.z), z = s / 11, why = w.r.why[m.id]; c.fillStyle = !M.use ? '#5b6570' : m.mode === 'off' ? '#5b6570' : (w.r.k[m.id] || 0) > 0.01 ? OK : /^(En espera|Tanque|Sin sondas)/.test(why || '') ? INK : BAD; c.fillRect(x - z, y - z, z * 2, z * 2); }
      for (const f of D.faults) { const [fx, fz] = place(D, f); if (levelOf(fx) !== k) continue; const [x, y] = at(fx, fz); c.strokeStyle = BAD; c.lineWidth = 5; c.beginPath(); c.arc(x, y, s / 6, 0, 7); c.stroke(); }
    }); const n = D.items.filter((m) => MACH[m.kind].use), on = n.filter((m) => (w.r.k[m.id] || 0) > 0.01).length; this.text(`${on} de ${n.length} máquinas trabajando${D.faults.length ? ` · ${D.faults.length} avería${D.faults.length > 1 ? 's' : ''}` : ''}`, this.w / 2, this.h - 16, 23, D.faults.length ? BAD : DIM, { align: 'center', max: this.w - 40 });
  }
  /** Lo que viene de frente: el aro es el lugar que ocupa la nave; lo que lo toca, choca */
  radar(w) {
    const R = w.rocks, c = this.x, X = 236, Y = (this.h + HEAD) / 2, K = 176 / 260, hurt = w.craft.hurt || 0; c.strokeStyle = '#33302a'; c.lineWidth = 2; for (const r of [90, 175, 260]) { c.beginPath(); c.arc(X, Y, r * K, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(X - 176, Y); c.lineTo(X + 176, Y); c.moveTo(X, Y - 176); c.lineTo(X, Y + 176); c.stroke();
    for (const r of R.list) { if (r.t < 0 || r.t > 25) continue; const d = Math.hypot(r.x, r.y), k = Math.min(1, 250 / (d || 1)), x = X + r.x * k * K, y = Y - r.y * k * K; c.fillStyle = r.hit ? BAD : '#8a7f6b'; c.globalAlpha = 0.45 + 0.55 * Math.max(0, 1 - r.t / 25); c.globalAlpha *= r.show; c.beginPath(); c.arc(x, y, Math.max(5, r.r * K), 0, 7); c.fill(); c.globalAlpha = 1; this.text(`${Math.ceil(r.t)} s`, x, y - Math.max(5, r.r * K) - 7, 20, r.hit ? BAD : DIM, { align: 'center', max: 70 }); }
    c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(X, Y, Math.max(9, (R.size || 14) * K), 0, 7); c.stroke();
    const x = 450; if (!R.on) { this.wrap('El radar trabaja en viaje, lejos de los mundos.', x, 150, 26, DIM, 4, 250); } else if (R.threat) { this.text(`${Math.ceil(R.threat)} s`, x, 170, 72, BAD, { bold: true }); this.wrap(R.auto ? 'Roca en la trayectoria. El piloto automático la esquiva' : `Roca en la trayectoria. ${R.tip}`, x, 215, 26, '#e8dcc6', 5, 250); } else { this.text('Camino libre', x, 150, 34, OK, { bold: true, max: 250 }); this.wrap(R.list.some((r) => r.hit) ? 'Hay una roca lejos, en la ruta. Mirala en SpaceMaps' : R.list.length ? 'Hay rocas cerca, ninguna en la ruta' : 'No se ve nada adelante', x, 190, 25, DIM, 3, 250); }
    this.text('Casco', x, 385, 25); this.text(`${fmt((1 - hurt) * 100, 0)} %`, this.w - 22, 385, 27, hurt > 0.5 ? BAD : INK, { align: 'right', bold: true, max: 140 }); this.bar(1 - hurt, x, 398, this.w - 22 - x, 16, hurt > 0.5 ? BAD : OK);
  }
  /** Marco del reproductor: el video va encima y los botones abajo */
  video(w, hover) {
    const t = w.tube, c = this.x, [a, b, d, e] = VIDEO; c.fillStyle = '#000'; c.fillRect(a * this.w, b * this.h, (d - a) * this.w, (e - b) * this.h); if (t.on && !t.panel) { c.fillRect(0, 0, this.w, this.h); return; } const msg = !t.has ? 'Tocá acá para poner tu lista de YouTube o YouTube Music' : t.error || (t.loading ? 'Conectando con YouTube…' : 'Tocá Reproducir'); this.wrap(msg, a * this.w + 24, 190, 30, t.error ? BAD : INK, 4, (d - a) * this.w - 48);
    this.text(clock(t.at), a * this.w / 2, 230, 24, INK, { align: 'center', max: 104 }); this.text(t.of ? clock(t.of) : '', a * this.w / 2, 262, 21, DIM, { align: 'center', max: 84 }); this.text('Volumen', this.w * (1 + d) / 2, 230, 21, DIM, { align: 'center', max: 84 }); this.text(`${t.vol} %`, this.w * (1 + d) / 2, 262, 24, INK, { align: 'center', max: 84 }); this.bar(t.of ? t.at / t.of : 0, a * this.w, 373, (d - a) * this.w, 7);
    const label = { atras: '−10 s', adelante: '+10 s', menos: 'Vol −', mas: 'Vol +' }, y0 = 386, h = 58, wd = this.w / 7; TUBE.forEach((k, i) => { const lit = hover === k, x = i * wd + 4, X = x + (wd - 8) / 2, Y = y0 + h / 2; c.fillStyle = lit ? INK : k === 'pausa' ? '#5a4526' : '#262a31'; c.fillRect(x, y0, wd - 8, h); c.fillStyle = lit ? '#17120a' : INK; if (label[k]) return this.text(label[k], X, Y + 9, 26, c.fillStyle, { align: 'center', bold: true, max: wd - 14 });
      if (k === 'pausa' && t.on) { c.fillRect(X - 13, Y - 16, 9, 32); c.fillRect(X + 4, Y - 16, 9, 32); return; } const s = k === 'anterior' ? -1 : 1; c.beginPath(); c.moveTo(X - 11 * s, Y - 16); c.lineTo(X + 12 * s, Y); c.lineTo(X - 11 * s, Y + 16); c.fill(); if (k !== 'pausa') c.fillRect(X + (s > 0 ? 13 : -18), Y - 16, 5, 32); });
  }
  avisos(w) { const l = w.alerts(); if (!l.length) return this.text('Todo en orden', this.w / 2, 260, 40, OK, { align: 'center', bold: true }); let y = 108; for (const a of l) { if (y > 410) break; this.x.fillStyle = a.bad ? BAD : INK; this.x.fillRect(26, y - 18, 10, 20); y = this.wrap(a.text, 50, y, 25, a.bad ? BAD : '#e8dcc6', 2, this.w - 76) + 14; } }
}

// ------------------------------------------------------------------ radio táctil
/** Zonas de la pantalla, en partes del ancho y del alto: [x0, y0, x1, y1] */
const KEYS = { atras: [0, 0.68, 0.25, 1], prender: [0.25, 0.68, 0.75, 1], tema: [0.75, 0.68, 1, 1], emisora: [0, 0, 1, 0.68] };
export const radioKey = (u, v) => Object.keys(KEYS).find((k) => { const [a, b, c, d] = KEYS[k]; return u >= a && u <= c && v >= b && v <= d; }) || '';
export class RadioPad extends Pad {
  constructor() { super(480, 340); }
  /** s: {on, dial, station, track, wave: 0..1 por barra} */
  draw(s, hover, press) {
    this.clear(); const c = this.x, T = s.tube; if (T) s = { on: T.on, dial: 1, at: 0, station: T.title || 'Tu lista', track: T.error || T.by || (T.loading ? 'Conectando…' : 'YouTube'), wave: [] }; if (T) { this.bar(T.of ? T.at / T.of : 0, 22, 186, 436, 10, COLD); this.text(`${clock(T.at)} de ${clock(T.of)}`, 22, 220, 22); }
    this.text(T ? 'YouTube' : 'Radio', 22, 42, 28, DIM); this.text(!s.dial ? 'Sin música' : T ? (s.on ? 'Suena' : 'En pausa') : s.on ? `Emisora ${s.at + 1} de ${s.dial}` : 'Apagada', 458, 42, 26, s.on ? OK : DIM, { align: 'right', max: 280 });
    if (!s.dial) this.wrap('Poné tus temas en la carpeta src/musica/radio', 22, 96, 30, INK, 3);
    else { this.text(s.station, 22, 98, 42, s.on ? INK : DIM, { bold: true, max: 436 }); this.text(T || s.on ? s.track || 'Cargando…' : 'Tocá Prender para escuchar', 22, 142, 28, s.on ? '#e8dcc6' : DIM, { max: 436 }); if (s.on) s.wave.forEach((v, i) => { const h = 4 + v * 56; c.fillStyle = COLD; c.fillRect(22 + i * 27.4, 218 - h, 20, h); }); }
    const key = (k, on) => { const [a, b, d, e] = KEYS[k], x = a * 480 + 5, y = b * 340 + 5, w = (d - a) * 480 - 10, h = (e - b) * 340 - 12, lit = press === k || hover === k; c.fillStyle = press === k ? '#fff' : hover === k ? INK : on ? '#5a4526' : '#262a31'; c.fillRect(x, y, w, h); c.fillStyle = c.strokeStyle = lit ? '#17120a' : INK; return [x + w / 2, y + h / 2]; }, tri = (x, y, s_) => { c.beginPath(); c.moveTo(x - 11 * s_, y - 17); c.lineTo(x + 13 * s_, y); c.lineTo(x - 11 * s_, y + 17); c.fill(); };
    let [x, y] = key('atras'); tri(x - 3, y, -1); c.fillRect(x - 22, y - 17, 6, 34); [x, y] = key('tema'); tri(x + 3, y, 1); c.fillRect(x + 16, y - 17, 6, 34); [x, y] = key('prender', s.on); this.text(T ? (s.on ? 'Pausar' : 'Seguir') : s.on ? 'Apagar' : 'Prender', x, y + 11, 32, press === 'prender' || hover === 'prender' ? '#17120a' : INK, { align: 'center', bold: true, max: 210 });
    if (hover === 'emisora' && (T ? T.dial : s.dial > 1)) this.text('Tocá para cambiar de emisora', 240, 224, 22, INK, { align: 'center' });
  }
}
