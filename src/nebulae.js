// Nebulosas destacadas. Posición, distancia y tamaño: valores publicados, redondeados.
// type: 0 emisión, 1 reflexión, 2 planetaria, 3 resto de supernova, 4 oscura
// [nombre, designación, AR°, Dec°, distancia (al), diámetro (al), tipo, forma, descripción]
export const NEBULAE = [
  ['Nebulosa de Orión', 'M42', 83.822, -5.391, 1344, 24, 0, 0, 'La gran guardería de estrellas más cercana. Miles de soles jóvenes nacen en su gas, y se la ve a simple vista en la espada de Orión.'],
  ['Nebulosa de la Quilla', 'NGC 3372', 161.265, -59.684, 8500, 300, 0, 0, 'Una de las mayores zonas de formación estelar de la galaxia. Aloja a Eta Carinae, una estrella enorme que podría explotar como supernova.'],
  ['Nebulosa de la Laguna', 'M8', 270.904, -24.387, 4100, 110, 0, 0, 'Nube de hidrógeno encendida por estrellas jóvenes y muy calientes, atravesada por franjas de polvo oscuro.'],
  ['Nebulosa Trífida', 'M20', 270.675, -22.972, 4100, 42, 0, 0, 'Combina gas que brilla en rojo, polvo que refleja luz azul y carriles oscuros que la dividen en tres.'],
  ['Nebulosa del Águila', 'M16', 274.7, -13.807, 5700, 70, 0, 0, 'Hogar de los Pilares de la Creación, columnas de gas y polvo donde se forman estrellas.'],
  ['Nebulosa Omega', 'M17', 275.196, -16.172, 5500, 40, 0, 0, 'Una de las regiones de formación estelar más brillantes y masivas de la Vía Láctea.'],
  ['Nebulosa Roseta', 'NGC 2237', 97.98, 4.95, 5200, 130, 0, 0, 'Su cúmulo central sopló el gas hacia afuera y dejó un hueco, lo que le da forma de rosa.'],
  ['Nebulosa Norteamérica', 'NGC 7000', 314.75, 44.37, 2590, 90, 0, 0, 'Nube extensa cuya silueta, vista desde la Tierra, recuerda al continente.'],
  ['Nebulosa del Corazón', 'IC 1805', 38.175, 61.45, 7500, 200, 0, 0, 'Burbuja de gas modelada por el viento de las estrellas masivas de su centro.'],
  ['Nebulosa del Alma', 'IC 1848', 42.8, 60.4, 7500, 150, 0, 0, 'Vecina de la Nebulosa del Corazón, con varias cavidades excavadas por estrellas jóvenes.'],
  ['Nebulosa California', 'NGC 1499', 60.2, 36.37, 1500, 65, 0, 0, 'Filamento de hidrógeno iluminado por la estrella Menkib.'],
  ['Nebulosa de la Tarántula', '30 Doradus', 84.676, -69.101, 163000, 650, 0, 0, 'Está en otra galaxia, la Gran Nube de Magallanes. Es la región de formación estelar más activa del Grupo Local.'],
  ['Nebulosa de la Burbuja', 'NGC 7635', 350.2, 61.2, 7100, 10, 2, 0, 'Burbuja casi perfecta inflada por el viento de una única estrella masiva. No es una nebulosa planetaria, aunque lo parezca.'],
  ['Nebulosa Maia', 'NGC 1432', 56.75, 24.117, 440, 14, 1, 0, 'Polvo que refleja la luz azul de las Pléyades mientras el cúmulo lo atraviesa.'],
  ['Messier 78', 'M78', 86.69, 0.08, 1350, 10, 1, 0, 'La nebulosa de reflexión más brillante del cielo: no emite luz propia, refleja la de sus estrellas.'],
  ['Nebulosa de la Hélice', 'NGC 7293', 337.411, -20.837, 655, 5.7, 2, 0, 'Restos de una estrella parecida al Sol que expulsó sus capas externas. Algo así le espera al Sol en unos 5.000 millones de años.'],
  ['Nebulosa del Anillo', 'M57', 283.396, 33.029, 2570, 2.6, 2, 0, 'Capa de gas expulsada por una estrella moribunda; en el centro queda una enana blanca.'],
  ['Nebulosa Dumbbell', 'M27', 299.901, 22.721, 1360, 3, 2, 1, 'La primera nebulosa planetaria descubierta, en 1764.'],
  ['Nebulosa Ojo de Gato', 'NGC 6543', 269.639, 66.633, 3300, 0.6, 2, 0, 'Una de las nebulosas planetarias más complejas, con capas concéntricas y chorros.'],
  ['Nebulosa de la Mariposa', 'NGC 6302', 258.435, -37.104, 3400, 3, 2, 1, 'Dos alas de gas lanzadas por una estrella muerta con más de 200.000 °C en la superficie.'],
  ['Nebulosa del Cangrejo', 'M1', 83.633, 22.015, 6500, 11, 3, 1, 'Restos de una supernova vista desde la Tierra en el año 1054. En su centro gira un púlsar 30 veces por segundo.'],
  ['Nebulosa del Velo', 'Lazo del Cisne', 312.75, 30.67, 2400, 125, 3, 0, 'Onda expansiva de una estrella que explotó hace entre 10.000 y 20.000 años.'],
  ['Casiopea A', 'Cas A', 350.85, 58.815, 11000, 16, 3, 0, 'Resto de una supernova de hace unos 350 años y una de las fuentes de radio más intensas del cielo.'],
  ['Resto de Vela', 'Vela SNR', 128.5, -45.83, 940, 130, 3, 0, 'Restos de una explosión de hace unos 11.000 años, con un púlsar en su interior.'],
  ['Saco de Carbón', 'Caldwell 99', 187.8, -62.9, 600, 65, 4, 0, 'Nube de polvo tan densa que tapa las estrellas de atrás: se ve como un hueco negro junto a la Cruz del Sur.'],
];
export const NEBULA_TYPES = ['Nebulosa de emisión', 'Nebulosa de reflexión', 'Nebulosa planetaria', 'Resto de supernova', 'Nebulosa oscura'];
export const NEBULA_MEANING = [
  'Gas que brilla por la energía de estrellas calientes cercanas.', 'Polvo que refleja la luz de estrellas vecinas.',
  'Capas de gas expulsadas por una estrella. Pese al nombre, no tiene relación con planetas.',
  'Material de una estrella que explotó.', 'Polvo frío que bloquea la luz de atrás.'];
// Composición típica, útil más adelante para recursos
export const NEBULA_MATTER = ['Hidrógeno, helio, oxígeno y polvo', 'Polvo de silicatos y carbono', 'Hidrógeno, helio, oxígeno y nitrógeno',
  'Elementos pesados: oxígeno, azufre, hierro', 'Hidrógeno molecular, polvo e hielos'];
