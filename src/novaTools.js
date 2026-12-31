// Las consultas y propuestas de Nova contra el juego. `g` son las funciones que presta main.js; acá no hay gráficos.
import { con } from './format.js';
import { keyText } from './keys.js';

const ALIAS = { 'alpha centauri': 'Rigil Kentaurus', 'alfa centauri': 'Rigil Kentaurus', 'alpha centauri a': 'Rigil Kentaurus', 'alpha centauri b': 'Toliman', 'proxima': 'Proxima Centauri', 'proxima centauro': 'Proxima Centauri', 'moon': 'Luna', 'mars': 'Marte', 'earth': 'Tierra', 'sun': 'Sol', 'sagitario a': 'Sagitario A*', 'sagittarius a*': 'Sagitario A*', 'centro de la galaxia': 'Sagitario A*', 'centro de la via lactea': 'Sagitario A*' };
export const plain = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const LINK = { lista: (id) => `https://www.youtube.com/playlist?list=${id}`, tema: (id) => `https://www.youtube.com/watch?v=${id}` };
export const linkOf = (r) => LINK[r.tipo](r.id);

/** Lo que se hace a mano, con las teclas originales entre corchetes */
const HOWTO = {
  tuberias: 'De pie ([F] levanta del asiento), [B] abre las herramientas. Elegir Tubo (sólidos) o Caño (gases) con los números o la rueda. Un clic donde empieza y otro donde termina; clic derecho cancela. La rueda cambia el alto. Un tubo va de la boca de descarga al depósito y otro del depósito a la entrada de cada máquina; el caño de oxígeno va del electrolizador al tanque de la cabina. Los cables se tienden solos.',
  construir: 'De pie, [B] abre las herramientas; números o rueda eligen la máquina, [R] la gira y un clic la coloca. Hace falta tener los materiales en el depósito. Las salas nuevas se agregan mirando una pared exterior con [F], o desde el plano en la pestaña Nave de la computadora ([M]).',
  reparar: 'De pie, seguir la marca roja hasta la avería y usar [F]. Con repuestos en el depósito queda bien; sin repuestos dura poco. El casco se repara desde la computadora ([M]), pestaña Nave, con metal, o gratis en la base de la Luna.',
  sondas: 'Computadora ([M]), pestaña Planeta y sondas: con la nave en órbita y el mundo escaneado, elegir sonda, veta y material, y mandarla. Vuelve sola y descarga en el módulo de sonda.',
  escanear: 'En órbita, computadora ([M]), Planeta y sondas, Escanear. Lleva unos minutos y marca las vetas.',
  orbita: 'Sentado, [R] apunta al destino y [W] acelera; dos toques en [W] dejan el motor fijo. Cerca del mundo la nave frena sola: seguir la guía en pantalla y acelerar de costado hasta entrar en órbita. La primera se hace a mano y desbloquea el piloto automático ([G]).',
  nandu: 'Aterrizar en Marte cerca de su baliza ([X] en órbita) y apretar [Y] para llamarlo. Viene solo hasta la nave.',
  combustible: 'El separador saca deuterio del hielo y lo manda al tanque. El hielo se junta con sondas y llega por tubos desde el depósito.',
  oxigeno: 'El electrolizador separa hielo en oxígeno: necesita un tubo desde el depósito, un caño hasta el tanque de la cabina y estar en Automática.',
  motor_estelar: 'Se arma en órbita y por etapas, desde la computadora ([M]), con materiales del depósito. Sin él no se sale del Sistema Solar.',
};
/** Lugar con ese nombre, con artículo o sin él. find(texto en minúsculas) → lista de resultados del buscador, del mejor al peor */
export function placeOf(find, name) {
  const q = plain(name).replace(/^(el|la|los|las) /, ''); if (q.length < 2) return null;
  for (const t of [ALIAS[q], String(name).trim(), q]) { const r = t && find(t.toLowerCase())[0]; if (r) return r.get(); } return null;
}
/** Consultas de Nova. propose: Chat.propose */
export function makeTools(g, propose) {
  const found = new Map(), at = (d) => { const t = placeOf(g.find, d.lugar); if (!t) throw Object.assign(new Error('lugar')); return t; };
  const waiting = (what) => ({ propuesto: what, estado: 'Falta que la persona acepte. Todavía no pasó nada.' });
  const T = {
    distancia: (d) => { const t = at(d); return { lugar: t.name, ...(d.lugar && plain(d.lugar) !== plain(t.name) ? { pedido: d.lugar } : {}), ...g.distance(t) }; },
    mundo: (d) => { const t = at(d); return { nombre: t.name, ...g.info(t) }; },
    nave: () => g.ship(), sondas: () => g.probes(), controles: () => g.controls(), como_se_hace: (d) => (Object.hasOwn(HOWTO, d.tema) ? { pasos: keyText(HOWTO[d.tema]) } : { error: 'No hay instrucciones de ese tema' }), parar: () => ({ resultado: g.stop() }),
    viajar: (d) => { const t = at(d), no = g.cannot('viajar', t); if (no) return { error: no }; propose({ text: `Viajar ${con('a', t.name)}`, go: () => g.cannot('viajar', t) || g.go('viajar', t) }); return { ...waiting(`viajar ${con('a', t.name)}`), ...g.distance(t) }; },
    maniobra: (d) => { const a = d.accion === 'despegar' ? 'despegar' : 'aterrizar', no = g.cannot(a); if (no) return { error: no }; propose({ text: a[0].toUpperCase() + a.slice(1), go: () => g.cannot(a) || g.go(a) }); return waiting(a); },
    buscar_musica: async (d) => { const list = await g.search(String(d.busqueda || '').slice(0, 100), d.tipo === 'tema' ? 'tema' : 'lista'); for (const r of list) found.set(r.id, r); const old = new Set(g.log().map((m) => m.link).filter(Boolean)); return list.length ? { opciones: list.map((r) => (old.has(linkOf(r)) ? { ...r, yaPropuesto: true } : r)) } : { error: 'No apareció nada con esa búsqueda' }; },
    proponer_musica: (d) => {
      const q = String(d.que || '').trim(), mine = g.saved().find((x) => plain(x.titulo) === plain(q)), r = found.get(q) || mine; if (!r) return { error: 'Ese id no salió de una búsqueda: usá buscar_musica primero' };
      const link = linkOf(r); propose({ text: `Poner «${r.titulo}»`, link, go: () => (g.play(link) ? `Ahí va «${r.titulo}».` : 'No pude ponerla. Probemos con otra.') }); return waiting(`poner «${r.titulo}»`);
    },
    gustos: () => {
      const log = g.log(), pick = (re) => [...new Set(log.filter((m) => m.who === 'juego').map((m) => re.exec(m.text)?.[1]).filter(Boolean))].slice(-10), said = log.filter((m) => m.who === 'vos' && /me (re )?(gust|encant|cop)|favorit|fan de|\bodio\b|no me va|suelo escuchar|escucho/i.test(m.text)).map((m) => m.text).slice(-8);
      const r = { guardadas: g.saved().map((x) => x.titulo), acepto: pick(/acept[oó]: Poner «(.+?)»/i), rechazo: pick(/no quiso: Poner «(.+?)»/i), dijo: said }; return Object.values(r).some((l) => l.length) ? r : { resultado: 'Todavía no hay nada anotado sobre sus gustos' };
    },
    reproductor: (d) => ({ resultado: g.player(d.accion) }),
    guardar_lista: (d) => { const n = String(d.nombre || '').replace(/[<>&"]/g, '').trim().slice(0, 30); return { resultado: n ? g.keep(n) : 'Falta el nombre' }; },
  };
  return (name, data) => { try { return Object.hasOwn(T, name) ? T[name](data || {}) : { error: 'No existe esa consulta' }; } catch (e) { if (e.message === 'lugar') return { error: 'No encuentro ese lugar en el catálogo. Probá con otro nombre.' }; throw e; } };
}
