// Reglas de la partida: dónde se puede aterrizar, a qué altura se orbita y qué motor lleva la nave.
import { isSolid } from './solid.js';
import { ENGINE, STAR_ENGINE } from './craft.js';

/**
 * real: aceleración, frenado y combustible físicos. warp: cuánto multiplica el motor la velocidad en espacio abierto (**); cap es antes de multiplicar
 * far: lo mismo entre estrellas
 * gain, auto (motor libre): cuánta velocidad se permite por km de espacio libre, a mano y con piloto automático
 */
export const DRIVES = {
  fusion: { real: true, cap: ENGINE.cap, warp: 600 },
  estelar: { real: true, cap: STAR_ENGINE.cap, warp: 600, far: 5e6 },
  libre: { cap: Infinity, gain: 0.5, auto: 0.9, warp: 1 },
};
const STORY = new Set(['moon', 'mars']); // los dos mundos del tutorial

export const rules = {
  explore: false, // exploración libre: sin historia, motor rápido y suelo en cualquier mundo sólido
  star: false, // la nave ya tiene el motor estelar
  get drive() { return this.explore ? DRIVES.libre : this.star ? DRIVES.estelar : DRIVES.fusion; },
};
export const canLand = (b) => isSolid(b) && (rules.explore || (b.real && STORY.has(b.id)));
// En una pareja apretada se rodea a las dos; en una abierta, room es el lugar que deja la otra
const starOrbit = (b) => {
  const own = b.compact?.hole ? (b.radius > 1e5 ? b.radius * 40 : Math.max(2e5, b.suns * 21300)) : Math.max(b.radius * 6, b.radius < 2e4 ? 2e5 : 0);
  return b.near ? (b.parent ? Math.max(b.radius * 1.3, Math.min(own, b.near * 1.4)) : Math.max(own, b.near * 2.5)) : b.room ? Math.max(b.radius * 1.3, Math.min(own, b.room)) : own;
};
/** Radio (km) de la órbita de estacionamiento */
export const orbitRadius = (b) => b.kind === 'star' ? starOrbit(b) : b.radius * (b.ring ? 2.7 : canLand(b) ? 1.25 : 2.2);
/** Hasta acá deja bajar la computadora. 0: hasta el suelo */
export const limitRadius = (b) => (canLand(b) ? 0 : b.radius + (orbitRadius(b) - b.radius) * 0.7);
/** Al acercarse a esta distancia, el piloto automático toma la nave y la pone en órbita */
export const captureRadius = (b) => orbitRadius(b) * 1.35;
