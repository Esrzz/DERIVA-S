// Computadora de a bordo: resumen con avisos, plano, producción, depósito, video, y planeta con sondas. También el panel chico de cada máquina.
import { G0, balance } from './craft.js';
import { MACH, ROOMS, LINES, RADIATOR, LEVEL, levelOf, floorName } from './deck.js';
import { plano, VISTAS, GAS, LINE, icon, cargoOf, useful } from './plano.js';
import { HAUL, rates, flows, bottleneck, machines, UPGRADES, STAGES, canPay, creative } from './works.js';
import { makersOf, worldsOf, usesOf, buildOf } from './sources.js';
import { DRONES, MODS, PHASES, goodsAt, schedule, statsOf, total, blocked, sum, cleanName } from './fleet.js';
import { GOODS, KINDS, RICH, goodName, yieldOf, sitesOf } from './resources.js';
import { FAULTS, spare, what, patchCost } from './faults.js';
import { isSolid } from './solid.js';
import { DRIVES } from './rules.js';
import { fmt, con, hours, mins, kwh, speed } from './format.js';
import { keyText, nameOf, keyOf } from './keys.js';

const $ = (id) => document.getElementById(id);
export const kg = (t) => (t * 1000 < 10 ? `${fmt(t * 1000, 1)} kg` : t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 2)} t`);
const bar = (v, low) => `<div class="gauge${low ? ' low' : ''}"><i style="width:${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%"></i></div>`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const line = (a, b, cls = '') => `<div class="line"><span>${a}</span><b class="${cls}">${b}</b></div>`;
/** ask: lo que falta se puede tocar para saber de dónde sale */
export const price = (c, cost, free, ask = true) => (free || creative.on ? 'Sin costo' : Object.entries(cost || {}).map(([r, t]) => { const has = c.cargo[r] || 0; const ok = has + 1e-9 >= t, text = `${GOODS[r].name} ${kg(t)}${ok ? '' : ` (tenés ${kg(has)})`}`; return ask && !ok ? `<button class="ask warn" data-do="src" data-id="${r}" title="De dónde sale">${text}</button>` : `<span class="${ok ? 'good' : 'warn'}">${text}</span>`; }).join(' · '));
const data = (o) => Object.entries(o).map(([k, v]) => `data-${k}="${v}"`).join(' ');
const btn = (act, text, o = {}, cls = '', off = false) => `<button data-do="${act}" ${data(o)}${cls ? ` class="${cls}"` : ''}${off ? ' disabled' : ''}>${text}</button>`;
const chip = (act, on, text, o, title = '') => `<button data-do="${act}" ${data(o)} class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${title}"` : ''}>${text}</button>`;
const bag = (b) => Object.entries(b || {}).filter(([, t]) => t > 5e-6).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' y ') || 'nada';
const bagIn = (b) => Object.entries(b || {}).map(([r, t]) => `${kg(t)} de ${GOODS[r].name.toLowerCase()}`).join(' + ');
const TABS = { resumen: 'Resumen', nave: 'Nave', produccion: 'Producción', bodega: 'Depósito', planeta: 'Planeta y sondas', video: 'Video', nova: 'Nova', mapa: 'Mapa' };
const MAPS = new Set('callisto charon dione earth enceladus europa ganymede iapetus io jupiter mars mercury mimas moon pluto rhea tethys triton'.split(' '));
const INK = { hielo: '#9ad4f0', hematita: '#ff7d5c', ilmenita: '#c3a8f5', silice: '#f3e6bb', sulfatos: '#f0dc4e', azufre: '#f0dc4e', regolito: '#c2a884', helio3: '#86e6b4', co2: '#c9c4ba', nitrogeno: '#8fb4ff', metano: '#7fd6c8' };
const D_LINK = /un cable|un caño|un tubo|el cable|el caño|el tubo|no llega|conect/i;
const PROBLEM = /^(Falta|Sin en|El |Salt|Avería|Llave|Demasiado|Filtro|Depósito|Acá)/;
const up = (s) => s[0].toUpperCase() + s.slice(1);
const perMin = (t) => { const k = t * 1000; return Math.abs(k) < 0.005 ? '0' : `${k > 0 ? '+' : '−'}${fmt(Math.abs(k), Math.abs(k) < 10 ? 1 : 0)}`; };
/** Línea de las últimas 24 horas */
const spark = (list) => { if (list.length < 2) return ''; const a = Math.min(...list), b = Math.max(...list), h = b - a || 1; return `<svg class="spark" viewBox="0 0 72 20" aria-hidden="true"><path d="${list.map((v, i) => `${i ? 'L' : 'M'}${(i / (list.length - 1) * 70 + 1).toFixed(1)} ${(b === a ? 10 : 18 - (v - a) / h * 16).toFixed(1)}`).join('')}"/></svg>`; };

export class Computer {
  /** on: acciones del juego · w: {craft, fleet, body(), free, wired} */
  constructor(on, w) {
    this.on = on; this.w = w; this.open = false; this.tab = 'resumen'; this.pick = null; this.box = null; this.out = false; this.vista = 'todo'; this.floor = 0; this.yaw = 0.7; this.pitch = -0.25; this.t = 0; this.keys = {}; this.ask = ''; this.src = ''; this.trip = { drone: 1, site: 0, res: 'hielo', part: 0.5 };
    for (const id of ['pc', 'box']) {
      $(id).onpointerdown = () => { this.held = true; }; $(id).onclick = (e) => this.click(e);
      $(id).onchange = (e) => { const i = e.target.closest('[data-name]'); if (!i) return; if (i.dataset.name === 'new') this.fresh = cleanName(i.value); else this.on.name({ id: i.dataset.name, v: i.value }); };
      $(id).onsubmit = (e) => { e.preventDefault(); const i = e.target.querySelector('[data-chat]'), v = i?.value || ''; if (!v.trim() || !this.w.chat.open) return; i.value = ''; this.on.chat('enviar', v); this.draw(true); };
      $(id).onkeydown = (e) => { if (!e.target.matches('[data-name]')) return; e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); $(id).focus({ preventScroll: true }); } };
    }
    addEventListener('pointerup', () => setTimeout(() => { this.held = false; this.keys = {}; }, 0));
  }
  click(e) {
    const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const d = { ...b.dataset }, what = d.do, was = this.ask; if (e.detail) b.blur?.(); this.ask = '';
    if (what === 'close') return this.on.close();
    if (what === 'tab') { this.src = ''; if (d.tab === 'mapa') return this.on.map(); this.tab = d.tab; this.out = false; $('pc').scrollTop = 0; }
    else if (what === 'src') this.src = this.src === d.id ? '' : d.id;
    else if (what === 'out') this.out = !this.out;
    else if (what === 'pick') this.aim(d);
    else if (what === 'floor') { this.floor = +d.v; this.pick = null; }
    else if (what === 'unpick') this.pick = null;
    else if (what === 'vista') { this.vista = d.v; this.pick = null; }
    else if (what === 'trip') this.trip[d.k] = d.k === 'res' ? d.v : +d.v;
    else if (what === 'order') this.on.order(this.trip);
    else if (what === 'go') { this.src = ''; this.tab = d.tab; this.out = false; if (d.id) this.aim({ id: d.id }); $('pc').scrollTop = 0; }
    else if (d.sure && was !== what + (d.id || '')) this.ask = what + (d.id || ''); // lo que no se puede deshacer pide un segundo toque
    else this.on[what]?.(d);
    this.draw(true);
  }
  set(open, tab = this.tab) { this.open = open; this.src = ''; this.out = false; this.tab = tab; this.keys = {}; this.ask = ''; if (open) this.box = null; $('pc').hidden = !open; document.body.dataset.pc = open ? 'on' : ''; this.draw(true); if (open) $('pc').focus({ preventScroll: true }); }
  /** Panel chico: {id} de una máquina o {i, j} para ampliar. null lo cierra */
  show(box) { this.box = box; this.src = ''; this.keys = {}; $('box').hidden = !box; this.draw(true); if (box) ($('box').querySelector('button.on:not(:disabled), button:not(:disabled)') || $('box')).focus({ preventScroll: true }); }
  rotate(dx, dy) { this.yaw -= dx * 0.005; this.pitch = Math.min(1.2, Math.max(-1.2, this.pitch - dy * 0.005)); }
  /** La cámara de afuera se ve detrás de la pestaña Nave */
  get outside() { return this.open && this.tab === 'nave' && this.out; }

  update(dt, place) {
    this.place = place; this.t -= dt; if ((!this.open && !this.box) || this.t > 0) return; this.t = 0.2; this.draw();
  }
  /** Lo que muestra la computadora: lo mismo en la ventana abierta y en el monitor de la nave */
  html() {
    if (!this.place) return '';
    this.now = this.read(); this.now.tick = Math.floor(performance.now() / 200); const badge = {}; for (const a of this.now.alerts) if (a.tab) badge[a.tab] = (badge[a.tab] || 0) + 1;
    const tabs = Object.entries(TABS).map(([k, n]) => `<button data-do="tab" data-tab="${k}" class="${this.tab === k ? 'on' : ''}"${this.tab === k ? ' aria-current="page"' : ''}>${n}${badge[k] ? `<em title="Avisos">${badge[k]}</em>` : ''}</button>`).join('');
    return `<header><strong>${this.w.craft.name || 'Computadora de a bordo'}</strong><nav>${tabs}</nav><button data-do="close" title="${keyText('Cerrar ([M] o Esc)')}">Cerrar</button></header><div class="pages">${this[this.tab]?.() || ''}</div>${this.source()}`;
  }
  draw(force) {
    if (!this.place) return;
    this.now = null; if (this.box) this.put('box', this.boxHtml(), force);
    if (!this.open) return;
    $('pc').classList.toggle('see', this.outside);
    this.put('pc', this.html(), force);
  }
  /** Cambia el contenido sin perder el foco, el desplazamiento ni un clic a medias */
  put(id, html, force) {
    const el = $(id), a = document.activeElement, act = el.contains(a) && a.matches('[data-name]'); if (!force && (html === this.keys[id] || this.held || act)) return; this.keys[id] = html; const inside = el.contains(a) && a !== el, name = (b) => JSON.stringify(b.dataset), was = inside ? name(a) : '', cols = [...el.querySelectorAll('.col')].map((c) => c.scrollTop), typed = el.querySelector('[data-chat]'), sel = typed && [typed.value, typed.selectionStart, typed.selectionEnd, typed === a], log = el.querySelector('.log'), n = log?.dataset.n, top = log?.scrollTop;
    el.innerHTML = html; [...el.querySelectorAll('.col')].forEach((c, i) => { c.scrollTop = cols[i] || 0; });
    const L = el.querySelector('.log'), I = el.querySelector('[data-chat]'); if (L && L.dataset.n === n) L.scrollTop = top; // un mensaje nuevo baja al final; si no, queda donde estabas leyendo
    if (I && sel) { I.value = sel[0]; if (sel[3]) { I.focus({ preventScroll: true }); I.setSelectionRange(sel[1], sel[2]); return; } }
    if (inside) ([...el.querySelectorAll('[data-do]:not(:disabled)')].find((b) => name(b) === was) || el).focus({ preventScroll: true });
  }

  /** Cálculos de este dibujo, una sola vez para todas las pestañas */
  /** Elige algo del plano y muestra su piso */
  aim(d) { this.pick = d; const m = d.id && this.w.craft.deck.get(d.id); if (m) this.floor = levelOf(m.x); }
  read() {
    const c = this.w.craft, D = c.deck, need = this.w.fleet.need(), r = rates(c, need), F = flows(c, need, r), neck = bottleneck(c, r), bal = c.balance, alerts = [], add = (tab, text, bad, id) => alerts.push({ tab, text, bad, id }), post = this.w.fleet;
    if (!this.place.tutorial) {
      for (const f of D.faults) add('nave', `${what(D, f)}: ${FAULTS[f.kind].text.toLowerCase()}. Se arregla a pie, la marca roja te lleva${spare(c, f) ? '' : `. No hay ${GOODS[FAULTS[f.kind].spare[0]].name.toLowerCase()} de repuesto: el arreglo va a durar poco`}`, 1, f.item);
      if (c.hurt > 0.15) add('nave', `El casco está al ${fmt((1 - c.hurt) * 100, 0)} %. Reparalo antes del próximo golpe`, c.hurt > 0.5);
      if (c.temp > 45) add('nave', `La nave está a ${fmt(c.temp, 0)} °C y las máquinas trabajan al ${fmt(c.cool * 100, 0)} %. Poné radiadores o apagá algo`, 1);
      if (c.fuel < c.spec.fuel * 0.15) add('bodega', 'Queda poco combustible', 1); if (c.o2 < c.spec.o2 * 0.2) add('produccion', `Queda oxígeno para ${mins(c.air)}`, 1);
      if (Math.abs(bal.skew) > 0.004) add('nave', 'La nave está torcida: al acelerar a mano la proa se va sola y gasta más', 1); else if (bal.f < 0.9) add('nave', `Por el peso a un costado, los motores empujan al ${fmt(bal.f * 100, 0)} %`);
      if (neck && !/calor|Filtro|Avería/.test(neck.why)) add('produccion', `${MACH[neck.m.kind].name}: ${neck.why.toLowerCase()}`, 0, neck.m.id); if (c.load > c.spec.hold * 0.98) add('bodega', 'El depósito está lleno');
      if (c.wait > 1e-6) { const l = c.deck.links(c.deck.items.find((m) => m.kind === 'boca'))[0]; if (!l.ok) add('bodega', `Hay ${kg(c.wait)} parados en el módulo de sonda: falta un tubo hasta el depósito`, 1); }
      for (const d of post.list) { if (d.cargo) add('planeta', `${d.name} no puede descargar: el módulo de sonda está lleno`); if (d.bit >= 1 && !(c.cargo.brocas >= 0.002)) add('planeta', `${d.name} tiene la broca gastada: extrae a la mitad. La impresora hace brocas`); }
    }
    return { r, F, neck, bal, alerts, need };
  }

  /** De dónde sale un material y para qué sirve */
  source() {
    const r = this.src; if (!r) return ''; const { craft: c, fleet } = this.w, G = GOODS[r], low = (x) => goodName(x).toLowerCase(), make = makersOf(r), all = this.w.worlds?.() || [], sites = worldsOf(r, all), here = this.w.body(), use = usesOf(r);
    const link = (x) => `<button class="ask" data-do="src" data-id="${x}">${low(x)}</button>`, own = (kind) => c.deck.items.some((m) => m.kind === kind);
    const veins = all.flatMap((b) => fleet.survey.found(b).map((s, i) => ({ b, s, left: fleet.survey.left(b, i, r), k: yieldOf(s, r) }))).filter((v) => v.k > 0 && v.left > 1e-3 && v.s.size[r] !== undefined).sort((x, y) => (y.b === here) - (x.b === here) || y.k - x.k).slice(0, 3);
    const best = sites.slice(0, 5), need = [...new Set(best.map((x) => x.drone))];
    return `<aside class="source card" role="dialog" aria-label="De dónde sale"><div class="line"><h3>¿De dónde saco ${low(r)}?</h3><button data-do="src" data-id="${r}">Cerrar</button></div><p>Tenés ${kg(r === 'oxigeno' ? c.o2 / 1000 : c.cargo[r] || 0)}. Sirve para ${G.use}.</p>
      ${make.length ? `<h4>Se hace a bordo</h4>${make.slice(0, 3).map((x) => `<div class="machine">${icon(x.kind)}<div><strong>${MACH[x.kind].name}${own(x.kind) ? '' : ' <span class="warn">(no tenés)</span>'}</strong><small>Con ${Object.keys(x.in).map(link).join(' y ')}: ${kg(x.out[r])} por minuto${Object.keys(x.in).map((y) => [y, worldsOf(y, all).slice(0, 3)]).filter(([, l]) => l.length).map(([y, l]) => `<br>${goodName(y)}: ${l.map((v) => v.b.name).join(', ')}`).join('')}</small></div>${own(x.kind) ? btn('go', 'Ver', { tab: 'nave', id: c.deck.items.find((m) => m.kind === x.kind).id }) : MACH[x.kind].cost && this.canHold() ? btn('hold', 'Construir', { id: x.kind }) : ''}</div>`).join('')}` : ''}
      ${veins.length ? `<h4>Vetas que ya encontraste</h4>${veins.map((v) => line(`${v.s.name} <small>(${v.b.name})</small>`, `quedan ${kg(v.left)}`)).join('')}` : ''}
      ${best.length ? `<h4>Con una sonda, en</h4>${best.map((x) => line(`${x.b.name}${x.air ? ' <small>(del aire)</small>' : ''}`, `${RICH[x.rich]} <small>${DRONES[x.drone].name}</small>`)).join('')}${need.length && !fleet.list.some((d) => need.includes(d.model)) ? `<p class="warn">Hace falta una sonda ${need.map((n) => DRONES[n].name).join(' o ')}.</p>` : ''}` : make.length ? '' : '<p>No se junta en ningún mundo conocido.</p>'}
      ${use.build.length ? `<h4>Lo piden</h4><p>${use.build.slice(0, 8).map((x) => `${x.name} (${kg(x.t_)})`).join(', ')}${use.build.length > 8 ? ` y ${use.build.length - 8} más` : ''}.</p>` : ''}</aside>`;
  }
  canHold() { return !this.place.tutorial; }
  /** Botón para fijar algo como objetivo y verlo en pantalla */
  pinBtn(t, id) { if (this.w.free || this.place.tutorial) return ''; const p = this.w.pin, on = p?.t === t && p.id === id; return btn('pin', on ? 'Fijado' : 'Fijar', { t, id }, `mini${on ? ' on' : ''}`); }
  /** Lo que falta para lo fijado */
  pinned() {
    const b = buildOf(this.w.pin), c = this.w.craft; if (!b) return ''; const ok = canPay(c, b.cost);
    return `<section class="card"><div class="line"><h3>Fijaste: ${b.name}</h3>${btn('pin', 'Soltar', this.w.pin, 'mini')}</div>${Object.entries(b.cost).map(([r, t]) => { const h = c.cargo[r] || 0; return `${line(h + 1e-9 >= t ? GOODS[r].name : `<button class="ask" data-do="src" data-id="${r}">${GOODS[r].name}</button>`, `${kg(Math.min(h, t))} de ${kg(t)}`, h + 1e-9 >= t ? 'good' : '')}${bar(h / t)}`; }).join('')}${ok ? '<p class="good">Ya tenés todo.</p>' : ''}</section>`;
  }

  // ------------------------------------------------------------- resumen
  tanks() {
    const c = this.w.craft, sp = c.spec, P = this.place, D = c.cargo.deuterio || 0;
    return `<section class="card"><h3>Tanques</h3>${line('Combustible', `${fmt(c.fuel, 1)} de ${fmt(sp.fuel, 0)} t`)}${bar(c.fuel / sp.fuel, c.fuel < sp.fuel * 0.2)}${line('Oxígeno', `${mins(c.air)}`)}${bar(c.o2 / sp.o2, c.o2 < sp.o2 * 0.2)}${line('Depósito', `${kg(c.load)} de ${fmt(sp.hold, 0)} t`)}${bar(c.load / sp.hold)}${c.wait > 1e-6 ? line('Módulo de sonda', `${kg(c.wait)} de ${fmt(sp.bay, 0)} t`) : ''}
      ${P.moon && !P.tutorial ? this.refill() : ''}${D > 1e-4 && c.fuel < sp.fuel ? btn('refuel', `Pasar ${kg(D)} de deuterio al tanque`, {}, 'on') : ''}</section>`;
  }
  /** Lo que regala la base de la Luna: todo hasta que tengas con qué hacer combustible, después medio tanque */
  refill() { const c = this.w.craft, top = c.spec.fuel * (this.place.moonFull ? 1 : 0.5), ok = c.fuel >= top * 0.99 && c.o2 > c.spec.o2 * 0.99; return `${btn('refill', ok ? 'La base ya te cargó' : this.place.moonFull ? 'Llenar tanques' : 'Pedir medio tanque', {}, 'on', ok)}${this.place.moonFull ? '' : `<p>La base da hasta ${fmt(top, 0)} t. El resto se hace con hielo, en el separador.</p>`}`; }
  heat() { const c = this.w.craft, r = this.now?.r || rates(c, this.w.fleet.need()); return `${line('Temperatura', `${fmt(c.temp, 0)} °C`, c.temp > 45 ? 'warn' : '')}${bar((c.temp - 15) / 45, c.temp > 45)}${line('Calor que generás', `${fmt(r.load + 10, 0)} kW`)}${line('Calor que la nave puede soltar', `${fmt(Math.max(0, c.cooling(45)), 0)} kW`)}${r.load + 10 > c.cooling(45) ? '<p class="warn">Se va a recalentar: faltan radiadores.</p>' : '<p class="good">Se mantiene fresca.</p>'}`; }
  resumen() {
    const c = this.w.craft, { r, F, alerts } = this.now, P = this.place, fleet = this.w.fleet, top = Object.entries(F).map(([g, f]) => [g, f.in - f.out]).filter(([, n]) => Math.abs(n) > 1e-6).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 7), cap = r.nets.reduce((a, n) => a + n.supply, 0);
    return `<div class="col">${this.tanks()}<section class="card"><h3>Temperatura a bordo</h3>${this.heat()}</section></div>
      <div class="col wide">
        ${this.pinned()}${P.goal ? `<section class="card"><h3>Tu objetivo: ${P.goal[0]}</h3><p>${keyText(P.goal[1])}</p></section>` : ''}${P.tutorial ? `<section class="card"><h3>Arreglos después del golpe</h3><p>${P.steps < 4 ? 'Se hacen a mano: buscá cada equipo dentro de la nave y usalo.' : 'El motor, el combustible y el oxígeno están en orden.'}</p>${P.steps < 4 ? btn('skip', 'Dejar todo arreglado', {}, 'quiet') : ''}</section>` : `<section class="card"><h3>${alerts.length ? 'Para mirar' : 'Todo en orden'}</h3>${alerts.map((a) => `<div class="machine"><div class="${a.bad ? 'warn' : ''}">${a.text}</div>${btn('go', 'Ver', { tab: a.tab, ...(a.id !== undefined && a.tab === 'nave' ? { id: a.id } : {}) })}</div>`).join('') || '<p>No hay averías ni máquinas frenadas.</p>'}</section>`}
        <section class="card"><h3>Producción ahora</h3>${top.length ? top.map(([g, n]) => line(GOODS[g].name, `${perMin(n)} kg/min`, n > 0 ? 'good' : '')).join('') : '<p>Las máquinas están en espera.</p>'}</section></div>
      <div class="col side"><section class="card"><h3>Energía</h3>${line('En uso', `${fmt(r.load, 0)} de ${fmt(cap, 0)} kW`)}${bar(cap ? r.load / cap : 0)}${this.cells()}</section>
        <section class="card"><h3>Sondas</h3>${fleet.list.map((d) => line(d.name, this.where(d))).join('')}</section>
        ${P.away ? `<section class="card">${this.ask === 'rescue' ? `<h3>¿Pedir rescate?</h3><p>Te remolcan hasta la Luna. ${c.load > 1e-4 ? `Perdés la carga: ${bag(c.cargo)}.` : 'No llevás carga, así que solo perdés tiempo.'} ${P.moonFull ? 'Los tanques vuelven llenos.' : 'El tanque vuelve con un cuarto de combustible.'}</p><div class="chips">${btn('keep', 'Seguir acá', {}, 'on')}${btn('rescue', 'Pedir rescate', { sure: 1 }, 'danger')}</div>` : btn('rescue', 'Pedir rescate…', { sure: 1 }, 'quiet')}</section>` : ''}</div>`;
  }
  /** Carga de las baterías */
  cells() { const B = this.w.craft.deck.items.filter((m) => m.kind === 'bateria'); if (!B.length) return ''; const k = B.reduce((a, m) => a + (m.kwh || 0), 0), all = B.length * MACH.bateria.store, p = B.reduce((a, m) => a + ((this.now?.r.bat || {})[m.id] || 0), 0); return `${line('Baterías', `${kwh(k)} de ${kwh(all)} kWh`)}${bar(k / all)}${Math.abs(p) > 0.5 ? `<p>${p > 0 ? `Cargando con ${fmt(p, 0)} kW.` : `Entregan ${fmt(-p, 0)} kW: duran ${hours(k / -p)}.`}</p>` : ''}`; }
  where(x) { return x.phase === 'nave' ? (x.cargo ? 'Espera lugar en el módulo' : x.charge < 1 ? `Cargando, ${fmt(x.charge * 100, 0)} %` : 'Lista') : `${PHASES[x.phase]}${x.phase === 'espera' ? '' : `, ${hours(this.w.fleet.left(x))}`}`; }

  // ---------------------------------------------------------------- nave
  nave() {
    const c = this.w.craft, sp = c.spec, b = c.balance, side = b.com[0] - b.all;
    if (!c.deck.floors.includes(this.floor)) this.floor = 0;
    const left = `<div class="col"><section class="card"><h3>Motor</h3><dl><dt>Tipo</dt><dd>${c.engine.name}</dd><dt>Aceleración</dt><dd>${fmt(c.accel / G0, 2)} g</dd><dt>Empuje</dt><dd>${fmt(c.thrust * b.f, 0)} kN</dd><dt>Alcance del tanque</dt><dd>${speed(c.dv * DRIVES.fusion.warp)}</dd><dt>Masa total</dt><dd>${fmt(c.mass, 1)} t</dd></dl></section>
      <section class="card"><h3>Equilibrio</h3><div class="line"><span><i class="pt mass"></i>Centro de masa</span><span><i class="pt push"></i>Empuje</span></div>${Math.abs(side) < 0.12 ? '<p class="good">El peso está en línea con los motores.</p>' : `<p>El peso queda ${fmt(Math.abs(side), 1)} m a la ${side > 0 ? 'derecha' : 'izquierda'} de los motores.</p>${line('Empuje aprovechado', `${fmt(b.f * 100, 0)} %`, b.f < 0.9 ? 'warn' : '')}${Math.abs(b.skew) > 0.004 ? `<p class="warn">Los motores no llegan a compensarlo: al acelerar a mano, la proa se va a la ${b.skew > 0 ? 'derecha' : 'izquierda'}.</p>` : '<p>Los motores se inclinan y lo compensan.</p>'}<p>Se corrige con salas del otro lado, u otro motor.</p>`}</section>
      <section class="card"><h3>Calor</h3>${this.heat()}</section></div>`;
    return `${left}<div class="col wide"><div class="plan"><div class="line"><h3>${c.deck.rooms.length} salas, ${fmt(sp.dry, 1)} t vacía</h3>${btn('out', this.out ? 'Ver el plano' : 'Ver por fuera')}</div>${this.out ? '<p class="seeHint">Arrastrá para girar</p>' : `<div class="chips vistas" role="group" aria-label="Qué mostrar en el plano">${Object.entries(VISTAS).map(([k, v]) => chip('vista', this.vista === k, v.name, { v: k })).join('')}</div>${c.deck.floors.length > 1 ? `<div class="chips pisos" role="group" aria-label="Piso">${[...c.deck.floors].reverse().map((k) => chip('floor', this.floor === k, floorName(k), { v: k })).join('')}</div>` : ''}${plano({ craft: c, floor: this.floor, r: this.now.r, bal: b, vista: this.vista, pick: this.pick, problem: PROBLEM })}`}</div></div>${this.out ? '' : `<div class="col side">${this.detail()}</div>`}`;
  }
  detail() {
    const p = this.pick, D = this.w.craft.deck; if (!p) return this.legend(); const back = btn('unpick', 'Volver a la lista', {}, 'quiet');
    if (p.id) { const m = D.get(p.id); return m ? back + this.machine(m) : this.legend(); }
    const r = D.room(+p.i, +p.j); if (!r) return back + this.grow(+p.i, +p.j);
    const no = D.canDropRoom(r); const free = this.w.free, rad = r.rad || 0; return `${back}<section class="card"><h3>${ROOMS[r.type].name}</h3><p>${ROOMS[r.type].text}.</p><h4>Radiadores en el techo</h4><div class="chips">${[0, 1, 2].map((n) => `<button data-do="rad" data-i="${p.i}" data-j="${p.j}" data-v="${n}" class="${n === rad ? 'on' : ''}"${n > rad && (D.room(r.i + LEVEL, r.j) || !(free || canPay(this.w.craft, Object.fromEntries(Object.entries(RADIATOR.cost).map(([k, t]) => [k, t * (n - rad)]))))) ? ' disabled' : ''}>${n || 'Ninguno'}</button>`).join('')}</div><small>Cada uno larga ${RADIATOR.kw} kW. ${D.room(r.i + LEVEL, r.j) ? 'Con una sala encima no hay lugar para ponerlos.' : rad < 2 ? price(this.w.craft, RADIATOR.cost, free) : ''}</small>${r.type === 'cabina' ? '' : no ? `<p class="dim">${no}</p>` : this.ask === `dropRoom${p.i},${p.j}` ? `<p>${this.leaves(r)} ¿La sacás?</p>${btn('dropRoom', 'Sí, sacarla', { i: p.i, j: p.j, id: `${p.i},${p.j}`, sure: 1 }, 'danger')}` : `<div class="chips">${btn('dropRoom', 'Sacar sala…', { i: p.i, j: p.j, id: `${p.i},${p.j}`, sure: 1 })}</div>`}</section>`;
  }
  /** Qué muestra cada vista del plano, con sus datos */
  legend() {
    const c = this.w.craft, D = c.deck, { r, bal: b } = this.now, v = this.vista, card = (h, x) => `<section class="card"><h3>${h}</h3>${x}</section>`;
    const row = (m, text, cls = '') => `<button class="row mach" data-do="pick" data-id="${m.id}">${icon(m.kind)}<span><b>${MACH[m.kind].name}</b><small class="${cls}">${text}</small></span></button>`;
    const state = (m) => { const why = r.why[m.id], k = r.k[m.id]; return [why ? `${k > 0 ? `${Math.round(k * 100)} %: ` : ''}${why}` : 'Trabajando', why ? (m.mode !== 'off' && PROBLEM.test(why) ? 'warn' : '') : 'good']; }, list = machines(D), roll = (l) => `<p>Quedan ${D.spool[l]} m en el rollo. Para tender: ${keyText('[B]')} caminando por la nave.</p>`;
    if (v === 'energia') {
      const grid = D.grid('cable'); return (r.nets.map((n, i) => { const cap = n.supply + n.extra; return card(r.nets.length > 1 ? `Red ${i + 1}` : 'Red eléctrica', `${useful(D, 'cable', i) ? `${line('Usa', `${fmt(n.load, 0)} de ${fmt(cap, 0)} kW`, n.load > cap * 0.95 ? 'warn' : '')}${bar(cap ? n.load / cap : 0)}` : '<p class="warn">No llega a ningún generador.</p>'}${D.items.filter((m) => (MACH[m.kind].gen || MACH[m.kind].store) && D.joined(m, 'cable').includes(i)).map((m) => row(m, MACH[m.kind].gen ? `Da ${MACH[m.kind].gen} kW` : `Guarda ${kwh(m.kwh || 0)} de ${kwh(MACH[m.kind].store)} kWh`)).join('')}${list.filter((m) => D.links(m).some((l) => l.line === 'cable' && l.net === i)).map((m) => row(m, `Usa ${fmt(MACH[m.kind].use * (r.k[m.id] || 0), 0)} de ${MACH[m.kind].use} kW`)).join('')}`); }).join('') || card('Energía', '<p>No hay nada que use energía.</p>')) + (list.some((m) => D.links(m).some((l) => l.line === 'cable' && !l.ok)) ? card('Sin energía', list.filter((m) => D.links(m).some((l) => l.line === 'cable' && !l.ok)).map((m) => row(m, D.links(m).find((l) => l.line === 'cable').why, 'warn')).join('')) : '') + card('Cables', '<p>La nave los tiende sola por paredes, techo o piso, y los acomoda cuando ponés, movés o sacás algo.</p>');
    }
    if (v === 'tubos' || v === 'canos') {
      const l = v === 'tubos' ? 'tubo' : 'cano', nets = D.grid(l), miss = list.flatMap((m) => D.links(m).filter((x) => x.line === l && !x.ok && !(x.opt && x.net === undefined)).map((x) => [m, x]));
      return (nets.map((n, i) => { const g = cargoOf(D, l, i, r.rec), ok = useful(D, l, i); return card(`<i class="ln" style="background:${!ok ? '#ff7a5c' : l === 'cano' ? GAS[n.ends[0]?.res] || LINE.cano[0] : LINE.tubo[0]}"></i>${g.map((x) => goodName(x)).join(', ') || LINES[l].name}`, ok ? `<p>${[n.bay && 'Módulo de sonda', n.silo && 'Depósito', n.o2 && 'Tanque de oxígeno', n.fuel && 'Tanque de combustible'].filter(Boolean).join(', ') || 'De máquina a máquina'}</p>${[...new Set(n.ends.map((e) => e.m))].map((m) => row(m, [...new Set(n.ends.filter((e) => e.m === m).map((e) => (e.dir === 'in' ? 'recibe' : 'entrega')))].join(' y '))).join('')}` : '<p class="warn">No une nada todavía.</p>'); }).join('') || card(LINES[l].name, `<p>No hay ${l === 'tubo' ? 'tubos' : 'caños'} tendidos.</p>`)) + (miss.length ? card('Falta conectar', miss.map(([m, x]) => row(m, x.why, 'warn')).join('')) : '') + card(LINES[l].name, `<p>${LINES[l].text}. Pasan hasta ${LINES[l].cap} kg por minuto${l === 'tubo' ? `; del módulo de sonda al depósito, ${fmt(HAUL * 1000, 0)} (**)` : ''}. Las flechas marcan qué entra y qué sale.</p>${roll(l)}`);
    }
    if (v === 'calor') return card('Quién calienta', `${list.map((m) => [m, MACH[m.kind].use * (r.k[m.id] || 0)]).sort((x, y) => y[1] - x[1]).map(([m, k]) => row(m, `${fmt(k, 0)} kW`)).join('')}${line('Equipos de a bordo', '10 kW')}`) + card('Quién enfría', `<p>Cada sala larga 45 kW al espacio, y cada radiador, ${RADIATOR.kw} más. Tocá una sala para ponerle.</p>${line('Radiadores puestos', D.rooms.reduce((a, m) => a + (m.rad || 0), 0))}`);
    if (v === 'peso') return card('Cómo leerlo', `<p><i class="pt mass"></i><b>Centro de masa</b>: donde se junta el peso. Se corre con el combustible, la carga y las salas.</p><p><i class="pt push"></i><b>Empuje</b>: por dónde empujan los motores. La flecha tiene que pasar cerca del punto blanco.</p>${Math.abs(b.com[0] - b.all) < 0.12 ? '<p class="good">Están en línea.</p>' : ''}`);
    if (v === 'ampliar') return card('Agrandar la nave', `<p>Tocá un <b>+</b> del plano para ver qué sala entra ahí y cuánto cuesta.</p><p>Para sumar un piso arriba o abajo, construí una escalera caminando: ${keyText('[B]')}, Piso de arriba o Piso de abajo.</p>`) + card('Qué suma cada sala', Object.entries(ROOMS).filter(([k]) => k !== 'cabina').map(([, m]) => `<div class="machine"><div><strong>${m.name}</strong><small>${m.text}</small></div></div>`).join(''));
    const hull = c.hurt > 0.004 ? card('Casco', `${line('Estado', `${fmt((1 - c.hurt) * 100, 0)} %`, c.hurt > 0.5 ? 'warn' : '')}${bar(1 - c.hurt)}<p>${this.place.moon ? 'La base lo repara sin costo.' : `Repararlo lleva ${fmt(patchCost(c) * 1000, 0)} kg de metal; hay ${fmt((c.cargo.metal || 0) * 1000, 0)} kg.${(c.cargo.metal || 0) < patchCost(c) ? ' Con lo que hay se arregla una parte.' : ''}`}</p>${this.place.moon || c.cargo.metal > 1e-4 ? btn('patch', 'Reparar el casco') : ''}`) : '';
    return hull + card('Máquinas', list.map((m) => row(m, ...state(m))).join('') || '<p>Todavía no hay ninguna.</p>') + card('Líneas', `${Object.entries(LINES).map(([k, l]) => line(`<i class="ln ${k}"></i>${l.name}`, k === 'cable' ? 'se tiende solo' : `${D.spool[k]} m en el rollo`)).join('')}<p><i class="ln" style="background:#ff7a5c"></i>En rojo, las que no llegan a donde deben. Punteadas, las que van bajo el piso, por la pared o por el techo.</p><p>Líneas y máquinas se colocan caminando, con ${keyText('[B]')}.</p>`);
  }
  /** Qué pasa si se saca una sala */
  leaves(r) {
    const c = this.w.craft, cost = ROOMS[r.type].cost, rad = r.rad || 0, all = Object.fromEntries([...new Set([...(r.base ? [] : Object.keys(cost)), ...(rad ? Object.keys(RADIATOR.cost) : [])])].map((k) => [k, (r.base ? 0 : cost[k] || 0) + (RADIATOR.cost[k] || 0) * rad])), back = Object.values(all).reduce((a, b) => a + b, 0), hold = c.spec.hold - c.load, fuel = c.fuel - (c.spec.fuel - ({ motor: 10, tanque: 12 }[r.type] || 0));
    return `${this.w.free ? '' : !back ? 'Vino con la nave: no devuelve materiales.' : back > hold + 1e-9 ? `<span class="warn">En el depósito no entra todo: vas a perder ${kg(back - Math.max(0, hold))} de materiales.</span>` : `Recuperás ${bag(all)}.`}${fuel > 0.05 ? ` <span class="warn">Se pierden ${fmt(fuel, 1)} t de combustible.</span>` : ''}`;
  }
  /** Cómo cambia el empuje útil si se agrega esa sala */
  tilt(type, i, j) {
    const c = this.w.craft, rooms = [...c.deck.rooms, { type, i, j }], b = balance({ rooms, items: c.deck.items, roomAt: (x, z) => c.deck.roomAt(x, z), count: (t) => rooms.filter((r) => r.type === t).length }, c), was = c.balance; if (Math.abs(b.f - was.f) < 0.015 && Math.abs(b.skew - was.skew) < 0.004) return '';
    return `. Empuje aprovechado: ${fmt(was.f * 100, 0)} → ${fmt(b.f * 100, 0)} %${Math.abs(b.skew) > 0.004 ? ', y la nave queda torcida' : ''}`;
  }
  grow(i, j) {
    const c = this.w.craft, D = c.deck; return `<section class="card"><h3>Ampliar por acá</h3>${Object.entries(ROOMS).filter(([t]) => t !== 'cabina').map(([t, r]) => { const no = D.canRoom(t, i, j), ok = !no && (this.w.free || canPay(c, r.cost)); return `<div class="machine"><div><strong>${r.name}</strong><small>${r.text}${no ? '' : this.tilt(t, i, j)}</small><small>${no ? `<span class="warn">${no}</span>` : price(c, r.cost, this.w.free)}</small></div><div class="acts">${btn('room', 'Construir', { type: t, i, j }, ok ? 'on' : '', !ok)}${this.pinBtn('room', t)}</div></div>`; }).join('')}</section>`;
  }

  // ------------------------------------------------------------ máquinas
  /** Estado en una frase, por qué, y qué conviene hacer: [clase, título, detalle, consejo] */
  status(m) {
    const { craft: c } = this.w, r = this.now?.r || rates(c, this.w.fleet.need()), why = r.why[m.id] || '', k = r.k[m.id] || 0, pct = `${Math.round(k * 100)} %`;
    if (m.mode === 'off') return ['idle', 'Apagada', 'No gasta ni produce.', 'Elegí Prendida o Automática para que trabaje.'];
    if (!why) return ['good', 'Trabajando', k < 0.995 ? `Al ${pct}.` : 'A pleno.', ''];
    if (!PROBLEM.test(why)) return ['idle', /^Tanque/.test(why) ? 'Tanque lleno' : 'En espera', /^En espera: /.test(why) ? `${up(why.slice(11))}.` : 'Arranca sola cuando haga falta.', ''];
    return ['warn', k > 0 ? `Trabaja solo al ${pct}` : 'Frenada', `${why}.`, this.advice(m, why)];
  }
  advice(m, why) {
    const c = this.w.craft, lack = Object.keys(MACH[m.kind].recipes?.[m.recipe]?.in || MACH[m.kind].in || {}).find((g) => !(c.cargo[g] > 1e-6));
    return /calor/.test(why) ? 'Poné radiadores en la pestaña Nave, o apagá algo.' : /kW/.test(why) ? 'Construí otro generador.' : /Falta energía|Sin energía/.test(why) ? 'Construí un generador o una batería: se conectan solos.' : /mineral|material/.test(why) ? 'Mandá una sonda a buscarlo desde Planeta y sondas.' : /da abasto/.test(why) ? 'Llevá otra línea aparte hasta el depósito.' : /módulo de sonda/.test(why) ? `Uní la boca de descarga con el depósito: ${keyText('[B]')}, Tubo.` : /Depósito/.test(why) ? 'Usá o tirá carga, o construí otro depósito.' : /Llave/.test(why) ? 'Abrí la llave de paso desde el plano o caminando.' : /Filtro|Avería/.test(why) ? 'Andá caminando: la marca roja te lleva.' : D_LINK.test(why) ? `${this.w.wired || this.w.free ? 'Tocá Conectar sola, o tendé' : 'Tendé'} la línea a mano con ${keyText('[B]')}.` : lack ? `Conseguí ${GOODS[lack].name.toLowerCase()}: con una sonda o en otra máquina.` : 'Mirá qué falta en la lista de abajo.';
  }
  /** Lo que la máquina necesita alrededor, una cosa por renglón y con su estado */
  needs(m, links, R) {
    const c = this.w.craft, D = c.deck, amount = (g) => (g === 'oxigeno' ? c.o2 / 1000 : c.cargo[g] || 0), row = (cls, l, name, text) => `<li class="${cls}"><b>${cls === 'good' ? '✓' : cls === 'warn' ? '✗' : '·'}</b><i class="ln ${l}"></i><span>${name}<small>${text}</small></span></li>`;
    return links.map((l) => {
      const skip = l.opt && l.net === undefined, cls = l.ok ? 'good' : skip ? 'dim' : 'warn', wire = LINES[l.line].name.toLowerCase(), g = l.res; if (l.line === 'cable') return row(cls, 'cable', 'Energía', l.ok ? 'Le llega sola por la red' : `${l.why}`);
      const solid = g[0] === '#', name = goodName(g), have = !solid && l.dir === 'in' ? `, en la nave hay ${kg(amount(g))}` : '';
      if (l.dir === 'in') return row(cls, l.line, `Entra ${name.toLowerCase()}`, l.ok ? `Conectado por ${wire}${have}` : skip ? 'Opcional' : l.why);
      return row(cls, l.line, `Sale ${name.toLowerCase()}`, l.ok ? (g === 'deuterio' ? `Va ${D.grid('cano')[l.net]?.fuel ? 'al tanque de combustible' : 'al depósito, no al tanque'}` : `Conectado por ${wire}`) : skip ? 'Opcional: sin conectar, se tira afuera' : l.why);
    }).join('');
  }
  machine(m, order = 0) {
    const c = this.w.craft, D = c.deck, M = MACH[m.kind], r = this.now?.r || rates(c, this.w.fleet.need()), links = D.links(m), R = r.rec[m.id], state = (cls, t, d, tip = '') => `<div class="state ${cls}"><strong>${t}</strong>${d ? `<span>${d}</span>` : ''}${tip ? `<span class="tip">${tip}</span>` : ''}</div>`;
    const tools = M.fixed ? '' : M.stair ? `<div class="chips">${D.canRemove(m) ? `<p class="dim">${D.canRemove(m)}</p>` : this.take(m)}</div>` : `<div class="chips">${btn('move', 'Mover', { id: m.id })}${this.take(m)}</div>`;
    if (!M.use) {
      const n = M.gen || M.store ? D.joined(m, 'cable').map((x) => r.nets[x]).filter(Boolean) : [], now = r.bat[m.id] || 0; let s = '', more = '';
      if (M.gen) { const load = n.reduce((a, x) => a + x.load, 0), cap = n.reduce((a, x) => a + x.supply, 0); s = n.length ? state(load > cap * 0.98 ? 'warn' : 'good', `Alimenta ${fmt(load, 0)} de ${fmt(cap, 0)} kW`, load > cap * 0.98 ? 'Está al límite.' : 'Queda energía de sobra.', load > cap * 0.98 ? 'Sumá otro generador o una batería.' : '') : state('warn', 'No alimenta nada', `Da ${M.gen} kW, pero el cable no encuentra por dónde pasar.`, 'Mové algo para dejarle lugar.'); more = n.length ? bar(cap ? load / cap : 0) : ''; }
      if (M.store) { s = n.length ? state('good', now > 0.5 ? 'Cargando' : now < -0.5 ? 'Entregando' : 'En reposo', Math.abs(now) > 0.5 ? `${fmt(Math.abs(now), 0)} kW. Guarda ${kwh(m.kwh || 0)} de ${kwh(M.store)} kWh.` : `Guarda ${kwh(m.kwh || 0)} de ${kwh(M.store)} kWh.`) : state('warn', 'Sin conectar', `Guarda ${kwh(m.kwh || 0)} de ${kwh(M.store)} kWh.`, 'El cable no encuentra por dónde pasar: mové algo para dejarle lugar.'); more = bar((m.kwh || 0) / M.store); }
      if (m.kind === 'valvula') { const D2 = c.cargo.deuterio > 1e-4; s = state(c.fuel < c.spec.fuel * 0.2 ? 'warn' : 'good', `Combustible: ${fmt(c.fuel, 1)} de ${fmt(c.spec.fuel, 0)} t`, D2 ? `En el depósito hay ${kg(c.cargo.deuterio)} de deuterio para pasar.` : 'En el depósito no hay deuterio.', D2 ? '' : 'Se hace con hielo, en el separador.'); more = `${bar(c.fuel / c.spec.fuel)}${btn('refuel', D2 ? 'Pasar el deuterio al tanque' : 'Sin deuterio', {}, 'on', !D2 || c.fuel >= c.spec.fuel)}<p>Rinde kilo por kilo. Con helio-3 (una parte cada tres), un 40 % más (**).</p>`; }
      return `<section class="card shop"><h3>${icon(m.kind)}${M.name}</h3><p>${M.text || ''}</p>${s}${more}${tools}</section>`;
    }
    const [cls, t, d, tip] = this.status(m), flow = (b) => Object.entries(b).map(([g, x]) => `<span><b>${kg(x)}</b>${GOODS[g].name.toLowerCase()}</span>`).join(''), lost = links.some((l) => !l.ok && !l.opt), modes = [['off', 'Apagada', 'No gasta ni produce'], ['on', 'Prendida', 'Trabaja siempre que tenga material'], ['auto', 'Automática', M.rule(m.level)]];
    return `<section class="card shop"><div class="line"><h3>${icon(m.kind)}${order ? `${order}. ` : ''}${M.name}</h3><small>usa ${M.use} kW</small></div><p>${M.text}</p>${state(cls, t, d, tip)}
      ${links.some((l) => !l.ok) && (this.w.wired || this.w.free || creative.on) ? btn('wire', 'Conectar sola', { id: m.id }, lost ? 'on' : '', false) : ''}
      ${M.recipes ? `<h4>${m.kind === 'horno' ? 'Qué refina' : 'Qué fabrica'}</h4><div class="chips">${chip('recipe', !m.recipe, 'Lo que haga falta', { id: m.id, v: '' })}${Object.entries(M.recipes).map(([k, x]) => chip('recipe', m.recipe === k, GOODS[k].name, { id: m.id, v: k }, `${bagIn(x.in)} → ${bagIn(x.out)}`)).join('')}</div>` : ''}
      ${R && m.kind !== 'cargador' ? `<h4>Por minuto, a pleno</h4><div class="turns"><div>${flow(R.in)}</div><i>→</i><div>${flow(R.out)}</div></div>` : ''}
      <h4>Qué necesita</h4><ul class="links">${this.needs(m, links, R)}</ul>
      <h4>Cuándo trabaja</h4><div class="modes">${modes.map(([v, n, x]) => `<button data-do="mode" data-id="${m.id}" data-v="${v}" aria-pressed="${m.mode === v}" class="${m.mode === v ? 'on' : ''}"><b>${n}</b><small>${x}</small></button>`).join('')}</div>
      ${m.mode === 'auto' && M.levels.length > 1 ? `<div class="chips"><small>Mantener</small>${M.levels.map((x) => chip('level', x === m.level, `${x} ${M.unit}`, { id: m.id, v: x })).join('')}</div>` : ''}
      ${order > 1 ? `<div class="chips">${btn('first', 'Darle prioridad', { id: m.id })}</div>` : ''}${order ? '' : tools}</section>`;
  }
  take(m) { return btn('take', this.ask === `take${m.id}` ? 'Sí, desarmar' : 'Desarmar…', { id: m.id, sure: 1 }, this.ask === `take${m.id}` ? 'danger' : ''); }
  /** Tablero: qué entra, qué sale y qué frena */
  produccion() {
    const c = this.w.craft, { r, F, neck } = this.now, list = machines(c.deck), H = c.hist?.rows || [], goods = Object.keys(GOODS).filter((g) => F[g] || c.cargo[g] > 5e-6), room = c.spec.hold - c.load;
    const rows = goods.map((g) => { const f = F[g] || { in: 0, out: 0 }, n = f.in - f.out, o2 = g === 'oxigeno', have = o2 ? c.o2 / 1000 : c.cargo[g] || 0, end = n < -1e-7 ? `se acaba en ${hours(have / -n)}` : ''; return `<tr class="${n < -1e-7 && have / -n < 6 ? 'low' : ''}"><th>${GOODS[g].name}${o2 ? ' <small>tanque</small>' : ''}</th><td>${f.in ? fmt(f.in * 1000, 1) : ''}</td><td>${f.out ? fmt(f.out * 1000, 1) : ''}</td><td class="${n > 1e-7 ? 'good' : n < -1e-7 ? 'warn' : 'dim'}">${perMin(n)}</td><td>${kg(have)}</td><td>${o2 ? '' : spark(H.map((x) => x[g] || 0))}</td><td>${end}</td></tr>`; }).join('');
    return `<div class="col"><section class="card${neck ? ' hot' : ''}"><h3>Qué está frenando</h3>${neck ? `<p><b>${MACH[neck.m.kind].name}</b>: ${neck.why.toLowerCase()}.${neck.n > 1 ? ` Le pasa lo mismo a ${neck.n - 1} más.` : ''}</p>${this.cure(neck)}` : '<p class="good">Nada: todo lo que está prendido trabaja.</p>'}</section>
      <section class="card"><h3>Energía</h3>${r.nets.length ? r.nets.map((n, i) => `${line(r.nets.length > 1 ? `Red ${i + 1}` : 'En uso', n.supply || n.store.length ? `${fmt(n.load, 0)} de ${fmt(n.supply + n.extra, 0)} kW` : 'sin generador', !n.supply && !n.store.length ? 'warn' : '')}${bar(n.supply + n.extra ? n.load / (n.supply + n.extra) : 0)}`).join('') : '<p>No hay nada que use energía.</p>'}${this.cells()}<p>Si no alcanza, la reciben primero las máquinas de más prioridad. Los cables se tienden solos.</p></section>
      <section class="card"><h3>Construir más</h3><p>${this.canHold() ? 'Tocá una y te queda en la mano para ubicarla.' : 'Primero terminá el armado.'} Caminando, ${keyText('[B]')} abre las herramientas.</p>${this.canHold() ? `<div class="chips">${Object.entries(LINES).filter(([k]) => k !== 'cable').map(([k, l]) => btn('hold', `<i class="ln ${k}"></i>${l.name}`, { id: k })).join('')}</div>` : ''}${Object.entries(MACH).filter(([, m]) => m.cost).map(([k, m]) => `<div class="machine">${icon(k)}<div><strong>${m.name}</strong><small>${m.text}</small><small>${price(c, m.cost, this.w.free)}</small></div>${this.canHold() ? `<div class="acts">${btn('hold', 'Construir', { id: k }, this.w.free || canPay(c, m.cost) ? 'on' : '', !(this.w.free || canPay(c, m.cost)))}${this.pinBtn('mach', k)}</div>` : ''}</div>`).join('')}</section></div>
      <div class="col wide"><section class="card"><h3>Materiales por minuto</h3>${rows ? `<table class="flow"><thead><tr><th>Material</th><td>Hacés</td><td>Gastás</td><td>Saldo, kg/min</td><td>En la nave</td><td>Últimos 24 min</td><td></td></tr></thead><tbody>${rows}</tbody></table>` : '<p>Todavía no hay materiales ni máquinas trabajando.</p>'}${line('Lugar en el depósito', kg(Math.max(0, room)))}</section>
      <div class="grid">${list.map((m, i) => this.machine(m, i + 1)).join('') || '<p>No hay máquinas.</p>'}</div></div>`;
  }
  /** Un consejo según lo que frena */
  cure({ m, why }) {
    const lack = Object.keys(MACH[m.kind].recipes?.[m.recipe]?.in || MACH[m.kind].in || {}).find((g) => !(this.w.craft.cargo[g] > 1e-6));
    return `<p>${/calor/.test(why) ? 'Poné radiadores desde la pestaña Nave, o apagá algo.' : /kW/.test(why) ? 'Construí otro generador.' : /energía/.test(why) ? 'Construí un generador o una batería, o dale prioridad a lo importante.' : /mineral|material/.test(why) ? 'Mandá una sonda a una veta desde Planeta y sondas.' : lack ? `<button data-do="src" data-id="${lack}">¿De dónde saco ${GOODS[lack].name.toLowerCase()}?</button>` : /da abasto/.test(why) ? 'Llevá otra línea aparte hasta el depósito.' : /módulo de sonda/.test(why) ? `Uní la boca de descarga con el depósito: ${keyText('[B]')}, Tubo.` : /Depósito/.test(why) ? 'Usá o tirá carga, o construí otro depósito.' : /Llave/.test(why) ? 'Abrí la llave desde el plano.' : /Filtro|Avería/.test(why) ? 'Andá caminando: la marca roja te lleva.' : 'Mirá sus conexiones más abajo.'}</p>`;
  }
  bodega() {
    const c = this.w.craft, cargo = Object.entries(c.cargo).filter(([, t]) => t > 5e-6), F = this.now.F;
    const row = ([r, t]) => { const n = (F[r]?.in || 0) - (F[r]?.out || 0); return `<div class="machine"><div><strong>${GOODS[r]?.name || r}: ${kg(t)}${Math.abs(n) > 1e-6 ? ` <small class="${n > 0 ? 'good' : ''}">${perMin(n)} kg/min</small>` : ''}</strong><small>${GOODS[r]?.use || ''}</small></div>${r === 'deuterio' ? btn('refuel', 'Al tanque', {}, 'on', c.fuel >= c.spec.fuel) : ''}${btn('dump', this.ask === `dump${r}` ? 'Sí, tirar todo' : 'Tirar…', { id: r, sure: 1 }, this.ask === `dump${r}` ? 'danger' : '')}</div>`; };
    const boca = c.deck.items.find((m) => m.kind === 'boca'), l = boca && c.deck.links(boca)[0], bay = Object.entries(c.bay).filter(([, t]) => t > 5e-6), pass = this.now.r.haul;
    const module = `<section class="card${bay.length && !l?.ok ? ' hot' : ''}"><h3>Módulo de sonda: ${kg(c.wait)} de ${fmt(c.spec.bay, 0)} t</h3>${bay.map(([r, t]) => line(GOODS[r]?.name || r, kg(t))).join('')}<p class="${l?.ok ? '' : 'warn'}">${!l?.ok ? `Las sondas descargan acá. Uní la boca de descarga con el depósito: ${keyText('[B]')}, Tubo.` : pass ? 'El tubo lo está pasando al depósito.' : bay.length ? 'Espera lugar en el depósito.' : 'Las sondas descargan acá, y el tubo lo lleva al depósito.'}</p></section>`;
    return `<div class="col">${module}${this.tanks()}</div><div class="col wide"><section class="card"><h3>Depósito: ${kg(c.load)} de ${fmt(c.spec.hold, 0)} t</h3>${cargo.length ? Object.entries(KINDS).map(([k, n]) => [n, cargo.filter(([r]) => GOODS[r]?.kind === k)]).filter(([, l]) => l.length).map(([n, l]) => `<h4>${n}</h4>${l.map(row).join('')}`).join('') : '<p>Vacía. Las sondas traen minerales de los mundos que orbités.</p>'}</section></div>
      <div class="col wide"><section class="card"><h3>Mejoras</h3>${Object.entries(UPGRADES).map(([id, u]) => `<div class="machine"><div><strong>${u.name}</strong><small>${u.text}</small>${c.up[id] ? '<small class="good">Instalada</small>' : `<small>${price(c, u.cost, this.w.free)}</small>`}</div>${c.up[id] ? '' : `<div class="acts">${btn('upgrade', 'Instalar', { id }, this.w.free || canPay(c, u.cost) ? 'on' : '', !(this.w.free || canPay(c, u.cost)))}${this.pinBtn('up', id)}</div>`}</div>`).join('')}</section>${this.starCard()}</div>`;
  }

  /** El video ocupa toda la página: main.js pone el reproductor encima de .cinema */
  video() {
    const t = this.w.tube?.info; if (!t) return ''; const T = (k, text, title) => btn('tube', text, { v: k }, k === 'pausa' ? 'on' : '').replace('<button', `<button title="${title}"`);
    return `<div class="cinema">${!t.has ? `<div><h3>Tu lista de YouTube o YouTube Music</h3><p>Tiene que ser pública o no listada.</p>${btn('tubeask', 'Poner una lista', {}, 'on')}</div>` : t.error ? `<p class="warn">${t.error}</p>` : t.loading ? '<p>Conectando con YouTube…</p>' : ''}</div>${t.has ? `<div class="reel">${T('anterior', 'Anterior', 'Video anterior')}${T('atras', '−10 s', 'Diez segundos atrás')}${T('pausa', t.on ? 'Pausar' : 'Reproducir', 'Pausar o seguir')}${T('adelante', '+10 s', 'Diez segundos adelante')}${T('siguiente', 'Siguiente', 'Video siguiente')}${T('menos', 'Vol −', 'Bajar el volumen')}${T('mas', 'Vol +', 'Subir el volumen')}<span>${t.title.replace(/[<>&]/g, '')}</span></div>` : ''}`;
  }
  /** Charla completa con Nova. La lista va al revés y el estilo la da vuelta: así siempre arranca en el último mensaje */
  nova() {
    const C = this.w.chat; if (!C) return ''; const card = (t, x) => `<section class="card"><h3>${t}</h3>${x}</section>`, rows = C.log.map((m, i) => (m.who === 'juego' ? '' : `<div class="msg ${m.who}"><b>${m.who === 'vos' ? 'Vos' : 'Nova'}</b><p>${esc(m.text)}</p>${m.link ? `<div class="url"><span>${esc(m.link)}</span>${btn('chat', this.copied === i ? 'Copiado' : 'Copiar', { k: 'copiar', id: i })}</div>` : ''}</div>`)).reverse(), key = nameOf(keyOf('KeyY'));
    if (C.busy) rows.unshift('<div class="msg nova wait"><b>Nova</b><p>Pensando…</p></div>'); else if (C.offer) rows.unshift(`<div class="acts">${btn('chat', `Dale (${key})`, { k: 'si' }, 'on')}${btn('chat', 'No', { k: 'no' })}</div>`);
    if (C.next) rows.unshift(`<div class="msg vos wait"><b>${C.offer ? 'Vos, después de esto' : 'Vos, en espera'}</b><p>${esc(C.next)}</p></div>`);
    return `<div class="col wide talk"><div class="log" data-n="${C.count}|${C.next}|${C.busy}|${!!C.offer}">${rows.join('') || '<p class="none">Preguntale lo que quieras: a cuánto queda un lugar, cómo está la nave, qué tecla usar, o pedile música.</p>'}</div><form><input data-chat maxlength="400" autocomplete="off" spellcheck="false" aria-label="Mensaje para Nova" placeholder="${C.open ? 'Escribile a Nova…' : 'Nova está hablando. Ya te escucha…'}"${C.open ? '' : ' disabled'}><button class="on"${C.open ? '' : ' disabled'}>Enviar</button></form></div>
      <div class="col side">${card('Qué le podés pedir', '<p>Distancias, datos de un mundo, el estado de la nave y las teclas. También que viaje, aterrice, despegue o busque música: antes de hacerlo te pregunta.</p>')}${C.log.length ? card('Historial', `<p>Se guarda con la partida: los últimos 300 mensajes.</p>${btn('chat', this.ask === 'chat' ? '¿Seguro? Borrar todo' : 'Borrar la charla', { k: 'borrar', sure: 1 }, this.ask === 'chat' ? 'danger' : 'quiet')}`) : ''}</div>`;
  }
  /** Motor estelar: cuatro etapas, en orden y con la nave en órbita */
  starCard() {
    const c = this.w.craft, free = this.w.free, list = Object.entries(STAGES), orbit = !!this.w.body(); if (free) return '';
    return `<section class="card"><h3>Motor estelar: ${c.star} de ${list.length}</h3><p>${c.star >= list.length ? 'Listo. Elegí una estrella en el mapa y viajá (**).' : 'Se arma en órbita, por etapas. Con él podés viajar a otra estrella (**).'}</p>${bar(c.star / list.length)}${list.map(([id, s], i) => { const now = i === c.star, ok = now && orbit && canPay(c, s.cost); return `<div class="machine"><div><strong>${i + 1}. ${s.name}</strong><small>${s.text}</small>${i < c.star ? '<small class="good">Montada</small>' : `<small>${price(c, s.cost)}</small>`}</div>${i < c.star ? '' : `<div class="acts">${now ? btn('stage', orbit ? 'Montar' : 'Solo en órbita', { id }, ok ? 'on' : '', !ok) : ''}${this.pinBtn('star', id)}</div>`}</div>`; }).join('')}</section>`;
  }

  // -------------------------------------------------------------- sondas
  /** Viajes anotados: salen solos, uno atrás del otro */
  queue(d) {
    const q = d.queue || [], here = this.w.body(); if (!q.length) return '';
    return `<section class="card"><div class="line"><h3>Cola de viajes</h3>${d.paused ? btn('resume', 'Seguir', { id: d.id }, 'on mini') : ''}</div>${d.paused ? '<p class="warn">En pausa.</p>' : ''}${q.map((x, i) => `<div class="machine"><div><strong>${i + 1}. ${GOODS[x.res].name} ×${x.n}</strong><small>${x.name}, ${kg(statsOf(d).cap * x.part)} por viaje${here && here.id !== x.body ? `. <span class="warn">Espera a que orbites ${con('', x.world)}</span>` : ''}</small></div><div class="chips">${btn('requeue', '−', { id: d.id, i, v: -1 }, 'mini')}${btn('requeue', '+', { id: d.id, i, v: 1 }, 'mini')}</div></div>`).join('')}<label><input type="checkbox" data-do="repeat" data-id="${d.id}" ${d.repeat ? 'checked' : ''} /> Al terminar, empezar de nuevo</label></section>`;
  }
  /** La Chingolo perdida en la Luna: se la encuentra girando la antena */
  dish() {
    const { angle, k, heard, eta, ready } = this.place.dish, a = angle * Math.PI / 180, n = Math.round(k * 100), wave = Array.from({ length: 61 }, (_, i) => { const x = i / 60, e = Math.sin(x * Math.PI), y = 40 - e * (k * 30 * Math.sin(x * 44 + this.now.tick * 1.7) + (1 - k) * 13 * Math.sin(i * 12.9898 + this.now.tick * 7.1)); return `${i ? 'L' : 'M'}${(x * 300 + 5).toFixed(0)} ${y.toFixed(1)}`; }).join('');
    if (!ready) return '<div class="col wide"><section class="card"><h3>Sonda Chingolo: sin señal</h3><p>La antena necesita la nave en orden. Terminá primero los arreglos.</p></section></div>';
    if (heard) return `<div class="col wide"><section class="card"><h3>La Chingolo viene para acá</h3><p>Recibió la llamada y despegó. Llega en ${Math.max(1, Math.ceil(eta))} s.</p><div class="gauge"><i style="width:${(100 - eta / 14 * 100).toFixed(0)}%"></i></div></section></div>`;
    return `<div class="col wide"><section class="card dish"><h3>Buscar la señal de la Chingolo</h3><p>Girá la antena hasta que la señal llegue al máximo. La onda pareja es la sonda; lo demás es ruido.</p>
      <div class="sweep"><svg viewBox="0 0 160 160" width="190" height="190" role="img" aria-label="Antena a ${angle} grados"><circle cx="80" cy="80" r="70"/>${Array.from({ length: 24 }, (_, i) => { const t = i * Math.PI / 12, r = i % 6 ? 65 : 58; return `<path d="M${(80 + Math.sin(t) * r).toFixed(1)} ${(80 - Math.cos(t) * r).toFixed(1)}L${(80 + Math.sin(t) * 70).toFixed(1)} ${(80 - Math.cos(t) * 70).toFixed(1)}"/>`; }).join('')}<path class="beam" d="M80 80L${(80 + Math.sin(a - 0.13) * 66).toFixed(1)} ${(80 - Math.cos(a - 0.13) * 66).toFixed(1)}L${(80 + Math.sin(a + 0.13) * 66).toFixed(1)} ${(80 - Math.cos(a + 0.13) * 66).toFixed(1)}Z"/><circle class="hub" cx="80" cy="80" r="6"/></svg>
      <div><svg viewBox="0 0 310 80" class="wave ${k === 1 ? 'good' : ''}" aria-hidden="true"><path d="${wave}"/></svg><p><strong>Señal: ${n} %</strong></p><div class="gauge"><i style="width:${n}%"></i></div><div class="acts">${btn('dish', '« 45°', { v: -3 })}${btn('dish', '‹ 15°', { v: -1 })}${btn('dish', '15° ›', { v: 1 })}${btn('dish', '45° »', { v: 3 })}</div>${btn('hail', 'Llamar a la Chingolo', {}, k === 1 ? 'on' : '', k < 1)}</div></div></section></div>`;
  }
  planeta() {
    if (this.place.dish) return this.dish();
    const { craft: c, fleet } = this.w, slots = creative.on ? 8 : c.spec.slots, full = fleet.list.length >= slots;
    if (!fleet.get(this.trip.drone)) this.trip.drone = (fleet.list.find((d) => d.phase === 'nave') || fleet.list[0])?.id;
    const d = fleet.get(this.trip.drone);
    return `<div class="col">${this.place.second ? `<section class="card"><h3>Tu segunda sonda</h3><p>Las piezas del cohete del Ñandú alcanzan para otra Chingolo. No gastás materiales.</p>${this.naming('new', this.fresh || '', 'Ponele nombre')}${btn('second', 'Armar la sonda', {}, 'on')}</section>` : ''}<section class="card"><h3>Sondas: ${fleet.list.length} de ${slots}</h3>${fleet.list.map((x) => `<button data-do="trip" data-k="drone" data-v="${x.id}" class="row${x === d ? ' on' : ''}"><b>${x.name}</b><small>${this.where(x)}</small></button>`).join('')}</section>
      <section class="card"><h3>Construir sondas</h3>${full ? '<p>No hay lugar para otra sonda.</p>' : ''}${Object.entries(DRONES).map(([id, m]) => { const big = !creative.on && m.hold && c.spec.hold < m.hold, ok = !full && !big && (this.w.free || canPay(c, m.cost)); return `<div class="machine"><div><strong>${m.name}</strong><small>${m.text}. Carga ${kg(m.cap)}, ${m.slots} módulo${m.slots > 1 ? 's' : ''}</small><small>${price(c, m.cost, this.w.free)}</small></div><div class="acts">${btn('drone', full ? 'Sin lugar' : big ? `Pide depósitos por ${m.hold} t` : 'Construir', { id }, ok ? 'on' : '', !ok)}${this.pinBtn('drone', id)}</div></div>`; }).join('')}</section>
      ${fleet.log.length ? `<section class="card"><h3>Bitácora</h3>${fleet.log.map((l) => `<p>${l.name}, ${l.site} (${l.world}): ${bag(l.bag)} en ${hours(l.h)}</p>`).join('')}</section>` : ''}</div>
      <div class="col wide">${this.world()}</div><div class="col side">${d ? this.drone(d) : ''}</div>`;
  }
  /** Renglón para escribir el nombre de una sonda */
  naming(id, v, text) { return `<div class="name"><input type="text" data-name="${id}" value="${v}" maxlength="14" placeholder="${text}" aria-label="Nombre de la sonda" autocomplete="off" spellcheck="false" /></div>`; }
  /** Foto chica de ese mundo, hecha una sola vez. '' mientras carga o si no hay */
  photo(id) {
    if (!MAPS.has(id)) return ''; const P = this.photos ||= {}; if (P[id] === undefined) { P[id] = ''; const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = 1024; c.height = 512; c.getContext('2d').drawImage(im, 0, 0, 1024, 512); P[id] = c.toDataURL('image/jpeg', 0.85); }; im.src = `textures/${id}.jpg`; } return P[id];
  }
  /** Mapa del mundo con lo que vio el escáner. Sin escanear se ve solo el planeta */
  world() {
    const { fleet, body, target } = this.w, S = fleet.survey, here = body(), b = here || target; if (!b) return '<section class="card"><h3>Escáner</h3><p>Ponete en órbita de un mundo para escanearlo.</p></section>';
    const x = S.done(b), list = S.found(b), on = S.on === b.id && !!here, o = this.trip, fly = fleet.list.filter((d) => d.body === b.id && ['entrada', 'trabajo'].includes(d.phase)), gas = !isSolid(b);
    const px = (s) => ((s.lon + 540) % 360).toFixed(1), py = (s) => (90 - s.lat).toFixed(1), track = Math.floor(x * 14), sel = here ? list[o.site] : null, lift = (s) => (s.lat > 74 ? 14 : -7);
    const lanes = on ? Array.from({ length: track + 1 }, (_, k) => { let p = ''; for (let i = 0; i <= 36; i++) p += `${i ? 'L' : 'M'}${i * 10} ${(90 - 72 * Math.sin(i / 36 * 6.2832 + k * 0.45)).toFixed(1)}`; return `<path d="${p}"${k === track ? ' class="now"' : ''}/>`; }).join('') : '';
    const c = b.look?.colors || [], pic = this.photo(b.id), back = pic ? `<image href="${pic}" width="360" height="180" preserveAspectRatio="none"/>` : `<defs><linearGradient id="wg" x2="0" y2="1">${(gas ? [0, 0.18, 0.34, 0.5, 0.66, 0.82, 1] : [0, 0.5, 1]).map((s, i) => `<stop offset="${s}" stop-color="${typeof c[i % (c.length || 1)] === 'string' ? c[i % c.length] : gas ? ['#b89f78', '#8f7657'][i % 2] : ['#6e6257', '#8a7b6b', '#5e554d'][i]}"/>`).join('')}</linearGradient></defs><rect width="360" height="180" fill="url(#wg)"/>`;
    const dots = list.map((s, i) => { const left = S.left(b, i, s.main), rich = Math.max(s.ground[s.main] || 0, s.air[s.main] || 0), empty = left <= 1e-6; return `<g data-do="trip" data-k="site" data-v="${i}" class="vein${sel === s ? ' sel' : ''}${empty ? ' empty' : ''}" role="button" tabindex="0" aria-label="${s.name}"><title>${s.name}</title>${gas ? `<rect x="0" y="${py(s) - 11}" width="360" height="22"/>` : `<circle cx="${px(s)}" cy="${py(s)}" r="${3 + rich * 1.6}" fill="${INK[s.main] || '#fff'}"/>`}${sel === s || gas ? `<text x="${gas ? 180 : Math.min(300, Math.max(60, +px(s)))}" y="${gas ? +py(s) + 3 : +py(s) + lift(s)}">${gas ? s.name : GOODS[s.main].name}</text>` : ''}</g>`; }).join('');
    const state = x >= 1 ? '<span class="good">Escaneado</span>' : on ? `Escaneando, ${fmt(x * 100, 0)} %` : x > 0 ? `En pausa, ${fmt(x * 100, 0)} %` : 'Sin escanear';
    return `<section class="card world"><div class="line"><h3>${b.name}</h3><b>${state}</b></div>
      <svg viewBox="0 0 360 180" class="globe${x > 0 || on ? '' : ' blind'}" role="img" aria-label="Mapa de ${b.name}">${back}<g class="lanes">${lanes}</g>${dots}${gas ? '' : fly.map((d) => { const s = list[d.order.site]; return s ? `<path class="lander" d="M${px(s)} ${py(s) - 4}l4 7h-8z"><title>${d.name}</title></path>` : ''; }).join('')}</svg>
      ${on ? bar(x) : ''}${x >= 1 ? '' : on ? '<p>Podés mandar una sonda apenas aparezca la primera veta.</p>' : `<p>${here ? `No sabés qué hay ${gas ? 'en sus nubes' : 'en el suelo'}. El escáner lo barre desde la órbita en unos dos minutos.` : 'Para escanearlo hay que estar en su órbita.'}</p>${here ? btn('scan', x > 0 ? 'Seguir escaneando' : 'Escanear', {}, 'on') : ''}`}</section>
      ${list.length ? `<section class="card"><h3>${gas ? 'Dónde juntar' : 'Vetas'}</h3>${list.map((s, i) => { const left = S.left(b, i, s.main), all = s.size[s.main]; return `<button data-do="trip" data-k="site" data-v="${i}" class="row${sel === s ? ' on' : ''}"${here ? '' : ' disabled'}><b><i class="pin" style="background:${INK[s.main] || '#fff'}"></i>${s.name}</b><small>${s.text}. ${up(RICH[Math.max(s.ground[s.main] || 0, s.air[s.main] || 0)])}${all === undefined ? '' : left <= 1e-6 ? '. Agotada' : `. Quedan ${kg(left)} de ${kg(all)}`}</small></button>`; }).join('')}<p>Las vetas, sus tamaños y las bandas son del juego (**). Los lugares con nombre propio son reales.</p></section>` : ''}`;
  }
  drone(d) {
    const { craft: c, fleet, body, bodyOf } = this.w, o = this.trip, m = statsOf(d), b = body(), trips = d.trips ? ` · ${d.trips} viaje${d.trips > 1 ? 's' : ''}` : '';
    if (d.phase !== 'nave') {
      const w = bodyOf(d.body), all = fleet.bag(d), work = d.phase === 'trabajo' && !d.back, site = sitesOf(w)[d.order.site], room = m.cap - sum(all), x = d.phase === 'espera' ? 1 : d.t / d.plan[d.phase], away = ['caida', 'entrada', 'trabajo'].includes(d.phase) && !d.back;
      return `<section class="card"><h3>${d.name}</h3><p>${d.site}, ${d.world}</p>${line(PHASES[d.phase], d.phase === 'espera' ? con('de', d.world) : `vuelve en ${hours(fleet.left(d))}`)}${bar(x)}${d.back && d.phase === 'entrada' ? '<p>Orden recibida: vuelve apenas toque el suelo.</p>' : ''}
        <h4>Carga: ${kg(sum(all))} de ${kg(m.cap)}</h4>${bar(sum(all) / m.cap)}${Object.entries(all).filter(([, t]) => t > 1e-6).map(([r, t]) => `<div class="line"><span>${GOODS[r].name}${work && r === d.res ? ' <small>juntando</small>' : ''}</span><b>${kg(t)} ${btn('toss', this.ask === `toss${d.id}-${r}` ? 'Sí, tirar' : 'Tirar…', { id: `${d.id}-${r}`, sure: 1 }, this.ask === `toss${d.id}-${r}` ? 'mini danger' : 'mini')}</b></div>`).join('')}
        ${work ? `<h4>Qué junta con el lugar que queda (${kg(room)})</h4><div class="chips">${goodsAt(d.model, site).map((r) => chip('dig', r === d.res, GOODS[r].name, { id: d.id, v: r }, `Sirve para: ${GOODS[r].use}`)).join('')}</div>${room > 1e-3 && d.want < room + d.got - 1e-3 ? btn('dig', 'Llenar hasta el tope', { id: d.id, v: d.res }) : ''}` : ''}
        <h4>Órdenes</h4><div class="chips">${btn('watch', 'Seguir con la cámara', { id: d.id }, 'on')}${away ? btn('recall', d.phase === 'caida' ? 'Cancelar y volver' : 'Volver ya', { id: d.id }, 'danger') : ''}</div>
        ${d.queue?.length ? '' : `<label><input type="checkbox" data-do="repeat" data-id="${d.id}" ${d.repeat ? 'checked' : ''} /> Repetir este viaje sola</label>`}</section>${this.queue(d)}${b && !blocked(d, b) ? this.planner(d, b, m) : ''}`;
    }
    const mine = d.mods || [], slots = DRONES[d.model].slots, free0 = this.w.free, B = c.cargo.brocas || 0, head = `${this.naming(d.id, d.name, 'Nombre')}<small>${m.text}. Carga hasta ${kg(m.cap)}${trips}</small>${d.repeat && d.order && !d.queue?.length ? `<label><input type="checkbox" data-do="repeat" data-id="${d.id}" checked /> Repite sola: ${GOODS[d.order.res].name.toLowerCase()} de ${d.site}. Sale cuando termine de cargar</label>` : ''}${line('Batería', `${fmt(d.charge * 100, 0)} %`)}${bar(d.charge, d.charge < 0.2)}${m.giant ? '' : `${line('Broca', d.bit >= 1 ? 'gastada' : `${fmt((1 - (d.bit || 0)) * 100, 0)} %`, d.bit >= 0.75 ? 'warn' : '')}${bar(1 - (d.bit || 0), d.bit >= 0.75)}${d.bit >= 0.75 ? `<p class="${B >= 0.002 ? '' : 'warn'}">${B >= 0.002 ? 'Se cambia sola antes de salir.' : 'No hay brocas de repuesto: las hace la impresora.'}</p>` : ''}`}
      <h4>Módulos: ${mine.length} de ${slots}</h4>${Object.entries(MODS).map(([id, M]) => { const on = mine.includes(id), have = fleet.stock[id] || 0; return `<div class="machine"><div><strong>${M.name}</strong><small>${M.text}</small>${on ? '<small class="good">Puesto</small>' : `<small>${have ? `${have} en el depósito` : price(c, M.cost, free0)}</small>`}</div>${btn('mod', on ? 'Sacar' : 'Poner', { id: d.id, v: id }, '', !fleet.canFit(d, id, c, free0))}</div>`; }).join('')}`;
    if (d.cargo) return `<section class="card">${head}<p class="warn">No entra en el módulo de sonda: le quedan ${bag(d.cargo)}. Dejá que el tubo lo vacíe, o tirá algo.</p><div class="chips">${Object.keys(d.cargo).map((r) => btn('toss', this.ask === `toss${d.id}-${r}` ? 'Sí, tirar' : `Tirar ${GOODS[r].name.toLowerCase()}…`, { id: `${d.id}-${r}`, sure: 1 })).join('')}</div></section>`;
    if (!b) return `<section class="card">${head}<p>Las sondas salen con la nave en órbita.</p></section>`;
    const no = blocked(d, b); if (no) return `<section class="card">${head}<p class="warn">${b.name}: ${no.toLowerCase()}.</p></section>`;
    return `${this.queue(d)}${this.planner(d, b, m)}<section class="card">${head}</section>`;
  }
  /** Elegir qué juntar en la veta marcada, para salir ahora o sumarlo a la cola */
  planner(d, b, m) {
    const { craft: c, fleet } = this.w, o = this.trip, sites = fleet.survey.found(b), home = d.phase === 'nave'; if (!sites.length) return `<section class="card"><h3>Mandar la sonda</h3><p>Primero hay que saber dónde bajar: escaneá ${con('', b.name)}.</p></section>`;
    o.site = Math.min(o.site, sites.length - 1); const s = sites[o.site], goods = goodsAt(d.model, s).sort((x, y) => (y === s.main) - (x === s.main) || yieldOf(s, y) - yieldOf(s, x)); if (this.at !== `${b.id}${o.site}` || !goods.includes(o.res)) { o.res = goods[0]; this.at = `${b.id}${o.site}`; } if (!goods.length) return `<section class="card"><h3>${s.name}</h3><p class="warn">Acá solo hay gas: hace falta una Benteveo.</p></section>`;
    const left = fleet.survey.left(b, o.site, o.res), t = Math.min(m.cap * o.part, left), p = schedule(b, d, s, o.res, t, c.up), all = total(p), free = c.spec.bay - c.wait, charger = machines(c.deck).some((x) => x.kind === 'cargador' && x.mode !== 'off' && c.deck.ready(x)), dry = left < 1e-6;
    return `<section class="card"><h3>${home ? '' : 'Después: '}${s.name}</h3>
      <h4>Qué junta</h4><div class="chips">${goods.map((r) => chip('trip', r === o.res, `${GOODS[r].name} <small>${RICH[Math.max(s.ground[r] || 0, s.air[r] || 0)]}</small>`, { k: 'res', v: r })).join('')}</div><p>${GOODS[o.res].name}: ${GOODS[o.res].use}.</p>
      <h4>Cuánto</h4><div class="chips">${[0.25, 0.5, 1].map((x) => chip('trip', x === o.part, kg(m.cap * x), { k: 'part', v: x })).join('')}</div>
      <dl><dt>Bajar de la órbita</dt><dd>${hours(p.caida)}</dd><dt>Entrada y descenso</dt><dd>${hours(p.entrada)}</dd><dt>Extraer</dt><dd>${hours(p.trabajo)}</dd><dt>Subir y alcanzarte</dt><dd>${hours(p.subida + p.cita)}</dd><dt><b>Total</b></dt><dd><b>${hours(all)}, unos ${fmt(Math.max(1, all), 0)} min tuyos</b></dd></dl>
      ${dry ? '<p class="warn">Esta veta se agotó.</p>' : left < m.cap * o.part ? `<p class="warn">Quedan solo ${kg(left)}.</p>` : ''}${free < t ? `<p class="warn">En el módulo de sonda ahora entran ${kg(free)}.</p>` : ''}
      <div class="chips">${!home ? '' : btn('order', dry ? 'Veta agotada' : d.charge >= 1 ? 'Lanzar' : charger ? 'Cargando batería' : 'Sin cargador conectado', {}, d.charge >= 1 && !dry ? 'on' : '', d.charge < 1 || dry)}${btn('enqueue', 'Sumar a la cola', { id: d.id }, home ? '' : 'on', dry)}</div></section>`;
  }

  /** Panel chico, para usar parado frente a algo */
  boxHtml() {
    const B = this.box, m = B.id !== undefined ? this.w.craft.deck.get(B.id) : null; if (B.id !== undefined && !m) { this.show(null); return ''; }
    return `${m ? this.machine(m) : this.grow(B.i, B.j)}${this.source()}<button data-do="close" class="x">${keyText('Cerrar ([F])')}</button>`;
  }
}
