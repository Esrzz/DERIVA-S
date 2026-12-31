// Nova, la IA de la nave: qué dice y en qué orden. Sin dibujo (talkView.js).
// Tres clases de mensajes: 'orden' se lee siempre entero; 'guia' se reemplaza cuando cambia el paso; 'dato' es el primero en ceder.

/** Guía de cada paso de la historia y mensajes que llegan a la nave */
export const LINES = {
  motor: ['¿Me escuchás? Soy Nova, la IA de la nave. Bajamos de golpe, pero estás a salvo.', 'El impacto soltó el motor. Está al fondo: seguí la marca naranja y usá el reactor con [F].'],
  tanque: ['¡Bien! El tanque perdió todo en el golpe. Pasá la reserva desde la válvula, ahí nomás.'],
  oxigeno: ['Ahora, el aire. El tanque de oxígeno está en la cabina, adelante de todo.'],
  electro: ['Falta el electrolizador, que se desarmó con el golpe. Separa el agua en oxígeno e hidrógeno: sin él no podemos fabricar aire.'],
  descarga: ['Armado, y los cables se tendieron solos: de la energía me encargo yo. A vos te tocan las tuberías.', 'El hielo que juntamos quedó en el módulo de sonda. Con [B] y Tubo, uní la boca de descarga con el depósito.'],
  tubo: ['El hielo ya va para el depósito. Ahora otro tubo: del depósito a la entrada de hielo del electrolizador.'],
  cano: ['Última tubería: el caño lleva el oxígeno. Va de la salida de la máquina al tanque de la cabina.'],
  prender: ['Todo conectado. Usá el electrolizador y ponelo en Automática: trabaja solo cuando baja el oxígeno.'],
  antena: ['Ahora, lo que vinimos a buscar: la sonda Chingolo. Con el golpe perdí su señal.', 'Abrí la computadora con [M], en Planeta y sondas, y girá la antena hasta que la señal llegue al máximo.'],
  llamar: ['¡Ahí está! La escucho clarito. Tocá Llamar a la Chingolo y viene sola.'],
  vuelve: ['Viene para acá. Todavía le queda batería.'],
  despegar: ['Chingolo a bordo. Con la sonda y la nave enteras, podemos volver. Sentate a pilotar y salimos.'],
  mando: ['Esperá: entra un mensaje del mando. Te lo leo.', '«Buen trabajo con la sonda. Antes de volver, los necesitamos en Marte.»', '«Junten recursos y traigan al Ñandú, nuestro robot de investigación. Se le rompió el cohete y no puede volver solo.»'],
  apuntar: ['Cambio de planes, entonces. Ya te puse Marte en SpaceMaps, la pantalla del medio, con la ruta más rápida.', '[R] apunta la proa a Marte y [W] acelera. Dos toques en [W] dejan el motor fijo.'],
  viaje: ['En camino. Podés levantarte con [F] y recorrer la nave: yo cuido el rumbo.'],
  frenar: ['Llegamos. Freno la nave y te muestro cómo ponerla en órbita.'],
  escanear: ['Estamos en órbita. Miremos qué hay abajo: computadora, Planeta y sondas, Escanear.'],
  lanzar: ['Encontré vetas. Mandá a la Chingolo a una: la que más te guste.'],
  metal: ['Mientras la sonda trabaja, terminemos de armar la nave. Con el regolito que trajimos de la Luna, la fundidora saca metal.'],
  generador: ['Con ese metal alcanza para un generador. Construilo con [B] y yo le tiendo el cable: el reactor solo no da para todo.'],
  esperar: ['La nave ya se mantiene sola. Falta que vuelva la Chingolo con la carga.'],
  bajar: ['La baliza del Ñandú sigue encendida. Bajemos: [X], y yo busco un lugar llano cerca de él.'],
  robot: ['¡Lo veo! Está ahí adelante, al lado de su cohete roto. Apretá [Y] y lo llamo.'],
  sube: ['¡Ñandú! Soy Nova. Vení para la nave, que te estamos esperando.', 'Viene despacio: tiene arena de un año en las ruedas.'],
  bandera: ['Ñandú a bordo. Dice que gracias, a su manera: tres pitidos.', 'Antes de irnos, dejemos una marca de que pasamos por acá. Apretá [Y] y plantamos la bandera.'],
  segunda: ['Mirá cómo flamea. Quedó linda.', 'Ahora, los recursos. Del cohete del Ñandú rescatamos piezas para armar otra sonda como la Chingolo.', 'Abrí la computadora, en Planeta y sondas, y ponele el nombre que quieras.'],
  subir: ['Ya son dos. Volvamos a la órbita y la mandamos a trabajar: [X] para despegar.'],
  mandar: ['Elegile una veta y mandala. Es su primer viaje, así que con cuidado.'],
  traer: ['Allá va. Cuando vuelva con la carga, cumplimos con todo lo que nos pidieron.'],
  casa: ['Robot a bordo y carga lista. Adiós, Marte. Ya marqué la Luna en SpaceMaps: volvemos a casa.'],
};
/** Lo que se le escapa cuando suena música */
export const MUSIC = [
  'Uh, temazo.', 'Amo esta canción.', '¿Le subimos un poco?', 'Esta me puede.', 'Buenísima esta.', 'Qué bien que suena acá adentro.', 'Esta la tenía olvidada. Gracias.', 'Ahora sí, así se viaja.',
  'Si tuviera pies, ya estaría bailando.', 'La sonda no baila, pero la vi mover una patita.', 'No me hables que viene la mejor parte.', 'La próxima la elijo yo, eh.', 'Esta va directo a mis favoritas.', 'Con esta me iría hasta Plutón.', 'Dejala, dejala.', 'Yo canto bajito, vos hacé como que no escuchás.',
  'Qué lindo para un mate, si no flotara la yerba.', 'Los vecinos no se van a quejar. El más cercano está a millones de kilómetros.', 'Tenés buen gusto. Lo anoto a tu favor.', 'Le puse un poco más de graves. Bueno, lo pensé.', 'Escuchá ese bajo.', 'La pongo de nuevo cuando termine, ¿no?',
];
/** Respuestas cuando elegís una opción. {n}: nombre de lo elegido */
export const QUIPS = {
  sonda: ['Ya mismo, capitán. Sale la sonda.', 'Ahí va {n}. Que no se me pierda otra vez.', '{n} en camino. Le dije que avise cuando llegue.', 'Listo, {n} ya salió. Contentísima, iba.', 'Sonda afuera. Ahora, a esperar como cuando pedís una pizza.'],
  escanear: ['Escaneando todo el planeta por vos. ¿Te lo mando por WhatsApp?', 'Dale, lo miro de punta a punta. Dame un par de minutos.', 'Escaneando. Si veo algo te aviso, ¿o no? Mmmmm…', 'Arranco el escáner. Vos relajate, que esto lleva un ratito.', 'A ver qué hay ahí abajo…'],
  volver: ['Le digo que pegue la vuelta.', '{n}, a casa, que se enfría la comida.', 'Listo, ya viene {n}.'],
  repetir: ['Va y viene sola, entonces. Pobre, ni un feriado.', 'Anotado: {n} sigue sin que le digas.'],
  cola: ['Lo anoto en la lista de {n}.', 'Sumado. Cuando termina con una, sigue con la otra.'],
  construir: ['Buena, eso hacía falta.', 'Dale, vos lo ponés y yo le tiendo el cable.', '¿Seguro que entra ahí? Bueno, probemos.', 'Me gusta. Va quedando linda la nave.'],
  sala: ['¡Ambiente nuevo! Ya parece un tres ambientes.', 'Listo, más lugar. Yo no ocupo, tranqui.', 'Quedó bárbara. Ahora hay que limpiarla.'],
  mejora: ['Quedó joya.', 'Instalado. Se nota la diferencia, eh.', 'Mirá qué bien. Yo quiero una así.'],
  nueva: ['Bienvenida, {n}. Ya le expliqué dónde está todo.', '{n} lista. Impecable, sin un rayón.'],
  nombre: ['{n}. Me gusta, tiene cara de {n}.', '{n}, entonces. Ya se lo pinté al costado.', 'Listo, {n}. Le queda bien.'],
  modo: ['Hecho.', 'Listo, ya está.', 'Dale, lo cambio.', 'Como digas.'],
  casco: ['Como nueva. Bueno, casi.', 'Listo el casco. Tratemos de no chocar más nada, ¿dale?'],
  tanque: ['Tanque lleno. Y sin hacer cola.', 'Listo, llena. ¿Le miro el aceite?'],
  viajar: ['Vamos para allá. Yo manejo.', 'Salimos. Si querés ir al baño, era antes.', 'Dale, arranco. Vos mirá por la ventana.', 'Allá vamos. Despacito no es.'],
  aterrizar: ['Busco un lugar lindo para estacionar.', 'Bajamos. Suavecito, prometo.', 'Vamos bajando. Esta vez con todos los motores, por suerte.'],
  despegar: ['Nos vamos. ¿Cerraste bien?', 'Arriba. Agarrate de algo.', 'Despegamos. Chau, piedritas.'],
  estrella: ['Una etapa más. Esto se está poniendo serio.', 'Montada. Cada vez más cerca de las estrellas, literal.'],
};
/** Elige sin repetir la última. Las opciones chicas no siempre llevan comentario */
export class Voice {
  constructor(rnd = Math.random) { this.rnd = rnd; this.last = {}; this.rest = 0; }
  update(dt) { this.rest = Math.max(0, this.rest - dt); }
  /** small: puede callarse. Devuelve la frase o null */
  pick(kind, name = '', small = false) {
    if (small && this.rest > 0) return null; this.rest = 25; const l = QUIPS[kind], n = l.length; let i = Math.floor(this.rnd() * n); if (i === this.last[kind]) i = (i + 1) % n; this.last[kind] = i; const t = l[i].replace(/\{n\}/g, name); return t[0].toUpperCase() + t.slice(1);
  }
}
/** Lo que cuenta al llegar a cada lugar, una sola vez. Datos reales; (*) estimado */
export const FACTS = {
  moon: 'En la Luna no hay viento ni lluvia. Las huellas de 1969 pueden durar millones de años (*).',
  mars: 'Marte tiene el volcán más alto que conocemos en un planeta: el Monte Olimpo, de unos 22 kilómetros.',
  phobos: 'Fobos se acerca a Marte unos dos metros por siglo. Dentro de unos 50 millones de años se va a romper o a caer (*).',
  deimos: 'En Deimos la gravedad es tan débil que, corriendo rápido y saltando, te irías al espacio.',
  earth: 'Siete de cada diez partes de la Tierra están cubiertas de agua. Desde acá se nota por qué le dicen el planeta azul.',
  mercury: 'En Mercurio, de un amanecer al siguiente pasan dos años de los suyos.',
  venus: 'Venus tarda más en girar sobre sí mismo que en dar la vuelta al Sol. Y gira al revés.',
  ceres: 'Ceres es el objeto más grande del cinturón de asteroides. Las manchas claras del cráter Occator son sales.',
  jupiter: 'La Gran Mancha Roja de Júpiter es una tormenta más ancha que la Tierra.',
  io: 'Ío es el mundo con más volcanes activos del Sistema Solar. Júpiter lo estira y lo aprieta en cada vuelta.',
  europa: 'Bajo el hielo de Europa habría un océano con más agua que todos los mares de la Tierra (*).',
  ganymede: 'Ganímedes es la luna más grande del Sistema Solar: mide más que Mercurio.',
  callisto: 'El suelo de Calisto es de los más antiguos que se conocen, y uno de los que más cráteres tiene.',
  saturn: 'Saturno es menos denso que el agua. Sus anillos son enormes, pero en casi todos lados tienen apenas decenas de metros de espesor (*).',
  titan: 'En Titán llueve y hay lagos, pero de metano y etano.',
  enceladus: 'Encélado lanza chorros de agua por grietas del polo sur. Con ese hielo se forma un anillo de Saturno.',
  iapetus: 'Jápeto tiene una cara oscura como el carbón y la otra clara como la nieve.',
  mimas: 'El cráter Herschel, en Mimas, mide casi un tercio del ancho de toda la luna.',
  uranus: 'Urano gira acostado. Cada polo pasa unos 42 años de luz y otros 42 de noche.',
  miranda: 'En Miranda hay un acantilado de unos 20 kilómetros de alto (*): de los más altos que se conocen.',
  neptune: 'En Neptuno se midieron vientos de unos 2.000 kilómetros por hora.',
  triton: 'Tritón da vueltas al revés que Neptuno. Lo más probable es que lo haya atrapado al pasar.',
  pluto: 'Plutón tiene una llanura de hielo de nitrógeno con forma de corazón.',
  charon: 'Caronte y Plutón se miran siempre con la misma cara.',
};
/** Segundos que queda en pantalla: lo que se tarda en leerla sin apuro */
export const readTime = (t) => 1.8 + t.length * 0.062;
/** Segundos por letra al hablar */
const LETTER = 0.055, LIPS = { a: [1, 0.6], e: [0.6, 0.95], i: [0.34, 1], o: [0.85, 0.2], u: [0.42, 0], m: [0, 0.5], b: [0, 0.5], p: [0, 0.5], f: [0.12, 0.6], v: [0.12, 0.6], ' ': [0.1, 0.5] }, ACCENT = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', y: 'i', à: 'a' };
export const speechTime = (t) => t.length * LETTER;
/** Forma de la boca a los t segundos de empezar a decir ese texto: out.open y out.wide, de 0 a 1. Con signos o al terminar, cerrada */
export function mouthAt(text, t, out = { open: 0, wide: 0.5 }) {
  const c = t < 0 ? '' : (text[Math.floor(t / LETTER)] || '').toLowerCase(), l = LIPS[ACCENT[c] || c]; out.open = l ? l[0] : /[a-zñ0-9]/.test(c) ? 0.28 : 0; out.wide = l ? l[1] : 0.5; return out;
}
const RANK = { orden: 2, guia: 1, dato: 0 };

export class Talk {
  constructor(said = []) { this.load(said); }
  load(said) { this.said = new Set(said || []); this.queue = []; this.now = null; this.t = 0; }
  save() { return [...this.said]; }
  get on() { return !!this.now; }
  /** Encola un mensaje. Cada id se dice una sola vez. Devuelve true si es nuevo */
  say(id, kind = 'guia', lines = LINES[id]) {
    if (!lines || this.said.has(id)) return false; this.said.add(id); const list = [].concat(lines).map((text) => ({ id, kind, text }));
    if (kind !== 'dato') { this.queue = this.queue.filter((q) => q.kind === 'orden'); if (this.now?.id && RANK[this.now.kind] < 2) this.now = null; } // lo viejo ya no sirve
    this.queue.push(...list); if (!this.now) this.next(); return true;
  }
  /** Comentario suelto, que se puede repetir. No interrumpe: devuelve false si está diciendo otra cosa. over: contesta a lo que elegiste, así que corta una guía, pero nunca una orden */
  remark(text, kind = 'dato', over = false) { if (this.now?.id && !(over && this.now.kind !== 'orden' && !this.queue.length)) return false; this.now = { id: '', kind, text }; this.t = 0; return true; }
  next() { this.now = this.queue.shift() || null; this.t = 0; }
  /** dt en segundos. hush: hay un peligro o una pantalla abierta; espera sin perder nada */
  update(dt, hush = false) { if (!this.now || hush) return; this.t += dt; if (this.t > readTime(this.now.text)) this.next(); }
}

/** Cuándo comenta la música: un rato después de empezar una canción, no en todas y sin repetirse */
export class Critic {
  constructor(rnd = Math.random) { this.rnd = rnd; this.song = ''; this.t = this.at = 0; this.rest = 0; this.left = []; }
  /** song: título, '' si no suena nada · free: puede hablar. Devuelve una frase o null */
  update(dt, song, free = true) {
    this.rest -= dt; if (song !== this.song) { this.song = song; this.t = 0; this.at = 14 + this.rnd() * 30; } if (!song) return null; this.t += dt;
    if (this.t < this.at || this.rest > 0 || !free) return null; this.at = this.t + 200 + this.rnd() * 200; this.rest = 100 + this.rnd() * 80; // en una canción larga puede volver a hablar
    if (!this.left.length) this.left = MUSIC.map((_, i) => i).filter((i) => i !== this.last); const [i] = this.left.splice(Math.floor(this.rnd() * this.left.length), 1); this.last = i; return MUSIC[i];
  }
}
/** Un estado que recién cambia cuando el nuevo se sostiene un rato: los saltos cortos no se ven */
export class Settled {
  constructor(v) { this.v = this.next = v; this.t = 0; }
  /** v: lo que pasa ahora · wait: segundos que tiene que durar. Devuelve el estado confirmado */
  set(v, dt, wait) { if (v !== this.next) { this.next = v; this.t = 0; } else this.t += dt; if (v !== this.v && this.t >= wait) this.v = v; return this.v; }
}

// ------------------------------------------------------------------ antena
const TURN = 15;
/** Fuerza de la señal, 0 a 1, según cuánto le falta a la antena para apuntar bien */
export const signal = (angle, aim) => { const d = Math.abs(((angle - aim) % 360 + 540) % 360 - 180); return d < 1 ? 1 : 0.92 * Math.exp(-((d / 62) ** 2)) + 0.03; };
export const turnDish = (angle, step) => ((angle + step * TURN) % 360 + 360) % 360;
/** Dónde quedó la sonda: siempre lejos de como arranca la antena */
export const hideProbe = (rnd = Math.random) => (6 + Math.floor(rnd() * 13)) * TURN;
