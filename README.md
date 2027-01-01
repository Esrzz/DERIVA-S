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

Para tocar el código, leer antes [CLAUDE.md](CLAUDE.md): reglas del proyecto y trampas conocidas.
### Claves del chat con Nova

El juego anda sin claves; solo el chat las necesita. Van en `.deriva/claves.txt`, dentro de tu carpeta de usuario (fuera del repositorio), y se leen en cada mensaje:

```
CLOUDFLARE_CUENTA=   # Account ID
CLOUDFLARE_CLAVE=    # token de Workers AI (Workers AI > Use REST API)
YOUTUBE_CLAVE=       # clave de Google para YouTube Data API v3, solo para buscar música
```

`IA_MODELO` cambia el modelo e `IA_URL` el servicio (cualquiera compatible con Chat Completions). `npm run dev` y `npm run preview` atienden el chat; una copia estática de `dist` no.

**En Cloudflare** (`wrangler.jsonc`, `server/worker.js`): build `npm run build`, deploy `npx wrangler deploy`. Las tres claves se cargan en el panel del Worker, en Settings > Variables and Secrets, con tipo *Secret* y los mismos nombres. Sin ellas el juego anda y el chat avisa que faltan. Hay un tope aproximado de 24 pedidos por minuto y por conexión; el cupo diario de la IA lo comparten todos los jugadores.

Los controles están dentro del juego, en el botón **?**, y todos se pueden cambiar en Ajustes.

## La partida

- **Historia**: bajás a la Luna a buscar la sonda Chingolo, una roca te arranca el motor y caés. Arreglás la nave caminando por adentro (motor, combustible, oxígeno, tubos del hielo y electrolizador), encontrás la sonda girando la antena y despegás.
  Llega una orden nueva: ir a Marte a juntar recursos y traer al Ñandú, un robot varado. Volás a mano y, al ponerte en órbita, se desbloquea el piloto automático. Mandás la sonda, terminás la nave, bajás por el robot, plantás una bandera, armás una segunda sonda con las piezas de su cohete, le ponés nombre, la mandás a juntar recursos y volvés a la Luna con la carga.
- **Nova** (`src/talk.js`, `src/talkView.js`, `src/novaFace.js`): la IA de la nave. Está siempre arriba a la izquierda, con una cara que mueve la boca según el texto y cambia de gesto con las alertas y la música. El recuadro crece y se achica con animación, y un estado nuevo espera a confirmarse (al pasar de canción no salta). En reposo, un clic abre las opciones. Guía cada paso, lee los mensajes que llegan y cuenta algo de cada lugar una sola vez (se apaga en Opciones). También comenta la música de a ratos y contesta cuando elegís una opción; las frases están en `src/talk.js` (`MUSIC` y `QUIPS`). Con la computadora abierta se muda a esa pantalla, abajo a la derecha, con el video en chico debajo. [Enter] o un clic pasan el mensaje.
  **Chat** (`[Ñ]`, un clic en el monitor «Chat con Nova» o la pestaña Nova de la computadora, que guarda los últimos 300 mensajes): contesta una IA que consulta los datos reales de la partida (`src/novaTools.js`). Encadena hasta 5 consultas por mensaje. Viajar, aterrizar, despegar y poner música solo los propone: se hacen con [Y]. No tiene ninguna herramienta para tuberías, construir, reparar, sondas ni el Ñandú, y el piloto se le habilita después de la primera órbita a mano. Antes de mostrar una respuesta, el juego la revisa (`doubt`, en `src/chat.js`): si se sale del personaje, trae números que no salieron de una consulta, o propone algo sin usar la herramienta, se la devuelve una vez para que la corrija. Las frases de la historia siguen escritas en `src/talk.js`.
  La meta larga es armar un motor estelar por etapas y llegar a la primera estrella. Solo se aterriza en la Luna y en Marte. En los demás mundos solo se orbita, y hay un límite que no se cruza.
- **Mapa** (menú principal): recorrer el universo mirando, sin nave ni misiones. Al acercarse al suelo la cámara se pone a volar bajo y mira al horizonte.
- **Exploración libre**: sin consumos, con un motor irreal que cruza la galaxia y aterrizaje en cualquier mundo con suelo.

### Vuelo (`src/flight.js`, `src/craft.js`, `src/orbit.js`)

Motor provisorio de fusión por pulsos inspirado en el estudio Daedalus: escape a 10.000 km/s, hasta 1 g y 5.000 km/s de tope antes de
multiplicar. El combustible sigue la ecuación de Tsiolkovski. No hay marcha atrás: para frenar, la nave se da vuelta y gasta lo mismo que acelerando.
**El reloj va siempre 1:1**: en órbita la nave va a la velocidad real y una vuelta tarda lo que tarda de verdad. Lo que se acelera es el motor:
lejos de los mundos se multiplica (`ship.warp`, hasta ×600) y supera la velocidad de la luz (**); la velocidad que se muestra es `ship.fast`.
De la Luna a Marte son unos 7 minutos. Para ir a otra estrella hace falta el motor estelar (**), que se arma en órbita en cuatro etapas:
Próxima Centauri queda a unos 5 minutos. Máquinas, sondas y oxígeno van a un ritmo propio: una hora de sus cuentas es un minuto real (`WORK`, en `src/timescale.js`) (**).

### Visita a Marte (`src/flagView.js`)

En Marte no se construye una base: queda una baliza de visita, un mástil con luz y una bandera que flamea (**: con el aire real casi no se movería). Los recursos los juntan las sondas.

### Primera órbita (`src/insertion.js`)

Cerca de Marte actúa la gravedad real y la computadora solo marca hacia dónde empujar: frenar, apuntar de costado y acelerar hasta la
velocidad de órbita. Se logra cuando el punto más bajo queda a más de 250 km. La gravedad va 1:1; el empuje está multiplicado.

### Sondas y recursos (`src/fleet.js`, `src/resources.js`)

- Cada mundo tiene recursos según su suelo y su atmósfera, pero hay que descubrirlos: el **escáner** lo barre desde la órbita en unos dos
  minutos y marca las vetas en el mapa y sobre el planeta. Sin escanear se ve solo el planeta. La sonda baja en la veta elegida, y las vetas se agotan.
- Hay tres modelos de sonda: Chingolo, Benteveo y Carancho. Los tiempos de bajar, entrar, subir y encontrarse con la nave salen de la
  gravedad y el radio del mundo. En los mejores lugares de Marte un viaje lleva de 4 a 8 minutos.
- **Cola de viajes**: varios viajes anotados salen solos, uno atrás del otro, y pueden empezar de nuevo al terminar.
- Se las puede seguir con la cámara desde que se sueltan hasta que se acoplan, y mandarles órdenes: volver ya, cancelar, juntar otra cosa
  o soltar parte de la carga para hacer lugar.
- En tierra la sonda lanza una **perforadora**: una caja que se clava al lado, taladra adentro y le manda el material por un tubo transparente (**).
- **Módulos** intercambiables con la sonda a bordo: taladro pesado, bodega extra, escudo térmico y brazo mecánico. Las brocas se gastan.
- Los recursos pagan salas, máquinas, mejoras y sondas nuevas. Vender todavía no existe.

### La nave por dentro (`src/deck.js`, `src/walker.js`, `src/astro.js`, `src/interior.js`)

La nave es un plano de salas de 5 × 5 m sobre una grilla. De ese plano salen el interior, el casco, la masa, el empuje, la carga y los
lugares para sondas: agregar una sala cambia todo a la vez. Al levantarte del asiento sos el astronauta y la nave sigue su viaje.

- **Cables**: se tienden solos desde el reactor o los generadores (120 kW por tendido), por el piso, la pared o el techo según haga falta.
- **Depósito**: las sondas descargan en el módulo de sonda. Un tubo desde la boca de descarga lleva la carga al depósito, y de ahí salen tubos a las máquinas.
- **Líneas**: el tubo lleva sólidos y el caño lleva un solo gas. Se tienden con un clic al principio y otro al final. Una máquina sin conectar no trabaja. Las llaves de paso cortan una línea.
  Antes del segundo clic, la vista previa dice qué une y qué falta. Con la rueda se elige el alto: bajo el piso, por el piso, por la pared o por el techo.
- **Pisos**: una escalera hacia arriba o hacia abajo trae la sala del otro piso, y las líneas pasan por su hueco. Hay hasta dos pisos arriba y dos abajo; el plano se mira de a uno.
- **Mover**: las máquinas instaladas se mudan sin costo, con la herramienta Mover o desde su ficha.
- **SpaceMaps** (`src/spacemaps.js`, `src/spacemapsView.js`): la pantalla del medio de la cabina. Muestra la nave, el destino, la ruta más rápida con su tiempo, las órbitas que cruza y los desvíos. En viaje es una vista en 3D desde atrás de la nave: cada roca lleva un poste hasta el plano de la ruta, que muestra si viene por arriba o por abajo, y la ruta sube, baja o se corre según el desvío. Marca las rocas hasta 80 segundos antes, y varias a la vez. Al elegir destino se ve el sistema entero, y Nova aparece ahí para avisar cada cambio. El viaje sin motor se compara con una órbita de Hohmann (*).
- **Motores de aterrizaje** (`src/surface.js` · `hold`, `src/hulls.js`): cuatro toberas en la panza que frenan el descenso, sostienen la nave cerca del suelo y la levantan al despegar. El motor de atrás se apaga al bajar.
- **Pantallas de a bordo** (`src/monitor.js`): el lector de mano mide lo que tenés enfrente (trabajo, carga, energía o material por hora) y, sin nada delante, el aire, la temperatura y la energía. Los dos monitores del costado
  de la cabina muestran mapa, viaje, sondas, depósito, energía, nave o avisos, y se cambian con un clic. La radio también es una pantalla que el piloto toca con la mano.
- **Producción** (`src/works.js`): la fundidora refina hematita, ilmenita, sílice, sulfatos o regolito, cada uno con su producto; el taller hace placas,
  circuitos y bobinas; la impresora, brocas, filtros y sellos. También hay electrolizador, reactor Sabatier, cargador, generador y batería.
- **Combustible**: el separador saca deuterio del hielo y lo manda al tanque; si no hay camino hasta la válvula, al depósito. Rinde casi kilo por kilo de hielo, y un 40 % más con helio-3. La base de la Luna da medio tanque después de la primera sonda.
- **Calor**: las máquinas calientan la nave, que solo se enfría radiando (ley de Stefan-Boltzmann). Desde 45 °C trabajan menos. Los radiadores van en el techo de cada sala.
- **Equilibrio** (`src/craft.js`): si el centro de masa no queda en línea con los motores, se pierde empuje o la proa se va sola. El plano muestra ambos puntos.
- **Averías** (`src/faults.js`): cables quemados, fugas, tubos atascados y filtros tapados. Empiezan cuando hay taller. Se arreglan caminando hasta ahí, mejor con repuestos.
- **Ampliar**: desde una pared exterior o desde la computadora: sala de máquinas, módulo de sonda, motor, tanque, hangar o soporte vital.
- **Computadora** (`src/computer.js`): resumen con avisos, plano, tablero de producción, depósito, planeta y sondas, video y mapa. A cada sonda se le puede cambiar el nombre.
  Tocar un material que falta dice de dónde sale (`src/sources.js`), y «Fijar» deja a la vista lo que falta para una sonda, sala, máquina o mejora.
- **Cerca de un mundo**: volando a mano, la nave frena sola a 1,9 radios de la órbita de estacionamiento y pide ponerse en órbita (`src/insertion.js`).

### Peligros y astros raros

- **Estrellas dobles, púlsares y agujeros negros** (`src/companions.js`): más de 20 parejas con órbitas medidas, como Rigil Kentaurus y Toliman, Sirio o Algol, y compañeras generadas para una parte del resto (**). Las dos giran alrededor del centro de masa. Hay 8 agujeros negros reales con sus estrellas alrededor, entre ellos Sagitario A* y Cygnus X-1 (`src/holeView.js` dobla la luz píxel por píxel), 11 púlsares, cuatro con planetas, y dos estrellas de neutrones que le roban gas a su compañera; los haces y la velocidad a la que se los ve girar son del juego (**).
- **Clases de estrellas** (`src/stellar.js`): enanas marrones, blancas y rojas, estrellas recién nacidas, cefeidas, de carbono, Wolf-Rayet, hipergigantes, novas y más, con ejemplos reales. El resto del catálogo se clasifica por su tipo espectral.
- **Supernovas** (`src/supernova.js`, `src/novaView.js`): explota una cada unas 6 horas de juego en un lugar de la galaxia. Crece, se apaga durante meses y de cerca se ve la nube en expansión. En la realidad hay una o dos por siglo (**).
- **Astros peligrosos** (`src/hazard.js`): cerca de un agujero negro, un púlsar, una estrella azul o una supernova la nave avisa y, en el límite, se aparta sola.
- **Rocas en el camino** (`src/rocks.js`, `src/rockView.js`): en viaje hay rocas cerca de la ruta. Se ven desde lejos y siguen a la vista después de pasarlas. SpaceMaps las marca hasta 80 segundos antes y la alarma suena a los 15. El piloto automático las esquiva; a mano se corre la nave con A, D, Espacio y C. Un golpe lastima el casco, puede abrir un agujero por donde se va el oxígeno y romper algo más. Son mucho más frecuentes y se ven venir más lento que en la realidad (**).

En el buscador del mapa se los encuentra por tipo: «agujero negro», «enana marrón», «cefeida», «púlsar».

### Sonido y pantalla

- **YouTube a bordo** (`src/tube.js`): el reproductor oficial. En la pestaña Video de la computadora ocupa toda la pantalla, en un monitor de la cabina se maneja tocándolo, sentado o a pie, y si no mirás ninguno Nova lo muestra en chico, con el tamaño que elijas en Opciones. Abre listas públicas o no listadas de YouTube y YouTube Music. Recién se conecta con YouTube cuando la persona pone una lista. La tecla de reproducir y pausar del teclado lo pausa y lo retoma. En la sección YouTube de Opciones se pueden guardar hasta 20 listas o videos en favoritas, las mismas que Nova guarda si se lo pedís.
- **Sonido** (`src/audio.js`): propulsor, pasos y construcción, generados por el juego. La música de fondo y las emisoras de radio son archivos que se agregan en `src/musica` (ver `src/musica/LEEME.md`).
- **Pantalla y mouse**: sentado, el mouse mueve la cabeza; sosteniendo el clic gira la nave (en tierra no, y un clic corto solo toca pantallas y botones). [Y] hace lo que pide el botón de la misión. El juego entra en pantalla completa con el primer clic (F11 la cambia) y el mouse queda anclado. Esc cierra lo abierto o abre las opciones encima del juego.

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
| `src/flagView.js` | Bandera y baliza de visita en Marte |
| `src/insertion.js` | Freno de seguridad y puesta en órbita a mano |
| `src/monitor.js` | Lector de mano, monitores de la cabina y radio táctil |
| `src/audio.js`, `src/music.js` | Efectos de sonido, y música y radio con archivos propios |
| `src/resources.js` | Recursos de cada mundo, vetas y escáner |
| `src/fleet.js`, `src/droneView.js`, `src/mineView.js` | Sondas: tiempos, viajes y modelo; la perforadora con su tubo |
| `src/works.js` | Producción de las máquinas de la nave, mejoras y etapas del motor estelar |
| `src/sources.js` | De dónde sale cada material, para qué sirve y cuánto cuesta cada cosa |
| `src/faults.js` | Averías, golpes y arreglos |
| `src/rocks.js`, `src/rockView.js` | Rocas en la trayectoria: simulación, esquive y dibujo |
| `src/companions.js` | Estrellas dobles, púlsares y agujeros negros: datos y órbitas |
| `src/stellar.js` | Clases de estrellas y ejemplos reales |
| `src/spacemaps.js`, `src/spacemapsView.js` | SpaceMaps: ruta, desvíos, órbitas y rocas; su dibujo en la cabina |
| `src/holeView.js` | Dibujo de agujeros negros y discos de gas |
| `src/hazard.js` | Alerta y desvío cerca de astros peligrosos |
| `src/supernova.js`, `src/novaView.js` | Supernovas: cuándo, cuánto brillan y cómo se ven |
| `src/tube.js` | Reproductor de YouTube en el monitor, la computadora y el recuadro de Nova |
| `src/talk.js`, `src/talkView.js`, `src/novaFace.js` | Nova: textos, orden de los mensajes, boca y antena de la sonda perdida; su recuadro; su cara |
| `src/chat.js`, `src/novaTools.js` | Chat con Nova: conversación, instrucciones, propuestas y consultas al juego |
| `server/nova.js`, `vite.config.js` | Servicio del chat: guarda las claves y habla con la IA y YouTube; Vite lo atiende en desarrollo |
| `src/update.js` | Aviso de versión nueva en el sitio publicado |
| `server/worker.js`, `wrangler.jsonc` | Publicación en Cloudflare: el juego y el servicio del chat |
| `src/crash.js` | Aterrizaje forzoso en la Luna, con el que empieza la historia |
| `src/rescueView.js` | El robot Ñandú y su cohete roto en Marte |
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
| `src/catalog.js` | Carga y búsqueda en el catálogo de estrellas |
| `src/cursor.js`, `src/solid.js`, `src/timescale.js` | Cursor propio en pantalla completa, qué mundos tienen suelo, y ritmo de trabajo y control de tiempo del Mapa |
| `src/format.js`, `src/util.js` | Textos de distancias y tiempos, y cuentas compartidas |
| `src/core.test.js`, `src/droneView.test.js`, `src/talk.test.js` | Pruebas automáticas |

## Real y simulado

**Real:** 109.401 estrellas de HYG y 3.939 estrellas con planetas agregadas desde NASA; 6.453 exoplanetas (tamaño, órbita y
temperatura; lo que falta se estima); Sol, 14 planetas y planetas enanos y 22 lunas; 17.274 asteroides y objetos
transneptunianos con H < 13; 1.183 cometas; mapas de 18 mundos; posición, tamaño e inclinación de 12 galaxias;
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
