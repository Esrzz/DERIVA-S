// El astronauta a pie: camina por la cubierta, choca con paredes y máquinas, mira cosas y construye. Metros, en coordenadas de cubierta.
import { MACH, S, HIGH, WIDE, RISE, HEIGHTS, WALL_Y, node, levelOf, realX, turn } from './deck.js';
import { clamp } from './util.js';

export const EYE = 1.65, BODY = 0.27, STRIDE = 0.76; // STRIDE: metros por paso; de ahí salen el vaivén, las manos y el sonido
const WALL = 0.1, REACH = 2.6, FAR = 6; // hasta dónde llega la mano y la herramienta
/** Alto de cada equipo, para saber qué estás mirando */
const TALL = { puesto: 1.1, computadora: 1.9, cargador: 1.4, generador: 1.5, electro: 1.7, horno: 2.1, sabatier: 1.8, boca: 1.9, reactor: 2.4, valvula: 1.5, deposito: 2.5, compuerta: 0.9, o2: 2, taller: 1.6, impresora: 1.6, separador: 2.4, bateria: 1.7, escalera: 2.6, hueco: 1.05 };
const roomIn = (deck, x, z) => deck.room(Math.floor((x + S / 2) / S), Math.floor((z + 0.5) / S));
/** Cajas con las que se choca: [x0, z0, x1, z1] */
function boxes(deck, m) {
  if (m.kind === 'puesto') return [[-2.5, -0.5, 2.5, 0.6], [-0.36, 0.95, 0.36, 1.95]];
  if (m.kind === 'computadora') return [[m.x - 0.1, m.z - 0.5, m.x + 0.5, m.z + 0.5]];
  const t = deck.shape(m).tiles, xs = t.map((p) => p[0]), zs = t.map((p) => p[1]); return [[Math.min(...xs) - 0.46, Math.min(...zs) - 0.46, Math.max(...xs) + 0.46, Math.max(...zs) + 0.46]];
}

/** Escalera que pisa ese punto: {m, t: avance desde abajo 0..1, side: metros al costado, y: alto sobre su piso de abajo} */
function stairAt(deck, x, z) {
  for (const m of deck.items) {
    if (!MACH[m.kind].stair || Math.abs(m.x - x) > 4 || Math.abs(m.z - z) > 4) continue;
    const t = deck.shape(m).tiles, cx = t[1][0], cz = t[1][1], [a, b] = turn([0, 1], m.r), u = (x - cx) * a + (z - cz) * b, side = Math.abs((x - cx) * b - (z - cz) * a); // u: +1,5 al pie, −1,5 arriba
    if (Math.abs(u) > 1.5 + BODY || side > 0.5 + BODY) continue; const p = clamp((1.42 - u) / 2.84, 0, 1); return { m, u, side, t: p, y: p * RISE - (m.kind === 'hueco' ? RISE : 0) };
  }
  return null;
}
export class Walker {
  constructor() { this.on = false; this.x = 0; this.z = 2.6; this.yaw = 0; this.pitch = 0; this.vx = this.vz = 0; this.pace = 0; this.step = 0; this.tool = null; this.turned = 0; this.from = null; this.y = 0; this.high = { cable: 0, cano: 0, tubo: 0 }; this.held = null; }
  /** Altura a la que va la línea que está en la mano */
  get h() { return this.high[this.tool] || 0; }
  /** Piso en el que está parado: 0 el principal */
  get floor() { return levelOf(this.x); }
  save() { return { on: this.on, x: this.x, z: this.z, yaw: this.yaw }; }
  restore(o) { if (o) Object.assign(this, { on: !!o.on, x: +o.x || 0, z: Number.isFinite(o.z) ? o.z : 2.6, yaw: +o.yaw || 0, pitch: 0 }); }
  stand(x, z, yaw) { this.on = true; this.y = 0; this.x = x; this.z = z; this.yaw = yaw; this.pitch = 0; this.vx = this.vz = 0; this.drop(); }
  drop() { this.tool = this.from = this.held = null; }
  look(dx, dy) { this.yaw -= dx * 0.0022; this.pitch = clamp(this.pitch - dy * 0.0022, -1.45, 1.45); }

  fits(deck, x, z) {
    const r = roomIn(deck, x, z); if (!r) return false;
    const u = x - S * r.i, v = z - S * r.j - 2, lim = S / 2 - WALL - BODY, sx = Math.abs(u) > lim, sz = Math.abs(v) > lim;
    if (sx && sz) return false;
    const st = stairAt(deck, x, z), on = st && st.side <= 0.24 && Math.abs(st.y - this.y) < 0.75; // por el medio de la escalera, y solo desde la punta que corresponde a su alto
    if (sx || sz) { if (on && Math.abs(this.y) > 0.4) return false; const n = deck.room(r.i + (sx ? Math.sign(u) : 0), r.j + (sz ? Math.sign(v) : 0)); if (!n || !deck.opens(r, n) || Math.abs(sx ? v : u) > 0.7 - BODY + 0.05) return false; }
    for (const m of deck.items) {
      if (on && m === st.m) continue; if (Math.abs(m.x - x) > 5 || Math.abs(m.z - z) > 5) continue;
      for (const [a, b, c, d] of boxes(deck, m)) if (Math.hypot(x - clamp(x, a, c), z - clamp(z, b, d)) < BODY) return false;
    }
    return true;
  }
  /** keys: teclas originales. Devuelve true si se movió */
  move(dt, deck, keys) {
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), n = Math.hypot(f, s) || 1, steep = Math.abs(this.y) > 0.05, v = (keys.ShiftLeft ? 4.6 : 2.7) * (steep ? 0.5 : 1) / n, c = Math.cos(this.yaw), q = Math.sin(this.yaw), k = 1 - Math.exp(-dt * 12);
    this.vx += ((s * c - f * q) * v - this.vx) * k; this.vz += ((-f * c - s * q) * v - this.vz) * k;
    if (!this.fits(deck, this.x, this.z)) this.free(deck);
    const x0 = this.x, z0 = this.z, y0 = this.y, parts = Math.ceil(Math.hypot(this.vx, this.vz) * dt / 0.08) || 1;
    for (let i = 0; i < parts; i++) {
      const x = this.x + this.vx * dt / parts, z = this.z + this.vz * dt / parts;
      if (this.fits(deck, x, z)) { this.x = x; this.z = z; } else if (this.fits(deck, x, this.z)) this.x = x; else if (this.fits(deck, this.x, z)) this.z = z; // desliza contra la pared
      this.climb(deck);
    }
    const jump = Math.round((this.x - x0) / WIDE), d = Math.hypot(this.x - x0 - jump * WIDE, this.z - z0, this.y + jump * RISE - y0); this.step += d * STRIDE / clamp(0.5 + 0.21 * d / Math.max(dt, 1e-3), 0.6, 1.6); this.pace += (Math.min(1, d / Math.max(dt, 1e-3) / 2.7) - this.pace) * (1 - Math.exp(-dt * 8)); return d > 1e-5;
  }
  /** Alto sobre la escalera. A mitad de camino pasa a la cubierta del otro piso: es el mismo punto, dicho con sus coordenadas */
  climb(deck) {
    const s = stairAt(deck, this.x, this.z); if (!s || s.side > 0.3 || Math.abs(s.y - this.y) > 1) { this.y = 0; return; } this.y = s.y;
    if (s.m.kind === 'escalera' && s.t > 0.52) { this.x += WIDE; this.y -= RISE; } else if (s.m.kind === 'hueco' && s.t < 0.48) { this.x -= WIDE; this.y += RISE; }
  }
  /** Quedó dentro de algo (una máquina nueva, una partida vieja): va al lugar libre más cercano */
  free(deck) {
    let best = null, bd = Infinity;
    for (const t of deck.walk()) { const [x, z] = t.split(',').map(Number), d = Math.hypot(x - this.x, z - this.z); if (d < bd && this.fits(deck, x, z)) { bd = d; best = [x, z]; } }
    if (best) { [this.x, this.z] = best; this.y = 0; }
  }
  /** Ojos: posición con el vaivén del paso */
  eye(calm) { const a = calm ? 0 : this.pace; return [this.x, this.y + EYE - 0.016 * a + Math.abs(Math.sin(this.step * Math.PI / STRIDE)) * 0.034 * a, this.z]; }
  /** Lo mismo, en metros de la nave de verdad: cada piso en su lugar */
  realEye(calm) { const [x, y, z] = this.eye(calm); return [realX(x), y + RISE * levelOf(x), z]; }

  /** Qué se está mirando: {item} | {wall: {i, j, room}} | {tile: [x, z]}, con la distancia d; high: el techo de esa baldosa. null si queda lejos */
  target(deck, far = this.tool ? FAR : REACH) {
    const [ex, ey, ez] = this.eye(true), cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp;
    for (let d = 0.15; d < far + 1; d += 0.06) {
      const x = ex + dx * d, y = ey + dy * d, z = ez + dz * d, r = roomIn(deck, x, z), near = Math.hypot(x - ex, z - ez) <= far;
      if (!near) return null;
      if (y <= 0) return r ? { tile: [Math.round(x), Math.round(z)], at: [x, z], d } : null;
      if (y > HIGH) return r && this.tool && y < HIGH + 0.2 ? { tile: [Math.round(x), Math.round(z)], at: [x, z], high: true, d } : null;
      const was = roomIn(deck, x - dx * 0.06, z - dz * 0.06);
      if (!r || r !== was) {
        if (!was) return null; const i = r ? r.i : Math.floor((x + S / 2) / S), j = r ? r.j : Math.floor((z + 0.5) / S), side = i !== was.i ? z - S * was.j - 2 : x - S * was.i;
        if (!r || !deck.opens(was, r) || Math.abs(side) > 0.7 || y > 2.1) return { wall: { i, j, room: was, side }, near: [Math.round(x - dx * 0.12), Math.round(z - dz * 0.12)], y, d };
      }
      const hit = deck.itemAt(Math.round(x), Math.round(z));
      if (hit && y < (TALL[hit.kind] || 1.5) && boxes(deck, hit).some(([a, b, c, e]) => x > a && x < c && z > b && z < e)) return { item: hit, at: [x, z], d };
    }
    return null;
  }
  /** Baldosa que corresponde a una línea: la apuntada o, si es una máquina, su boca libre o el lugar más cercano */
  spot(deck, kind, t) {
    if (!t) return null; const h = this.high[kind] || 0, flat = t.tile || t.near; if (flat) return deck.free(...flat) && deck.open(...flat, h) ? flat : null;
    if (!t.item) return null;
    const ports = kind === 'cable' ? [] : deck.shape(t.item).ports.filter((p) => p.line === kind && deck.free(p.x, p.z) && deck.open(p.x, p.z, h)), open = ports.filter((p) => !deck.links(t.item).find((l) => l.x === p.x && l.z === p.z && l.ok));
    const list = (open.length ? open : ports).map((p) => [p.x, p.z]), all = list.length ? list : MACH[t.item.kind].touch?.includes(kind) ? deck.around(t.item).filter((p) => deck.free(...p) && deck.open(...p, h)) : [];
    return all.sort((a, b) => Math.hypot(a[0] - t.at[0], a[1] - t.at[1]) - Math.hypot(b[0] - t.at[0], b[1] - t.at[1]))[0] || null;
  }
  /** Tramo más cercano al punto mirado, de los que pasan por esa baldosa: [línea, altura]. El techo y las paredes tienen los suyos */
  lane(deck, t) {
    const flat = t.tile || t.near; if (!flat) return null; const off = { cable: -0.56, cano: 0, tubo: 0.56 }, lane = t.at ? t.at[0] - flat[0] + t.at[1] - flat[1] : 0, hs = t.high ? [2] : t.near ? [1] : [0, -1], all = hs.flatMap((h) => ['cable', 'cano', 'tubo'].filter((l) => deck.lines[l].has(node(...flat, h))).map((l) => [l, h]));
    if (t.near) return all.sort((a, b) => Math.abs(t.y - WALL_Y[a[0]]) - Math.abs(t.y - WALL_Y[b[0]]))[0] || null; return all.sort((a, b) => Math.abs(lane - off[a[0]]) - Math.abs(lane - off[b[0]]))[0] || null;
  }
  /** Lo que haría un clic ahora con la herramienta en mano: {kind, ok, why, ...} */
  plan(deck, t) {
    const k = this.tool; if (!k || !t) return null; const flat = t.tile || t.near, H = this.h;
    if (k === 'quitar') {
      if (t.item) { const no = deck.canRemove(t.item); return { kind: 'quitar', item: t.item, ok: !no, why: no || `Desarmar: ${MACH[t.item.kind].name}` }; }
      const L = this.lane(deck, t); if (!L) return null; const [line, h] = L, valve = deck.valves.has(`${line}|${node(...flat, h)}`);
      return { kind: 'quitar', line, h, valve, tile: flat, ok: true, why: `Sacar ${valve ? 'la llave' : { cable: 'el cable', cano: 'el caño', tubo: 'el tubo' }[line]}` };
    }
    if (k === 'llave') {
      if (!flat) return null; const L = this.lane(deck, t); if (!L) return { kind: 'llave', ok: false, why: 'Apuntá a un cable, un caño o un tubo ya tendido' };
      const [line, h] = L, on = deck.valves.get(`${line}|${node(...flat, h)}`), n = { cable: 'cable', cano: 'caño', tubo: 'tubo' }[line]; return { kind: 'llave', line, h, tile: flat, ok: true, why: on === undefined ? `Poner una llave en el ${n}` : on ? `Cerrar la llave del ${n}` : `Abrir la llave del ${n}` };
    }
    if (k === 'mover' && !this.held) { const m = t.item; return m && { kind: 'mover', item: m, ok: !MACH[m.kind].fixed && !MACH[m.kind].stair, why: MACH[m.kind].fixed ? 'Es parte de la sala' : MACH[m.kind].stair ? 'La escalera no se muda: desarmala y hacé otra' : `Mudar: ${MACH[m.kind].name}` }; }
    if (deck.lines[k]) {
      const to = this.spot(deck, k, t), no = { [-1]: 'Por ahí no puede pasar bajo el piso', 1: 'Apuntá a una baldosa pegada a la pared', 2: 'Por ahí no puede pasar por el techo' }[H] || 'Apuntá a un lugar libre del piso o a una máquina'; if (!to) return this.from ? { kind: 'line', line: k, h: H, tiles: [this.from], ok: false, why: no } : flat && H ? { kind: 'line', line: k, h: H, tiles: [], ok: false, why: no } : null;
      if (this.from && (levelOf(this.from[0]) !== levelOf(to[0]) || !deck.open(...this.from, H))) return { kind: 'line', line: k, h: H, tiles: [to], ok: false, why: levelOf(this.from[0]) !== levelOf(to[0]) ? 'Empezaste en otro piso: cada piso se tiende por separado' : `Donde empezaste no puede ir ${HEIGHTS.find(([h]) => h === H)[1]}` };
      const tiles = this.from ? deck.path(this.from, to, undefined, H) : [to]; return { kind: 'line', line: k, h: H, tiles: tiles.length ? tiles : [to], ok: !!tiles.length, why: tiles.length ? '' : 'No hay camino libre' };
    }
    if (k === 'subir' || k === 'bajar') {
      const tile = t.tile; if (!tile) return null; const dir = k === 'subir' ? 1 : -1, sig = `${k}|${tile}|${this.turned}|${deck.version}`; if (this.fit?.sig === sig && this.fit.deck === deck) return this.fit.p; // si como está no entra, prueba correrla o girarla sin soltar la baldosa que mirás
      let p = null; for (let i = 0; i < 12 && !p?.ok; i++) { const r = (this.turned + (i / 3 | 0)) % 4, s = [1, 0, 2][i % 3], x = tile[0] - (r % 2 ? s : 0), z = tile[1] - (r % 2 ? 0 : s), q = deck.canStair(dir, x, z, r); if (!p || !q.why) p = { kind: 'stair', machine: dir > 0 ? 'escalera' : 'hueco', dir, x, z, r, ok: !q.why, why: q.why, cost: q.cost, room: q.room }; } this.fit = { sig, deck, p }; return p;
    }
    if (this.held) { const me = this.held, tile = t.tile || (t.item === me && [Math.round(t.at[0]), Math.round(t.at[1])]); if (!tile) return null; const [x, z] = this.anchor(me.kind, tile), why = deck.canPlace(me.kind, x, z, this.turned, me); return { kind: 'move', item: me, machine: me.kind, x, z, r: this.turned, ok: !why, why }; }
    const tile = t.tile || null; if (!tile) return null; const [x, z] = this.anchor(k, tile), why = deck.canPlace(k, x, z, this.turned); return { kind: 'machine', machine: k, x, z, r: this.turned, ok: !why, why };
  }
  /** Esquina para que la máquina quede centrada en la baldosa apuntada */
  anchor(kind, [x, z]) { const m = MACH[kind], w = this.turned % 2 ? m.d : m.w, d = this.turned % 2 ? m.w : m.d; return [x - Math.floor((w - 1) / 2), z - Math.floor((d - 1) / 2)]; }
}
