// Reglas de la partida: dónde se puede aterrizar, a qué altura se orbita y qué motor lleva la nave.
import { isSolid } from './solid.js';
import { ENGINE } from './craft.js';

/**
 * real: aceleración y frenado físicos, con el reloj acelerado (warp 600 = un minuto de juego son diez horas de viaje)
 * gain, auto (motor libre): cuánta velocidad se permite por km de espacio libre, a mano y con piloto automático
 */
export const DRIVES = {
  fusion: { real: true, cap: ENGINE.cap, warp: 600 },
  libre: { cap: Infinity, gain: 0.5, auto: 0.9, warp: 1 },
};
const STORY = new Set(['moon', 'mars']); // los dos mundos del tutorial

export const rules = {
  explore: false, // exploración libre: sin historia, motor rápido y suelo en cualquier mundo sólido
  get drive() { return this.explore ? DRIVES.libre : DRIVES.fusion; },
};
export const canLand = (b) => isSolid(b) && (rules.explore || (b.real && STORY.has(b.id)));
/** Radio (km) de la órbita de estacionamiento */
export const orbitRadius = (b) => b.radius * (b.kind === 'star' ? 6 : b.ring ? 2.7 : canLand(b) ? 1.25 : 2.2);
/** Hasta acá deja bajar la computadora. 0: hasta el suelo */
export const limitRadius = (b) => (canLand(b) ? 0 : b.radius + (orbitRadius(b) - b.radius) * 0.7);
/** Al acercarse a esta distancia, el piloto automático toma la nave y la pone en órbita */
export const captureRadius = (b) => orbitRadius(b) * 1.35;
