# DERIVA

> Convertí una pequeña nave en una industria espacial autónoma.

Universo a escala real en el navegador, desde la superficie de la Luna hasta el Grupo Local.
Hecho con JavaScript, Three.js y Vite; Python (solo librería estándar) prepara los datos.

## Uso

```
npm install
npm run dev      # http://localhost:5173
npm test         # pruebas automáticas
npm run relief   # regenera public/relief desde los altímetros oficiales
npm run bench    # motor de pruebas de rendimiento (ver tools/bench/README.md)
npm run data     # regenera public/data desde los catálogos (agregar -- --refresh para volver a bajarlos)
```

Los controles están dentro del juego, en el botón **?**.

## Cómo funciona la escala

- **Posiciones** (`src/upos.js`): celda entera + resto en km. Precisión menor a un metro en toda la galaxia.
- **Cámara en el origen**: cada cuadro, todo se recalcula respecto de la cámara, así la GPU nunca ve números enormes.
- **Profundidad logarítmica**: una nave de 40 m y Neptuno conviven en la misma imagen.
- **Terreno** (`src/terrain.js`, `src/relief.js`): cada mundo sólido es un cubo proyectado sobre una esfera, cuyas celdas se
  subdividen al acercarse hasta 1,2 m entre vértices. Las alturas se calculan con doble precisión en hilos aparte, y la nave
  se apoya sobre esa misma función.
- **Geografía** (`src/geography.js`, `src/worlds.js`): los mundos sin altimetría se generan una sola vez, en un hilo aparte y siempre
  iguales: placas, cordilleras donde chocan, ríos que las erosionan, lluvia según el viento, cráteres, hielo o lava. De ahí salen a la
  vez el color de la esfera lejana, la malla cercana y el suelo que se pisa. La altura de las montañas depende de la gravedad.
- **Gravedad** (`src/gravity.js`): sale de la masa y el radio de cada mundo. Con la asistencia apagada (H), la nave cae.
- **Órbitas** (`src/orbits.js`): Kepler a partir de los elementos de JPL para la fecha de generación de los datos.

| Archivo | Contenido |
|---|---|
| `tools/build_data.py` | Descarga y conversión de catálogos |
| `tools/build_relief.py` | Descarga y conversión de mapas de altura |
| `src/main.js` | Bucle, modos, selección, entrada |
| `src/menu.js`, `src/prefs.js` | Menú, preferencias y partida guardada (en el navegador) |
| `src/intro.js` | Despegue cinematográfico desde la Tierra |
| `src/surface.js`, `src/gravity.js` | Aterrizar, despegar, posarse y girar con el mundo |
| `src/relief.js`, `src/terrain.js`, `src/terrain.worker.js` | Alturas, malla y aspecto del suelo |
| `src/geography.js`, `src/worlds.js` | Continentes, erosión, cráteres y carácter de cada mundo |
| `src/sites.js`, `src/base.js` | Los 12 puertos espaciales y su base |
| `src/ship.js`, `src/hulls.js`, `src/cockpit.js` | Vuelo, modelos de las naves (17, 37 y 109 m) y cabina |
| `src/autopilot.js` | Viaje automático, con desvío de obstáculos |
| `src/freecam.js` | Cámara de observación |
| `src/systems.js`, `src/bodies.js` | Sistemas planetarios y sus materiales |
| `src/stars.js`, `src/galaxy.js` | Estrellas, asteroides, Vía Láctea, Grupo Local |
| `src/deepsky.js`, `src/nebulae.js` | Nebulosas y cúmulos |
| `src/scales.js` | Niveles de zoom: planeta, sistema, estrellas, nebulosas y cúmulos, galaxia, Grupo Local |
| `src/quality.js` | Calidad gráfica, manual o automática |
| `src/facts.js` | Descripciones y datos de las fichas |
| `src/hud.js` | Etiquetas, buscador, ayuda |

## Real y simulado

**Real:** 109.401 estrellas de HYG y 3.939 estrellas con planetas agregadas desde NASA; 6.453 exoplanetas (tamaño, órbita y
temperatura; lo que falta se estima); Sol, 14 planetas y planetas enanos y 22 lunas; 17.274 asteroides y objetos
transneptunianos con H < 13; 1.183 cometas; mapas de 19 mundos; posición, tamaño e inclinación de 12 galaxias;
1.871 cúmulos abiertos y 157 globulares; posición, distancia y tamaño (aproximados) de 25 nebulosas.

En las fichas, **(\*)** marca lo estimado o calculado y **(\*\*)** lo generado por el juego.

Relieve medido: Tierra, Luna, Marte, Venus, Mercurio, Plutón y Caronte, con celdas de 2 a 20 km según el mundo. Cerca de la mitad de Plutón y Caronte y el 8 % de Venus no fueron medidos: ahí continúa con relieve simulado.

**Simulado:** el relieve de los demás mundos (en las lunas y planetas enanos, con la altura y los rasgos que publicaron las sondas cuando los hay, no su mapa); el aspecto de las lunas y planetas enanos sin mapa; aspecto de los exoplanetas y orientación de sus órbitas; planetas de estrellas sin planetas conocidos (siempre los
mismos para cada estrella); en todos los mundos, el detalle del suelo más fino que el mapa y las piedras; edificios de las bases; aspecto de Venus, Saturno, Urano, Neptuno y Titán; distribución
detallada de la Vía Láctea (modelo con barra y brazos según Reid et al. 2019); forma y colores
de las nebulosas; estrellas de los cúmulos a más de 700 años luz.

**Límites conocidos:** 10.225 estrellas de HYG no tienen distancia confiable y se omiten. Las órbitas no incluyen
perturbaciones: la Luna se desvía unos 6° al cabo de un año. Las estrellas simuladas del resto de la galaxia aún no se pueden visitar.

## Licencias de los datos

- **HYG v4.1**, David Nash (astronexus.com), CC BY-SA 4.0. `stars.bin` y `stars.txt` son una versión modificada
  (coordenadas eclípticas, temperatura estimada, estrellas agregadas) y se distribuyen bajo la misma licencia.
- **NASA Exoplanet Archive** (Caltech/NASA), **JPL Horizons** y **JPL SBDB**.
- Cúmulos: catálogos de Dias (abiertos) y Harris (globulares), vía **NASA HEASARC**.
- Relieve: **NOAA ETOPO** (Tierra), **NASA LOLA** (Luna), **NASA MOLA** (Marte) y **USGS Astrogeology** (Venus, Mercurio, Plutón, Caronte).
- Mapas: NASA SVS (LRO), NASA Blue Marble, USGS Astrogeology.
- **Gaia** no se usa porque su licencia impide el uso comercial.
