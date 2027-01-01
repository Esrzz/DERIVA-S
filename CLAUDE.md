# DERIVA
Juego espacial, JS + three + Vite. Mapa de archivos: tabla de README.md (buscar ahí con grep, no leerlo entero).

- Textos y comentarios en español rioplatense simple; identificadores en inglés.
- Fichas: `(*)` estimado, `(**)` inventado. No usar datos de Gaia (licencia).
- Meta: 7 ms/cuadro a 1600×900. No crear objetos en el bucle.
- Lógica en módulos sin gráficos (con test); dibujo en `*View.js`; `main.js` une.
- Reloj 1:1 siempre. `ship.warp` multiplica el motor, no el tiempo (mostrar `ship.fast`). Máquinas, sondas y oxígeno: `WORK` (`timescale.js`).
- km y s. Posiciones en `UPos`: restar con `a.sub(b, vec)`, nunca absolutas en `Vector3`. Cámara en el origen.
- Shaders propios: `VERT`, `FRAG_HEAD` y `#include <logdepthbuf_fragment>` (`bodies.js`).
- Estrellas nuevas: al final del catálogo (`extendCatalog`); las partidas guardan índices.
- Distancias de órbita y aterrizaje: solo desde `rules.js`.
- Abrir o cerrar la computadora no debe tocar pantalla completa ni captura del mouse.
- `public/data` y `public/relief` se generan con `tools/*.py`.
- Repo público: no subir audio de `src/musica`, salvo las copias `.m4a` nombradas en `.gitignore`.
- No editar `src/` con una prueba de navegador corriendo (recarga). En dev, `window.deriva` expone el estado.
- `main.js` e `interior.js` pesan 150 KB: grep y leer por partes. Algunos archivos usan CRLF.
- Al terminar: `npm test`, `npm run build`, verlo en el juego; si cambió lo jugable, ayuda (`hud.js`) y README.
- Siempre antes de cambiar algo: commit y push de lo que haya.
- Al terminar: commit, push y `npm run publicar` (compila y hace `wrangler deploy` en Cloudflare). Sube lo que haya en la carpeta, esté commiteado o no.
