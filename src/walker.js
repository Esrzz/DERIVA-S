// El astronauta a pie: camina por la cubierta, choca con paredes y máquinas, mira cosas y construye. Metros, en coordenadas de cubierta.
import { MACH, S, HIGH } from './deck.js';
import { clamp } from './util.js';

export const EYE = 1.65, BODY = 0.27;
const WALL = 0.1, REACH = 2.6, FAR = 6; // hasta dónde llega la mano y la herramienta
/** Alto de cada equipo, para saber qué estás mirando */
const TALL = { puesto: 1.1, computadora: 1.9, cargador: 1.4, generador: 1.5, electro: 1.7, horno: 2.1, sabatier: 1.8, boca: 1.9, reactor: 2.4, valvula: 1.5, deposito: 2.5, compuerta: 0.9, o2: 2, taller: 1.6, impresora: 1.6, separador: 2.4, bateria: 1.7 };
const roomIn = (deck, x, z) => deck.room(Math.floor((x + S / 2) / S), Math.floor((z + 0.5) / S));
/** Cajas con las que se choca: [x0, z0, x1, z1] */
function boxes(deck, m) {
  if (m.kind === 'puesto') return [[-2.5, -0.5, 2.5, 0.6], [-0.36, 0.95, 0.36, 1.95]];
  if (m.kind === 'computadora') return [[m.x - 0.1, m.z - 0.5, m.x + 0.5, m.z + 0.5]];
  const t = deck.shape(m).tiles, xs = t.map((p) => p[0]), zs = t.map((p) => p[1]); return [[Math.min(...xs) - 0.46, Math.min(...zs) - 0.46, Math.max(...xs) + 0.46, Math.max(...zs) + 0.46]];
}

export class Walker {
  constructor() { this.on = false; this.x = 0; this.z = 2.6; this.yaw = 0; this.pitch = 0; this.vx = this.vz = 0; this.pace = 0; this.step = 0; this.tool = null; this.turned = 0; this.from = null; }
  save() { return { on: this.on, x: this.x, z: this.z, yaw: this.yaw }; }
  restore(o) { if (o) Object.assign(this, { on: !!o.on, x: +o.x || 0, z: Number.isFinite(o.z) ? o.z : 2.6, yaw: +o.yaw || 0, pitch: 0 }); }
  stand(x, z, yaw) { this.on = true; this.x = x; this.z = z; this.yaw = yaw; this.pitch = 0; this.vx = this.vz = 0; this.drop(); }
  drop() { this.tool = this.from = null; }
  look(dx, dy) { this.yaw -= dx * 0.0022; this.pitch = clamp(this.pitch - dy * 0.0022, -1.45, 1.45); }

  fits(deck, x, z) {
    const r = roomIn(deck, x, z); if (!r) return false;
    const u = x - S * r.i, v = z - S * r.j - 2, lim = S / 2 - WALL - BODY, sx = Math.abs(u) > lim, sz = Math.abs(v) > lim;
    if (sx && sz) return false;
    if (sx || sz) { const n = deck.room(r.i + (sx ? Math.sign(u) : 0), r.j + (sz ? Math.sign(v) : 0)); if (!n || !deck.opens(r, n) || Math.abs(sx ? v : u) > 0.7 - BODY + 0.05) return false; }
    for (const m of deck.items) {
      if (Math.abs(m.x - x) > 5 || Math.abs(m.z - z) > 5) continue;
      for (const [a, b, c, d] of boxes(deck, m)) if (Math.hypot(x - clamp(x, a, c), z - clamp(z, b, d)) < BODY) return false;
    }
    return true;
  }
  /** keys: teclas originales. Devuelve true si se movió */
  move(dt, deck, keys) {
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), n = Math.hypot(f, s) || 1, v = (keys.ShiftLeft ? 4.6 : 2.7) / n, c = Math.cos(this.yaw), q = Math.sin(this.yaw), k = 1 - Math.exp(-dt * 12);
    this.vx += ((s * c - f * q) * v - this.vx) * k; this.vz += ((-f * c - s * q) * v - this.vz) * k;
    if (!this.fits(deck, this.x, this.z)) this.free(deck);
    const x0 = this.x, z0 = this.z, parts = Math.ceil(Math.hypot(this.vx, this.vz) * dt / 0.08) || 1;
    for (let i = 0; i < parts; i++) {
      const x = this.x + this.vx * dt / parts, z = this.z + this.vz * dt / parts;
      if (this.fits(deck, x, z)) { this.x = x; this.z = z; } else if (this.fits(deck, x, this.z)) this.x = x; else if (this.fits(deck, this.x, z)) this.z = z; // desliza contra la pared
    }
    const d = Math.hypot(this.x - x0, this.z - z0); this.step += d; this.pace += (Math.min(1, d / Math.max(dt, 1e-3) / 2.7) - this.pace) * (1 - Math.exp(-dt * 8)); return d > 1e-5;
  }
  /** Quedó dentro de algo (una máquina nueva, una partida vieja): va al lugar libre más cercano */
  free(deck) {
    let best = null, bd = Infinity;
    for (const t of deck.walk()) { const [x, z] = t.split(',').map(Number), d = Math.hypot(x - this.x, z - this.z); if (d < bd && this.fits(deck, x, z)) { bd = d; best = [x, z]; } }
    if (best) [this.x, this.z] = best;
  }
  /** Ojos: posición con el vaivén del paso */
  eye(calm) { const a = calm ? 0 : this.pace; return [this.x, EYE + Math.sin(this.step * 4.2) * 0.022 * a, this.z]; }

  /** Qué se está mirando: {item} | {wall: {i, j, room}} | {tile: [x, z]}, con la distancia d. null si queda lejos */
  target(deck, far = this.tool ? FAR : REACH) {
    const [ex, ey, ez] = this.eye(true), cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp;
    for (let d = 0.15; d < far + 1; d += 0.06) {
      const x = ex + dx * d, y = ey + dy * d, z = ez + dz * d, r = roomIn(deck, x, z), near = Math.hypot(x - ex, z - ez) <= far;
      if (!near) return null;
      if (y <= 0) return r ? { tile: [Math.round(x), Math.round(z)], at: [x, z], d } : null;
      if (y > HIGH) return null;
      const was = roomIn(deck, x - dx * 0.06, z - dz * 0.06);
      if (!r || r !== was) {
        if (!was) return null; const i = r ? r.i : Math.floor((x + S / 2) / S), j = r ? r.j : Math.floor((z + 0.5) / S), side = i !== was.i ? z - S * was.j - 2 : x - S * was.i;
        if (!r || !deck.opens(was, r) || Math.abs(side) > 0.7 || y > 2.1) return { wall: { i, j, room: was, side }, d };
      }
      const hit = deck.itemAt(Math.round(x), Math.round(z));
      if (hit && y < (TALL[hit.kind] || 1.5) && boxes(deck, hit).some(([a, b, c, e]) => x > a && x < c && z > b && z < e)) return { item: hit, at: [x, z], d };
    }
    return null;
  }
  /** Baldosa que corresponde a una línea: la apuntada o, si es una máquina, su boca libre o el lugar más cercano */
  spot(deck, kind, t) {
    if (!t) return null; if (t.tile) return deck.free(...t.tile) ? t.tile : null;
    if (!t.item) return null;
    const ports = kind === 'cable' ? [] : deck.shape(t.item).ports.filter((p) => p.line === kind && deck.free(p.x, p.z)), open = ports.filter((p) => !deck.links(t.item).find((l) => l.x === p.x && l.z === p.z && l.ok));
    const list = (open.length ? open : ports).map((p) => [p.x, p.z]), all = list.length ? list : MACH[t.item.kind].touch?.includes(kind) ? deck.around(t.item).filter((p) => deck.free(...p)) : [];
    return all.sort((a, b) => Math.hypot(a[0] - t.at[0], a[1] - t.at[1]) - Math.hypot(b[0] - t.at[0], b[1] - t.at[1]))[0] || null;
  }
  /** Línea más cercana al punto mirado, de las que pasan por esa baldosa */
  lane(deck, t) { const off = { cable: -0.56, cano: 0, tubo: 0.56 }, lane = t.at[0] - t.tile[0] + t.at[1] - t.tile[1]; return ['cable', 'cano', 'tubo'].filter((l) => deck.lines[l].has(t.tile.join(','))).sort((a, b) => Math.abs(lane - off[a]) - Math.abs(lane - off[b]))[0] || ''; }
  /** Lo que haría un clic ahora con la herramienta en mano: {kind, ok, why, ...} */
  plan(deck, t) {
    const k = this.tool; if (!k || !t) return null;
    if (k === 'quitar') {
      if (t.item) return MACH[t.item.kind].fixed ? { kind: 'quitar', ok: false, why: 'Es parte de la sala' } : { kind: 'quitar', item: t.item, ok: true, why: `Desarmar: ${MACH[t.item.kind].name}` };
      if (!t.tile) return null; const line = this.lane(deck, t), valve = line && deck.valves.has(`${line}|${t.tile.join(',')}`);
      return line ? { kind: 'quitar', line, valve, tile: t.tile, ok: true, why: `Sacar ${valve ? 'la llave' : { cable: 'el cable', cano: 'el caño', tubo: 'el tubo' }[line]}` } : null;
    }
    if (k === 'llave') {
      if (!t.tile) return null; const line = this.lane(deck, t); if (!line) return { kind: 'llave', ok: false, why: 'Apuntá a un cable, un caño o un tubo ya tendido' };
      const on = deck.valves.get(`${line}|${t.tile.join(',')}`), n = { cable: 'cable', cano: 'caño', tubo: 'tubo' }[line]; return { kind: 'llave', line, tile: t.tile, ok: true, why: on === undefined ? `Poner una llave en el ${n}` : on ? `Cerrar la llave del ${n}` : `Abrir la llave del ${n}` };
    }
    if (deck.lines[k]) {
      const to = this.spot(deck, k, t); if (!to) return this.from ? { kind: 'line', line: k, tiles: [this.from], ok: false, why: 'Apuntá a un lugar libre del piso o a una máquina' } : null;
      const tiles = this.from ? deck.path(this.from, to) : [to]; return { kind: 'line', line: k, tiles: tiles.length ? tiles : [to], ok: !!tiles.length, why: tiles.length ? '' : 'No hay camino libre' };
    }
    const tile = t.tile || null; if (!tile) return null; const [x, z] = this.anchor(k, tile), why = deck.canPlace(k, x, z, this.turned); return { kind: 'machine', machine: k, x, z, r: this.turned, ok: !why, why };
  }
  /** Esquina para que la máquina quede centrada en la baldosa apuntada */
  anchor(kind, [x, z]) { const m = MACH[kind], w = this.turned % 2 ? m.d : m.w, d = this.turned % 2 ? m.w : m.d; return [x - Math.floor((w - 1) / 2), z - Math.floor((d - 1) / 2)]; }
}
