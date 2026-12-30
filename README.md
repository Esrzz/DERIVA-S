# DERIVA

> Convertí una pequeña nave en una industria espacial autónoma.

Universo a escala real en el navegador, desde la superficie de la Luna hasta el Grupo Local.
Hecho con JavaScript, Three.js y Vite; Python (solo librería estándar) prepara los datos.

## Uso

```
npm install
npm run dev      # http://localhost:5173 (con ?dev al final: control para acelerar o frenar el tiempo, y botón «Hoy»)
npm test         # pruebas automáticas
npm run relief   # regenera public/relief desde los altímetros oficiales
npm run bench    # motor de pruebas de rendimiento (ver tools/bench/README.md)
npm run data     # regenera public/data desde los catálogos (agregar -- --refresh para volver a bajarlos)
```

Los controles están dentro del juego, en el botón **?**, y todos se pueden cambiar en Ajustes.

## La partida

- **Historia**: armás la nave en la Luna caminando por adentro (motor, combustible, oxígeno), te sentás a pilotar, despegás, volás a mano hasta Marte y te ponés en órbita. Eso desbloquea
  el piloto automático. Después mandás una sonda a juntar recursos, tendés cables y caños para automatizar la nave, la agrandás y montás un puesto en Marte.
  Solo se aterriza en la Luna y en Marte. En los demás mundos el piloto automático deja la nave en órbita y hay un límite que no se cruza.
- **Exploración libre**: sin consumos, con un motor irreal que cruza la galaxia y aterrizaje en cualquier mundo con suelo.

### Vuelo (`src/flight.js`, `src/craft.js`, `src/orbit.js`)

Motor provisorio de fusión por pulsos inspirado en el estudio Daedalus: escape a 10.000 km/s, hasta 1 g y 5.000 km/s de tope. El
combustible sigue la ecuación de Tsiolkovski. No hay marcha atrás: para frenar, la nave se da vuelta y gasta lo mismo que acelerando.
Las velocidades son reales; lo que se acelera es el reloj (en viaje, 1 minuto = 10 horas; en órbita, 1 hora). De la Luna a Marte son
2 a 3 días, unos 7 minutos de juego. La estrella más cercana queda a unos 250 años.

### Automatización (`src/outpost.js`)

En Marte: el extractor saca hielo, la excavadora regolito, la fundidora lo convierte en metal y el electrolizador hace oxígeno. Con el
metal se construyen más máquinas. Si falta energía o insumos bajan el ritmo, y si el depósito se llena, paran. Trabajan igual cuando estás lejos.

### Primera órbita (`src/insertion.js`)

Cerca de Marte actúa la gravedad real y la computadora solo marca hacia dónde empujar: frenar, apuntar de costado y acelerar hasta la
velocidad de órbita. Se logra cuando el punto más bajo queda a más de 250 km. El reloj corre a ×25.

### Sondas y recursos (`src/fleet.js`, `src/resources.js`)

- Cada mundo tiene recursos según su suelo y su atmósfera, pero hay que descubrirlos: el **escáner** lo barre desde la órbita en unos dos
  minutos y marca las vetas en el mapa y sobre el planeta. Sin escanear se ve solo el planeta. La sonda baja en la veta elegida, y las vetas se agotan.
- Hay tres modelos de sonda: Chingolo, Benteveo y Carancho. Los tiempos de bajar, entrar, subir y encontrarse con la nave salen de la
  gravedad y el radio del mundo. En los mejores lugares de Marte un viaje lleva de 4 a 8 horas de a bordo, de 4 a 8 minutos de juego. A veces la sonda consulta qué hacer.
- Se las puede seguir con la cámara desde que se sueltan hasta que se acoplan, y mandarles órdenes: volver ya, cancelar, juntar otra cosa
  o soltar parte de la carga para hacer lugar.
- **Módulos** intercambiables en el hangar: taladro pesado, bodega extra, escudo térmico y brazo mecánico. Las brocas se gastan.
- Los recursos pagan salas, máquinas, mejoras y sondas nuevas. Vender todavía no existe.

### La nave por dentro (`src/deck.js`, `src/walker.js`, `src/astro.js`, `src/interior.js`)

La nave es un plano de salas de 5 × 5 m sobre una grilla. De ese plano salen el interior, el casco, la masa, el empuje, la bodega y los
lugares para sondas: agregar una sala cambia todo a la vez. Al levantarte del asiento sos el astronauta y la nave sigue su viaje.

- **Líneas**: el cable lleva energía desde un reactor o generador (120 kW como máximo), el tubo lleva sólidos desde la boca de carga y el
  caño lleva un solo gas. Se tienden con un clic al principio y otro al final. Una máquina sin conectar no trabaja. Las llaves de paso cortan una línea.
- **Producción** (`src/works.js`): la fundidora refina hematita, ilmenita, sílice, sulfatos o regolito, cada uno con su producto; el taller hace placas,
  circuitos y bobinas; la impresora, brocas, filtros y sellos. También hay electrolizador, reactor Sabatier, cargador, generador y batería.
- **Combustible**: el separador saca deuterio del hielo y lo manda al tanque; si no hay camino hasta la válvula, a la bodega. Con helio-3 rinde más.
- **Calor**: las máquinas calientan la nave, que solo se enfría radiando (ley de Stefan-Boltzmann). Desde 45 °C trabajan menos. Los radiadores van en el techo de cada sala.
- **Equilibrio** (`src/craft.js`): si el centro de masa no queda en línea con los motores, se pierde empuje o la proa se va sola. El plano muestra ambos puntos.
- **Averías** (`src/faults.js`): cables quemados, fugas, tubos atascados y filtros tapados. Se arreglan caminando hasta ahí, mejor con repuestos.
- **Ampliar**: desde una pared exterior o desde la computadora: sala de máquinas, bodega, motor, tanque, hangar o soporte vital.
- **Computadora** (`src/computer.js`): resumen con avisos, plano, tablero de producción, bodega, planeta y sondas, puesto de Marte y mapa.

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
| `src/intro.js` | Despegue cinematográfico desde la Luna, por encima de las montañas del recorrido |
| `src/post.js`, `src/grime.js`, `src/sculpt.js` | Brillo de las luces, desgaste procedural y formas suaves de los modelos |
| `src/page.js` | El monitor de la nave dibuja la misma página que abre la computadora |
| `src/mouse.js` | Filtro de saltos falsos del mouse y captura sin aceleración |
| `src/rules.js`, `src/flight.js`, `src/orbit.js` | Dónde se puede bajar, física del vuelo y órbitas |
| `src/craft.js` | Motor, combustible, oxígeno y bodega, según las salas |
| `src/deck.js` | Plano de la nave: salas, máquinas y líneas |
| `src/walker.js`, `src/astro.js` | Caminar, mirar, usar y construir; armado inicial |
| `src/interior.js` | Modelo del interior en primera persona |
| `src/computer.js`, `src/plano.js` | Computadora de a bordo, plano de la nave con sus vistas y panel de cada máquina |
| `src/keys.js` | Controles reasignables |
| `src/outpost.js`, `src/outpostView.js` | Puesto automático de Marte: producción y modelos |
| `src/insertion.js` | Ponerse en órbita a mano |
| `src/resources.js` | Recursos de cada mundo, vetas y escáner |
| `src/fleet.js`, `src/droneView.js` | Sondas: tiempos, viajes, consultas y modelo |
| `src/works.js` | Producción de las máquinas de la nave y mejoras |
| `src/faults.js` | Averías y arreglos |
| `src/surface.js`, `src/gravity.js` | Aterrizar, despegar, posarse y girar con el mundo |
| `src/relief.js`, `src/terrain.js`, `src/terrain.worker.js` | Alturas, malla y aspecto del suelo |
| `src/geography.js`, `src/worlds.js` | Continentes, erosión, cráteres y carácter de cada mundo |
| `src/sites.js`, `src/base.js` | Las 12 bases lunares de salida |
| `src/ship.js`, `src/hulls.js`, `src/cockpit.js` | Vuelo, casco modular (29 a 44 m en los planos iniciales) y cabina |
| `src/pilot.js`, `tools/modelos/` | Astronauta y visor de modelos |
| `src/autopilot.js` | Viaje automático y estimación de tiempo y combustible, con desvío de obstáculos |
| `src/freecam.js` | Cámara del mapa |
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

**Provisorio:** el motor, los consumos, los caudales de las máquinas, los costos y la riqueza de los recursos (tres niveles, según la composición conocida). Las vetas, su tamaño y la cantidad de deuterio que da el hielo son del juego: el hielo real tiene unos 150 g por tonelada. La computadora de vuelo compensa la gravedad y no gasta combustible en hacerlo.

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
