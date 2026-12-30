// Lo que hace el astronauta a pie: usar equipos, construir y mostrar ayudas en pantalla. Une el paseo (walker.js) con la partida.
import { MACH, LINES } from './deck.js';
import { canPay, pay, machines } from './works.js';
import { kg, price } from './computer.js';
import { keyText } from './keys.js';
import { GOODS } from './resources.js';

const $ = (id) => document.getElementById(id);
export const TOOLS = ['cable', 'cano', 'tubo', 'generador', 'electro', 'horno', 'sabatier', 'cargador', 'quitar'];
const nameOf = (t) => (t === 'quitar' ? 'Quitar' : (LINES[t] || MACH[t]).name);
// Armado inicial: equipo que se usa, pieza que monta y tanque que llena
export const STEPS = [
  { at: 'reactor', part: 'motor', text: 'Montar el motor', doing: 'Montando el motor' },
  { at: 'valvula', part: 'tanque', fill: 'fuel', text: 'Cargar combustible', doing: 'Cargando deuterio y helio-3' },
  { at: 'o2', part: 'oxigeno', fill: 'o2', text: 'Conectar el oxígeno', doing: 'Llenando el tanque de oxígeno' },
];
const BUILD = 1.8, LOAD = 2.6;

export class Astro {
  /** on: { sit, computer(tab), panel(box), hint, save, refit, built(m), power() } · w: {craft, tutorial, free} */
  constructor(walker, on, w) { this.walk = walker; this.on = on; this.w = w; this.job = null; this.key = ''; this.t = null; this.p = null;
    $('hot').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.choose(TOOLS[+b.dataset.n]); b.blur(); } };
  }
  /** Paso del armado inicial en curso (3: todo listo) */
  get step() { const c = this.w.craft, i = STEPS.findIndex((s) => !c.fit[s.part] || (s.fill && c[s.fill] < c.spec[s.fill] * 0.99)); return i < 0 ? 3 : i; }

  /** Cada cuadro, a pie. active: sin menús encima */
  update(dt, active) {
    const { craft } = this.w, J = this.job;
    if (J) {
      J.t += dt; const s = STEPS[J.i];
      if (J.t >= BUILD && !craft.fit[s.part]) { craft.fit[s.part] = true; this.on.refit(); }
      if (s.fill && J.t > BUILD) craft[s.fill] = Math.max(craft[s.fill], craft.spec[s.fill] * Math.min(1, (J.t - BUILD) / LOAD));
      if (J.t >= BUILD + (s.fill ? LOAD : 0)) { this.job = null; this.on.save(); }
    }
    this.t = active ? this.walk.target(craft.deck) : null; this.p = active ? this.walk.plan(craft.deck, this.t) : null;
    if (this.p?.ok && this.p.kind !== 'quitar' && !this.w.free) { // ¿alcanza para pagarlo?
      if (this.p.kind === 'machine' && !canPay(craft, MACH[this.p.machine].cost)) Object.assign(this.p, { ok: false, why: `Faltan materiales: ${Object.entries(MACH[this.p.machine].cost).filter(([r, t]) => (craft.cargo[r] || 0) + 1e-9 < t).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ')}` });
      if (this.p.kind === 'line' && craft.deck.lineCost(this.p.line, this.p.tiles) > (craft.cargo.metal || 0) + 1e-9) Object.assign(this.p, { ok: false, why: 'Se acabó el rollo: hace falta metal' });
    }
  }
  /** Tecla de usar */
  use() {
    const t = this.t, W = this.walk; if (this.job) return; if (W.tool) return this.click();
    if (!t) return; if (t.wall) { if (this.spotAt(t.wall)) this.on.panel({ i: t.wall.i, j: t.wall.j }); return; }
    const m = t.item; if (!m) return;
    if (this.w.tutorial) { const i = STEPS.findIndex((s) => s.at === m.kind); if (i >= 0 && i === this.step) { this.job = { i, t: 0 }; return; } if (i > this.step) return this.on.hint(`Primero: ${STEPS[this.step].text.toLowerCase()}`, 3000); }
    if (m.kind === 'puesto') return this.on.sit();
    if (m.kind === 'computadora') return this.on.computer('nave');
    if (m.kind === 'boca') return this.on.computer('bodega');
    if (m.kind === 'compuerta') return this.on.computer('sondas');
    this.on.panel({ id: m.id });
  }
  spotAt(w) { return this.w.craft.deck.spots().some((s) => s.i === w.i && s.j === w.j) && w.room.type !== 'cabina'; }
  choose(tool) { const W = this.walk; W.from = null; W.tool = W.tool === tool ? null : tool; this.key = ''; }
  cycle(d) { const i = TOOLS.indexOf(this.walk.tool); if (i >= 0) this.choose(TOOLS[(i + d + TOOLS.length) % TOOLS.length]); }
  cancel() { const W = this.walk; if (W.from) W.from = null; else if (W.tool) W.tool = null; else return false; this.key = ''; return true; }
  turn() { this.walk.turned = (this.walk.turned + 1) % 4; }
  /** Clic con una herramienta en la mano */
  click() {
    const p = this.p, W = this.walk, c = this.w.craft, D = c.deck, free = this.w.free; if (!p) return;
    if (!p.ok) return this.on.hint(p.why, 2500);
    if (p.kind === 'machine') { if (!free && !pay(c, MACH[p.machine].cost)) return; const m = D.place(p.machine, p.x, p.z, p.r); if (m) this.on.built(m); }
    if (p.kind === 'line') {
      if (!W.from) { W.from = p.tiles[0]; return; }
      const pocket = { cargo: free ? { metal: 1 } : c.cargo }; if (!D.lay(p.line, p.tiles, pocket)) return this.on.hint('Se acabó el rollo: hace falta metal', 2500); W.from = null; const no = D.loose(p.line, p.tiles[0]); if (no) this.on.hint(no, 4000); this.on.built(null);
    }
    if (p.kind === 'quitar') { if (p.item) this.take(p.item); else D.cut(p.line, ...p.tile); }
    this.on.save();
  }
  /** Desarma una máquina y devuelve sus materiales */
  take(m) { const c = this.w.craft; if (!c.deck.remove(m)) return; let lost = 0; if (!this.w.free) for (const [r, t] of Object.entries(MACH[m.kind].cost)) lost += t - c.store(r, t); if (lost > 1e-6) this.on.hint(`La bodega está llena: se perdieron ${kg(lost)}`, 4000); }

  // ----------------------------------------------------------- en pantalla
  prompt() {
    const t = this.t, W = this.walk, F = (s) => keyText(`<kbd>[F]</kbd> ${s}`), c = this.w.craft;
    if (this.job) { const s = STEPS[this.job.i], k = this.job.t / (BUILD + (s.fill ? LOAD : 0)); return `${s.doing}<div class="gauge"><i style="width:${Math.min(100, k * 100).toFixed(0)}%"></i></div>`; }
    if (W.tool) {
      const p = this.p, head = LINES[W.tool] ? (W.from ? 'Clic donde termina' : 'Clic donde empieza') : ''; if (!p) return W.tool === 'quitar' ? 'Apuntá a una máquina o a una línea' : head || 'Apuntá al piso';
      if (p.why) return `<span class="${p.ok ? '' : 'warn'}">${p.why}</span>`; if (p.kind === 'machine') return keyText(`Clic para colocar · <kbd>[R]</kbd> girar`);
      return `${head}${W.from ? ` · ${c.deck.fresh(p.line, p.tiles)} m` : ''}`;
    }
    if (!t) return ''; if (t.wall) return this.spotAt(t.wall) ? F('Ampliar la nave por acá') : '';
    const m = t.item; if (!m) return ''; const M = MACH[m.kind];
    if (this.w.tutorial) { const i = STEPS.findIndex((s) => s.at === m.kind); if (i >= 0 && i === this.step) return F(STEPS[i].text); }
    return F({ puesto: 'Sentarte a pilotar', computadora: 'Usar la computadora', boca: 'Ver la bodega', compuerta: 'Ver las sondas' }[m.kind] || M.name);
  }
  draw(on) {
    const W = this.walk, c = this.w.craft, tip = on ? this.prompt() : ''; if ($('aim').innerHTML !== tip) $('aim').innerHTML = tip; $('aim').hidden = !tip;
    const show = on && !!W.tool; $('hot').hidden = !show; if (!show) return;
    const key = JSON.stringify([W.tool, c.deck.spool, Object.values(c.cargo).map((t) => t.toFixed(3)), this.w.free]); if (key === this.key) return; this.key = key;
    const M = MACH[W.tool], L = LINES[W.tool];
    $('hot').innerHTML = `<p><strong>${nameOf(W.tool)}</strong> ${L ? `${L.text}. Quedan ${c.deck.spool[W.tool]} m; después, medio kilo de metal por metro` : M ? `${M.text}. ${price(c, M.cost, this.w.free)}` : 'Devuelve los materiales'}</p><div>${TOOLS.map((t, i) => `<button data-n="${i}" class="${t === W.tool ? 'on' : ''}" title="${nameOf(t)}"><kbd>${i + 1}</kbd>${LINES[t] ? `<i class="ln ${t}"></i>` : ''}${nameOf(t).replace('Cargador de sondas', 'Cargador').replace('Reactor Sabatier', 'Sabatier').replace('Tubo neumático', 'Tubo')}</button>`).join('')}</div>`;
  }
  /** Equipo que toca usar ahora, para señalarlo: [x, y, z] de cubierta */
  spot(m) { const t = this.w.craft.deck.shape(m).tiles; return [t.reduce((a, p) => a + p[0], 0) / t.length, 1.5, t.reduce((a, p) => a + p[1], 0) / t.length]; }
}
/** ¿Hay un segundo generador entregando energía? */
export const wiredGen = (deck) => deck.items.some((m) => m.kind === 'generador' && deck.joined(m, 'cable').length);
export const wiredElectro = (deck) => machines(deck).some((m) => m.kind === 'electro' && deck.ready(m));
