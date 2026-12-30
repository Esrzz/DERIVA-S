// Computadora de a bordo: plano de la nave, máquinas, bodega, sondas y puesto en Marte. También el panel chico de cada máquina.
import { ENGINE, G0 } from './craft.js';
import { MACH, ROOMS, LINES, S } from './deck.js';
import { rates, machines, UPGRADES, canPay } from './works.js';
import { DRONES, PHASES, goodsAt, schedule, total, blocked, sum } from './fleet.js';
import { GOODS, RICH, yieldOf, sitesOf } from './resources.js';
import { MACHINES, RES } from './outpost.js';
import { fmt, con, hours, speed } from './format.js';
import { keyText } from './keys.js';

const $ = (id) => document.getElementById(id);
export const kg = (t) => (t * 1000 < 10 ? `${fmt(t * 1000, 1)} kg` : t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 2)} t`);
const bar = (v, low) => `<div class="gauge${low ? ' low' : ''}"><i style="width:${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%"></i></div>`;
const line = (a, b, cls = '') => `<div class="line"><span>${a}</span><b class="${cls}">${b}</b></div>`;
export const price = (c, cost, free) => (free ? 'Sin costo' : Object.entries(cost || {}).map(([r, t]) => { const has = c.cargo[r] || 0; return `<span class="${has + 1e-9 >= t ? 'good' : 'warn'}">${GOODS[r].name} ${kg(Math.min(has, t))} de ${kg(t)}</span>`; }).join(' · '));
const data = (o) => Object.entries(o).map(([k, v]) => `data-${k}="${v}"`).join(' ');
const btn = (act, text, o = {}, cls = '', off = false) => `<button data-do="${act}" ${data(o)}${cls ? ` class="${cls}"` : ''}${off ? ' disabled' : ''}>${text}</button>`;
const chip = (act, on, text, o, title = '') => `<button data-do="${act}" ${data(o)} class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${title}"` : ''}>${text}</button>`;
const bag = (b) => Object.entries(b || {}).filter(([, t]) => t > 5e-6).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ') || 'nada';
const TABS = { nave: 'Nave', maquinas: 'Máquinas', bodega: 'Bodega', sondas: 'Sondas', marte: 'Marte', mapa: 'Mapa' };

export class Computer {
  /** on: acciones del juego · w: {craft, fleet, post, body(), free, wired} */
  constructor(on, w) {
    this.on = on; this.w = w; this.open = false; this.tab = 'nave'; this.pick = null; this.box = null; this.out = false; this.yaw = 0.7; this.pitch = -0.25; this.t = 0; this.keys = {}; this.ask = ''; this.trip = { drone: 1, site: 0, res: 'hielo', part: 0.5 };
    for (const id of ['pc', 'box']) {
      $(id).onpointerdown = () => { this.held = true; }; $(id).onclick = (e) => this.click(e);
    }
    addEventListener('pointerup', () => setTimeout(() => { this.held = false; this.keys = {}; }, 0));
  }
  click(e) {
    const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const d = { ...b.dataset }, what = d.do, was = this.ask; if (e.detail) b.blur?.(); this.ask = '';
    if (what === 'close') return this.on.close();
    if (what === 'tab') { if (d.tab === 'mapa') return this.on.map(); this.tab = d.tab; this.out = false; $('pc').scrollTop = 0; }
    else if (what === 'out') this.out = !this.out;
    else if (what === 'pick') this.pick = d;
    else if (what === 'unpick') this.pick = null;
    else if (what === 'trip') this.trip[d.k] = d.k === 'res' ? d.v : +d.v;
    else if (what === 'order') this.on.order(this.trip);
    else if (d.sure && was !== what + (d.id || '')) this.ask = what + (d.id || ''); // lo que no se puede deshacer pide un segundo toque
    else this.on[what]?.(d);
    this.draw(true);
  }
  set(open, tab = this.tab) { this.open = open; this.out = false; this.tab = tab; this.keys = {}; this.ask = ''; if (open) this.box = null; $('pc').hidden = !open; document.body.dataset.pc = open ? 'on' : ''; this.draw(true); if (open) $('pc').focus({ preventScroll: true }); }
  /** Panel chico: {id} de una máquina o {i, j} para ampliar. null lo cierra */
  show(box) { this.box = box; this.keys = {}; $('box').hidden = !box; this.draw(true); if (box) ($('box').querySelector('button.on:not(:disabled), button:not(:disabled)') || $('box')).focus({ preventScroll: true }); }
  rotate(dx, dy) { this.yaw -= dx * 0.005; this.pitch = Math.min(1.2, Math.max(-1.2, this.pitch - dy * 0.005)); }
  /** La cámara de afuera se ve detrás de la pestaña Nave */
  get outside() { return this.open && this.tab === 'nave' && this.out; }

  update(dt, place) {
    this.place = place; this.t -= dt; if ((!this.open && !this.box) || this.t > 0) return; this.t = 0.2; this.draw();
  }
  draw(force) {
    if (!this.place) return;
    if (this.box) this.put('box', this.boxHtml(), force);
    if (!this.open) return;
    const tabs = Object.entries(TABS).filter(([k]) => k !== 'marte' || this.place.base).map(([k, n]) => `<button data-do="tab" data-tab="${k}" class="${this.tab === k ? 'on' : ''}"${this.tab === k ? ' aria-current="page"' : ''}>${n}</button>`).join('');
    $('pc').classList.toggle('see', this.outside);
    this.put('pc', `<header><strong>${this.w.craft.name || 'Computadora de a bordo'}</strong><nav>${tabs}</nav><button data-do="close" title="${keyText('Cerrar ([M] o Esc)')}">Cerrar</button></header><div class="pages">${this[this.tab]?.() || ''}</div>`, force);
  }
  /** Cambia el contenido sin perder el foco, el desplazamiento ni un clic a medias */
  put(id, html, force) {
    if (!force && (html === this.keys[id] || this.held)) return; this.keys[id] = html; const el = $(id), a = document.activeElement, inside = el.contains(a) && a !== el, name = (b) => JSON.stringify(b.dataset), was = inside ? name(a) : '', cols = [...el.querySelectorAll('.col')].map((c) => c.scrollTop);
    el.innerHTML = html; [...el.querySelectorAll('.col')].forEach((c, i) => { c.scrollTop = cols[i] || 0; });
    if (inside) ([...el.querySelectorAll('[data-do]:not(:disabled)')].find((b) => name(b) === was) || el).focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- nave
  nave() {
    const c = this.w.craft, sp = c.spec, P = this.place;
    const left = `<div class="col">
      ${P.tutorial ? `<section class="card"><h3>Armado en la Luna</h3><p>${P.steps < 3 ? 'Se hace a mano: buscá cada equipo dentro de la nave y usalo.' : 'Todo listo. Sentate en el puesto de pilotaje para despegar.'}</p>${P.steps < 3 ? btn('skip', 'Dejar todo armado', {}, 'quiet') : ''}</section>` : ''}
      <section class="card"><h3>Estado</h3>${line('Combustible', `${fmt(c.fuel, 1)} de ${fmt(sp.fuel, 0)} t`)}${bar(c.fuel / sp.fuel, c.fuel < sp.fuel * 0.2)}${line('Oxígeno', `${fmt(c.days, 1)} días`)}${bar(c.o2 / sp.o2, c.o2 < sp.o2 * 0.2)}${line('Bodega', `${kg(c.load)} de ${fmt(sp.hold, 0)} t`)}${bar(c.load / sp.hold)}
        ${P.moon && !P.tutorial ? btn('refill', c.ready ? 'Tanques llenos' : 'Llenar tanques', {}, 'on', c.ready) : ''}</section>
      <section class="card"><h3>Motor</h3><dl><dt>Tipo</dt><dd>${ENGINE.name}</dd><dt>Aceleración</dt><dd>${fmt(c.accel / G0, 2)} g</dd><dt>Empuje</dt><dd>${fmt(c.thrust, 0)} kN</dd><dt>Cambio de velocidad</dt><dd>${speed(c.dv)}</dd><dt>Masa total</dt><dd>${fmt(c.mass, 1)} t</dd></dl></section>
      ${P.away ? `<section class="card">${this.ask === 'rescue' ? `<h3>¿Pedir rescate?</h3><p>Te remolcan hasta la Luna y pasan 3 días. ${c.load > 1e-4 ? `Perdés la carga: ${bag(c.cargo)}.` : 'No llevás carga, así que solo perdés tiempo.'} Los tanques vuelven llenos.</p><div class="chips">${btn('keep', 'Seguir acá', {}, 'on')}${btn('rescue', 'Pedir rescate', { sure: 1 }, 'danger')}</div>` : btn('rescue', 'Pedir rescate…', { sure: 1 }, 'quiet')}</section>` : ''}</div>`;
    return `${left}<div class="col wide"><div class="plan"><div class="line"><h3>${c.deck.rooms.length} salas, ${fmt(sp.dry, 1)} t en seco</h3>${btn('out', this.out ? 'Ver el plano' : 'Ver por fuera')}</div>${this.out ? '<p class="seeHint">Arrastrá para girar</p>' : this.plano()}</div></div>${this.out ? '' : `<div class="col side">${this.detail()}</div>`}`;
  }
  /** Plano en planta. La proa queda arriba */
  plano() {
    const D = this.w.craft.deck, spots = D.spots(), K = 20, P = this.pick || {}, all = [...D.rooms, ...spots], x0 = Math.min(...all.map((r) => r.i)) * S - 2.6, x1 = Math.max(...all.map((r) => r.i)) * S + 2.6, z1 = Math.max(...all.map((r) => r.j)) * S + 4.6, q = (v) => (v * K).toFixed(1), r = rates(this.w.craft, this.w.fleet.need());
    const C = { cable: ['#ffb454', -0.22], cano: ['#7cc4e6', 0], tubo: ['#d8d5cc', 0.22] };
    const run = Object.entries(D.lines).map(([k, L]) => { let p = ''; for (const [t, v] of L) { const [x, z] = t.split(',').map(Number), o = C[k][1]; if (v & 1) p += `M${q(x + o)} ${q(z + o)}h${K}`; if (v & 2) p += `M${q(x + o)} ${q(z + o)}v${K}`; if (!v) p += `M${q(x + o)} ${q(z + o)}h1`; } return p ? `<path d="${p}" stroke="${C[k][0]}" stroke-width="2.6" stroke-linecap="round" fill="none"/>` : ''; }).join('');
    const items = D.items.filter((m) => m.kind !== 'puesto').map((m) => { const t = D.shape(m).tiles, a = Math.min(...t.map((p) => p[0])), b = Math.min(...t.map((p) => p[1])), w = Math.max(...t.map((p) => p[0])) - a + 1, h = Math.max(...t.map((p) => p[1])) - b + 1, on = r.k[m.id] > 0, bad = MACH[m.kind].use && m.mode !== 'off' && /^(Falta|Sin en|El |Salt)/.test(r.why[m.id] || '');
      return `<g data-do="pick" data-id="${m.id}" class="it${P.id === String(m.id) ? ' sel' : ''}"><title>${MACH[m.kind].name}${r.why[m.id] ? `: ${r.why[m.id]}` : ''}</title><rect x="${q(a - 0.42)}" y="${q(b - 0.42)}" width="${q(w - 0.16)}" height="${q(h - 0.16)}" rx="3" fill="${MACH[m.kind].use || MACH[m.kind].gen ? '#5a4a30' : '#34373e'}"/>${MACH[m.kind].use ? `<circle cx="${q(a - 0.42 + w - 0.4)}" cy="${q(b - 0.18)}" r="3" fill="${bad ? '#ff7a5c' : on ? '#7fbf8a' : '#77736a'}"/>` : ''}<text x="${q(a + w / 2 - 0.5)}" y="${q(b + h / 2 - 0.5)}">${{ o2: 'O₂', boca: 'Boca', valvula: 'V', computadora: 'PC', cargador: 'Carga', electro: 'Elec', horno: 'Fund', sabatier: 'Sab', generador: 'Gen', reactor: 'Reactor', deposito: 'Tanque', compuerta: 'Sondas' }[m.kind]}</text></g>`; }).join('');
    return `<svg viewBox="${q(x0)} ${q(-3.4)} ${q(x1 - x0)} ${q(z1 + 3.6)}" class="map" role="img" aria-label="Plano de la nave">
      <path d="M${q(-2.5)} ${q(-0.5)}L${q(-1)} ${q(-2.8)}H${q(1)}L${q(2.5)} ${q(-0.5)}Z" class="room"/>
      ${D.rooms.map((m) => `<g data-do="pick" data-i="${m.i}" data-j="${m.j}" class="rm${P.i === String(m.i) && P.j === String(m.j) ? ' sel' : ''}"><rect class="room" x="${q(S * m.i - 2.5)}" y="${q(S * m.j - 0.5)}" width="${S * K}" height="${S * K}"/><text class="nm" x="${q(S * m.i)}" y="${q(S * m.j + 4.25)}">${ROOMS[m.type].name}</text></g>`).join('')}
      ${D.doors().map((d) => (d.dir ? `<path class="door" d="M${q(d.x - 0.7)} ${q(d.z + 0.5)}h${1.4 * K}"/>` : `<path class="door" d="M${q(d.x + 0.5)} ${q(d.z - 0.7)}v${1.4 * K}"/>`)).join('')}${run}${items}
      ${spots.map((s) => `<g data-do="pick" data-i="${s.i}" data-j="${s.j}" class="spot${P.i === String(s.i) && P.j === String(s.j) ? ' sel' : ''}" tabindex="0" role="button" aria-label="Ampliar acá"><rect x="${q(S * s.i - 2.3)}" y="${q(S * s.j - 0.3)}" width="${(S - 0.4) * K}" height="${(S - 0.4) * K}" rx="6"/><text x="${q(S * s.i)}" y="${q(S * s.j + 2)}">+</text></g>`).join('')}</svg>`;
  }
  detail() {
    const p = this.pick, D = this.w.craft.deck; if (!p) return `<section class="card"><p>Tocá una sala, una máquina o un <b>+</b> para ampliar.</p>${Object.entries(LINES).map(([k, l]) => line(`<i class="ln ${k}"></i>${l.name}`, `${D.spool[k]} m en el rollo`)).join('')}<p>Las líneas y las máquinas se colocan caminando por la nave, con Construir (${keyText('[B]')}).</p></section>`;
    if (p.id) { const m = D.get(p.id); return m ? this.machine(m) : ''; }
    const r = D.room(+p.i, +p.j); if (!r) return this.grow(+p.i, +p.j);
    const no = D.canDropRoom(r); return `<section class="card"><h3>${ROOMS[r.type].name}</h3><p>${ROOMS[r.type].text}.</p>${r.type === 'cabina' ? '' : no ? `<p class="dim">${no}</p>` : this.ask === `dropRoom${p.i},${p.j}` ? `<p>${this.leaves(r)} ¿La sacás?</p>${btn('dropRoom', 'Sí, sacarla', { i: p.i, j: p.j, id: `${p.i},${p.j}`, sure: 1 }, 'danger')}` : btn('dropRoom', 'Sacar sala…', { i: p.i, j: p.j, id: `${p.i},${p.j}`, sure: 1 })}</section>`;
  }
  /** Qué pasa si se saca una sala */
  leaves(r) {
    const c = this.w.craft, cost = ROOMS[r.type].cost, back = Object.values(cost).reduce((a, b) => a + b, 0), hold = c.spec.hold - (r.type === 'bodega' ? 6 : 0) - c.load, fuel = c.fuel - (c.spec.fuel - ({ motor: 10, tanque: 12 }[r.type] || 0));
    return `${this.w.free ? '' : r.base ? 'Vino con la nave: no devuelve materiales.' : back > hold + 1e-9 ? `<span class="warn">En la bodega no entra todo: vas a perder ${kg(back - Math.max(0, hold))} de materiales.</span>` : `Recuperás ${bag(cost)}.`}${fuel > 0.05 ? ` <span class="warn">Se pierden ${fmt(fuel, 1)} t de combustible.</span>` : ''}`;
  }
  grow(i, j) {
    const c = this.w.craft, D = c.deck; return `<section class="card"><h3>Ampliar por acá</h3>${Object.entries(ROOMS).filter(([t]) => t !== 'cabina').map(([t, r]) => { const no = D.canRoom(t, i, j), ok = !no && (this.w.free || canPay(c, r.cost)); return `<div class="machine"><div><strong>${r.name}</strong><small>${r.text}</small><small>${no ? `<span class="warn">${no}</span>` : price(c, r.cost, this.w.free)}</small></div>${btn('room', 'Construir', { type: t, i, j }, ok ? 'on' : '', !ok)}</div>`; }).join('')}</section>`;
  }

  // ------------------------------------------------------------ máquinas
  machine(m, order = 0) {
    const c = this.w.craft, D = c.deck, M = MACH[m.kind], r = rates(c, this.w.fleet.need()), why = r.why[m.id], links = D.links(m);
    if (!M.use) { const n = M.gen ? D.joined(m, 'cable').map((x) => r.nets[x]) : []; return `<section class="card"><h3>${M.name}</h3><p>${M.text || ''}</p>${M.gen ? line('Da', `${M.gen} kW`) + (n.length ? n.map((x) => line('Su cable usa', `${fmt(x.load, 0)} de ${fmt(Math.min(x.supply, LINES.cable.cap), 0)} kW`)).join('') : '<p class="warn">No tiene cable: no alimenta nada</p>') : ''}${M.fixed ? '' : this.take(m)}</section>`; }
    return `<section class="card shop"><div class="line"><h3>${order ? `${order}. ` : ''}${M.name}</h3><small>${M.use} kW</small></div><small>${M.text}</small>
      <small class="${why ? (/^(Falta|Sin en|El |Salt)/.test(why) ? 'warn' : '') : 'good'}">${why ? `${r.k[m.id] > 0 ? `${Math.round(r.k[m.id] * 100)} %: ` : ''}${why}` : 'Trabajando'}</small>
      <ul class="links">${links.map((l) => `<li class="${l.ok ? 'good' : l.opt ? 'dim' : 'warn'}"><i class="ln ${l.line}"></i>${l.line === 'cable' ? 'Energía' : `${GOODS[l.res].name} ${l.dir === 'in' ? 'entra' : 'sale'}`}${l.ok ? '' : `: ${l.opt && l.net === undefined ? 'opcional' : l.why.toLowerCase()}`}</li>`).join('')}</ul>
      <div class="chips">${['off', 'on', 'auto'].map((v, i) => chip('mode', m.mode === v, ['Apagada', 'Prendida', 'Automática'][i], { id: m.id, v })).join('')}</div>
      ${m.mode === 'auto' ? `<p>${M.rule(m.level)}</p>${M.levels.length > 1 ? `<div class="chips">${M.levels.map((x) => chip('level', x === m.level, `${x} ${M.unit}`, { id: m.id, v: x })).join('')}</div>` : ''}` : ''}
      <div class="chips">${links.some((l) => !l.ok) && (this.w.wired || this.w.free) ? btn('wire', 'Conectar sola', { id: m.id }, '', false) : ''}${order > 1 ? btn('first', 'Darle prioridad', { id: m.id }) : ''}${order ? '' : this.take(m)}</div></section>`;
  }
  take(m) { return btn('take', this.ask === `take${m.id}` ? 'Sí, desarmar' : 'Desarmar…', { id: m.id, sure: 1 }, this.ask === `take${m.id}` ? 'danger' : ''); }
  maquinas() {
    const c = this.w.craft, r = rates(c, this.w.fleet.need()), list = machines(c.deck);
    return `<div class="col"><section class="card"><h3>Energía</h3>${r.nets.length ? r.nets.map((n, i) => `${line(`Cable ${i + 1}`, n.supply ? `${fmt(n.load, 0)} de ${fmt(Math.min(n.supply, LINES.cable.cap), 0)} kW` : 'sin generador', !n.supply ? 'warn' : '')}${bar(n.supply ? n.load / Math.min(n.supply, LINES.cable.cap) : 0)}`).join('') : '<p>No hay cables tendidos.</p>'}<p>Si no alcanza, la reciben primero las máquinas de arriba. Un cable aguanta hasta ${LINES.cable.cap} kW.</p></section>
      <section class="card"><h3>Construir más</h3><p>Caminando por la nave: ${keyText('[B]')} abre las herramientas.</p>${Object.entries(MACH).filter(([, m]) => m.cost).map(([, m]) => `<div class="machine"><div><strong>${m.name}</strong><small>${m.text}</small><small>${price(c, m.cost, this.w.free)}</small></div></div>`).join('')}</section></div>
      <div class="col wide grid">${list.map((m, i) => this.machine(m, i + 1)).join('') || '<p>No hay máquinas.</p>'}</div>`;
  }
  bodega() {
    const c = this.w.craft, cargo = Object.entries(c.cargo).filter(([, t]) => t > 5e-6);
    return `<div class="col wide"><section class="card"><h3>${kg(c.load)} de ${fmt(c.spec.hold, 0)} t</h3>${bar(c.load / c.spec.hold, c.load > c.spec.hold * 0.98)}${cargo.length ? cargo.map(([r, t]) => `<div class="machine"><div><strong>${GOODS[r]?.name || r}: ${kg(t)}</strong><small>Sirve para: ${GOODS[r]?.use || ''}</small></div>${btn('dump', this.ask === `dump${r}` ? 'Sí, tirar todo' : 'Tirar…', { id: r, sure: 1 }, this.ask === `dump${r}` ? 'danger' : '')}</div>`).join('') : '<p>Vacía. Las sondas traen materiales de los mundos que orbités.</p>'}</section></div>
      <div class="col wide"><section class="card"><h3>Mejoras</h3>${Object.entries(UPGRADES).map(([id, u]) => `<div class="machine"><div><strong>${u.name}</strong><small>${u.text}</small>${c.up[id] ? '<small class="good">Instalada</small>' : `<small>${price(c, u.cost, this.w.free)}</small>`}</div>${c.up[id] ? '' : btn('upgrade', 'Instalar', { id }, this.w.free || canPay(c, u.cost) ? 'on' : '', !(this.w.free || canPay(c, u.cost)))}</div>`).join('')}</section></div>`;
  }

  // -------------------------------------------------------------- sondas
  sondas() {
    const { craft: c, fleet } = this.w, slots = c.spec.slots, full = fleet.list.length >= slots; if (!fleet.list.length) return '';
    if (!fleet.get(this.trip.drone)) this.trip.drone = (fleet.list.find((d) => d.phase === 'nave') || fleet.list[0]).id;
    const d = fleet.get(this.trip.drone);
    return `<div class="col"><section class="card"><h3>Hangar: ${fleet.list.length} de ${slots}</h3>${fleet.list.map((x) => `<button data-do="trip" data-k="drone" data-v="${x.id}" class="row${x === d ? ' on' : ''}"><b>${x.name}</b><small>${x.phase === 'nave' ? (x.cargo ? 'Espera lugar en la bodega' : x.charge < 1 ? `Cargando, ${fmt(x.charge * 100, 0)} %` : 'Lista') : `${PHASES[x.phase]}${x.phase === 'espera' ? '' : `, ${hours(fleet.left(x))}`}`}</small></button>`).join('')}</section>
      <section class="card"><h3>Construir sondas</h3>${full ? '<p>Hangar completo. Sumá una sala Hangar para llevar dos más.</p>' : ''}${Object.entries(DRONES).map(([id, m]) => { const big = m.hold && c.spec.hold < m.hold, ok = !full && !big && (this.w.free || canPay(c, m.cost)); return `<div class="machine"><div><strong>${m.name}</strong><small>${m.text}. Carga ${kg(m.cap)}</small><small>${price(c, m.cost, this.w.free)}</small></div>${btn('drone', full ? 'Sin lugar' : big ? 'No entra' : 'Construir', { id }, ok ? 'on' : '', !ok)}</div>`; }).join('')}</section></div>
      <div class="col wide">${this.drone(d)}${fleet.log.length ? `<section class="card"><h3>Bitácora</h3>${fleet.log.map((l) => `<p>${l.name}, ${l.site} (${l.world}): ${bag(l.bag)} en ${hours(l.h)}${l.broke ? '. Volvió con la broca rota' : ''}</p>`).join('')}</section>` : ''}</div>`;
  }
  drone(d) {
    const { craft: c, fleet, body, bodyOf } = this.w, o = this.trip, m = DRONES[d.model], b = body(), trips = d.trips ? ` · ${d.trips} viaje${d.trips > 1 ? 's' : ''}` : '';
    if (d.phase !== 'nave') {
      const w = bodyOf(d.body), all = fleet.bag(d), work = d.phase === 'trabajo' && !d.back, site = sitesOf(w)[d.order.site], room = m.cap - sum(all), x = d.phase === 'espera' ? 1 : d.t / d.plan[d.phase], away = ['caida', 'entrada', 'trabajo'].includes(d.phase) && !d.back;
      return `<section class="card"><h3>${d.name}</h3><p>${d.site}, ${d.world}</p>${line(PHASES[d.phase], d.phase === 'espera' ? con('de', d.world) : `vuelve en ${hours(fleet.left(d))}`)}${bar(x)}${d.back && d.phase === 'entrada' ? '<p>Orden recibida: vuelve apenas toque el suelo.</p>' : ''}
        <h4>Carga: ${kg(sum(all))} de ${kg(m.cap)}</h4>${bar(sum(all) / m.cap)}${Object.entries(all).filter(([, t]) => t > 1e-6).map(([r, t]) => `<div class="line"><span>${GOODS[r].name}${work && r === d.res ? ' <small>juntando</small>' : ''}</span><b>${kg(t)} ${btn('toss', this.ask === `toss${d.id}-${r}` ? 'Sí, tirar' : 'Tirar…', { id: `${d.id}-${r}`, sure: 1 }, this.ask === `toss${d.id}-${r}` ? 'mini danger' : 'mini')}</b></div>`).join('')}
        ${work ? `<h4>Qué junta con el lugar que queda (${kg(room)})</h4><div class="chips">${goodsAt(d.model, site).map((r) => chip('dig', r === d.res, GOODS[r].name, { id: d.id, v: r }, `Sirve para: ${GOODS[r].use}`)).join('')}</div>${room > 1e-3 && d.want < room + d.got - 1e-3 ? btn('dig', 'Llenar hasta el tope', { id: d.id, v: d.res }) : ''}` : ''}
        <h4>Órdenes</h4><div class="chips">${btn('watch', 'Seguir con la cámara', { id: d.id }, 'on')}${away ? btn('recall', d.phase === 'caida' ? 'Cancelar y volver' : 'Volver ya', { id: d.id }, 'danger') : ''}</div>
        <label><input type="checkbox" data-do="repeat" data-id="${d.id}" ${d.repeat ? 'checked' : ''} /> Repetir este viaje sola</label></section>`;
    }
    const head = `<h3>${d.name}</h3><small>${m.text}. Carga hasta ${kg(m.cap)}${trips}</small>${line('Batería', `${fmt(d.charge * 100, 0)} %`)}${bar(d.charge, d.charge < 0.2)}`;
    if (d.cargo) return `<section class="card">${head}<p class="warn">No entra en la bodega: le quedan ${bag(d.cargo)}. Usá o tirá algo.</p><div class="chips">${Object.keys(d.cargo).map((r) => btn('toss', this.ask === `toss${d.id}-${r}` ? 'Sí, tirar' : `Tirar ${GOODS[r].name.toLowerCase()}…`, { id: `${d.id}-${r}`, sure: 1 })).join('')}</div></section>`;
    if (!b) return `<section class="card">${head}<p>Las sondas salen con la nave en órbita.</p></section>`;
    const no = blocked(d.model, b); if (no) return `<section class="card">${head}<p class="warn">${b.name}: ${no.toLowerCase()}.</p></section>`;
    const sites = sitesOf(b); o.site = Math.min(o.site, sites.length - 1); const s = sites[o.site], goods = goodsAt(d.model, s).sort((x, y) => yieldOf(s, y) - yieldOf(s, x)); if (!goods.includes(o.res)) o.res = goods[0];
    const t = m.cap * o.part, p = schedule(b, d.model, s, o.res, t, c.up), all = total(p), free = c.spec.hold - c.load, charger = machines(c.deck).some((x) => x.kind === 'cargador' && x.mode !== 'off' && c.deck.ready(x));
    return `<section class="card">${head}
      <h4>Dónde baja, en ${con('', b.name)}</h4><div class="chips">${sites.map((x, i) => chip('trip', i === o.site, x.name, { k: 'site', v: i })).join('')}</div><p>${s.text}.</p>
      <h4>Qué junta</h4><div class="chips">${goods.map((r) => chip('trip', r === o.res, `${GOODS[r].name} <small>${RICH[Math.max(s.ground[r] || 0, s.air[r] || 0)]}</small>`, { k: 'res', v: r })).join('')}</div><p>Sirve para: ${GOODS[o.res].use}.</p>
      <h4>Cuánto</h4><div class="chips">${[0.25, 0.5, 1].map((x) => chip('trip', x === o.part, kg(m.cap * x), { k: 'part', v: x })).join('')}</div>
      <dl><dt>Bajar de la órbita</dt><dd>${hours(p.caida)}</dd><dt>Entrada y descenso</dt><dd>${hours(p.entrada)}</dd><dt>Extraer</dt><dd>${hours(p.trabajo)}</dd><dt>Subir y alcanzarte</dt><dd>${hours(p.subida + p.cita)}</dd><dt><b>Total</b></dt><dd><b>${hours(all)}, unos ${fmt(Math.max(1, all), 0)} min tuyos</b></dd></dl>
      ${free < t ? `<p class="warn">En la bodega solo entran ${kg(free)}.</p>` : ''}
      ${btn('order', d.charge >= 1 ? 'Lanzar' : charger ? 'Cargando batería' : 'Sin cargador conectado', {}, d.charge >= 1 ? 'on' : '', d.charge < 1)}</section>`;
  }

  // --------------------------------------------------------------- marte
  marte() {
    const p = this.w.post, here = this.place.mars, { k, why, net, load } = p.rates(), L = p.limit, soon = p.next(), kit = Object.values(p.kit).some((n) => n > 0);
    return `<div class="col wide"><section class="card"><h3>Producción del puesto</h3>${line('Energía', `${fmt(load, 0)} de ${p.supply} kW`)}${bar(p.supply ? load / p.supply : 0)}
      ${Object.entries(RES).map(([r, n]) => `<div class="line"><span>${n}</span><b>${kg(p.stock[r])} <small>${Math.abs(net[r]) < 1e-6 ? 'estable' : `${net[r] > 0 ? '+' : '−'}${fmt(Math.abs(net[r]) * 1000, 1)} kg/h`}</small>${here && r !== 'oxigeno' ? ` ${btn('load', 'Cargar', { res: r }, 'mini', p.stock[r] <= 0.0005)}` : ''}</b></div>${bar(p.stock[r] / L)}`).join('')}
      <p>Límite: ${fmt(L, 1)} t de cada uno.${soon.h < 1e4 ? ` ${RES[soon.r]} ${soon.full ? 'se llena' : 'se agota'} en ${hours(soon.h)}.` : ''}</p><label><input type="checkbox" data-do="auto" ${p.auto ? 'checked' : ''} /> Reponer el oxígeno de la nave al aterrizar</label></section></div>
      <div class="col wide"><section class="card"><h3>Máquinas</h3>${here ? '' : '<p>Trabajan solas. Para construir más, volvé a Marte.</p>'}${here && kit ? '<p>La nave trae un equipo inicial. Lo demás se construye con el metal que produzcas.</p>' : ''}
      ${Object.entries(MACHINES).map(([id, m]) => { const n = p.count[id] || 0; return `<div class="machine"><div><strong>${m.name}${n ? ` ×${n}` : ''}</strong><small>${m.text}${m.use ? ` · ${m.use} kW` : ''}</small>${n && m.use ? `<small class="${why[id] ? 'warn' : 'good'}">${why[id] ? `${Math.round(k[id] * 100)} %: ${why[id].toLowerCase()}` : 'Trabajando'}</small>` : ''}</div>${here ? btn('build', p.kit[id] > 0 ? 'Instalar' : `${fmt(m.cost * 1000, 0)} kg`, { id }, p.can(id) && p.kit[id] > 0 ? 'on' : '', !p.can(id)) : ''}</div>`; }).join('')}</section></div>`;
  }
  /** Panel chico, para usar parado frente a algo */
  boxHtml() {
    const B = this.box, m = B.id !== undefined ? this.w.craft.deck.get(B.id) : null; if (B.id !== undefined && !m) { this.show(null); return ''; }
    return `${m ? this.machine(m) : this.grow(B.i, B.j)}<button data-do="close" class="x">${keyText('Cerrar ([F])')}</button>`;
  }
}
