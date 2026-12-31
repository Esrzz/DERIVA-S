// De dónde sale cada material, para qué sirve y qué cuesta cada cosa que se puede construir. Todo se arma con los mismos datos que usa el juego.
import { GOODS, resourcesOf } from './resources.js';
import { MACH, ROOMS, RADIATOR } from './deck.js';
import { DRONES, MODS, blocked } from './fleet.js';
import { UPGRADES, STAGES } from './works.js';
import { FAULTS } from './faults.js';
import { isSolid } from './solid.js';

/** Máquinas que lo hacen: [{kind, id, name, in, out}], de la que más da a la que menos */
export const makersOf = (r) => Object.entries(MACH).flatMap(([kind, m]) => (m.recipes ? Object.entries(m.recipes).map(([id, x]) => ({ kind, id, ...x })) : m.out ? [{ kind, id: '', name: m.name, in: m.in, out: m.out }] : [])).filter((x) => x.out[r]).sort((a, b) => b.out[r] - a.out[r]);
/** Mundos donde se junta: [{b, rich, air, drone}], primero los más ricos. drone: la sonda más chica que puede */
export function worldsOf(r, bodies) {
  const out = [];
  for (const b of bodies) {
    if (b.kind !== 'body') continue; const { ground, air } = resourcesOf(b), g = ground[r] || 0, a = air[r] || 0; if (!g && !a) continue;
    out.push({ b, rich: Math.max(g, a), air: a > g, drone: !isSolid(b) ? 'carancho' : g && !blocked('chingolo', b) ? 'chingolo' : 'benteveo' });
  }
  return out.sort((x, y) => y.rich - x.rich);
}
/** Todo lo que se puede construir: tipo → [nombre del grupo, {id: {name, cost}}] */
export const BUILDS = {
  mach: ['Máquinas', Object.fromEntries(Object.entries(MACH).filter(([, m]) => m.cost))],
  room: ['Salas', Object.fromEntries(Object.entries(ROOMS).filter(([, m]) => m.cost))],
  drone: ['Sondas', DRONES], mod: ['Módulos de sonda', MODS], up: ['Mejoras', UPGRADES], star: ['Motor estelar', STAGES],
  rad: ['Radiadores', { rad: { name: 'Radiador', cost: RADIATOR.cost } }],
};
/** Lo que hay fijado como objetivo: {name, cost}, o null */
export const buildOf = (pin) => BUILDS[pin?.t]?.[1][pin.id] || null;
/** Para qué se usa: {make: recetas que lo gastan, build: cosas que lo piden, fix: averías} */
export const usesOf = (r) => ({
  make: Object.entries(MACH).flatMap(([kind, m]) => (m.recipes ? Object.values(m.recipes).map((x) => ({ kind, ...x })) : m.in ? [{ kind, name: m.name, in: m.in, out: m.out }] : [])).filter((x) => x.in[r]),
  build: Object.entries(BUILDS).flatMap(([t, [group, list]]) => Object.entries(list).filter(([, x]) => x.cost[r]).map(([id, x]) => ({ t, id, group, name: x.name, t_: x.cost[r] }))),
  fix: Object.values(FAULTS).filter((f) => f.spare?.[0] === r).map((f) => f.name),
});
/** Mineral que hace falta en total para ese costo, siguiendo la mejor receta de cada paso: {recurso: toneladas} */
export function rawOf(cost, out = {}, deep = 0) {
  for (const [r, t] of Object.entries(cost)) { const m = deep < 6 && GOODS[r]?.kind !== 'mineral' && r !== 'hielo' && makersOf(r).find((x) => Object.keys(x.in).every((k) => k !== r)); if (!m) { out[r] = (out[r] || 0) + t; continue; } const f = t / m.out[r]; rawOf(Object.fromEntries(Object.entries(m.in).map(([k, v]) => [k, v * f])), out, deep + 1); }
  return out;
}
