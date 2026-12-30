// Gestión de la nave: motor, almacenamiento y oxígeno. En la Luna, antes del primer despegue, es también el tutorial de armado.
import { ENGINE, PARTS } from './craft.js';
import { fmt, speed } from './format.js';
import { MACHINES, RES } from './outpost.js';
import { worksPanel, fleetPanel } from './industryView.js';
import { GOODS } from './resources.js';

const $ = (id) => document.getElementById(id);
const BUILD = 2.2, LOAD = 3.5, DRILL = 6; // segundos: montar una pieza, cargar un tanque, extraer una tonelada
const STEPS = [
  { part: 'motor', title: 'Montá el motor', text: 'Un motor de fusión provisorio: expulsa plasma a 10.000 km/s. Empuja a 1 g, así que dentro de la nave sentís tu peso normal.', act: 'Montar motor' },
  { part: 'tanque', title: 'Montá los tanques y cargá combustible', text: 'Deuterio y helio-3. Acelerar gasta, y frenar gasta lo mismo: la mitad de cada viaje es frenada.', act: 'Montar y cargar', fill: 'fuel' },
  { part: 'oxigeno', title: 'Conectá el oxígeno', text: 'Respirás 0,84 kg por día. El tanque alcanza para unas dos semanas.', act: 'Conectar y llenar', fill: 'o2' },
];

export class Manage {
  /** on: { launch, rescue, drill, convert, refill, say } */
  constructor(ship, on) {
    this.ship = ship; this.on = on; this.open = false; this.tab = 'nave'; this.job = null; this.yaw = 0.7; this.pitch = -0.25; this.t = 0; this.key = ''; this.asking = false; this.trip = { drone: 1, site: 0, res: 'hielo', part: 0.5 };
    // un clic no se pierde aunque el panel se redibuje
    $('manage').onpointerdown = () => { this.held = true; }; addEventListener('pointerup', () => setTimeout(() => { this.held = false; this.key = ''; }, 0));
    $('manage').onkeydown = (e) => { if (e.code === 'Space') this.held = true; }; addEventListener('keyup', () => { if (this.held) setTimeout(() => { this.held = false; this.key = ''; }, 0); });
    $('manage').onclick = (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return; if (e.detail) b.blur(); // con el teclado, el foco queda en el panel
      const { do: what } = b.dataset; if (what !== 'ask') this.asking = false;
      if (what === 'ask') this.asking = true;
      else if (what === 'keep') { /* no pedirlo */ }
      else if (what === 'tab') this.tab = b.dataset.tab;
      else if (what === 'step') this.start(PARTS.indexOf(b.dataset.part));
      else if (what === 'skip') { this.job = null; const c = this.craft; c.fill(); ship.showParts(); }
      else if (what === 'build') on.build(b.dataset.id);
      else if (what === 'load') on.load(b.dataset.res);
      else if (what === 'auto') { this.post.auto = !this.post.auto; }
      else if (what === 'drill') this.job = { kind: 'drill', t: 0, time: DRILL };
      else if (what === 'pick') this.trip[b.dataset.k] = b.dataset.k === 'res' ? b.dataset.v : +b.dataset.v;
      else if (what === 'order') on.order(this.trip);
      else on[what]?.(b.dataset);
      this.draw(true); if (what === 'ask') $('manage').scrollTop = 1e5;
    };
    for (const p of [...PARTS, 'bodega']) $('tags').insertAdjacentHTML('beforeend', `<span data-part="${p}">${{ motor: 'Motor', tanque: 'Combustible', oxigeno: 'Oxígeno', bodega: 'Bodega' }[p]}</span>`);
  }
  get craft() { return this.ship.craft; }
  /** Paso del tutorial en curso (3: todo listo) */
  get step() { const c = this.craft, i = STEPS.findIndex((s) => !c.fit[s.part] || (s.fill && c[s.fill] < c.spec[s.fill] * 0.99)); return i < 0 ? 3 : i; }
  start(i) { if (!this.job && i === this.step) this.job = { kind: 'build', i, t: 0, time: BUILD + (STEPS[i].fill ? LOAD : 0) }; }
  set(open) { this.open = open; this.key = ''; this.asking = false; $('manage').hidden = $('tags').hidden = !open; document.body.dataset.manage = open ? 'on' : ''; if (!open) this.ship.model.highlight?.(null); else { this.draw(true); $('manage').focus({ preventScroll: true }); } }
  rotate(dx, dy) { this.yaw -= dx * 0.005; this.pitch = Math.min(1.2, Math.max(-1.2, this.pitch - dy * 0.005)); }

  update(dt, place) {
    this.place = place; const J = this.job, c = this.craft;
    if (J) {
      J.t += dt;
      if (J.kind === 'build') {
        const s = STEPS[J.i];
        if (J.t >= BUILD && !c.fit[s.part]) { c.fit[s.part] = true; this.ship.showParts(); }
        if (s.fill && J.t > BUILD) c[s.fill] = Math.max(c[s.fill], c.spec[s.fill] * Math.min(1, (J.t - BUILD) / LOAD));
      }
      if (J.t >= J.time) { this.job = null; if (J.kind === 'drill') this.on.drill(); if (J.kind === 'fill') { c.fuel = c.spec.fuel; c.o2 = c.spec.o2; } }
      else if (J.kind === 'fill') { const k = J.t / J.time; c.fuel = Math.max(c.fuel, c.spec.fuel * k); c.o2 = Math.max(c.o2, c.spec.o2 * k); }
    }
    this.t -= dt;
    if (this.open && this.t <= 0) { this.t = 0.12; this.draw(); }
  }
  refill() { if (!this.job) this.job = { kind: 'fill', t: 0, time: LOAD }; }

  draw(force) {
    if (!this.open || !this.place) return;
    const c = this.craft, s = this.ship, sp = c.spec, tutorial = this.place.tutorial, step = this.step, J = this.job, k = J ? Math.min(1, J.t / J.time) : 0;
    const bar = (v, low) => `<div class="gauge${low ? ' low' : ''}"><i style="width:${(v * 100).toFixed(1)}%"></i></div>`;
    const card = (part, title, on, body) => `<section class="card${on ? '' : ' off'}" data-part="${part}"><h3>${title}</h3>${on ? body : '<p>Sin instalar</p>'}</section>`;
    const rows = (...r) => `<dl>${r.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
    const cargo = Object.entries(c.cargo).filter(([, t]) => t > 0.001);
    const tabs = `<div class="tabs"><button data-do="tab" data-tab="nave" class="${this.tab === 'nave' ? 'on' : ''}">Nave</button><button data-do="tab" data-tab="cabina" class="${this.tab === 'cabina' ? 'on' : ''}">Cabina</button>${this.place.ship ? ['taller', 'sondas'].map((t) => `<button data-do="tab" data-tab="${t}" class="${this.tab === t ? 'on' : ''}">${t[0].toUpperCase()}${t.slice(1)}</button>`).join('') : ''}${this.place.base ? `<button data-do="tab" data-tab="base" class="${this.tab === 'base' ? 'on' : ''}">Marte</button>` : ''}</div>`;
    const base = this.tab === 'base' && this.place.base, extra = this.place.ship && { taller: () => worksPanel(c, this.world), sondas: () => fleetPanel(c, this.world, this.trip) }[this.tab], html = extra ? tabs + extra() : base ? tabs + this.base(bar) : `${tabs}
      ${tutorial ? `<section class="steps"><h2>${step < 3 ? 'Armá tu nave' : 'Nave lista'}</h2><ol>${STEPS.map((x, i) => `<li class="${i < step ? 'done' : i === step ? 'now' : ''}"><strong>${x.title}</strong>${i === step ? `<p>${x.text}</p>${J ? bar(k) : `<button class="on" data-do="step" data-part="${x.part}">${x.act}</button>`}` : ''}</li>`).join('')}
        <li class="${step === 3 ? 'now' : ''}"><strong>Subí a la cabina</strong>${step === 3 ? '<p>Todo revisado. El despegue te deja en órbita de la Luna. Desde ahí volás a mano hasta Marte: el piloto automático se gana con tu primera órbita.</p><button class="on" data-do="launch">Subir y despegar</button>' : ''}</li></ol>
        ${step < 3 && !J ? '<button class="quiet" data-do="skip">Dejar todo armado</button>' : ''}</section>` : ''}
      ${tutorial && step === 0 && !J ? '' : `${card('motor', 'Motor', c.fit.motor, `<p>${ENGINE.name}, provisorio</p>${rows(['Potencia', `${Math.round(s.power * 100)} %`], ['Aceleración máxima', `${fmt(c.spec.g, 2)} g`], ['Empuje', `${fmt(c.thrust, 0)} kN`], ['Velocidad tope', speed(ENGINE.cap)])}`)}
      ${card('tanque', 'Almacenamiento', c.fit.tanque, `<div class="line"><span>Combustible</span><b>${fmt(c.fuel, 1)} de ${sp.fuel} t</b></div>${bar(c.fuel / sp.fuel, c.fuel < sp.fuel * 0.2)}
        <p>Alcanza para cambiar tu velocidad en ${speed(c.dv)}, contando acelerar y frenar.</p>
        <div class="line"><span>Bodega</span><b>${fmt(c.load, 1)} de ${sp.hold} t</b></div>${bar(c.load / sp.hold)}<p>${cargo.length ? cargo.map(([n, t]) => `${GOODS[n]?.name || n}: ${t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 2)} t`}`).join(' · ') : 'Vacía'}</p>
        ${rows(['Masa total', `${fmt(c.mass, 1)} t`])}`)}
      ${card('oxigeno', 'Oxígeno', c.fit.oxigeno, `<div class="line"><span>Tanque</span><b>${fmt(c.o2, 1)} de ${sp.o2} kg</b></div>${bar(c.o2 / sp.o2, c.o2 < sp.o2 * 0.2)}<p>Para ${fmt(c.days, 1)} días · ${c.crew} tripulante</p>`)}`}
      ${tutorial ? '' : `<section class="acts">${J ? `<p>${J.kind === 'drill' ? 'Extrayendo hielo…' : 'Cargando tanques…'}</p>${bar(k)}` : `
        ${this.place.moon ? `<button data-do="refill" class="on"${c.ready ? ' disabled' : ''}>${c.ready ? 'Tanques llenos' : 'Llenar tanques'}</button>` : ''}
        ${this.place.mars ? `<button data-do="drill" class="on"${c.load >= sp.hold - 0.01 ? ' disabled' : ''}>Extraer hielo (1 t)</button>` : ''}
        ${c.cargo.hielo > 0.001 && c.o2 < sp.o2 * 0.995 ? '<button data-do="convert">Hacer oxígeno con hielo</button>' : ''}
        `}</section>${this.place.away && !J ? this.rescue(cargo) : ''}`}`;
    if (force || html !== this.key) { this.key = html; if (!force && this.held) return; const y = $('manage').scrollTop; this.redraw(html); $('manage').scrollTop = y; }
    s.model.highlight?.(tutorial && step < 3 ? STEPS[step].part : null);
  }
  /** Al final y con confirmación: qué perdés y cuánto tarda */
  rescue(cargo) {
    const lost = cargo.length ? `Perdés la carga: ${cargo.map(([n, t]) => `${fmt(t * 1000, 0)} kg de ${(GOODS[n]?.name || n).toLowerCase()}`).join(' y ')}.` : 'No llevás carga, así que no perdés nada más que tiempo.';
    return `<section class="help">${this.asking ? `<h3>¿Pedir rescate?</h3><p>Te remolcan hasta la Luna y pasan 3 días. ${lost} Los tanques vuelven llenos${this.post.built ? ' y tu puesto en Marte sigue trabajando' : ''}.</p><div class="acts"><button data-do="keep" class="on">Seguir acá</button><button data-do="rescue" class="danger">Pedir rescate</button></div>` : '<button data-do="ask" class="quiet">Pedir rescate…</button>'}</section>`;
  }
  /** Cambia el contenido sin que el teclado pierda el lugar */
  redraw(html) {
    const el = $('manage'), a = document.activeElement, inside = el.contains(a), id = (b) => ['do', 'part', 'tab', 'res', 'id', 'k', 'v'].map((k) => b.dataset[k] || '').join('|'), was = inside && a !== el ? id(a) : '', armed = inside && this.keys;
    el.innerHTML = html; if (!inside) { this.keys = false; return; }
    const all = [...el.querySelectorAll('[data-do]:not(:disabled)')], next = (was && all.find((b) => id(b) === was)) || ((was || armed) && all.find((b) => b.matches('.on:not([data-do="tab"])')));
    this.keys = !!was || !!armed; (next || el).focus({ preventScroll: true });
  }
  /** Pantalla del puesto automático */
  base(bar) {
    const p = this.post, here = this.place.mars, { k, why, net, load } = p.rates(), L = p.limit, soon = p.next(), kit = Object.values(p.kit).some((n) => n > 0);
    const kg = (t) => (t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 2)} t`), hours = (h) => (h < 1 ? `${fmt(h * 60, 0)} min` : `${fmt(h, 1)} h`);
    return `<section class="card"><h3>Producción</h3><div class="line"><span>Energía</span><b>${fmt(load, 0)} de ${p.supply} kW</b></div>${bar(p.supply ? load / p.supply : 0)}
      ${Object.entries(RES).map(([r, n]) => `<div class="line"><span>${n}</span><b>${kg(p.stock[r])} <small>${Math.abs(net[r]) < 1e-6 ? 'estable' : `${net[r] > 0 ? '+' : '−'}${fmt(Math.abs(net[r]) * 1000, 1)} kg/h`}</small>${here && r !== 'oxigeno' ? ` <button class="mini" data-do="load" data-res="${r}" title="Cargar en la nave" aria-label="Cargar ${n.toLowerCase()} en la nave"${p.stock[r] > 0.0005 ? '' : ' disabled'}>Cargar</button>` : ''}</b></div>${bar(p.stock[r] / L)}`).join('')}
      <p>Límite: ${fmt(L, 1)} t de cada uno.${soon.h < 1e4 ? ` ${RES[soon.r]} ${soon.full ? 'se llena' : 'se agota'} en ${hours(soon.h)}.` : ''}</p>
      <label><input type="checkbox" data-do="auto" ${p.auto ? 'checked' : ''} /> Reponer el oxígeno de la nave automáticamente</label></section>
      <section class="card"><h3>Máquinas</h3>${here ? '' : '<p>Trabajan solas. Para construir más, volvé a Marte.</p>'}${here && kit ? '<p>La nave trae un equipo inicial. Lo demás se construye con el metal que produzcas.</p>' : ''}
      ${Object.entries(MACHINES).map(([id, m]) => { const n = p.count[id] || 0; return `<div class="machine"><div><strong>${m.name}${n ? ` ×${n}` : ''}</strong><small>${m.text}${m.use ? ` · ${m.use} kW` : ''}</small>${n && m.use ? `<small class="${why[id] ? 'warn' : 'good'}">${why[id] ? `${Math.round(k[id] * 100)} %: ${why[id].toLowerCase()}` : 'Trabajando'}</small>` : ''}</div>${here ? `<button data-do="build" data-id="${id}"${p.can(id) ? p.kit[id] > 0 ? ' class="on"' : '' : ' disabled'}>${p.kit[id] > 0 ? 'Instalar' : `${fmt(m.cost * 1000, 0)} kg`}</button>` : ''}</div>`; }).join('')}</section>`;
  }
  /** Etiquetas sobre las piezas. project: punto de la nave (m) → pantalla */
  tags(project) {
    for (const el of $('tags').children) {
      const a = this.ship.model.anchors?.[el.dataset.part], p = this.tab === 'nave' && a && this.craft.fit[el.dataset.part] !== false ? project(a) : null;
      el.hidden = !p; if (p) el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
    }
  }
}
