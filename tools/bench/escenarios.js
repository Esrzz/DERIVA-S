// Escenarios con nombre. preparar: deja todo listo, sin medir · cuadros y dt: cuánto se mide · cada: qué pasa en cada cuadro
// · hasta: cortar antes · limpio: necesita el juego recién abierto (mide también compilación y texturas).
import { ceder } from './juego.js';

const mirar = (j, i, n) => j.D.ship.look(2 * Math.PI / n, 0); // una vuelta completa: se mide en todas las direcciones
const girar = (j) => j.D.free.rotate(0.006, 0);
const observar = (n) => ({ preparar: (j) => j.escala(n), cuadros: 110, cada: girar });
const suelo = (id, dir) => ({ preparar: (j) => j.sobre(id, 0, dir), cuadros: 150, cada: mirar });
const ALPES = [0.6816, 0.7254, -0.0958]; // 46,5° N, 8° E

/** Botón «Nueva partida» con película, como lo haría el jugador */
function despegar(j) { j.$('mNew').click(); j.$('hIntro').checked = true; if (j.$('hExplore')) j.$('hExplore').checked = true; j.$('hGo').click(); }
const enOrbita = (j, id = 'earth', alt = 400) => {
  j.reiniciar(); const { D } = j, b = D.body(id), u = j.dia(b).applyQuaternion(b.quat);
  D.ship.place(b, u.clone().multiplyScalar(b.radius + alt), j.vec(0, 1, 0).cross(u).addScaledVector(u, -0.25), u); D.select(b);
  return b;
};

export const ESCENARIOS = {
  inicio: { nombre: 'Abrir y empezar partida', limpio: true, cuadros: 2500, dt: 'real', cada: (j, i) => { if (i === 40) despegar(j); }, hasta: (j) => j.D.mode === 'cine' && j.D.introT > 0 },
  cinematica: { nombre: 'Cinemática completa', limpio: true, dt: 1 / 20, cuadros: 1200, hasta: (j) => j.D.mode !== 'cine',
    preparar: async (j) => { await j.cuadro(); despegar(j); let t = performance.now(); while (!(j.D.introT > 0)) { const a = performance.now(); await j.cuadro(Math.min(0.1, (a - t) / 1000)); t = a; } } },
  menu: { nombre: 'Menú', cuadros: 200, preparar: async (j) => { const { D } = j; j.reiniciar(); await D.terrain.load(D.body('moon')); D.site = D.SITES[0]; D.placeIntro(34); D.openMenu(); } },
  plataforma: { nombre: 'Plataforma de despegue', cuadros: 150, cada: mirar,
    preparar: async (j) => { const { D } = j; await j.sobre('moon', 0, D.SITES[0].dir); D.site = D.SITES[0]; D.parkOnPad(); await j.hasta(() => D.terrain.settled, 20); } },
  tierra: { nombre: 'Suelo de la Tierra (Alpes)', ...suelo('earth', ALPES) },
  luna: { nombre: 'Suelo de la Luna', ...suelo('moon') },
  marte: { nombre: 'Suelo de Marte', ...suelo('mars') },
  venus: { nombre: 'Suelo de Venus', ...suelo('venus') },
  fobos: { nombre: 'Suelo de Fobos', ...suelo('phobos') },
  rasante: { nombre: 'Vuelo rasante rápido (Alpes)', cuadros: 260,
    preparar: async (j) => { await j.sobre('earth', 0.4, ALPES); Object.assign(j.D.keys, { KeyW: true, ShiftLeft: true }); },
    cada: (j) => { const { D } = j, b = D.body('earth'), s = D.ship; s.rel.setLength(s.rel.length() * 0.9 + (b.radius + D.terrain.ground(b, s.rel) + 0.4) * 0.1); s.sync(); } },
  descenso: { nombre: 'Descenso a la Luna', dt: 1 / 20, cuadros: 600, preparar: async (j) => { await j.sobre('moon', 60); j.D.landing(); }, hasta: (j) => !!j.D.surface.landed && !j.D.surface.landed.from },
  despegue: { nombre: 'Despegue de la Luna', dt: 1 / 20, cuadros: 280,
    preparar: async (j) => { const { D } = j; await j.sobre('moon', 0, D.SITES[0].dir); D.select(D.body('earth')); D.engage(); } },
  orbita: { nombre: 'Órbita baja de la Tierra', cuadros: 150, cada: mirar, preparar: async (j) => { const b = enOrbita(j); await j.D.terrain.load(b); await j.hasta(() => j.D.terrain.settled, 20); } },
  viaje: { nombre: 'Viaje automático a Marte', dt: 1 / 15, cuadros: 800, preparar: async (j) => { enOrbita(j); await j.cuadro(); j.D.select(j.D.body('mars')); j.D.engage(); }, hasta: (j) => !j.D.auto.target },
  sistema: { nombre: 'Llegada a TRAPPIST-1', dt: 1 / 15, cuadros: 500,
    preparar: async (j) => {
      const { D } = j; j.reiniciar(); const s = D.getSystem(D.cat.names.indexOf('TRAPPIST-1')).star, lejos = s.upos.clone().add(0, 0, 3 * 9.46e12);
      D.ship.placeAt(lejos, D.ship.quat.clone().identity()); await j.cuadro(); D.select(s); D.engage();
    }, hasta: (j) => !j.D.auto.target },
  'obs-planeta': { nombre: 'Observar: planeta y lunas', ...observar(1) },
  'obs-sistema': { nombre: 'Observar: sistema', ...observar(2) },
  'obs-estrellas': { nombre: 'Observar: estrellas', ...observar(3) },
  'obs-nebulosas': { nombre: 'Observar: nebulosas y cúmulos', ...observar(4) },
  'obs-orion': { nombre: 'Observar: dentro de una nebulosa', cuadros: 110, cada: girar, preparar: async (j) => { await j.escala(4); const n = j.D.deep.nebulae[0]; j.D.goTo(n, n.radius * 1.2); await j.hasta(() => !j.D.free.fly, 20, 1 / 20); } },
  'obs-galaxia': { nombre: 'Observar: Vía Láctea', ...observar(5) },
  'obs-grupo': { nombre: 'Observar: Grupo Local', ...observar(6) },
};

/** Repite un recorrido y mira si queda algo sin liberar */
export async function fugas(j, vueltas = 3) {
  const lista = [];
  for (let v = 0; v < vueltas; v++) {
    for (const id of ['moon', 'earth', 'phobos', 'mars']) { await j.sobre(id); for (let i = 0; i < 10; i++) await j.cuadro(); }
    await j.escala(4); await ESCENARIOS.sistema.preparar(j); for (let i = 0; i < 400 && j.D.auto.target; i++) await j.cuadro(1 / 20);
    enOrbita(j); for (let i = 0; i < 90; i++) await j.cuadro();
    await ceder();
    const { programas, geometrias, texturas } = j.contadores();
    lista.push({ programas, geometrias, texturas, memoriaMB: Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576) });
  }
  const [a, b] = [lista[1], lista.at(-1)]; // la primera vuelta llena las reservas; desde la segunda no debería crecer
  return { vueltas: lista, crece: ['programas', 'geometrias', 'texturas'].filter((k) => b[k] > a[k] * 1.05 + 1) };
}
