# DERIVA: auditoría de interfaz y calidad de vida

**Cómo leerlo.** **[visto]** = lo comprobé jugando en la copia fija (puerto 5181). **[código]** = lo deduzco de leer el código. No toqué ningún archivo del proyecto.

La copia es una versión a mitad de camino. Mientras la probaba, el código siguió cambiando. Esto ya está escrito en el código nuevo y **no lo cuento** entre las 40:
- Sacar el botón "Viajar" cuando ya estás en ese mundo.
- Renombrar "Viajar" a "Acercar" en el mapa.
- "Volver a tu nave" en el mapa.
- Tiempo, combustible y oxígeno estimados antes de viajar.
- La casilla de oxígeno automático.
- Subir solo a la órbita al despegar.

## 1) Resumen

1. **Lo mejor:** el armado en la Luna se entiende y se ve la nave crecer pieza por pieza. La cabina con el astronauta, los textos claros en español y las fichas con datos reales también están muy bien.
2. El recorrido completo funciona: armar, despegar, ir a Marte, montar el puesto, volver y entregar. Lo hice de punta a punta.
3. **Problema 1:** abrir el Mapa o el Menú en pleno viaje apaga el piloto automático sin avisar. El Mapa además te cambia el destino.
4. **Problema 2:** sobre suelo claro casi no se leen los datos. En la Luna de día el contraste baja a 1,1–1,6, cuando lo recomendable es 4,5 o más.
5. **Problema 3:** el juego puede dejarte mal parado sin explicarlo. "Saltar" al empezar te deja en órbita sin motor, "Pedir rescate" actúa al primer clic, y al volver a Marte caés lejísimos de tu puesto.

## 2) Hallazgos por pantalla

**Menú principal [visto]**
- El título "DERIVA" sale a 26 px, y el diseño pide entre 58 y 112 px. Pasa solo en la versión armada para publicar: al compactar el estilo, esa línea queda inválida. Le va a pasar a los jugadores.
- "Dónde estás" casi no se lee sobre la Luna iluminada.

**Elegir nave**
- El botón dice "Despegar", pero lleva al armado. [visto]
- Las dos casillas quedan pegadas en un mismo renglón. [visto]
- Muestra "Velocidad" distinta por nave, pero en la historia el tope es el mismo para todas (5.000 km/s). No muestra bodega, combustible ni oxígeno, que sí cambian mucho: la bodega es de 6, 40 o 300 t. [código]
- "Cambiar de nave" está en el menú de pausa aunque estés en pleno viaje. [visto; no confirmé el cambio]

**Ayuda [visto]**
- Se abre desplazada hasta el final, en los créditos. Hay que subir para ver los controles.
- Son 27 renglones de una sola vez.
- Falta la tecla N.

**Empezar partida [visto]**
- Aparece una pantalla negra con "Saltar" ya seleccionado. Apreté Enter ahí y quedé en órbita, sin motor, combustible ni oxígeno.
- El aviso manda a "Pedí rescate desde Gestión", pero ahí ese botón no estaba. Se sale armando la nave en el espacio.

**Tutorial de armado [visto]**
- Con teclado no se puede: Tab no recorre los botones, cambia el destino a escondidas. Me pasó de Marte a Júpiter.
- Al terminar, el cartel decía "G te lleva a Marte" con Júpiter marcado.

**Despegue [visto]**
- Las bandas negras de cine tapan la mitad de abajo de las pantallas de la cabina.
- El cartel del destino se dibuja encima del tablero.

**Vuelo y órbita [visto]**
- Luna–Marte tardó unos 6 min 45 s, sin nada que hacer.
- Hay unos 26 textos en pantalla, más los nombres de astros.
- En la cabina no figura si estás en órbita o con piloto automático.
- Los nombres de estrellas se dibujan sobre las pantallas de la cabina.
- La cabina mostró dos distancias a la Tierra a la vez: 5.428 km y 11.799 km. Una mide hasta el suelo y la otra hasta el centro.

**Aviso de peligro**
- Es el mismo texto blanco chico que cualquier consejo. [visto]
- La cabina ya tiene dibujado un cartel rojo de alerta, pero nadie lo enciende. [código]
- Amenaza con estrellarte, pero la computadora frena sola y no pasa nada. [visto]
- También apareció con el piloto automático manejando. [visto]

**Marte y el puesto [visto]**
- Instalar el equipo inicial lleva 5 clics, uno por máquina.
- El botón de construir dice solo "60 kg".
- Un depósito lleno figura como "estable".
- La letra de producción mide 10,8 px.
- Al volver bajé a **1.468 km del puesto**. No había nada a la vista ni marca, y aun así pude cargar 2,5 t.
- La entrega en la Luna valió fuera de la base y la carga siguió en la bodega.

**Gestión [visto]**
- "Cabina" repite los mismos datos que "Nave".
- "Pedir rescate" está a 6 px de "Extraer hielo". Un clic y ya estás en la Luna, sin carga.

**Mapa y sus 6 escalas [visto]**
- "Distancia desde vos" mide desde la cámara. En la escala de estrellas decía "Sol: 28 años luz" con la nave orbitando la Tierra.
- "← Volver a Sol" se repite sin aclarar a qué vista vuelve.
- El buscador no dice nada si no encuentra resultados.
- Con la barra de tiempo pasaron 3 meses y la nave no gastó oxígeno. "Hoy" hizo retroceder la fecha de abril de 2027 a diciembre de 2026.

**Pausa y continuar [visto]**
- La partida guardada volvió bien: nave, puesto y carga.
- "En pausa" es un texto chico en una esquina.

**Contraste medido [visto]** (recomendable: 4,5)

| Lugar | Texto gris | Texto naranja | Texto principal |
|---|---|---|---|
| Panel oscuro | 6,4 | – | – |
| Suelo de Marte | 2,1 | 3,4–4,2 | 5,2 |
| Luna de día | 1,5 | 1,2 | 1,6 |

Los nombres atenuados del mapa rondan 1,8–2,5 (calculado).

**Tamaños [visto]**
- Los botones comunes miden 31 px de alto. Para el dedo se recomiendan 44.
- La casilla del puesto mide 13 px.

**Ventanas**
- A 860x800, el objetivo se mete debajo de la ficha. [visto]
- A 375x812 se pisan velocidad, fecha, barra de tiempo y consejos. El objetivo queda detrás de los botones, y "Volver" tapa la lista de escalas. [visto]
- En celular no hay forma de acelerar ni de acercar el mapa con dos dedos. [código]

## 3) Las 40 mejoras, por prioridad

**Lo primero**

1. **[Calidad de vida] No cortar el viaje al abrir Mapa o Menú.** El piloto automático sigue, o se reanuda al volver. Hoy mirar el mapa te deja a la deriva. *Impacto alto · esfuerzo medio*
2. **[Mapa] Respetar el destino elegido.** Abrir el mapa no debería cambiarlo: yo iba a Marte, volví y G me llevaba al Sol. *Alto · chico*
3. **[HUD] Fondo oscuro suave detrás de velocidad, tanques, objetivo y fecha.** Se leerían también en la Luna y en Marte. *Alto · chico*
4. **[Menús] Arreglar "Saltar" durante la preparación.** Ocultarlo hasta que empiece la película, o que lleve al armado. Evita arrancar roto. *Alto · chico*
5. **[Gestión] Confirmar "Pedir rescate" y alejarlo del botón de extraer.** Debería decir qué perdés y cuántos días pasan. *Alto · chico*
6. **[Calidad de vida] Aterrizar junto a tu puesto.** Que el descenso automático en Marte lo busque, y en la Luna la base. Volver tiene que sentirse como volver a casa. *Alto · medio*
7. **[HUD] Alerta de peligro de verdad.** Roja, grande y en el centro, usando el cartel que la cabina ya tiene. Sin falsas alarmas con el piloto automático. *Alto · chico*
8. **[Accesibilidad] Que Tab recorra los botones en Gestión.** Hoy el tutorial no se puede completar sin mouse. *Alto · chico*
9. **[Calidad de vida] Dejar Marte fijo como destino durante el tutorial**, o avisar bien visible si cambia. Evita que un toque te mande a Júpiter. *Alto · chico*
10. **[Móvil] Rearmar la pantalla de vuelo para celular.** Velocidad y tanques arriba, acciones abajo, tiempo plegado. Hoy se pisan cinco bloques. *Alto · grande*

**Lo que más mejora la partida**

11. **[Calidad de vida] Darle algo al viaje largo.** Un botón "Adelantar hasta la llegada", que se corte solo si falta oxígeno o combustible. Son casi 7 minutos quietos. *Alto · medio*
12. **[Menús] Abrir la ayuda desde arriba y separarla en pestañas** (Pilotar, Mapa, Gestión, Datos). Hoy abre en los créditos. *Alto · chico*
13. **[HUD] Panel de misión con pasos tildados** y un botón que lleve al lugar correcto. La línea naranja actual se pierde y sigue diciendo "abrí Gestión" cuando ya la abriste. *Alto · medio*
14. **[Mapa] Medir "Distancia desde vos" desde la nave**, y mostrar aparte la distancia de la vista. Hoy el dato engaña. *Alto · chico*
15. **[Gestión] Avisos del puesto a distancia.** "Hielo lleno", "falta energía", visibles desde cualquier pantalla. Es la base de un juego de automatización. *Alto · medio*
16. **[Gestión] Un solo cartel que explique qué frena la producción y cómo resolverlo.** Por ejemplo: "Regolito lleno: construí un depósito o cargalo". Hoy dice "estable" y hay que revisar máquina por máquina. *Alto · medio*
17. **[HUD] Estado de vuelo dentro de la cabina.** "En órbita", "Piloto automático, 5 min", "Descenso". Hoy desaparece al pasar a primera persona. *Alto · chico*
18. **[HUD] Combustible y oxígeno con número y "¿alcanza para volver?".** Dos rayitas no permiten decidir. *Alto · medio*
19. **[Menús] Arreglar el título "DERIVA" en la versión publicada.** Es la primera impresión. *Medio · chico*
20. **[Calidad de vida] Que "Hoy" no haga retroceder la historia** y que el tiempo acelerado cueste lo mismo en el mapa que en la nave. Si no, las reglas se contradicen. *Medio · medio*

**Claridad y comodidad**

21. **[Gestión] "Instalar todo" para el equipo inicial**, en el orden correcto. Pasa de 5 clics a 1. *Medio · chico*
22. **[Gestión] Botones que digan la acción:** "Construir · 60 kg", y al estar bloqueados "Te faltan 36 kg". *Medio · chico*
23. **[Gestión] Mostrar el efecto antes de construir.** "Vas a usar 520 de 400 kW" evita quedarte sin energía justo al seguir el tutorial. *Medio · medio*
24. **[Gestión] Cargar eligiendo cantidad y poder descargar.** Hoy es todo o nada, y la entrega en la Luna no vacía la bodega. *Medio · medio*
25. **[Gestión] Darle a "Cabina" contenido propio**, como piloto, soporte vital y vista libre. Hoy repite "Nave". *Medio · medio*
26. **[Menús] Datos útiles al elegir nave:** bodega, combustible, autonomía de oxígeno. Sacar la "Velocidad" que en la historia no cambia nada. *Medio · chico*
27. **[Menús] Cambiar "Despegar" por "Empezar"** y poner cada casilla en su renglón, con "Historia" y "Exploración libre" como dos opciones claras. *Medio · chico*
28. **[Calidad de vida] Varias partidas guardadas y copia a un archivo.** Hoy hay una sola: empezar de nuevo la pisa y borrar los datos del navegador la pierde. *Medio · medio*
29. **[HUD] Consejos que aparezcan una vez, en el momento justo.** Hoy la misma línea con cinco controles sale cada vez que volvés a la nave. *Medio · medio*
30. **[HUD] Que nombres y marcadores no se dibujen sobre los tableros ni los textos.** Pasa en la cabina, en la película y arriba de todo. *Medio · medio*
31. **[HUD] Una sola forma de medir distancias a un mundo**, siempre hasta el suelo. Evita los 5.428 y 11.799 km a la vez. *Medio · chico*
32. **[HUD] Pausa bien visible:** cartel grande al centro y pantalla apenas atenuada. *Medio · chico*
33. **[HUD] Explicar la barra de tiempo.** En vuelo se ve gris sin motivo. Reemplazarla ahí por "El viaje maneja el reloj". *Medio · chico*
34. **[Mapa] Buscador que responda siempre:** "No encontramos eso", destinos frecuentes al abrirlo y búsquedas recientes. *Medio · chico*
35. **[Mapa] Dibujar la ruta** entre la nave y el destino, y marcar tu puesto y la base con un ícono propio. *Medio · medio*

**Accesibilidad y pulido**

36. **[Accesibilidad] Tamaño de interfaz en Ajustes** (normal, grande, muy grande) y un mínimo de 12 px. Hoy la producción se lee a 10,8. *Medio · medio*
37. **[Accesibilidad] Opción "menos movimiento" en Ajustes.** Que también acorte los vuelos de cámara del mapa y el despegue. Hoy solo quita el temblor, y solo si el sistema lo pide. *Medio · medio*
38. **[Accesibilidad] Teclas configurables.** Espacio debería activar el botón seleccionado: en el mapa no lo hace. *Medio · medio*
39. **[Móvil] Controles táctiles de vuelo y mapa:** acelerar, frenar, acercar con dos dedos, botones de 44 px. Sin eso, en el celular solo se puede mirar y usar el piloto automático. *Medio · grande*
40. **[Calidad de vida] Sonidos básicos con control de volumen:** motor, alerta, máquina instalada, llegada. Hoy no hay ninguno, y ayudarían a enterarte sin mirar. *Medio · grande*

**Si hubiera que elegir una sola tanda:** de la 1 a la 5, la 7, la 8 y la 9. Casi todas son cambios chicos y sacan los peores tropiezos.

## 4) Qué no pude probar

- **Fluidez y tiempos reales.** El navegador estaba oculto y adelanté la simulación por código. Los minutos de viaje son del reloj del juego. Tampoco sé cuánto dura de verdad la pantalla negra del inicio.
- **Mouse capturado.** Probé el vuelo a mano con teclas simuladas, así que no evalué cómo se siente el giro.
- **Celular real.** Solo simulé el tamaño de pantalla, sin dedos.
- **Movimiento reducido y lector de pantalla.** Lo que digo sale del código.
- **Hornero, Cóndor y exploración libre.** No los jugué. Tampoco llegué a quedarme sin oxígeno o sin combustible durante un viaje.
- **La versión más nueva del código.** La leí en parte, pero no la jugué. Conviene repasar los puntos 2, 13 y 18 cuando esté lista.
