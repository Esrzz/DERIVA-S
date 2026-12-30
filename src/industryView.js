// Pestañas de Gestión para el taller y las sondas. Solo texto: los botones los atiende manage.js.
import { SHOP, UPGRADES, canPay } from './works.js';
import { DRONES, HANGAR, PHASES, goodsAt, schedule, total, blocked } from './fleet.js';
import { GOODS, RICH, yieldOf, sitesOf } from './resources.js';
import { fmt, con, hours } from './format.js';

const kg = (t) => (t * 1000 < 10 ? `${fmt(t * 1000, 1)} kg` : t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 2)} t`);
const bar = (v, low) => `<div class="gauge${low ? ' low' : ''}"><i style="width:${(Math.min(1, v) * 100).toFixed(1)}%"></i></div>`;
const price = (c, cost) => Object.entries(cost).map(([r, t]) => { const has = c.cargo[r] || 0; return `<span class="${has + 1e-9 >= t ? 'good' : 'warn'}">${GOODS[r].name} ${kg(Math.min(has, t))} de ${kg(t)}</span>`; }).join(' · ');
const chip = (act, on, text, data, title = '') => `<button data-do="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${v}"`).join(' ')} class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${title}"` : ''}>${text}</button>`;

export function worksPanel(c, { works, fleet }) {
  const { k, why, load } = works.rates(c, fleet.need()), top = works.supply(c), cargo = Object.entries(c.cargo).filter(([, t]) => t > 5e-6);
  return `<section class="card"><h3>Energía del taller</h3><div class="line"><span>En uso</span><b>${fmt(load, 0)} de ${top} kW</b></div>${bar(load / top)}<p>Si no alcanza, la reciben primero las de arriba.</p></section>
    ${works.order.map((id, i) => { const m = SHOP[id], s = works.set[id], v = s.level; return `<section class="card shop"><div class="line"><h3>${i + 1}. ${m.name}</h3><small>${m.use} kW</small></div><small>${m.text}</small>
      <small class="${why[id] ? (/^(Falta|Sin energía)/.test(why[id]) ? 'warn' : '') : 'good'}">${why[id] ? `${k[id] > 0 ? `${Math.round(k[id] * 100)} %: ` : ''}${why[id]}` : 'Trabajando'}</small>
      <div class="chips">${chip('machine', s.mode === 'off', 'Apagada', { id, v: 'off' })}${chip('machine', s.mode === 'on', 'Prendida', { id, v: 'on' })}${chip('machine', s.mode === 'auto', 'Automática', { id, v: 'auto' })}${i ? `<button data-do="first" data-id="${id}" class="mini">Darle prioridad</button>` : ''}</div>
      ${s.mode === 'auto' ? `<p>${m.rule(v)}</p>${m.levels.length > 1 ? `<div class="chips">${m.levels.map((x) => chip('level', x === v, `${x} ${m.unit}`, { id, v: x })).join('')}</div>` : ''}` : ''}</section>`; }).join('')}
    <section class="card"><h3>Bodega: ${kg(c.load)} de ${fmt(c.spec.hold, 1)} t</h3>${bar(c.load / c.spec.hold, c.load > c.spec.hold * 0.98)}${cargo.length ? cargo.map(([r, t]) => `<div class="line"><span>${GOODS[r]?.name || r} <small>${GOODS[r]?.use || ''}</small></span><b>${kg(t)} <button class="mini" data-do="dump" data-id="${r}" title="Tirar para hacer lugar" aria-label="Tirar ${(GOODS[r]?.name || r).toLowerCase()}">Tirar</button></b></div>`).join('') : '<p>Vacía</p>'}</section>
    <section class="card"><h3>Mejoras de la nave</h3>${Object.entries(UPGRADES).map(([id, u]) => `<div class="machine"><div><strong>${u.name}</strong><small>${u.text}</small>${c.up[id] ? '<small class="good">Instalada</small>' : `<small>${price(c, u.cost)}</small>`}</div>${c.up[id] ? '' : `<button data-do="upgrade" data-id="${id}"${canPay(c, u.cost) ? ' class="on"' : ' disabled'}>Instalar</button>`}</div>`).join('')}</section>`;
}

/** o: lo elegido en la pantalla {drone, site, res, part}. Se corrige acá si dejó de valer */
export function fleetPanel(c, { fleet, body, hull }, o) {
  const b = body(), room = HANGAR[hull()], one = (d) => {
    const m = DRONES[d.model], trips = d.trips ? ` · ${d.trips} viaje${d.trips > 1 ? 's' : ''}` : '';
    if (d.phase !== 'nave') { const x = d.phase === 'espera' ? 1 : d.t / d.plan[d.phase]; return `<section class="card"><h3>${d.name}</h3><p>${d.site}, ${d.world}. ${GOODS[d.res].name}: ${kg(d.got)} de ${kg(d.want)}</p><div class="line"><span>${PHASES[d.phase]}</span><b>${d.phase === 'espera' ? con('de', d.world) : `vuelve en ${hours(fleet.left(d))}`}</b></div>${bar(x)}</section>`; }
    if (d.cargo) return `<section class="card"><h3>${d.name}</h3><p class="warn">Espera lugar en la bodega para ${kg(d.cargo)} de ${GOODS[d.res].name.toLowerCase()}. Usá o tirá algo en el taller.</p></section>`;
    if (o.drone !== d.id) return `<section class="card"><h3>${d.name}</h3><div class="line"><span>Batería${trips}</span><b>${fmt(d.charge * 100, 0)} %</b></div>${bar(d.charge)}<button data-do="pick" data-k="drone" data-v="${d.id}">Preparar viaje</button></section>`;
    const head = `<h3>${d.name}</h3><small>${m.text}. Carga hasta ${kg(m.cap)}${trips}</small><div class="line"><span>Batería</span><b>${fmt(d.charge * 100, 0)} %</b></div>${bar(d.charge, d.charge < 0.2)}`;
    if (!b) return `<section class="card">${head}<p>Las sondas salen con la nave en órbita.</p></section>`;
    const no = blocked(d.model, b); if (no) return `<section class="card">${head}<p class="warn">${b.name}: ${no.toLowerCase()}.</p></section>`;
    const sites = sitesOf(b); o.site = Math.min(o.site, sites.length - 1); const s = sites[o.site], goods = goodsAt(d.model, s).sort((x, y) => yieldOf(s, y) - yieldOf(s, x)); if (!goods.includes(o.res)) o.res = goods[0];
    const t = m.cap * o.part, p = schedule(b, d.model, s, o.res, t, c.up), all = total(p), free = c.spec.hold - c.load;
    return `<section class="card">${head}
      <h4>Dónde baja, en ${con('', b.name)}</h4><div class="chips">${sites.map((x, i) => chip('pick', i === o.site, x.name, { k: 'site', v: i })).join('')}</div><p>${s.text}.</p>
      <h4>Qué junta</h4><div class="chips">${goods.map((r) => chip('pick', r === o.res, `${GOODS[r].name} <small>${RICH[Math.max(s.ground[r] || 0, s.air[r] || 0)]}</small>`, { k: 'res', v: r }, `Sirve para: ${GOODS[r].use}`)).join('')}</div><p>Sirve para: ${GOODS[o.res].use}.</p>
      <h4>Cuánto</h4><div class="chips">${[0.25, 0.5, 1].map((x) => chip('pick', x === o.part, kg(m.cap * x * 1), { k: 'part', v: x })).join('')}</div>
      <dl><dt>Bajar de la órbita</dt><dd>${hours(p.caida)}</dd><dt>Entrada y descenso</dt><dd>${hours(p.entrada)}</dd><dt>Extraer</dt><dd>${hours(p.trabajo)}</dd><dt>Subir</dt><dd>${hours(p.subida)}</dd><dt>Encuentro con tu nave</dt><dd>${hours(p.cita)}</dd><dt><b>Total</b></dt><dd><b>${hours(all)}</b></dd></dl>
      <p>Son unos ${fmt(Math.max(1, all), 0)} min tuyos.${free < t ? ` <span class="warn">En la bodega solo entran ${kg(free)}.</span>` : ''}</p>
      <button data-do="order" class="${d.charge >= 1 ? 'on' : ''}"${d.charge >= 1 ? '' : ' disabled'}>${d.charge >= 1 ? 'Lanzar' : 'Cargando batería'}</button>
      ${d.trips ? `<label><input type="checkbox" data-do="repeat" data-id="${d.id}" ${d.repeat ? 'checked' : ''} /> Repetir el último viaje sola</label>` : ''}</section>`;
  };
  if (!fleet.get(o.drone)) o.drone = (fleet.list.find((d) => d.phase === 'nave') || fleet.list[0]).id;
  const full = fleet.list.length >= room;
  return `${fleet.list.map(one).join('')}
    <section class="card"><h3>Hangar: ${fleet.list.length} de ${room}</h3>${Object.entries(DRONES).map(([id, m]) => { const big = m.hold && c.spec.hold < m.hold; return `<div class="machine"><div><strong>${m.name}</strong><small>${m.text}. Carga ${kg(m.cap)}</small><small>${price(c, m.cost)}</small></div><button data-do="drone" data-id="${id}"${!full && !big && canPay(c, m.cost) ? ' class="on"' : ' disabled'}>${full ? 'Sin lugar' : big ? 'No entra' : 'Construir'}</button></div>`; }).join('')}</section>
    ${fleet.log.length ? `<section class="card"><h3>Bitácora</h3>${fleet.log.map((l) => `<p>${l.name}, ${l.site} (${l.world}): ${kg(l.t)} de ${GOODS[l.res].name.toLowerCase()} en ${hours(l.h)}${l.broke ? '. Volvió con la broca rota' : ''}</p>`).join('')}</section>` : ''}`;
}
