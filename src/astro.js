// Lo que hace el astronauta a pie: usar equipos, construir y mostrar ayudas en pantalla. Une el paseo (walker.js) con la partida.
import { MACH, LINES, HEIGHTS } from './deck.js';
import { canPay, pay, machines, rates } from './works.js';
import { icon } from './plano.js';
import { kg, price } from './computer.js';
import { keyText } from './keys.js';
import { GOODS, goodName } from './resources.js';
import { FAULTS, repair, seconds, spare, source } from './faults.js';

const $ = (id) => document.getElementById(id);
export const TOOLS = ['tubo', 'cano', 'llave', 'mover', 'quitar', 'subir', 'bajar', 'generador', 'electro', 'horno', 'taller', 'impresora', 'bateria', 'separador', 'sabatier', 'cargador'];
const OWN = { quitar: ['Quitar', 'Quitar', 'Devuelve los materiales'], llave: ['Llave de paso', 'Llave', 'Corta o deja pasar lo que va por una línea. Clic para ponerla, abrirla o cerrarla'], mover: ['Mover', 'Mover', 'Muda una máquina ya instalada, sin costo. Clic en la máquina y clic en su lugar nuevo'], subir: ['Piso de arriba', 'Subir', 'Escalera al piso de arriba. Si no hay sala, trae una de máquinas'], bajar: ['Piso de abajo', 'Bajar', 'Escalera al piso de abajo. Si no hay sala, trae una de máquinas'] };
const nameOf = (t) => (OWN[t] ? OWN[t][0] : (LINES[t] || MACH[t]).name);
// Armado inicial: equipo que se usa, pieza que monta y tanque que llena
export const STEPS = [
  { at: 'reactor', part: 'motor', text: 'Montar el motor', doing: 'Montando el motor' },
  { at: 'valvula', part: 'tanque', fill: 'fuel', text: 'Cargar combustible', doing: 'Cargando deuterio y helio-3' },
  { at: 'o2', part: 'oxigeno', fill: 'o2', text: 'Conectar el oxígeno', doing: 'Llenando el tanque de oxígeno' },
  { at: 'electro', part: 'electro', text: 'Rearmar el electrolizador', doing: 'Rearmando el electrolizador' },
];
const BUILD = 1.8, LOAD = 2.6;

export class Astro {
  /** on: { sit, computer(tab), panel(box), hint, save, refit, built(m), power() } · w: {craft, tutorial, free} */
  constructor(walker, on, w) { this.walk = walker; this.on = on; this.w = w; this.job = null; this.key = ''; this.t = null; this.p = null;
    $('hot').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.choose(TOOLS[+b.dataset.n]); b.blur(); } };
  }
  /** Paso del armado inicial en curso (STEPS.length: todo listo) */
  get step() { const c = this.w.craft, i = STEPS.findIndex((s) => !c.fit[s.part] || (s.fill && c[s.fill] < c.spec[s.fill] * 0.99)); return i < 0 ? STEPS.length : i; }

  /** Cada cuadro, a pie. active: sin menús encima */
  update(dt, active) {
    const { craft } = this.w, J = this.job;
    if (J?.fix) { J.t += dt; if (J.t >= J.T) { this.job = null; const ok = repair(craft, J.fix); this.on.hint(ok ? `Arreglado: ${FAULTS[J.fix.kind].name.toLowerCase()}` : `Arreglo provisorio: va a durar poco. ${source(J.fix)}`, 5000); this.on.save(); } } else if (J) {
      J.t += dt; const s = STEPS[J.i];
      if (J.t >= BUILD && !craft.fit[s.part]) { craft.fit[s.part] = true; this.on.refit(); }
      if (s.fill && J.t > BUILD) craft[s.fill] = Math.max(craft[s.fill], craft.spec[s.fill] * Math.min(1, (J.t - BUILD) / LOAD));
      if (J.t >= BUILD + (s.fill ? LOAD : 0)) { this.job = null; this.on.save(); }
    }
    this.t = active ? this.walk.target(craft.deck) : null; this.p = active ? this.walk.plan(craft.deck, this.t) : null; this.look(craft.deck);
    if (this.p?.ok && this.p.kind !== 'quitar' && !this.w.free) { // ¿alcanza para pagarlo?
      if (this.p.kind === 'machine' && !canPay(craft, MACH[this.p.machine].cost)) Object.assign(this.p, { ok: false, why: `Faltan materiales: ${Object.entries(MACH[this.p.machine].cost).filter(([r, t]) => (craft.cargo[r] || 0) + 1e-9 < t).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ')}` });
      if (this.p.kind === 'stair' && !canPay(craft, this.p.cost)) Object.assign(this.p, { ok: false, why: `Faltan materiales: pide ${Object.entries(this.p.cost).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ')}` });
      if (this.p.kind === 'line' && craft.deck.lineCost(this.p.line, this.p.tiles, this.p.h) > (craft.cargo.metal || 0) + 1e-9) Object.assign(this.p, { ok: false, why: 'Se acabó el rollo: hace falta metal' });
    }
  }
  /** Tecla de usar */
  use() {
    const t = this.t, W = this.walk; if (this.job) return; if (W.tool) return this.click();
    const f = this.fault(t); if (f) { this.job = { fix: f, t: 0, T: seconds(this.w.craft, f) }; return; }
    if (!t) return; if (t.tile) { const D = this.w.craft.deck, l = D.valveAt(...t.tile); if (l) { D.valve(l[0], ...t.tile, l[1]); this.on.save(); } return; } if (t.wall) { if (this.spotAt(t.wall)) this.on.panel({ i: t.wall.i, j: t.wall.j }); return; }
    const m = t.item; if (!m) return;
    if (this.w.tutorial) { const i = STEPS.findIndex((s) => s.at === m.kind); if (i >= 0 && i === this.step) { this.job = { i, t: 0 }; return; } if (i > this.step) return this.on.hint(`Primero: ${STEPS[this.step].text.toLowerCase()}`, 3000); }
    if (MACH[m.kind].stair) return this.on.hint(m.kind === 'escalera' ? 'Subí caminando: entrá de frente por el primer escalón' : 'Bajá caminando: entrá por la punta sin baranda', 4000);
    if (m.kind === 'puesto') return this.on.sit();
    if (m.kind === 'computadora') return this.on.computer(); // abre lo que ya se ve en el monitor
    if (m.kind === 'boca' || m.kind === 'silo') return this.on.computer('bodega');
    if (m.kind === 'compuerta') return this.on.computer('planeta');
    this.on.panel({ id: m.id });
  }
  /** Avería que está al alcance, en el piso o en la máquina que se mira */
  fault(t) { const D = this.w.craft.deck; if (!t || !D.faults.length) return null; if (t.item) return D.faults.find((f) => f.item === t.item.id) || null; return t.tile ? D.faults.find((f) => f.x !== undefined && Math.abs(f.x - t.tile[0]) < 2 && Math.abs(f.z - t.tile[1]) < 2) || null : null; }
  spotAt(w) { return this.w.craft.deck.spots().some((s) => s.i === w.i && s.j === w.j) && w.room.type !== 'cabina'; }
  /** Qué uniría la línea que está por tender. Se calcula una vez por recorrido */
  look(D) { const p = this.p; if (p?.kind !== 'line' || !p.ok) return; const k = `${p.line}|${p.h}|${p.tiles.join(' ')}|${D.version}`; if (k !== this.lookKey) { this.lookKey = k; this.lookNow = D.preview(p.line, p.tiles, p.h); } p.view = this.lookNow; p.part = !!this.walk.from && !!p.view?.miss; }
  choose(tool) { const W = this.walk; W.from = W.held = null; W.tool = W.tool === tool ? null : tool; this.key = ''; }
  cycle(d) { const i = TOOLS.indexOf(this.walk.tool); if (i >= 0) this.choose(TOOLS[(i + d + TOOLS.length) % TOOLS.length]); }
  /** Rueda: con una línea en la mano cambia la altura; con lo demás, la herramienta */
  wheel(d) {
    const W = this.walk; if (!LINES[W.tool]) return this.cycle(d); const i = HEIGHTS.findIndex(([h]) => h === W.h), n = Math.min(HEIGHTS.length - 1, Math.max(0, i - d)); if (n !== i) { W.high[W.tool] = HEIGHTS[n][0]; this.key = ''; }
  }
  /** Agarra una máquina instalada para mudarla */
  hold(m) { const W = this.walk; W.from = null; W.tool = 'mover'; W.held = m; W.turned = m.r; this.key = ''; }
  cancel() { const W = this.walk; if (W.held) W.held = null; else if (W.from) W.from = null; else if (W.tool) W.tool = null; else return false; this.key = ''; return true; }
  turn() { this.walk.turned = (this.walk.turned + 1) % 4; }
  /** Clic con una herramienta en la mano */
  click() {
    const p = this.p, W = this.walk, c = this.w.craft, D = c.deck, free = this.w.free; if (!p) return;
    if (!p.ok) return this.on.hint(p.why, 2500);
    if (p.kind === 'mover') return this.hold(p.item);
    if (p.kind === 'move') { if (D.move(p.item, p.x, p.z, p.r)) { W.held = null; this.key = ''; const miss = D.links(p.item).find((l) => !l.ok && !l.opt); this.on.hint(miss ? `Mudada. ${miss.why}: las líneas quedaron donde estaban` : 'Mudada, y sigue conectada', 5000); } }
    if (p.kind === 'stair') { if (!free && !pay(c, p.cost)) return; if (D.stair(p.dir, p.x, p.z, p.r)) { if (p.room) { this.on.refit(); this.on.grown(); } this.on.hint(`${p.dir > 0 ? 'Piso de arriba' : 'Piso de abajo'}: ${p.dir > 0 ? 'subí' : 'bajá'} caminando por la escalera. Desde ahí se amplía como cualquier sala`, 7000); this.walk.tool = null; } }
    if (p.kind === 'machine') { if (!free && !pay(c, MACH[p.machine].cost)) return; const m = D.place(p.machine, p.x, p.z, p.r); if (m) this.on.built(m); }
    if (p.kind === 'line') {
      if (!W.from) { W.from = p.tiles[0]; return; }
      const pocket = { cargo: free ? { metal: 1 } : c.cargo }; if (!D.lay(p.line, p.tiles, pocket, p.h)) return this.on.hint('Se acabó el rollo: hace falta metal', 2500); W.from = null; const no = D.loose(p.line, p.tiles[0], p.h); if (no) this.on.hint(no, 4000); this.on.built(null);
    }
    if (p.kind === 'llave') D.valve(p.line, ...p.tile, p.h);
    if (p.kind === 'quitar') { if (p.item) this.take(p.item); else if (p.valve) { D.valves.delete(`${p.line}|${p.h ? [...p.tile, p.h] : p.tile}`); D.touch(); } else D.cut(p.line, ...p.tile, p.h); }
    this.on.save();
  }
  /** Desarma una máquina y devuelve sus materiales */
  take(m) { const c = this.w.craft, no = c.deck.canRemove(m); if (no) return this.on.hint(no, 3500); if (m.kind === 'silo' && c.load > c.spec.hold - MACH.silo.hold) return this.on.hint('Primero hacé lugar: la carga no entra en los otros depósitos', 4000); c.deck.remove(m); let lost = 0; if (!this.w.free) for (const [r, t] of Object.entries(MACH[MACH[m.kind].stair ? 'escalera' : m.kind].cost)) lost += t - c.store(r, t); if (lost > 1e-6) this.on.hint(`El depósito está lleno: se perdieron ${kg(lost)}`, 4000); }

  // ----------------------------------------------------------- en pantalla
  prompt() {
    const t = this.t, W = this.walk, F = (s) => keyText(`<kbd>[F]</kbd> ${s}`), c = this.w.craft;
    if (this.job?.fix) return `${FAULTS[this.job.fix.kind].fix}<div class="gauge"><i style="width:${Math.min(100, this.job.t / this.job.T * 100).toFixed(0)}%"></i></div>`;
    if (this.job) { const s = STEPS[this.job.i], k = this.job.t / (BUILD + (s.fill ? LOAD : 0)); return `${s.doing}<div class="gauge"><i style="width:${Math.min(100, k * 100).toFixed(0)}%"></i></div>`; }
    if (W.tool) {
      const p = this.p, head = LINES[W.tool] ? (W.from ? 'Clic donde termina' : 'Clic donde empieza') : ''; if (!p) return W.tool === 'quitar' ? 'Apuntá a una máquina o a una línea' : W.tool === 'mover' ? (W.held ? 'Apuntá al lugar nuevo' : 'Apuntá a la máquina que querés mudar') : head || 'Apuntá al piso';
      if (p.why) return `<span class="${p.ok ? '' : 'warn'}">${p.why}</span>`; if (p.kind === 'machine' || p.kind === 'move') return keyText(`Clic para ${p.kind === 'move' ? 'dejarla acá' : 'colocar'} · <kbd>[R]</kbd> girar`);
      if (p.kind === 'stair') return `${keyText(`Clic para construir · <kbd>[R]</kbd> girar`)}<br><small>${p.room ? `Escalera y una sala nueva ${p.dir > 0 ? 'arriba' : 'abajo'}` : `Une con la sala de ${p.dir > 0 ? 'arriba' : 'abajo'}`}${this.w.free ? '' : `: ${Object.entries(p.cost).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ')}`}</small>`;
      const v = p.view, low = (s) => s[0].toLowerCase() + s.slice(1), J = (v?.joins || []).map(low), join = J.length > 4 ? `${J.slice(0, 3).join(', ')} y ${J.length - 3} más` : J.length > 1 ? `${J.slice(0, -1).join(', ')} con ${J.at(-1)}` : J[0] || '', next = v?.after && { cano: `caño de ${low(goodName(v.after.res))}`, tubo: v.after.res === '#in' ? 'tubo de entrada' : v.after.res === '#out' ? 'tubo de salida' : `tubo de ${low(goodName(v.after.res))}` }[v.after.line];
      return `${head}${W.from ? ` · ${c.deck.fresh(p.line, p.tiles, p.h)} m` : ''}${!v || (!W.from && !join) ? '' : `<br><small class="${v.miss ? 'warn' : 'good'}">${join ? `${W.from && !v.miss ? 'Une' : 'Toca'} ${join}` : ''}${W.from && v.miss ? `${join ? '. ' : ''}${v.miss[0].toUpperCase()}${v.miss.slice(1)}` : ''}</small>${W.from && !v.miss && next ? `<br><small>Después, ${low(MACH[v.after.m.kind].name)}: falta ${next}</small>` : ''}`}`;
    }
    const f = this.fault(t); if (f) { const s = FAULTS[f.kind].spare; return F(`${FAULTS[f.kind].fix}${!s ? '' : spare(c, f) ? ` <small>usa ${GOODS[s[0]].name.toLowerCase()}</small>` : ` <small class="warn">provisorio: no hay ${GOODS[s[0]].name.toLowerCase()}</small>`}`); }
    if (!t) return ''; if (t.tile) { const l = c.deck.valveAt(...t.tile); return l ? F(`${c.deck.valves.get(`${l[0]}|${l[1] ? [...t.tile, l[1]] : t.tile}`) ? 'Cerrar' : 'Abrir'} la llave`) : ''; } if (t.wall) return this.spotAt(t.wall) ? F('Ampliar la nave por acá') : '';
    const m = t.item; if (!m) return ''; const M = MACH[m.kind];
    if (this.w.tutorial) { const i = STEPS.findIndex((s) => s.at === m.kind); if (i >= 0 && i === this.step) return F(STEPS[i].text); }
    if (M.stair) return m.kind === 'escalera' ? 'Escalera: subí caminando' : 'Escalera: bajá caminando';
    const st = M.use ? this.state(m) : ''; if (st) return `${F(M.name)}<br><small class="${st[1]}">${st[0]}</small>`;
    return F({ puesto: 'Sentarte a pilotar', computadora: 'Usar la computadora', boca: 'Ver el módulo de sonda', silo: 'Ver el depósito', compuerta: 'Ver las sondas' }[m.kind] || M.name);
  }
  /** Estado de la máquina que mirás, calculado cuatro veces por segundo */
  state(m) {
    const now = performance.now(); if (!this.seen || this.seen.of !== m || now > this.seen.t) { const r = rates(this.w.craft, this.w.fleet?.need() || 0), why = r.why[m.id]; this.seen = { of: m, t: now + 250, text: m.mode === 'off' ? ['Apagada', ''] : why ? [why, r.k[m.id] > 0 ? '' : 'warn'] : ['Trabajando', 'good'] }; }
    return this.seen.text;
  }
  draw(on) {
    const W = this.walk, c = this.w.craft, tip = on ? this.prompt() : ''; if ($('aim').innerHTML !== tip) $('aim').innerHTML = tip; $('aim').hidden = !tip;
    const show = on && !!W.tool; $('hot').hidden = !show; if (!show) return;
    const key = JSON.stringify([W.tool, W.h, !!W.held, c.deck.spool, Object.values(c.cargo).map((t) => t.toFixed(3)), this.w.free]); if (key === this.key) return; this.key = key;
    const M = MACH[W.tool], L = LINES[W.tool];
    $('hot').innerHTML = `<p><strong>${nameOf(W.tool)}</strong> ${L ? `${L.text}. ${c.deck.spool[W.tool] ? `Quedan ${c.deck.spool[W.tool]} m en el rollo` : 'Sin rollo: cada metro cuesta medio kilo de metal'}` : M ? `${M.text}. ${price(c, M.cost, this.w.free, false)}` : OWN[W.tool][2]}</p>${L ? `<p class="high">${keyText('Rueda: altura')} ${[...HEIGHTS].reverse().map(([h, n]) => `<span class="${h === W.h ? 'on' : ''}">${n[0].toUpperCase()}${n.slice(1)}</span>`).join('')}</p>` : ''}<p class="swap">${keyText('<kbd>[Q]</kbd> <kbd>[E]</kbd> cambian de herramienta')}</p><div>${TOOLS.map((t, i) => `${{ tubo: '<b>Líneas</b>', mover: '<b>Obra</b>', generador: '<b>Máquinas</b>' }[t] || ''}<button data-n="${i}" class="${t === W.tool ? 'on' : ''}" title="${nameOf(t)}">${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}${LINES[t] ? `<i class="ln ${t}"></i>` : MACH[t] ? icon(t, 16) : ''}${(OWN[t]?.[1] || nameOf(t)).replace('Cargador de sondas', 'Cargador').replace('Reactor Sabatier', 'Sabatier').replace('Tubo neumático', 'Tubo').replace('Taller de piezas', 'Taller').replace('Impresora de repuestos', 'Impresora').replace('Separador de deuterio', 'Separador')}</button>`).join('')}</div>`;
  }
  /** Equipo que toca usar ahora, para señalarlo: [x, y, z] de cubierta */
  spot(m) { const t = this.w.craft.deck.shape(m).tiles; return [t.reduce((a, p) => a + p[0], 0) / t.length, 1.5, t.reduce((a, p) => a + p[1], 0) / t.length]; }
}
/** ¿Hay un segundo generador entregando energía? */
export const wiredGen = (deck) => deck.items.some((m) => m.kind === 'generador' && deck.joined(m, 'cable').length);
export const wiredElectro = (deck) => machines(deck).some((m) => m.kind === 'electro' && deck.ready(m));
