# Banco de pruebas de rendimiento

Meta: **5 ms de mediana por cuadro y ningún cuadro sobre 16,7 ms**, a 1440×810 y calidad alta.

## Uso

```
npm run bench                       # abre el banco (levanta Vite si hace falta)
npm run bench -- ver                # solo muestra la dirección
npm run bench -- recibir            # guarda como base lo que mande el botón «Guardar como base»
npm run bench -- base bench.json    # lo mismo, desde un informe exportado
```

En `http://localhost:5173/tools/bench/`:

| Parámetro | Efecto |
|---|---|
| `?escenario=todo` | Corre todo y busca fugas (de uno a tres minutos, según lo cargada que esté la máquina) |
| `?escenario=tierra,luna` | Corre solo esos (los nombres están en `escenarios.js`) |
| `?probar=tierra` | Quita elementos de a uno (terreno, estrellas, etiquetas…) y dice cuánto ahorra cada uno, con su error |
| `?probar=tierra&mejoras` | Igual, con las mejoras propuestas de `mejoras.js`, aplicadas solo en memoria |
| `&lastre=3` | Suma 3 ms a cada cuadro, para comprobar que el banco detecta una regresión |
| `&real` | Un cuadro por refresco de pantalla, como jugando. Más lento de correr |
| `&dpr=2`, `&calidad=media` | Otra densidad de píxeles u otra calidad (no comparables con la base) |

Para revisar un cambio: correr todo y mirar la última columna. Marca una regresión si algo empeora más que el ruido normal
(las reglas están en `estadistica.js`).

### Guardar la base

1. Cerrar otras pestañas del juego y programas que usen la placa de video. No editar `src/` durante la corrida: Vite recarga la página.
2. Abrir `?escenario=todo` y esperar «Listo». El juego siempre se dibuja a 1440×810, sin importar el tamaño de la ventana.
3. En una terminal, `npm run bench -- recibir`; en la página, «Guardar como base». Escribe `tools/bench/baseline.json`.
4. Correr todo otra vez sin cambiar nada: debería decir casi todo «Igual». Si no, la máquina no estaba tranquila.

Si la placa estaba ocupada, la página lo avisa y el comando rechaza el informe (se puede forzar agregando `igual` al final).

## Qué mide

- **Cuadro completo** (mediana, p95, p99, máximo): desde que empieza el cuadro hasta que la GPU lo termina. CPU y GPU van una detrás
  de la otra, así que es más exigente que jugar, donde se superponen.
- **CPU**: simulación, dibujo, interfaz y maquetado. **GPU**: reloj propio de la placa (`EXT_disjoint_timer_query_webgl2`);
  si el navegador no lo tiene, es la espera de `readPixels`, y la página lo aclara.
- **Peores cuadros**: cuándo ocurrieron y qué apareció por primera vez en ellos (programas, texturas, geometrías, celdas de terreno).
- **Primer uso**: el peor cuadro del calentamiento, que no entra en las demás columnas.
- **Basura** (`basuraKB` en el JSON): memoria nueva de JavaScript por cuadro, aproximada.
- Dibujos, triángulos, recursos de la GPU y memoria. En el JSON, `partes` da los ms de CPU por cuadro de cada función.

El juego corre en un iframe, sin tocar `src/`: el banco lo avanza cuadro por cuadro con fecha, posición y paso fijos. Usa un almacenamiento
en memoria, así que **nunca lee ni escribe la partida ni los ajustes guardados**.

## Límites

- No incluye lo que hace el navegador después del cuadro (pintar textos y componer la página).
- El tiempo simulado va más rápido que el real en la cinemática, el descenso y los viajes: las celdas de terreno llegan más
  apretadas que jugando. Con `&real` llegan a su ritmo.
- La primera compilación de shaders de la vida del navegador es más lenta que las siguientes, que salen de su caché.
- La base vale solo para la misma placa, tamaño y calidad.
- `mejoras.js` depende de los shaders actuales: borrar cada mejora cuando se implemente.
- La memoria es la de toda la pestaña y el navegador la redondea; sirve para ver tendencias.
