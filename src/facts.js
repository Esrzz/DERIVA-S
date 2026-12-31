// Fichas: descripciones y datos físicos. Cada fila puede llevar una marca:
//   'e' estimado o calculado a partir de otros datos · 'g' generado por el juego
import { AU, LY } from './upos.js';
import { dist, fmt, days, con } from './format.js';
import { classify } from './stellar.js';
import { massOf, gmOf } from './gravity.js';
import { resourcesOf, GOODS, RICH } from './resources.js';
import { NEBULA_TYPES, NEBULA_MEANING, NEBULA_MATTER } from './nebulae.js';

const EARTH_KG = 5.972e24, G = 6.674e-11, KPC = 3261.56;

// masa (Tierras) · temperatura media °C · atmósfera · composición · descripción
const SOLAR = {
  mercury: [0.0553, '167 (de −180 a 430)', 'Casi nula', 'Núcleo de hierro enorme y corteza rocosa', 'El planeta más chico y el más cercano al Sol. Sin aire que reparta el calor, pasa de 430 °C de día a −180 °C de noche.'],
  venus: [0.815, '464', 'Dióxido de carbono, 92 veces la presión terrestre', 'Roca y metal', 'Casi del tamaño de la Tierra, pero es el planeta más caliente por su efecto invernadero. Gira al revés, y tan lento que tarda más en rotar que en dar la vuelta al Sol.'],
  earth: [1, '15', 'Nitrógeno y oxígeno', 'Roca, metal y agua líquida', 'Nuestro hogar y el único mundo conocido con vida. El agua cubre el 71 % de su superficie.'],
  mars: [0.1074, '−63', 'Dióxido de carbono, muy tenue', 'Roca, óxido de hierro y hielo', 'Un desierto frío, rojo por el óxido de hierro. Tuvo ríos y conserva hielo en los polos. Aloja el Monte Olimpo, el volcán más alto conocido, de unos 22 km.'],
  ceres: [0.000157, '−105', 'Casi nula', 'Roca, arcillas y hielo', 'El objeto más grande del cinturón de asteroides y el único planeta enano de esa zona. Podría tener agua salada bajo la superficie.'],
  jupiter: [317.8, '−110 (nubes)', 'Hidrógeno y helio', 'Hidrógeno y helio', 'El gigante del sistema: pesa más del doble que todos los demás planetas juntos. Su Gran Mancha Roja es una tormenta más grande que la Tierra.'],
  saturn: [95.16, '−140 (nubes)', 'Hidrógeno y helio', 'Hidrógeno y helio', 'Famoso por sus anillos, hechos de trozos de hielo y roca. Es tan poco denso que flotaría en agua.'],
  uranus: [14.54, '−195 (nubes)', 'Hidrógeno, helio y metano', 'Hielos de agua, amoníaco y metano', 'Un gigante helado que gira acostado: cada polo pasa unos 42 años de luz y 42 de oscuridad.'],
  neptune: [17.15, '−200 (nubes)', 'Hidrógeno, helio y metano', 'Hielos de agua, amoníaco y metano', 'El planeta más lejano, con los vientos más rápidos del sistema: superan los 2.000 km/h.'],
  pluto: [0.00218, '−229', 'Nitrógeno, muy tenue', 'Roca y hielos de nitrógeno y agua', 'Un planeta enano con montañas de hielo y una gran llanura de nitrógeno en forma de corazón. Forma casi un sistema doble con Caronte.'],
  haumea: [0.00067, '−241', 'Desconocida', 'Roca cubierta de hielo de agua', 'Gira en menos de 4 horas, tan rápido que tiene forma de huevo (acá se muestra esférico). Tiene un anillo y dos lunas.'],
  makemake: [0.00052, '−240', 'Casi nula', 'Hielos de metano y etano', 'Uno de los objetos más brillantes del cinturón de Kuiper, cubierto de metano congelado.'],
  eris: [0.00278, '−231', 'Casi nula', 'Roca y hielo de metano', 'Un poco más chico que Plutón, pero con más masa. Su descubrimiento llevó a crear la categoría de planeta enano.'],
  sedna: [null, '−240', 'Desconocida', 'Hielos y compuestos orgánicos rojizos', 'Uno de los objetos más rojos y lejanos. Su órbita es tan alargada que tarda más de 11.000 años en completarla.'],
  moon: [0.0123, '−20 (de −170 a 120)', 'Casi nula', 'Roca, con hielo en cráteres polares', 'Nuestra luna y el único otro mundo que pisó el ser humano. Las manchas oscuras son llanuras de lava antigua.'],
  phobos: [1.79e-9, '−40', 'Ninguna', 'Roca porosa', 'Luna irregular que se acerca de a poco a Marte: en unos 50 millones de años chocará o formará un anillo.'],
  deimos: [2.5e-10, '−40', 'Ninguna', 'Roca porosa', 'La luna más chica de Marte. Con una gravedad tan débil, un buen salto alcanzaría para escapar de ella.'],
  io: [0.01496, '−143', 'Dióxido de azufre, muy tenue', 'Roca y azufre', 'El mundo con más volcanes activos del sistema. La gravedad de Júpiter lo estira y lo calienta por dentro.'],
  europa: [0.00804, '−160', 'Oxígeno, muy tenue', 'Roca con corteza de hielo de agua', 'Bajo su corteza de hielo habría un océano con más agua que la Tierra. Es uno de los mejores lugares para buscar vida.'],
  ganymede: [0.0248, '−163', 'Oxígeno, muy tenue', 'Roca y hielo de agua', 'La luna más grande del sistema, mayor que Mercurio, y la única con campo magnético propio.'],
  callisto: [0.018, '−139', 'Dióxido de carbono, muy tenue', 'Roca y hielo de agua', 'Una de las superficies más antiguas y llenas de cráteres que se conocen.'],
  mimas: [6.28e-6, '−209', 'Ninguna', 'Hielo de agua', 'Su cráter Herschel, de 130 km, le da un parecido con la Estrella de la Muerte.'],
  enceladus: [1.81e-5, '−198', 'Vapor de agua, muy tenue', 'Hielo de agua, con océano interno', 'Lanza chorros de agua al espacio desde un océano bajo el hielo. Refleja casi toda la luz que recibe.'],
  tethys: [0.0001034, '−187', 'Ninguna', 'Hielo de agua casi puro', 'La atraviesa un cañón gigante, Ithaca Chasma, de unos 1.000 km de largo.'],
  dione: [0.0001834, '−186', 'Oxígeno, casi nula', 'Hielo de agua y roca', 'Muestra acantilados de hielo brillante de cientos de metros de alto.'],
  rhea: [0.000386, '−174 (día)', 'Oxígeno, casi nula', 'Hielo de agua y roca', 'La segunda luna más grande de Saturno, muy craterizada.'],
  titan: [0.02253, '−179', 'Nitrógeno y metano, más densa que la terrestre', 'Hielo de agua, roca e hidrocarburos', 'La única luna con atmósfera densa. Tiene lluvia, ríos y lagos, pero de metano líquido.'],
  iapetus: [0.000302, '−143', 'Ninguna', 'Hielo de agua y polvo oscuro', 'Tiene dos caras: una negra como el carbón y otra blanca como la nieve, y una cresta montañosa en el ecuador.'],
  miranda: [1.07e-5, '−213', 'Ninguna', 'Hielo de agua y roca', 'Parece armada con pedazos distintos. Tiene un acantilado de hasta 20 km, de los más altos conocidos.'],
  ariel: [0.00021, '−213', 'Ninguna', 'Hielo de agua y roca', 'La luna más brillante de Urano, con valles que sugieren actividad geológica pasada.'],
  umbriel: [0.000213, '−198', 'Ninguna', 'Hielo de agua y roca', 'La más oscura de las lunas grandes de Urano.'],
  titania: [0.00057, '−203', 'Ninguna', 'Hielo de agua y roca', 'La luna más grande de Urano, con cañones enormes.'],
  oberon: [0.00051, '−203', 'Ninguna', 'Hielo de agua y roca', 'La más exterior de las lunas grandes de Urano, antigua y llena de cráteres.'],
  triton: [0.00358, '−235', 'Nitrógeno, muy tenue', 'Hielo de nitrógeno y roca', 'Orbita al revés que su planeta: probablemente fue un planeta enano capturado. Tiene géiseres de nitrógeno.'],
  proteus: [null, '−222', 'Ninguna', 'Hielo y roca', 'Luna muy oscura e irregular, casi tan grande como puede ser un cuerpo sin volverse esfera.'],
  charon: [0.000266, '−220', 'Ninguna', 'Hielo de agua y roca', 'Tiene la mitad del diámetro de Plutón: los dos giran alrededor de un punto entre ambos, siempre mostrándose la misma cara.'],
};
export const MASS = Object.fromEntries(Object.entries(SOLAR).map(([k, v]) => [k, v[0]]));
const GAPS = { venus: 'cerca del 8 %', pluto: 'cerca de la mitad', charon: 'cerca de la mitad' };
const RELIEF = { earth: 'Medido · NOAA', moon: 'Medido · NASA LRO', mars: 'Medido · NASA MGS', venus: 'Medido por radar · NASA Magellan', mercury: 'Medido · NASA MESSENGER', pluto: 'Medido en parte · NASA New Horizons', charon: 'Medido en parte · NASA New Horizons' };
const NO_ROTATION = new Set(['ceres', 'haumea', 'makemake', 'eris', 'sedna']);
const REAL_DAY = { ceres: 0.378, haumea: 0.163, makemake: 0.951, eris: null, sedna: 0.428 };

const GALAXIES = {
  'Vía Láctea': 'Nuestra galaxia: una espiral con barra central y entre 100.000 y 400.000 millones de estrellas. En su centro hay un agujero negro de unos 4 millones de soles, Sagitario A*. El Sol tarda unos 230 millones de años en dar una vuelta.',
  'Andrómeda (M31)': 'La galaxia grande más cercana y el objeto más lejano visible a simple vista. Se acerca a nosotros y podría fusionarse con la Vía Láctea dentro de miles de millones de años.',
  'Triángulo (M33)': 'La tercera galaxia más grande del Grupo Local, una espiral sin barra marcada y rica en formación de estrellas.',
  'Gran Nube de Magallanes': 'Galaxia satélite de la nuestra, visible a simple vista desde el hemisferio sur. Contiene la Nebulosa de la Tarántula.',
  'Pequeña Nube de Magallanes': 'Galaxia enana satélite, visible desde el hemisferio sur, con pocos elementos pesados.',
  M32: 'Galaxia elíptica compacta que orbita a Andrómeda, con estrellas muy apretadas en su centro.', M110: 'Galaxia elíptica enana, satélite de Andrómeda.',
  'NGC 6822': 'Conocida como galaxia de Barnard: una irregular enana con zonas activas de formación estelar.',
  'IC 10': 'La única galaxia del Grupo Local con un brote intenso de formación estelar en este momento.',
  'Enana de Sagitario': 'Galaxia que la Vía Láctea está despedazando y absorbiendo ahora mismo.',
  'Enana de Fornax': 'Galaxia satélite dominada por materia oscura, con varios cúmulos globulares propios.',
  'Leo I': 'Uno de los satélites más lejanos de la Vía Láctea.', WLM: 'Galaxia irregular aislada en el borde del Grupo Local.',
  'Grupo Local': 'La familia de galaxias a la que pertenecemos: más de 80 miembros, casi todos enanos, dominados por Andrómeda y la Vía Láctea. Acá se muestran 13.',
};
const REGIONS = {
  'Barra central': 'Estructura alargada de estrellas viejas que cruza el centro de la galaxia, de unos 15.000 años luz o más de largo.',
  'Brazo de Escudo-Centauro': 'Uno de los brazos principales: nace cerca del extremo de la barra y es rico en estrellas jóvenes y viejas.',
  'Brazo de Sagitario-Carina': 'El brazo vecino hacia el centro. Aloja las nebulosas del Águila, la Laguna, Omega y la Quilla.',
  'Brazo de Orión (el nuestro)': 'Un brazo menor entre los de Sagitario y Perseo. Acá están el Sol y casi todas las estrellas que ves a simple vista.',
  'Brazo de Perseo': 'El brazo principal que sigue hacia afuera. En él están las nebulosas del Corazón y el Alma y el Doble Cúmulo.',
  'Brazo Exterior': 'El más alejado del centro entre los dibujados, con menos estrellas y más disperso.',
};

const times = (x) => (x >= 0.95 && x <= 1.05 ? 'igual a la Tierra' : `${fmt(x)} veces la Tierra`);
/** ¿Ya se escaneó ese mundo? Lo define la partida */
let seen = () => true;
export const setSeen = (fn) => { seen = fn; };
/** Qué se puede sacar: nombre → riqueza y uso */
function resources(t) {
  if (!seen(t)) return [['Recursos', [['Sin escanear', 'Ponete en su órbita y usá el escáner de la computadora']]]];
  const { ground, air, est } = resourcesOf(t), f = est ? 'g' : 'e', list = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([r, v]) => [GOODS[r].name, `${RICH[v]} · ${GOODS[r].use}`, f]);
  return [['Recursos del suelo', list(ground)], ['Recursos del aire', list(air)]].filter(([, l]) => l.length);
}
const sci = (kg) => { const e = Math.floor(Math.log10(kg)); return `${fmt(kg / 10 ** e)} × 10${String(e).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])} kg`; };
const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;

/** Datos que se desprenden de masa y radio */
function physics(add, mass, radiusKm, flag, massFlag = flag, minimum = false) {
  const M = mass * EARTH_KG, R = radiusKm * 1000, g = (G * M) / R ** 2, esc = Math.sqrt((2 * G * M) / R) / 1000;
  add(minimum ? 'Masa mínima' : 'Masa', mass >= 0.01 ? (mass === 1 ? '1 Tierra (5,97 × 10²⁴ kg)' : `${fmt(mass, mass < 1 ? 4 : undefined)} Tierras`) : sci(M), massFlag);
  add('Gravedad', `${fmt(g, g < 0.1 ? 4 : 2)} m/s²`, flag || 'e');
  add('Si pesás 70 kg, sentirías', `${fmt((70 * g) / 9.81, g < 1 ? 2 : 0)} kg en la Tierra`, 'e');
  add('Densidad', `${fmt(M / ((4 / 3) * Math.PI * R ** 3) / 1000)} g/cm³`, flag || 'e');
  add('Velocidad de escape', esc < 0.1 ? `${fmt(esc * 1000, 1)} m/s` : `${fmt(esc)} km/s`, flag || 'e');
}

function solarBody(t) {
  const [mass, temp, air, matter, text] = SOLAR[t.id], phys = [], orbit = [];
  const a = (k, v, f) => phys.push([k, v, f]), o = (k, v, f) => orbit.push([k, v, f]);
  a('Radio', `${fmt(t.radius)} km (${times(t.radius / 6371)})`);
  if (mass) physics(a, mass, t.radius); else physics(a, massOf(t).mass, t.radius, 'e', 'e');
  a('Temperatura media', /\(/.test(temp) ? temp.replace(' (', ' °C (') : `${temp} °C`, NO_ROTATION.has(t.id) ? 'e' : undefined);
  a('Atmósfera', air); a('Composición', matter);
  if (RELIEF[t.id]) { a('Relieve', RELIEF[t.id]); if (GAPS[t.id]) a('Zonas sin medir', `Simuladas (${GAPS[t.id]})`, 'g'); a('Detalle menor a unos km', 'Simulado', 'g'); } else if (t.label !== 'Gigante') a('Relieve', 'Simulado', 'g');
  const spin = t.spin ? 360 / Math.abs(t.spin[3]) : t.locked ? t.orbit.period : REAL_DAY[t.id];
  o('Rotación', spin ? `${days(spin)}${t.spin?.[3] < 0 ? ' (retrógrada)' : t.locked ? ' (siempre la misma cara a su planeta)' : ''}` : 'Mal conocida');
  if (NO_ROTATION.has(t.id)) o('Giro mostrado', 'No es el real', 'g');
  o(t.isMoon ? 'Vuelta a su planeta' : 'Año', days(t.orbit.period));
  if (t.isMoon) o(`Distancia a ${t.parent.name}`, `${fmt(t.orbit.a)} km`);
  else {
    o('Distancia media al Sol', `${fmt(t.orbit.a / AU, 2)} UA (${fmt(t.orbit.a / 1e6, 0)} M km)`);
    o('Más cerca / más lejos', `${fmt(t.orbit.a / AU * (1 - t.orbit.e), 2)} / ${fmt(t.orbit.a / AU * (1 + t.orbit.e), 2)} UA`);
    o('Luz del Sol', `${fmt(1 / (t.orbit.a / AU) ** 2, t.orbit.a / AU > 8 ? 5 : 2)} veces la de la Tierra`, 'e');
    o('La luz tarda en llegar', days(t.orbit.a / 299792.458 / 86400).replace(/^0,\d+ h$/, `${fmt(t.orbit.a / 299792.458 / 60)} min`), 'e');
  }
  if (t.moons?.length) o('Lunas en el juego', t.moons.map((m) => m.name).join(', '));
  if (t.ring) o('Anillos', 'Sí');
  return { type: t.isMoon ? `Luna ${con('de', t.parent.name)}` : t.label === 'Gigante' ? (['uranus', 'neptune'].includes(t.id) ? 'Planeta gigante helado' : 'Planeta gigante gaseoso') : t.label, text, src: 'Datos reales · NASA / JPL', groups: [['El mundo', phys], ...resources(t), ['Movimiento', orbit]] };
}

function exoplanet(t) {
  const gen = !t.real, rE = t.radius / 6371, phys = [], orbit = [], e = t.est || {}, g = gen ? 'g' : undefined;
  const a = (k, v, f) => phys.push([k, v, g || f]), o = (k, v, f) => orbit.push([k, v, g || f]);
  const T = t.temp - 273, star = t.parent, au = t.orbit.a / AU, flux = star.lum / au ** 2;
  const size = rE < 0.8 ? 'más chico que la Tierra' : rE < 1.25 ? 'de tamaño parecido a la Tierra' : rE < 1.9 ? 'rocoso y más grande que la Tierra' : rE < 3 ? 'con una capa gruesa de gas o agua' : rE < 6 ? 'del tamaño de Neptuno, aproximadamente' : 'gigante, comparable a Júpiter o Saturno';
  const heat = T > 1500 ? 'Hace tanto calor que la roca se funde' : T > 400 ? 'Es demasiado caliente para el agua líquida' : T > 80 ? 'Es muy caluroso' : T > -40 ? 'Su temperatura podría permitir agua líquida, si tuviera el aire adecuado' : T > -120 ? 'Es un mundo frío' : 'Es un mundo helado';
  const text = `Mundo ${size}. ${heat}. ${t.orbit.period < 25 ? `Está tan cerca de su estrella que un año dura ${days(t.orbit.period)}, y probablemente le muestra siempre la misma cara.` : `Da una vuelta a su estrella cada ${days(t.orbit.period)}.`}`;
  a('Radio', `${fmt(t.radius, 0)} km (${times(rE)})`, e.radius && 'e');
  if (t.mass) physics(a, t.mass, t.radius, 'e', e.mass ? 'e' : undefined, e.minMass); else physics(a, massOf(t).mass, t.radius, 'e', 'e');
  a('Temperatura de equilibrio', `${fmt(T, 0)} °C`, 'e');
  a('Aspecto y clima', t.label, 'g');
  o('Año', days(t.orbit.period), e.period && 'e');
  o('Distancia a su estrella', `${fmt(au, 3)} UA`, e.axis && 'e');
  o('Luz que recibe', `${fmt(flux)} veces la de la Tierra`, 'e');
  o('Forma de la órbita', t.orbit.e < 0.05 ? 'Casi circular' : t.orbit.e < 0.25 ? 'Algo ovalada' : 'Muy alargada');
  if (t.year) o('Descubierto', `${t.year}, por ${METHODS[t.method] || t.method}`);
  return { type: `Exoplaneta · ${t.label}`, text, gen, src: gen ? 'Generado por el juego: no se conocen planetas en esta estrella' : 'Planeta real · NASA Exoplanet Archive', groups: [['El mundo', phys], ...resources(t), ['Movimiento', orbit]] };
}
const METHODS = { Transit: 'tránsito (la estrella se atenúa al pasar)', 'Radial Velocity': 'velocidad radial (la estrella se bambolea)', Imaging: 'imagen directa', Microlensing: 'microlente gravitacional', Astrometry: 'astrometría', 'Transit Timing Variations': 'variaciones de tránsito', 'Eclipse Timing Variations': 'variaciones de eclipse' };

/** La pareja de una estrella: con quién gira, a qué distancia y cada cuánto */
function couple(t) {
  const p = t.pair, o = (t.parent ? t : t.other).orbit, g = p.made ? 'g' : undefined, big = (k) => `${fmt(k)} soles`;
  return ['Estrella doble', [['Compañera', t.other.name, p.known ? 'e' : g], ['Dan una vuelta en', days(o.period), g], ['Separación media', o.a > 0.1 * AU ? `${fmt(o.a / AU)} UA` : dist(o.a), g], ['Separación menor y mayor', o.e < 0.02 ? 'Casi no cambia' : `${dist(o.a * (1 - o.e))} y ${dist(o.a * (1 + o.e))}`, g], ['Masas', `${big(t.parent ? p.m2 : p.m1)} esta, ${big(t.parent ? p.m1 : p.m2)} la otra`, g || 'e']]];
}
const pairText = (t) => (!t.pair ? '' : ` ${t.compact?.hole || t.other.compact?.hole ? `Gira junto con ${t.other.name}` : `Es una estrella doble: gira junto con ${t.other.name}`}. ${t.pair.text || ''}${t.pair.known ? ' El catálogo indica que tiene compañera, pero los datos de la pareja son del juego.' : t.pair.made ? ' La pareja es generada por el juego: casi la mitad de las estrellas como el Sol tiene una.' : ''}`);

function hole(t, c) {
  const p = t.upos.toLy({}), ly = Math.hypot(p.x, p.y, p.z), big = c.mass > 1e5, R = 2.953 * c.mass;
  const a = [['Masa', big ? `${fmt(c.mass / 1e6, 1)} millones de soles` : `${fmt(c.mass)} soles`, 'e'], ['Diámetro del horizonte', dist(R * 2), 'e'], ['Gas que traga', c.disk > 0.6 ? 'Mucho: el disco brilla' : c.disk ? 'Poco' : 'Nada: no brilla'], ['Un minuto a dos horizontes del centro', 'Son 85 segundos lejos de ahí', 'e'], ['Distancia al Sol', `${fmt(ly)} años luz`], ['Aspecto del disco', 'Calculado con la luz doblada por la gravedad', 'g']];
  return { type: big ? 'Agujero negro supermasivo' : 'Agujero negro', text: `${c.text} Su gravedad no deja salir ni la luz. ${big ? '' : 'Es lo que queda cuando colapsa el centro de una estrella enorme.'}${pairText(t)}`, src: 'Posición, masa y órbitas reales (aproximadas)', groups: [['El agujero negro', a], ...(t.pair ? [couple(t)] : [])] };
}

function neutron(t, c, exo) {
  const p = t.upos.toLy({}), ly = Math.hypot(p.x, p.y, p.z), G = gmOf(t) / t.radius ** 2 * 1000;
  const a = [['Diámetro', 'Unos 24 km: entra en una ciudad', 'e'], ['Masa', `${fmt(t.suns)} soles`, 'e'], ...(c?.spin ? [['Vueltas', c.spin < 1 ? `${fmt(1 / c.spin, 1)} por segundo` : `Una cada ${fmt(c.spin, 2)} s`]] : []), ['Gravedad en la superficie', `${fmt(G / 9.81 / 1e9, 0)} mil millones de veces la de la Tierra`, 'e'], ['Distancia al Sol', `${fmt(ly)} años luz`], ['La luz que ves salió hace', `${fmt(ly, 0)} años`], ...(c?.spin ? [['Haces de luz', 'Los reales son de radio, invisibles. Acá se ven y giran más lento', 'g']] : [])];
  return { type: c?.disk ? 'Binaria de rayos X · estrella de neutrones' : c?.spin > 5 ? 'Magnetar · estrella de neutrones' : c?.spin ? 'Púlsar · estrella de neutrones' : 'Estrella de neutrones', text: `${c?.text || ''}${c?.disk ? ' Le arranca gas a su compañera, que cae en un disco y se calienta a millones de grados.' : ''} Es el núcleo aplastado que deja una supernova: más masa que el Sol en una bola de 24 km.${c?.spin ? ' Sus haces barren el cielo como un faro.' : ''}${exo ? ` Tiene ${exo.planets.length} planetas confirmados.` : ''}${pairText(t)}`.trim(), src: 'Posición y giro reales (aproximados)', groups: [['La estrella', a], ...(t.pair ? [couple(t)] : [])] };
}

function nova(n) {
  const d = n.age, stage = d < 18 ? 'Creciendo' : d < 40 ? 'Cerca de su brillo máximo' : d < 130 ? 'Apagándose' : 'Brasa: la enciende el material radiactivo que fabricó';
  return { type: n.type ? 'Supernova · estrella gigante que colapsó' : 'Supernova · enana blanca que explotó', text: `${n.type ? 'Una estrella enorme agotó su combustible, el núcleo se derrumbó en menos de un segundo y el resto salió despedido.' : 'Una enana blanca le robó gas a su compañera hasta que no aguantó más y estalló entera.'} Por unas semanas brilla como miles de millones de soles. Buena parte del hierro y el calcio de tu cuerpo salió de explosiones así.`,
    src: 'Generada por el juego. En la realidad hay una o dos por siglo en toda la galaxia', groups: [['La explosión', [['Momento', stage, 'g'], ['La vimos explotar hace', days(d), 'g'], ['Brillo ahora', `${fmt(10 ** (-0.4 * (n.mag - 4.83)) / 1e6, 0)} millones de soles`, 'g'], ['Tamaño de la nube', dist(n.radius * 2), 'g'], ['El gas se expande a', '9.000 km/s', 'g'], ['Distancia al Sol', `${fmt(n.ly, 0)} años luz`, 'g']]]] };
}

function star(t, exo, cat) {
  const note = t.note || cat.notes?.get(t.starIdx);
  const dead = t.compact || cat.compact?.get(t.starIdx); if (dead?.hole) return hole(t, dead); if (dead || t.radius < 20) return neutron(t, dead, exo);
  const R = t.radius / 695700, sun = t.starIdx === 0, [type, meaning] = classify(t.temp, R, t.spect, (t.note || cat.notes?.get(t.starIdx) || t.pair)?.kind && (t.parent ? t.pair.kind : (t.note || cat.notes?.get(t.starIdx))?.kind)), p = t.upos.toLy({}), ly = Math.hypot(p.x, p.y, p.z);
  const phys = [], sys = [], a = (k, v, f) => phys.push([k, v, f]), s = (k, v, f) => sys.push([k, v, f]);
  a('Temperatura', `${fmt(t.temp, 0)} °K`.replace('°K', 'K') + ` (${fmt(t.temp - 273, 0)} °C)`, sun ? undefined : 'e');
  a('Radio', sun ? '695.700 km (109 Tierras)' : `${fmt(R)} soles`, sun || exo?.rad ? undefined : 'e');
  if (sun) { a('Masa', '333.000 Tierras (99,8 % del sistema)'); a('Edad', '4.600 millones de años'); a('Composición', 'Hidrógeno 73 %, helio 25 %'); a('Rotación', '25 días en el ecuador'); }
  else {
    if (exo?.mass) a('Masa', `${fmt(exo.mass)} soles`);
    a('Brillo real', `${fmt(t.lum, t.lum < 0.01 ? 5 : undefined)} soles`, 'e');
    a('Clase espectral', t.spect || 'Sin dato'); if (t.pair) a('Masa', `${fmt(t.suns)} soles`, t.pair.made ? 'g' : 'e');
    a('Distancia al Sol', `${fmt(ly)} años luz`);
    a('La luz que ves salió hace', `${fmt(ly, ly < 100 ? 1 : 0)} años`);
  }
  if (!(R > 8 || R < 0.03)) s('Zona templada', `${fmt(Math.sqrt(t.lum / 1.1), 3)} a ${fmt(Math.sqrt(t.lum / 0.53), 3)} UA`, 'e');
  const sy = t.system;
  if (sun) s('Planetas', '8, y 6 enanos en el juego');
  else if (exo) s('Planetas conocidos', String(exo.planets.length));
  else if (!t.parent) s('Planetas conocidos', 'Ninguno');
  if (!sun && !exo && sy && !t.parent) s('Planetas en el juego', String(sy.planets.length), 'g');
  if (sy?.planets.length && !t.parent) s('Planeta más lejano', `${sun ? 'Neptuno, ' : ''}${fmt(sun ? 30.05 : sy.range / AU, 2)} UA`, !sun && !exo ? 'g' : undefined);
  if (sun) s('También incluye', '17.274 asteroides y objetos helados y 1.183 cometas reales');
  const text = sun ? 'Nuestra estrella: una enana amarilla que reúne casi toda la masa del sistema y da la energía para la vida en la Tierra. Le quedan unos 5.000 millones de años.'
    : `${meaning} ${exo ? `Tiene ${n(exo.planets.length, 'planeta confirmado', 'planetas confirmados')}.` : t.parent || (sy && !sy.planets.length) ? '' : 'No se le conocen planetas, así que el juego le genera un sistema propio.'}${note?.text && !t.parent ? ` ${note.text}` : ''}${note?.pulse && !t.parent ? ` Late cada ${days(note.pulse[0])}.` : ''}${pairText(t)}`;
  return { type, text, src: sun ? 'Datos reales' : t.pair?.made && t.parent ? 'Compañera generada por el juego' : exo ? 'Estrella real · NASA y HYG' : 'Estrella real · catálogo HYG', groups: [['La estrella', phys], ...(t.pair ? [couple(t)] : []), ...(sys.length ? [['Su sistema', sys]] : [])] };
}

function nebula(t) {
  const a = [['Tipo', NEBULA_TYPES[t.type]], ['Diámetro', `${fmt(t.radiusLy * 2)} años luz`], ['Distancia al Sol', `${fmt(t.ly)} años luz`], ['La luz que ves salió hace', `${fmt(t.ly, 0)} años`], ['Contiene', NEBULA_MATTER[t.type]], ['Forma y colores', 'Generados, según su tipo', 'g']];
  return { type: `${t.name === 'Nebulosa de la Burbuja' ? 'Burbuja de viento estelar' : NEBULA_TYPES[t.type]} · ${t.alt}`, text: `${t.text} ${t.name === 'Nebulosa de la Burbuja' ? '' : NEBULA_MEANING[t.type]}`, src: 'Posición, distancia y tamaño reales (aproximados)',
    groups: [['La nebulosa', t.name === 'Nebulosa de la Burbuja' ? a.slice(1) : a]] };
}

function cluster(t) {
  const glob = t.type === 1, age = t.age ? 10 ** t.age / 1e6 : null, real = t.ly <= 700;
  const a = [['Distancia al Sol', `${fmt(t.ly)} años luz`], [glob ? 'Radio (mitad de la luz)' : 'Radio', `${fmt(t.radiusLy)} años luz`]];
  if (glob) a.push(['Edad', 'Más de 10.000 millones de años', 'e']);
  else a.push(['Edad', age ? (age >= 1000 ? `${fmt(age / 1000)} mil millones de años` : `${fmt(age, age < 10 ? 1 : 0)} millones de años`) : 'Sin dato']);
  if (glob && t.mag != null) a.push(['Brillo total', `${fmt(10 ** (-0.4 * (t.mag - 4.83)), 0)} soles`, 'e']);
  if (glob && t.extra != null) a.push(['Elementos pesados', `${fmt(100 * 10 ** t.extra, 1)} % de los del Sol`]);
  a.push(['Estrellas que ves', real ? 'Reales, del catálogo HYG' : 'Simuladas según su edad y tamaño', real ? undefined : 'g']);
  const text = glob ? 'Una esfera de cientos de miles de estrellas muy viejas, unidas por la gravedad. Es de lo más antiguo de la galaxia.'
    : `Grupo de estrellas que nacieron juntas de la misma nube. ${age ? (age < 30 ? 'Es muy joven: todavía brillan sus estrellas azules, las que menos viven.' : age < 600 ? 'Es de edad intermedia.' : 'Es viejo para su tipo: la mayoría se dispersa antes.') : ''}`;
  return { type: `${glob ? 'Cúmulo globular' : 'Cúmulo abierto'}${t.alt ? ` · ${t.alt}` : ''}`, text, src: 'Datos reales · NASA HEASARC', groups: [['El cúmulo', a]] };
}

export function describe(t, cat) {
  if (t.kind === 'nova') return nova(t);
  if (t.kind === 'star') return star(t, cat.exo[t.starIdx], cat);
  if (t.kind === 'nebula') return nebula(t);
  if (t.kind === 'cluster') return cluster(t);
  if (t.kind === 'region') return { type: 'Región de la Vía Láctea', text: REGIONS[t.name], src: t.modeled, groups: [['Ubicación', [['Al centro galáctico', `${fmt(Math.round(t.center * KPC / 100) * 100, 0)} años luz`, 'e']]]] };
  if (t.kind === 'galaxy') {
    const a = [];
    if (t.id === 'lg') a.push(['Diámetro', 'Unos 10 M años luz']); else a.push(['Diámetro', dist(t.radius * 2)]);
    if (t.kly) a.push(['Distancia al Sol', dist(t.kly * 1000 * LY)], ['La luz que ves salió hace', t.kly >= 1000 ? `${fmt(t.kly / 1000)} millones de años` : `${fmt(t.kly * 1000, 0)} años`]);
    a.push(['Forma detallada', 'Generada', 'g']);
    return { type: t.id === 'lg' ? 'Grupo de galaxias' : t.id === 'mw' ? 'Galaxia espiral barrada' : `Galaxia ${['espiral', 'irregular', 'elíptica'][t.type]}`, text: GALAXIES[t.name] || '', src: t.modeled || 'Posición y tamaño reales', groups: [['Datos', a]] };
  }
  return SOLAR[t.id] ? solarBody(t) : exoplanet(t);
}
