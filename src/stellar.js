// Clases de estrellas: nombre y explicación en palabras simples, y ejemplos reales con sus datos medidos.
const Y = 365.25;

export const KINDS = {
  marron: ['Enana marrón', 'Se quedó a mitad de camino entre planeta y estrella: no juntó masa para encender el hidrógeno y se enfría para siempre.'],
  tauri: ['Estrella recién nacida (T Tauri)', 'Todavía se está achicando y junta gas de un disco donde nacen planetas.'],
  cefeida: ['Cefeida', 'Se infla y se achica con ritmo exacto. Cuanto más brilla, más tarda, y por eso sirve para medir distancias entre galaxias.'],
  rrlyr: ['Variable RR Lyrae', 'Una estrella vieja que late varias veces por semana. Sirve para medir distancias dentro de la galaxia.'],
  mira: ['Gigante roja pulsante (Mira)', 'Una estrella al final de su vida que tarda cerca de un año en cada latido y pierde sus capas de afuera.'],
  carbono: ['Estrella de carbono', 'Una gigante fría con tanto carbono en su atmósfera que se ve roja como una brasa.'],
  circonio: ['Estrella de tipo S', 'Una gigante roja que sacó a la superficie elementos pesados fabricados en su interior, como el circonio.'],
  roja: ['Supergigante roja', 'De las estrellas más grandes que existen: puesta en el lugar del Sol, llegaría más allá de Marte. Termina como supernova.'],
  amarilla: ['Hipergigante amarilla', 'Una etapa muy breve y rarísima: se conocen unas pocas decenas en toda la galaxia.'],
  llama: ['Enana roja fulgurante', 'Chica y fría, pero con llamaradas que en minutos multiplican su brillo.'],
  subenana: ['Subenana', 'Una estrella muy vieja, casi sin metales, más chica y azulada que otras de su masa.'],
  caliente: ['Subenana caliente', 'El corazón de una gigante roja que perdió su envoltura antes de tiempo.'],
  contacto: ['Estrellas en contacto', 'Dos estrellas tan juntas que se tocan y comparten la atmósfera. Algún día se van a fusionar.'],
  nova: ['Nova recurrente', 'Una enana blanca le roba gas a una gigante roja, y cada tantos años ese gas explota en su superficie.'],
  enananova: ['Nova enana', 'Una enana blanca con un disco de gas robado, que se enciende cada pocas semanas.'],
  simbiotica: ['Estrella simbiótica', 'Una gigante roja y una enana blanca envueltas en la misma nube de gas.'],
  hollin: ['Variable R Coronae Borealis', 'Cada tanto lanza nubes de hollín que la tapan y casi desaparece del cielo.'],
  quimica: ['Estrella químicamente peculiar', 'Un campo magnético fuerte acomoda en su superficie elementos que casi no se ven en otras estrellas.'],
  disco: ['Estrella joven con disco', 'La rodea un disco de polvo y restos de cometas, lo que sobró de armar planetas.'],
  novaroja: ['Nova roja luminosa', 'Lo que quedó cuando dos estrellas chocaron y se fusionaron.'],
};

// Datos medidos, redondeados, de estrellas que ya están en el catálogo. name: nombre más conocido · t: temperatura · r, m: radio y masa en soles
// pulse: [días, cuánto cambia de tamaño] · disc: [desde, hasta (UA), color] · flare: tiene llamaradas
export const KNOWN = {
  'δ Cep': { kind: 'cefeida', name: 'Delta Cephei', t: 5900, r: 44, m: 4.8, pulse: [5.366, 0.06], text: 'La que le dio nombre a todas las cefeidas.' }, Mekbuda: { kind: 'cefeida', t: 5400, r: 65, m: 7.5, pulse: [10.15, 0.07] }, 'η Aql': { kind: 'cefeida', t: 5700, r: 55, m: 6, pulse: [7.18, 0.07] },
  'HD 182989': { kind: 'rrlyr', name: 'RR Lyrae', t: 6400, r: 5.5, m: 0.65, pulse: [0.567, 0.09] },
  Mira: { kind: 'mira', t: 3000, r: 370, m: 1.9, pulse: [332, 0.15] }, 'χ Cyg': { kind: 'circonio', t: 2700, r: 400, m: 2, pulse: [408, 0.15] },
  'HD 31996': { kind: 'carbono', name: 'R Leporis', t: 2400, r: 480, m: 2, pulse: [427, 0.12], text: 'La llaman la estrella carmesí: es de las más rojas del cielo.' }, 'La Superba': { kind: 'carbono', t: 2750, r: 300, m: 3 },
  Betelgeuse: { kind: 'roja', t: 3600, r: 764, m: 17, pulse: [416, 0.04], text: 'Va a explotar en los próximos 100.000 años y se va a ver de día.' }, Antares: { kind: 'roja', t: 3660, r: 680, m: 12 },
  "Van Maanen's Star": { name: 'Estrella de Van Maanen', t: 6130, r: 0.011, m: 0.67, text: 'La enana blanca solitaria más cercana. Se está tragando los restos de sus planetas.' },
  "Kapteyn's Star": { kind: 'subenana', name: 'Estrella de Kapteyn', t: 3550, r: 0.29, m: 0.28, text: 'Tiene unos 11.000 millones de años y da vueltas a la galaxia al revés que el Sol.' }, "Barnard's Star": { name: 'Estrella de Barnard', t: 3200, r: 0.19, m: 0.16, text: 'La estrella que más rápido se mueve en nuestro cielo.' },
  'HIP 52181': { kind: 'caliente', name: 'Feige 34', t: 60000, r: 0.3, m: 0.47 },
  'Gl 65A': { kind: 'llama', name: 'BL Ceti', t: 2780, r: 0.165, m: 0.122, flare: 1 }, 'Wolf 359': { kind: 'llama', t: 2800, r: 0.14, m: 0.11, flare: 1 }, 'Proxima Centauri': { kind: 'llama', flare: 1, text: 'La estrella más cercana al Sol.' },
  'Gl 803': { kind: 'llama', name: 'AU Microscopii', t: 3700, r: 0.75, m: 0.5, flare: 1, disc: [30, 150, '#8fb4e8'], text: 'Tiene apenas 22 millones de años.' }, 'β Pic': { kind: 'disco', name: 'Beta Pictoris', disc: [40, 400, '#c9b391'], text: 'El primer disco de polvo que se pudo fotografiar, en 1984.' },
  'HD 284419': { kind: 'tauri', name: 'T Tauri', t: 5000, r: 3.6, m: 2.1, disc: [0.3, 40, '#ffab6a'] },
  'HD 83950': { kind: 'contacto', name: 'W Ursae Majoris', t: 6450, r: 1.08, m: 1.14 }, 'HD 222800': { kind: 'simbiotica', name: 'R Aquarii', t: 2800, r: 400, m: 1, pulse: [387, 0.12] },
  'HD 101065': { kind: 'quimica', name: 'Estrella de Przybylski', t: 6400, r: 2, m: 1.5, text: 'La más rara que se conoce: en su luz aparecen elementos radiactivos que ya no deberían existir.' },
  'Gl 229': { name: 'Gliese 229', t: 3700, r: 0.55, m: 0.58 },
};
// Las que faltan en el catálogo: [nombre, AR°, Dec°, distancia (al), mag. absoluta visible, clase, datos, pareja]
export const EXTRA = [
  ['Luhman 16', 162.329, -53.319, 6.51, 18, 'L7.5', { kind: 'marron', t: 1350, r: 0.1, m: 0.032, text: 'El tercer sistema más cercano al Sol, y recién se lo descubrió en 2013.' }, { name: 'Luhman 16 B', P: 26.6 * Y, e: 0.34, i: 100, node: 130, peri: 130, T: 2018, m1: 0.032, m2: 0.0273, t: 1210, r: 0.1, kind: 'marron', spect: 'T0.5' }],
  ['WISE 0855−0714', 133.786, -7.244, 7.43, 30, 'Y4', { kind: 'marron', t: 260, r: 0.1, m: 0.006, text: 'La más fría que se conoce: está más helada que un freezer y podría tener nubes de agua.' }],
  ['Teide 1', 56.827, 24.38, 440, 14.5, 'M8', { kind: 'marron', t: 2600, r: 0.13, m: 0.055, text: 'La primera enana marrón confirmada, en 1995, desde Canarias.' }],
  ['HL Tauri', 67.91, 18.233, 480, 5, 'K5', { kind: 'tauri', t: 4000, r: 7, m: 1.7, disc: [0.5, 100, '#ff9a55'], text: 'En 2014 se fotografiaron los surcos que abren sus planetas al nacer.' }],
  ['VY Canis Majoris', 110.743, -25.768, 3900, -5, 'M4Ia', { kind: 'roja', t: 3490, r: 1420, m: 17 }], ['UY Scuti', 276.903, -12.466, 5900, -5, 'M4Ia', { kind: 'roja', t: 3550, r: 909, m: 9 }], ['Mu Cephei', 325.877, 58.78, 2800, -7, 'M2Ia', { kind: 'roja', t: 3550, r: 970, m: 19, text: 'La «estrella granate» de Herschel.' }],
  ['Rho Cassiopeiae', 358.596, 57.499, 3400, -7.5, 'G2Ia', { kind: 'amarilla', t: 6000, r: 600, m: 40, pulse: [320, 0.06] }],
  ['T Coronae Borealis', 239.876, 25.92, 3000, 0.2, 'M3III', { kind: 'nova', t: 3600, r: 65, m: 1.1, text: 'Explotó en 1866 y en 1946, y puede volver a hacerlo en cualquier momento.' }, { name: 'T Coronae Borealis B', P: 227.57, e: 0, i: 60, node: 0, peri: 0, T: 2000, m1: 1.1, m2: 1.37, t: 40000, r: 0.004, disc: '#9fc4ff' }],
  ['SS Cygni', 325.679, 43.586, 372, 8, 'K5V', { kind: 'enananova', t: 4500, r: 0.68, m: 0.55 }, { name: 'SS Cygni B', P: 0.275, e: 0, i: 45, node: 0, peri: 0, T: 2000, m1: 0.55, m2: 0.81, t: 35000, r: 0.0098, disc: '#9fc4ff' }],
  ['R Coronae Borealis', 237.143, 28.157, 4500, -5, 'G0Iab', { kind: 'hollin', t: 6750, r: 85, m: 0.85 }],
  ['Estrella de Tabby', 301.564, 44.457, 1470, 3.1, 'F3V', { t: 6750, r: 1.58, m: 1.43, text: 'Se oscurece de golpe y sin ritmo. Se llegó a pensar en una megaestructura; hoy se cree que es polvo.' }],
  ['V838 Monocerotis', 106.02, -3.846, 19000, -4, 'M7I', { kind: 'novaroja', t: 3300, r: 464, m: 8, text: 'En 2002 brilló de golpe como 600.000 soles.' }],
  ['S Doradus', 79.558, -69.25, 163000, -8, 'LBV', { t: 20000, r: 100, m: 24, text: 'La que le dio nombre a esta clase, en la Gran Nube de Magallanes.' }],
];
export const EXTRA_PAIRS = {
  'Gl 229': { name: 'Gliese 229 B', P: 237 * Y, e: 0.85, i: 7, node: 146, peri: 0, T: 2060, m1: 0.58, m2: 0.068, t: 900, r: 0.1, kind: 'marron', spect: 'T7', text: 'La compañera fue la primera enana marrón con metano que se fotografió, en 1995.' },
  'Gl 65A': { twin: 'Gl 65B', name: 'UV Ceti', P: 26.3 * Y, e: 0.62, i: 127, node: 147, peri: 284, T: 1972, m1: 0.122, m2: 0.12, t: 2730, r: 0.16, kind: 'llama' },
  Keid: { twin: 'Gl 166B', name: '40 Eridani B', P: 7000 * Y, e: 0.3, i: 108, node: 151, peri: 0, T: 1850, m1: 0.84, m2: 0.77, t: 16500, r: 0.013, text: 'La compañera fue la primera enana blanca que se descubrió.' },
  'HD 83950': { name: 'W Ursae Majoris B', P: 0.3336, e: 0, i: 86, node: 0, peri: 0, T: 2000, m1: 1.14, m2: 0.55, t: 6170, r: 0.77, kind: 'contacto' },
  'HD 222800': { name: 'R Aquarii B', P: 42.4 * Y, e: 0.45, i: 110, node: 90, peri: 0, T: 2019.9, m1: 1, m2: 0.7, t: 30000, r: 0.011, disc: '#9fc4ff' },
};
// Estrellas de neutrones que le roban gas a otra: [nombre, AR°, Dec°, distancia (al), vuelta (s) o null, masa, texto, pareja]
export const FEEDERS = [
  ['Scorpius X-1', 244.979, -15.64, 9000, null, 1.4, 'La fuente de rayos X más brillante del cielo después del Sol.', { name: 'Scorpius X-1 B', P: 0.787, e: 0, i: 44, node: 0, peri: 0, T: 2000, m1: 1.4, m2: 0.4, t: 4500, r: 1.2 }],
  ['Hercules X-1', 254.458, 35.342, 21500, 1.24, 1.5, 'Un púlsar que se alimenta de una estrella más pesada que él.', { name: 'HZ Herculis', P: 1.7, e: 0, i: 85, node: 0, peri: 0, T: 2000, m1: 1.5, m2: 2.2, t: 8100, r: 3.8 }],
];

/** Clase de una estrella por su tipo espectral, temperatura y radio (soles) */
export function classify(T, R, spect = '', kind) {
  if (KINDS[kind]) return KINDS[kind];
  if (R < 0.03) return ['Enana blanca', 'El núcleo que queda cuando muere una estrella como el Sol: tamaño de planeta, masa de estrella.'];
  if (/LBV/.test(spect)) return ['Variable azul luminosa', 'De las estrellas más grandes e inestables que existen: cada tanto tiene erupciones que le arrancan varios soles de gas. Suele terminar como supernova.'];
  if (/^W[NCO\d.+]/.test(spect)) return ['Estrella Wolf-Rayet', 'Una estrella enorme que perdió sus capas de afuera y sopla un viento feroz. Le queda poco para explotar como supernova.'];
  if (/^[LTY]\d/.test(spect) || (T < 2300 && R < 0.3)) return KINDS.marron;
  if (/^(C\d|R\d|N\d|N\b|C\b)/.test(spect) && R > 5) return KINDS.carbono;
  if (/^S\d/.test(spect)) return KINDS.circonio;
  if (/^[OB][^ ]*e/.test(spect)) return ['Estrella Be', 'Una estrella azul que gira tan rápido que suelta gas por el ecuador y se arma un anillo.'];
  const lum = /^[a-z]*[OBAFGKM][^ ]*?(Ia\+|Ia|Ib|I(?![IV])|III|II|IV|V)/.exec(spect)?.[1] || '', sup = /^I(a|b|a\+)?$/.test(lum);
  if (lum === 'Ia+' || (T > 8000 && R > 150)) return ['Hipergigante azul', 'Al límite de lo que puede brillar una estrella sin deshacerse.'];
  if (/^O/.test(spect) || T > 30000) return ['Estrella de tipo O', 'El tipo más caliente, pesado y escaso: menos de una en un millón. Ilumina las nebulosas donde nace.'];
  if (T > 8000 && (sup || R > 25)) return ['Supergigante azul', 'Una estrella masiva que ya dejó atrás su juventud. Vive pocos millones de años y termina como supernova.'];
  if (T > 10000 && (lum === 'III' || lum === 'II' || R > 6)) return ['Gigante azul', 'Una estrella pesada y muy caliente que empezó a inflarse al agotar su combustible.'];
  if ((sup && R > 20) || R > 100) return T < 4500 ? (sup || R > 400 ? KINDS.roja : ['Gigante roja', 'Una estrella que agotó el hidrógeno de su núcleo y se infló. Al Sol le espera algo así en 5.000 millones de años.']) : ['Supergigante amarilla', 'Una estrella enorme que pasa rápido de azul a roja. Muchas laten.'];
  if (R > 8) return T < 4000 ? ['Gigante roja', 'Una estrella que agotó el hidrógeno de su núcleo y se infló. Al Sol le espera algo así en 5.000 millones de años.'] : T < 5500 ? ['Gigante naranja', 'Una estrella que agotó el hidrógeno de su núcleo y se infló. Al Sol le espera algo así.'] : ['Gigante blanca o amarilla', 'Una estrella pesada que empezó a inflarse.'];
  if (lum === 'IV' && R > 1.6) return ['Subgigante', 'Está terminando su hidrógeno y empieza a inflarse: el paso previo a gigante.'];
  if (/^sd/.test(spect)) return T > 15000 ? KINDS.caliente : KINDS.subenana;
  if (/^[ABF][^ ]*p|^[AF][^ ]*m/.test(spect)) return KINDS.quimica;
  if (T < 3900) return T < 2700 ? ['Enana ultrafría', 'Apenas más grande que Júpiter y apenas alcanza para ser estrella. Vive billones de años.'] : ['Enana roja', 'Chica, fría y tenue. Es el tipo más común y vive muchísimo más que el Sol.'];
  if (T < 5300) return ['Enana naranja', 'Un poco más chica y fría que el Sol, estable durante mucho tiempo.'];
  if (T < 6000) return ['Estrella amarilla', 'Parecida al Sol.'];
  if (T < 7500) return ['Estrella blanco-amarilla', 'Algo más grande, caliente y luminosa que el Sol.'];
  if (T < 10000) return ['Estrella blanca', 'Bastante más caliente y luminosa que el Sol, con una vida más corta.'];
  return ['Estrella azul', 'Muy caliente y luminosa. Quema su combustible rápido y vive poco.'];
}
