// Nova, la IA de la nave: qué dice y en qué orden. Sin dibujo (talkView.js).
// Tres clases de mensajes: 'orden' se lee siempre entero; 'guia' se reemplaza cuando cambia el paso; 'dato' es el primero en ceder.

/** Guía de cada paso de la historia y mensajes que llegan a la nave */
export const LINES = {
  motor: ['¿Me escuchás? Soy Nova, la IA de la nave. Bajamos de golpe, pero estás a salvo.', 'El impacto soltó el motor. Está al fondo: seguí la marca naranja y usá el reactor con [F].'],
  tanque: ['¡Bien! El tanque perdió todo en el golpe. Pasá la reserva desde la válvula, ahí nomás.'],
  oxigeno: ['Ahora, el aire. El tanque de oxígeno está en la cabina, adelante de todo.'],
  electro: ['Falta el electrolizador, que se desarmó con el golpe. Separa el agua en oxígeno e hidrógeno: sin él no podemos fabricar aire.'],
  cable: ['Armado, pero suelto. Necesita tres líneas. Empecemos por la energía: [B], elegí Cable, un clic en un cable ya tendido y otro al lado de la máquina.'],
  tubo: ['Ya tiene energía. Ahora el hielo: con el tubo, uní su entrada con la boca de carga de la bodega.'],
  cano: ['Última línea: el caño lleva el oxígeno. Va de la salida de la máquina al tanque de la cabina.'],
  prender: ['Todo conectado. Usá el electrolizador y ponelo en Automática: trabaja solo cuando baja el oxígeno.'],
  antena: ['Ahora, lo que vinimos a buscar: la sonda Chingolo. Con el golpe perdí su señal.', 'Abrí la computadora con [M], en Planeta y sondas, y girá la antena hasta que la señal llegue al máximo.'],
  llamar: ['¡Ahí está! La escucho clarito. Tocá Llamar a la Chingolo y viene sola.'],
  vuelve: ['Viene para acá. Todavía le queda batería.'],
  despegar: ['Chingolo a bordo. Con la sonda y la nave enteras, podemos volver. Sentate a pilotar y salimos.'],
  mando: ['Esperá: entra un mensaje del mando. Te lo leo.', '«Buen trabajo con la sonda. Antes de volver, los necesitamos en Marte.»', '«Junten recursos y traigan al Ñandú, nuestro robot de investigación. Se le rompió el cohete y no puede volver solo.»'],
  apuntar: ['Cambio de planes, entonces. [R] apunta la proa a Marte y [W] acelera. Dos toques en [W] dejan el motor fijo.'],
  viaje: ['En camino. Podés levantarte con [F] y recorrer la nave: yo cuido el rumbo.'],
  frenar: ['Llegamos. Freno la nave y te muestro cómo ponerla en órbita.'],
  escanear: ['Estamos en órbita. Miremos qué hay abajo: computadora, Planeta y sondas, Escanear.'],
  lanzar: ['Encontré vetas. Mandá a la Chingolo a una: la que más te guste.'],
  metal: ['Mientras la sonda trabaja, terminemos de armar la nave. Con el regolito que trajimos de la Luna, la fundidora saca metal.'],
  generador: ['Con ese metal alcanza para un generador. Construilo con [B] y unilo a un cable: el reactor solo no da para todo.'],
  esperar: ['La nave ya se mantiene sola. Falta que vuelva la Chingolo con la carga.'],
  bajar: ['La baliza del Ñandú sigue encendida. Bajemos: [X], y yo busco un lugar llano cerca de él.'],
  robot: ['¡Lo veo! Está ahí adelante, al lado de su cohete roto. Llamalo y viene hasta la compuerta.'],
  sube: ['Viene despacio: tiene arena de un año en las ruedas.'],
  puesto: ['Ñandú a bordo. Dice que gracias, a su manera: tres pitidos.', 'Falta juntar recursos. Dejemos un puesto que trabaje solo: abrí la computadora, en Puesto, e instalá el equipo.'],
  esperametal: ['Las máquinas ya cavan. En un rato hay metal para llevar.'],
  cargar: ['Ya hay metal. Cargalo desde la pestaña Puesto.'],
  salir: ['Robot a bordo y bodega cargada. Cumplimos lo que nos pidieron. Cuando quieras, despegamos con [X].'],
  casa: ['Adiós, Marte. Rumbo a casa: la Luna nos espera.'],
};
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
const RANK = { orden: 2, guia: 1, dato: 0 };

export class Talk {
  constructor(said = []) { this.load(said); }
  load(said) { this.said = new Set(said || []); this.queue = []; this.now = null; this.t = 0; }
  save() { return [...this.said]; }
  get on() { return !!this.now; }
  /** Encola un mensaje. Cada id se dice una sola vez. Devuelve true si es nuevo */
  say(id, kind = 'guia', lines = LINES[id]) {
    if (!lines || this.said.has(id)) return false; this.said.add(id); const list = [].concat(lines).map((text) => ({ id, kind, text }));
    if (kind !== 'dato') { this.queue = this.queue.filter((q) => q.kind === 'orden'); if (this.now && RANK[this.now.kind] < 2) this.now = null; } // lo viejo ya no sirve
    this.queue.push(...list); if (!this.now) this.next(); return true;
  }
  next() { this.now = this.queue.shift() || null; this.t = 0; }
  /** dt en segundos. hush: hay un peligro o una pantalla abierta; espera sin perder nada */
  update(dt, hush = false) { if (!this.now || hush) return; this.t += dt; if (this.t > readTime(this.now.text)) this.next(); }
}

// ------------------------------------------------------------------ antena
const TURN = 15;
/** Fuerza de la señal, 0 a 1, según cuánto le falta a la antena para apuntar bien */
export const signal = (angle, aim) => { const d = Math.abs(((angle - aim) % 360 + 540) % 360 - 180); return d < 1 ? 1 : 0.92 * Math.exp(-((d / 62) ** 2)) + 0.03; };
export const turnDish = (angle, step) => ((angle + step * TURN) % 360 + 360) % 360;
/** Dónde quedó la sonda: siempre lejos de como arranca la antena */
export const hideProbe = (rnd = Math.random) => (6 + Math.floor(rnd() * 13)) * TURN;
