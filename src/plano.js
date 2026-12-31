// Plano en planta de la nave: el contorno sale de las mismas medidas que el casco (hulls.js). Vistas para mirar una cosa por vez.
import { MACH, ROOMS, RADIATOR, S, levelOf, floorOf } from './deck.js';
import { GOODS, goodName } from './resources.js';
import { FAULTS, place, what } from './faults.js';
import { fmt } from './format.js';

export const VISTAS = {
  todo: { name: 'Todo', lines: ['cable', 'cano', 'tubo'] }, energia: { name: 'Energía', lines: ['cable'] }, tubos: { name: 'Tubos', lines: ['tubo'] }, canos: { name: 'Caños', lines: ['cano'] },
  calor: { name: 'Calor', lines: [] }, peso: { name: 'Peso', lines: [] }, ampliar: { name: 'Ampliar', lines: [] },
};
/** Color de cada gas en la vista Caños */
export const GAS = { oxigeno: '#7cc4e6', hidrogeno: '#f2a7c3', deuterio: '#c3a8f5', metano: '#8fd6a0', co2: '#b9b3a6', nitrogeno: '#9fb4ff', helio3: '#ffe08a' };
const LINE = { cable: ['#ffb454', -0.22], cano: ['#7cc4e6', 0], tubo: ['#d8d5cc', 0.22] }, K = 20, q = (v) => (v * K).toFixed(1), at = (k) => k.split(',').map(Number);
/** Color de una red: rojo si no sirve */
const BAD = '#ff7a5c';

// Dibujos de 16 × 16 centrados en 0
const ICON = {
  generador: 'M1.5-7L-4 1H0L-1.5 7L4-1H0Z', reactor: 'M0-2.2A2.2 2.2 0 1 1 0 2.2A2.2 2.2 0 1 1 0-2.2M-8 0A8 3.2 0 1 1 8 0A8 3.2 0 1 1-8 0M0-8A3.2 8 0 1 1 0 8A3.2 8 0 1 1 0-8', electro: 'M0-7C3-3 5-1 5 2A5 5 0 0 1-5 2C-5-1-3-3 0-7Z',
  horno: 'M0-7C1-3 5-2 5 2.5A5 5 0 0 1-5 2.5C-5 0-3-1-3-3C-1-2 0-4 0-7ZM0 7C-2 5-2 3 0 1C2 3 2 5 0 7', taller: 'M-7 6L1-2M-1-4L4-7L7-4L4 1ZM-5 8L3 0', impresora: 'M-7 7H7V-7H-7ZM-4 7V3H4V7M0-7V-3M-2-3H2L0 0Z',
  separador: 'M-3-1A3 3 0 1 1-3 5A3 3 0 1 1-3-1M4-6A2.4 2.4 0 1 1 4-1.2A2.4 2.4 0 1 1 4-6M-1 0L2-2', bateria: 'M-4 7H4V-5H-4ZM-2-5V-7H2V-5M-2 4H2M-2 1H2', sabatier: 'M-2-7H2M-1-7V-2L-6 6H6L1-2V-7M-4 3H4', cargador: 'M-3-7V-3M3-7V-3M-5-3H5V0A5 4 0 0 1-5 0ZM0 4V8',
  o2: 'M-3 7H3V-3A3 3 0 0 0-3-3ZM0-6V-8M-2-8H2', computadora: 'M-6 3H6V-6H-6ZM-3 7H3M0 3V7', boca: 'M-7 5H7M-7-5H7M0-3V3M-2.5 0.5L0 3L2.5 0.5', silo: 'M-6-6H6V7H-6ZM-6-1.5H6M-6 2.7H6M-2-6V-8H2V-6', valvula: 'M-6-4V4L6-4V4ZM0 0V-7M-3-7H3', deposito: 'M-9 0A9 9 0 1 1 9 0A9 9 0 1 1-9 0M-4 0H4M0-4V4', compuerta: 'M-8 0A8 8 0 1 1 8 0A8 8 0 1 1-8 0M-5-5L5 5M5-5L-5 5',
};
export const icon = (kind, size = 18) => `<svg class="ic" viewBox="-9 -9 18 18" width="${size}" height="${size}" aria-hidden="true"><path d="${ICON[kind] || ''}"/></svg>`;
const SHORT = { sala: 'Máquinas', soporte: 'Soporte' };

/** Materiales que pasan por una red de tubos o caños */
export function cargoOf(deck, line, n, rec = {}) {
  return [...new Set((deck.grid(line)[n]?.ends || []).flatMap((e) => (e.res === '#in' ? Object.keys(rec[e.m.id]?.in || {}) : e.res === '#out' ? Object.keys(rec[e.m.id]?.out || {}).filter((g) => GOODS[g].kind !== 'gas') : [e.res])))];
}
/** Una red sirve si algún extremo quedó bien unido; los cables, si tienen quién les dé energía */
const useful = (deck, line, n) => { const g = deck.grid(line)[n]; return line === 'cable' ? g.supply > 0 || g.store.length > 0 : (g.bay && g.silo) || g.ends.some((e) => deck.links(e.m).some((l) => l.line === line && l.net === n && l.ok)); };
const tint = (deck, line, n, solo) => (n === undefined || !useful(deck, line, n) ? BAD : solo && line === 'cano' ? GAS[deck.grid(line)[n].ends[0]?.res] || LINE.cano[0] : LINE[line][0]);

/** Casco: morro, vidrios, paredes, motor con su tobera y paneles, según las salas */
function hull(D) {
  const W = 2.66, out = [], P = (...p) => `M${p.map(([x, z]) => `${q(x)} ${q(z)}`).join('L')}Z`, both = (f) => [-1, 1].map(f).join('');
  for (const m of D.rooms.filter((r) => r.type === 'motor')) { // atrás: marco, tobera y radiadores donde el casco también los tiene
    const x = S * m.i, z = S * m.j + 4.5, taken = (d) => D.room(m.i + d, m.j + 1) || D.rooms.some((r) => r.type === 'motor' && r.i === m.i + d && r.j <= m.j);
    out.push(both((s) => { if (taken(s)) return ''; const tip = taken(2 * s) || D.room(m.i + 2 * s, m.j) ? 4.7 : 6.4; return `<path class="wing" d="${P([x + s * 2.15, z + 0.7], [x + s * tip, z + 1.7], [x + s * tip, z + 4.5], [x + s * 2.15, z + 4])}"/>`; }));
    out.push(`<path class="bell" d="${P([x - 1.1, z + 0.6], [x + 1.1, z + 0.6], [x + 1.25, z + 1.6], [x + 1.9, z + 5.2], [x - 1.9, z + 5.2], [x - 1.25, z + 1.6])}"/><path class="rib" d="M${q(x - 1.35)} ${q(z + 2.4)}H${q(x + 1.35)}M${q(x - 1.58)} ${q(z + 3.6)}H${q(x + 1.58)}M${q(x - 1.78)} ${q(z + 4.7)}H${q(x + 1.78)}"/><rect class="skin" x="${q(x - 1.9)}" y="${q(z)}" width="${q(3.8)}" height="${q(0.7)}" rx="2"/>`);
  }
  const wall = D.rooms.map((r) => { const x = S * r.i, z = S * r.j, has = (a, b) => D.room(r.i + a, r.j + b), a = x - (has(-1, 0) ? 2.5 : W), b = x + (has(1, 0) ? 2.5 : W), t = z - (r.type === 'cabina' || has(0, -1) ? 0.5 : 0.72), e = z + (has(0, 1) ? 4.5 : 4.72); return `<rect class="skin" x="${q(a)}" y="${q(t)}" width="${q(b - a)}" height="${q(e - t)}" rx="3"/>`; }).join('');
  out.push(wall); if (D.rooms.some((r) => r.type === 'cabina')) out.push(`<path class="skin" d="${P([-W, -0.4], [-2.12, -1.75], [-1.24, -2.8], [1.24, -2.8], [2.12, -1.75], [W, -0.4])}"/><path class="trim" d="${P([-1.52, -1.35], [-1.3, -1.35], [-0.9, -2.4], [-1.12, -2.4])}${P([1.52, -1.35], [1.3, -1.35], [0.9, -2.4], [1.12, -2.4])}"/><path class="rib" d="M${q(-2.12)} ${q(-1.75)}H${q(2.12)}M0 ${q(-2.8)}V${q(-3.5)}"/>`);
  return out.join('');
}
/** Vidrios y ojos de buey, encima del piso */
function windows(D) {
  const both = (f) => [-1, 1].map(f).join('');
  return `${D.room(0, 0) && D.rooms.includes(D.room(0, 0)) ? `<path class="glassy" d="M${q(-2.2)} ${q(-0.62)}L${q(-0.95)} ${q(-1.2)}H${q(0.95)}L${q(2.2)} ${q(-0.62)}L${q(1.9)} ${q(-0.3)}L${q(0.8)} ${q(-0.75)}H${q(-0.8)}L${q(-1.9)} ${q(-0.3)}Z"/>${both((s) => `<path class="pane" d="M${q(s * 2.6)} ${q(0.2)}V${q(1.8)}"/>`)}` : ''}
    ${D.rooms.filter((r) => r.type !== 'cabina').map((r) => both((s) => (D.room(r.i + s, r.j) ? '' : [1, 3].map((u) => `<path class="pane" d="M${q(S * r.i + s * 2.6)} ${q(S * r.j + u - 0.35)}v${q(0.7)}"/>`).join(''))) + (r.type === 'bodega' && !D.room(r.i, r.j + 1) ? `<path class="gate" d="M${q(S * r.i - 1.6)} ${q(S * r.j + 4.62)}h${q(3.2)}"/>` : '')).join('')}`;
}
/** Puesto de pilotaje: consola y asiento */
const seat = '<g class="seat"><title>Puesto de pilotaje</title><path d="M-40-4H40V2L22 8H-22L-40 2Z"/><rect x="-8" y="13" width="16" height="16" rx="5"/><path d="M-11 17V27M11 17V27M-6 31H6"/></g>';

/** Renglón de la sala con más lugar para su nombre */
function row(D, r) { let best = 4, min = 9; for (const z of [2, 1, 3, 4, 0]) { let n = 0; for (let x = -2; x < 3; x++) if (D.itemAt(S * r.i + x, S * r.j + z)) n += Math.abs(x) < 2 ? 2 : 1; if (n < min) { min = n; best = z; } } return S * r.j + best; }

/** La cubierta vista de a un piso: lo que se dibuja sale filtrado y las redes siguen siendo las de toda la nave */
function floorView(deck, k) {
  const D = Object.create(deck), on = (x) => levelOf(x) === k, of = (t) => on(at(t.split('|').at(-1))[0]); for (const f of ['nets', 'links', 'joined', 'grid', 'severed', 'grounded', 'netAt']) D[f] = (...a) => deck[f](...a);
  const own = { rooms: deck.rooms.filter((r) => floorOf(r) === k), items: deck.items.filter((m) => on(m.x)), lines: Object.fromEntries(Object.entries(deck.lines).map(([l, m]) => [l, new Map([...m].filter(([t]) => of(t)))])), valves: new Map([...deck.valves].filter(([t]) => of(t))), faults: deck.faults.filter((f) => on(place(deck, f)[0])) };
  for (const p in own) Object.defineProperty(D, p, { value: own[p] }); const doors = deck.doors().filter((d) => on(d.x)), spots = deck.spots().filter((s) => floorOf(s) === k); D.doors = () => doors; D.spots = () => spots; return D;
}
/** ctx: {craft, floor, r: rates, bal: balance, vista, pick, problem: RegExp} */
export function plano({ craft, floor = 0, r, bal: B, vista, pick, problem }) {
  const D = floorView(craft.deck, floor), V = VISTAS[vista], P = pick || {}, solo = vista !== 'todo', grow = vista === 'ampliar', spots = grow || (P.i !== undefined && !D.room(+P.i, +P.j)) ? D.spots() : [], all = [...D.rooms, ...spots], is = (o) => P.i === String(o.i) && P.j === String(o.j);
  const motors = D.rooms.filter((m) => m.type === 'motor'), z1 = Math.max(...all.map((m) => S * m.j + 5), ...motors.map((m) => S * m.j + 10)), x0 = Math.min(...all.map((m) => S * m.i - 3), ...motors.map((m) => S * m.i - 6.6)), x1 = Math.max(...all.map((m) => S * m.i + 3), ...motors.map((m) => S * m.i + 6.6));
  const rooms = D.rooms.map((m) => `<g data-do="pick" data-i="${m.i}" data-j="${m.j}" class="rm ${m.type}${is(m) ? ' sel' : ''}"><title>${ROOMS[m.type].name}: ${ROOMS[m.type].text.toLowerCase()}</title><rect class="room" x="${q(S * m.i - 2.5)}" y="${q(S * m.j - 0.5)}" width="${S * K}" height="${S * K}"/>${m.rad ? [1, -1].slice(0, m.rad).map((s) => `<rect class="rad" x="${q(S * m.i + s * 2.3 - 0.12)}" y="${q(S * m.j + 0.3)}" width="${q(0.24)}" height="${q(3.5)}"/>`).join('') : ''}</g>`).join('');
  const walls = D.rooms.map((m) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => { const n = D.room(m.i + a, m.j + b); if (n && (a < 0 || b < 0)) return ''; const x = S * m.i + a * 2.5, z = S * m.j + 2 + b * 2.5; return a ? `M${q(x)} ${q(z - 2.5)}v100` : `M${q(x - 2.5)} ${q(z)}h100`; }).join('')).join('');
  const doors = D.doors().map((d) => (d.dir ? `M${q(d.x - 0.9)} ${q(d.z + 0.5)}h36` : `M${q(d.x + 0.5)} ${q(d.z - 0.9)}v36`)).join('');
  // Líneas: un trazo por red, con su color
  const lines = V.lines.map((l) => { const o = solo ? 0 : LINE[l][1], nets = D.nets(l), by = {}; for (const [t, v] of D.lines[l]) { const [x, z, h = 0] = at(t), c = `${tint(D, l, nets.get(t), solo)}|${h}`, p = `M${q(x + o)} ${q(z + o)}`; by[c] = (by[c] || '') + (v & 1 ? `${p}h${K}` : '') + (v & 2 ? `${p}v${K}` : '') + (v ? '' : `${p}h1`); } return Object.entries(by).map(([c, d]) => `<path class="run${c.endsWith('|0') ? '' : ' high'}" d="${d}" stroke="${c.split('|')[0]}"${solo ? ' stroke-width="4"' : ''}/>`).join(''); }).join('');
  const kw = (m) => (MACH[m.kind].use || 0) * (r.k[m.id] || 0), links = (m) => (MACH[m.kind].use ? D.links(m).filter((l) => V.lines.includes(l.line)) : []);
  const items = D.items.filter((m) => m.kind !== 'puesto').map((m) => {
    const M = MACH[m.kind], t = D.shape(m).tiles, a = Math.min(...t.map((p) => p[0])), b = Math.min(...t.map((p) => p[1])), w = Math.max(...t.map((p) => p[0])) - a + 1, h = Math.max(...t.map((p) => p[1])) - b + 1, cx = a + w / 2 - 0.5, cz = b + h / 2 - 0.5, why = r.why[m.id] || '', on = r.k[m.id] > 0, bad = M.use && m.mode !== 'off' && problem.test(why);
    const dim = vista === 'energia' ? !(M.use || M.gen || M.store) : vista === 'tubos' || vista === 'canos' ? !M.touch?.includes(V.lines[0]) && !links(m).length : vista === 'calor' ? !M.use : solo;
    const num = vista === 'energia' ? (M.gen ? `+${M.gen}` : M.store ? fmt(m.kwh || 0, 0) : M.use ? `${fmt(kw(m), 0)}` : '') : vista === 'calor' && M.use ? fmt(kw(m), 0) : '', tall = Math.max(w, h) > 1, dy = num && h > 1 ? 7 : 0, dx = num && w > 1 && h === 1 ? 9 : 0, hot = vista === 'calor' && M.use ? ` style="fill:rgb(${Math.round(60 + 2.6 * kw(m))} ${Math.round(56 - 0.3 * kw(m))} 50)"` : '';
    return `<g data-do="pick" data-id="${m.id}" class="it ${M.gen || M.store ? 'gen' : M.use ? 'use' : 'fix'}${P.id === String(m.id) ? ' sel' : ''}${dim ? ' dim' : ''}" role="button" tabindex="${dim ? -1 : 0}" aria-label="${M.name}"><title>${M.name}${why ? `: ${why}` : on ? ': trabajando' : ''}</title><rect x="${q(a - 0.44)}" y="${q(b - 0.44)}" width="${q(w - 0.12)}" height="${q(h - 0.12)}" rx="4"${hot}/><g transform="translate(${q(cx - dx / K)} ${q(cz - dy / K)})${num && !tall ? ' scale(.01)' : ''}"><path class="glyph" d="${ICON[m.kind]}"/></g>${num ? `<text x="${q(cx + dx / K)}" y="${q(cz + (dy ? 0.5 : 0))}">${num}</text>` : ''}${M.use ? `<circle cx="${q(a + w - 0.72)}" cy="${q(b - 0.3)}" r="3" fill="${bad ? BAD : on ? '#7fbf8a' : '#77736a'}"/>` : ''}</g>`;
  }).join('');
  // Entradas y salidas: una flecha en cada boca de la máquina
  const ports = solo ? D.items.flatMap((m) => links(m).filter((l) => l.x !== undefined && !(l.opt && l.net === undefined)).map((l) => { const t = D.shape(m).tiles.reduce((p, c) => (Math.hypot(c[0] - l.x, c[1] - l.z) < Math.hypot(p[0] - l.x, p[1] - l.z) ? c : p)), a = Math.atan2(t[1] - l.z, t[0] - l.x) * 180 / Math.PI + (l.dir === 'in' ? 0 : 180), mx = (l.x + t[0]) / 2, mz = (l.z + t[1]) / 2; return `<path class="port" transform="translate(${q(mx)} ${q(mz)}) rotate(${a.toFixed(0)})" d="M-5-5L5 0L-5 5Z" fill="${l.ok ? '#fff' : BAD}"><title>${MACH[m.kind].name}: ${goodName(l.res).toLowerCase()} ${l.dir === 'in' ? 'entra' : 'sale'}${l.ok ? '' : `. ${l.why}`}</title></path>`; })).join('') : '';
  const valves = [...D.valves].map(([k, on]) => { const [l, t] = k.split('|'); if (!V.lines.includes(l)) return ''; const [x, z, h = 0] = at(t), o = solo ? 0 : LINE[l][1]; return `<g data-do="valve" data-line="${l}" data-x="${x}" data-z="${z}" data-h="${h}" class="vv" role="button" tabindex="0" aria-label="Llave de paso ${on ? 'abierta' : 'cerrada'}"><title>Llave ${on ? 'abierta: tocá para cerrarla' : 'cerrada: tocá para abrirla'}</title><circle cx="${q(x + o)}" cy="${q(z + o)}" r="7" fill="${on ? '#1d3b26' : '#5a1d12'}" stroke="${on ? '#7fbf8a' : BAD}"/><path d="M${q(x + o)} ${q(z + o)}m${on ? '-4 0h8' : '0 -4v8'}" stroke="#fff" stroke-width="2"/></g>`; }).join('');
  const faults = D.faults.map((f) => { const [x, z] = place(D, f); return `<g class="ft"><title>${what(D, f)}: ${FAULTS[f.kind].text.toLowerCase()}</title><path d="M${q(x)} ${q(z - 0.5)}l10 18h-20z"/><text x="${q(x)}" y="${q(z + 0.12)}">!</text></g>`; }).join('');
  const names = D.rooms.map((m) => { const y = row(D, m), sub = vista === 'calor' ? `${45 + RADIATOR.kw * (m.rad || 0)} kW` : ''; return `<text class="nm" x="${q(S * m.i)}" y="${q(y + 0.05)}">${SHORT[m.type] || ROOMS[m.type].name}${sub ? `<tspan x="${q(S * m.i)}" dy="13">${sub}</tspan>` : ''}</text>`; }).join('');
  const pts = vista === 'peso' ? `<g class="pts"><path d="M${q(B.com[0])} ${q(B.com[1])}V${q(z1 - 1)}"/><path class="force" d="M${q(B.thrust[0])} ${q(B.thrust[1])}V${q(B.com[1] - 1.2)}M${q(B.thrust[0] - 0.4)} ${q(B.com[1] - 0.5)}L${q(B.thrust[0])} ${q(B.com[1] - 1.2)}L${q(B.thrust[0] + 0.4)} ${q(B.com[1] - 0.5)}"/><circle class="push" cx="${q(B.thrust[0])}" cy="${q(B.thrust[1])}" r="7"/><circle class="mass" cx="${q(B.com[0])}" cy="${q(B.com[1])}" r="9"/><path class="mass" d="M${q(B.com[0])} ${q(B.com[1])}m-9 0h18m-9 -9v18"/></g>` : '';
  return `<svg viewBox="${q(x0)} ${q(-3.7)} ${q(x1 - x0)} ${q(z1 + 3.9)}" class="map v-${vista}" role="img" aria-label="Plano de la nave, vista ${V.name}">${hull(D)}${rooms}<path class="wall" d="${walls}"/><path class="door" d="${doors}"/>${windows(D)}${floor ? '' : seat}${lines}${items}${ports}${names}${valves}${faults}${pts}
    ${spots.map((s) => `<g data-do="pick" data-i="${s.i}" data-j="${s.j}" class="spot${is(s) ? ' sel' : ''}" tabindex="0" role="button" aria-label="Ampliar acá"><rect x="${q(S * s.i - 2.3)}" y="${q(S * s.j - 0.3)}" width="${(S - 0.4) * K}" height="${(S - 0.4) * K}" rx="6"/><text x="${q(S * s.i)}" y="${q(S * s.j + 2)}">+</text></g>`).join('')}</svg>`;
}
export { LINE, useful };
