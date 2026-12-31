// Averías: con el uso algo se rompe, y se arregla caminando hasta ahí. Nunca hay más de dos juntas y siempre avisan.
import { MACH, LINES } from './deck.js';
import { machines } from './works.js';

/** spare: repuesto y toneladas · secs: lo que lleva arreglarla. Sin repuesto se hace un arreglo provisorio, más lento y que dura menos */
export const FAULTS = {
  corte: { name: 'Cable quemado', line: 'cable', spare: ['bobinas', 0.0005], secs: 3, text: 'Lo que está detrás se quedó sin energía', fix: 'Empalmar el cable' },
  fuga: { name: 'Fuga en un caño', line: 'cano', spare: ['sellos', 0.0005], secs: 3, text: 'El caño no lleva nada hasta que lo selles', fix: 'Sellar la fuga' },
  atasco: { name: 'Tubo atascado', line: 'tubo', spare: null, secs: 4, text: 'No pasan materiales por ahí', fix: 'Destrabar el tubo' },
  brecha: { name: 'Agujero en el casco', spare: ['placas', 0.004], secs: 5, text: 'Se escapa el oxígeno hasta que lo tapes', fix: 'Tapar el agujero' },
  filtro: { name: 'Filtro tapado', spare: ['filtros', 0.001], secs: 3, text: 'La máquina trabaja a menos de la mitad', fix: 'Cambiar el filtro' },
};
const WAIT = [360, 660], PATCH = [300, 480]; // segundos reales entre averías, y lo que dura un arreglo provisorio
const between = ([a, b]) => a + (b - a) * Math.random();

/** Dónde puede romperse algo: solo líneas que hoy alimentan algo, y máquinas con horas de uso */
export function candidates(deck) {
  const out = [];
  for (const line in LINES) {
    const kind = { cable: 'corte', cano: 'fuga', tubo: 'atasco' }[line], nets = deck.nets(line), info = deck.grid(line), live = new Set(machines(deck).filter((m) => m.mode !== 'off').flatMap((m) => deck.links(m).filter((l) => l.line === line && l.ok).map((l) => l.net)));
    for (const [t, n] of nets) if (live.has(n)) { const [x, z, h] = t.split(',').map(Number); if (deck.free(x, z)) out.push({ kind, line, x, z, ...(h ? { h } : {}), w: 0.12, o2: info[n].o2 }); }
  }
  for (const m of machines(deck)) if (m.wear > 12 && m.mode !== 'off') out.push({ kind: 'filtro', item: m.id, w: Math.min(3, m.wear / 25) });
  return out;
}
/** Las primeras averías esperan a que haya con qué arreglarlas: el taller hace el repuesto */
export const broken = (deck, shop) => shop || deck.items.some((m) => m.kind === 'taller');
/** Segundos reales de vuelo u órbita. Devuelve la avería nueva, o null */
export function wear(craft, sec) {
  if (!(craft.break > 0)) craft.break = between(WAIT); craft.break -= sec * (craft.temp > 45 ? 2.5 : 1); if (craft.break > 0) return null;
  craft.break = between(WAIT); const deck = craft.deck; return deck.faults.length < (deck.rooms.length > 8 ? 2 : 1) ? start(deck) : null;
}
export function start(deck, kind = '') {
  const list = candidates(deck).filter((c) => !kind || c.kind === kind); if (!list.length) return null; let r = Math.random() * list.reduce((a, c) => a + c.w, 0); const c = list.find((x) => (r -= x.w) <= 0) || list[0];
  const { w, ...f } = c; f.id = 1 + Math.max(0, ...deck.faults.map((x) => x.id)); deck.faults.push(f); deck.touch(); return f;
}
export const LEAK = 0.0014; // parte del tanque de oxígeno que se va por segundo real, por cada agujero
/** Golpe de una roca. power: 0 a 1. Lastima el casco (craft.hurt, 0 a 1), puede abrir un agujero y, si es fuerte, romper algo más. Devuelve las averías nuevas */
export function strike(craft, power, rnd = Math.random) {
  const D = craft.deck, out = [], id = () => 1 + Math.max(0, ...D.faults.map((x) => x.id)); craft.hurt = Math.min(1, (craft.hurt || 0) + 0.06 + 0.24 * power);
  if (power > 0.3 && D.faults.filter((f) => f.kind === 'brecha').length < 2) {
    const l = [...D.walk()].map((t) => t.split(',').map(Number)).filter(([x, z]) => D.free(x, z) && !D.stairAt?.(x, z) && !['cable', 'cano', 'tubo'].some((k) => [0, -1].some((h) => D.lines[k].has(h ? `${x},${z},${h}` : `${x},${z}`)))), at = l[Math.floor(rnd() * l.length)];
    if (at) { const f = { id: id(), kind: 'brecha', x: at[0], z: at[1] }; D.faults.push(f); D.touch(); out.push(f); }
  }
  if (power > 0.65) { const f = start(D); if (f) out.push(f); } return out;
}
/** Metal que lleva dejar el casco como nuevo, en toneladas */
export const patchCost = (craft) => 0.3 * (craft.hurt || 0);
/** ¿Hay repuesto a bordo? */
export const spare = (craft, f) => { const s = FAULTS[f.kind].spare; return !s || (craft.cargo[s[0]] || 0) + 1e-9 >= s[1]; };
export const seconds = (craft, f) => FAULTS[f.kind].secs * (spare(craft, f) ? 1 : 2.5);
/** Termina el arreglo. Devuelve true si fue con repuesto */
export function repair(craft, f) {
  const deck = craft.deck, ok = spare(craft, f), s = FAULTS[f.kind].spare; if (ok && s) { craft.cargo[s[0]] -= s[1]; if (craft.cargo[s[0]] < 1e-6) delete craft.cargo[s[0]]; }
  if (f.item !== undefined) { const m = deck.get(f.item); if (m) m.wear = 0; } deck.faults = deck.faults.filter((x) => x !== f && x.id !== f.id); deck.touch(); if (!ok) craft.break = between(PATCH); return ok;
}
/** De dónde sale el repuesto que falta */
export const source = (f) => ({ bobinas: 'Faltan bobinas: las hace el taller', sellos: 'Faltan sellos: los hace la impresora', filtros: 'Faltan filtros: los hace la impresora', placas: 'Faltan placas: las hace el taller' })[FAULTS[f.kind].spare?.[0]] || '';
/** Dónde está, en baldosas, y cómo se llama el lugar */
export const place = (deck, f) => { const m = f.item !== undefined ? deck.get(f.item) : null; return m ? deck.shape(m).tiles[0] : [f.x, f.z]; };
export const what = (deck, f) => (f.item !== undefined ? `${FAULTS[f.kind].name}: ${MACH[deck.get(f.item)?.kind]?.name || 'máquina'}` : FAULTS[f.kind].name);
