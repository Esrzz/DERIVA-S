// Interfaz: etiquetas sobre los objetos, buscador, ficha y tiempo.
import * as THREE from 'three';
import { describe } from './facts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const POOL = 120;

export class Labels {
  constructor(onPick) {
    this.pool = Array.from({ length: POOL }, () => {
      const el = document.createElement('div');
      el.className = 'lb'; el.hidden = true;
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (el.target) onPick(el.target); });
      $('labels').append(el);
      return el;
    });
  }
  /** Círculos que marcan los elementos de la escala actual */
  marks = Array.from({ length: POOL }, () => {
    const el = document.createElement('i');
    el.className = 'mk'; el.hidden = true;
    $('labels').append(el);
    return el;
  });

  /** items: {target, name, cls, pri, view: Vector3 respecto de la cámara, px} · occluders: cuerpos con disco visible */
  update(items, camera, w, h, occluders, selected) {
    const inv = camera.quaternion.clone().invert(), f = h / 2 / Math.tan(camera.fov * Math.PI / 360);
    const placed = [], v = new THREE.Vector3();
    items.sort((a, b) => b.pri - a.pri);
    let n = 0, m = 0;
    for (const it of items) {
      if (n >= POOL) break;
      v.copy(it.view).applyQuaternion(inv);
      if (v.z >= 0) continue;
      const x = w / 2 + (v.x / -v.z) * f, y = h / 2 - (v.y / -v.z) * f;
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      if ((it.px || 0) > h * 0.7) continue;
      const D = it.view.length();
      if (occluders.some((o) => o !== it.target && o.dist < D && (() => {
        const t = o.view.dot(it.view) / D;
        return t > 0 && o.view.lengthSq() - t * t < o.radius * o.radius;
      })())) continue;
      if (it.hl && (it.px || 0) < 14 && m < POOL) { // se marca aunque el nombre no entre
        const el = this.marks[m++];
        el.hidden = false;
        el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      }
      const off = Math.min((it.px || 0) * 0.72, h * 0.3) + (it.hl ? 9 : 6), bw = it.name.length * (it.hl ? 7.2 : 6.6) + 8, box = [x + off, y - off - 9, x + off + bw, y - off + 8];
      if (placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) continue;
      placed.push(box);
      const el = this.pool[n++], cls = `lb ${it.cls}${it.target === selected ? ' sel' : ''}`;
      if (el.className !== cls) el.className = cls;
      if (el.text !== it.name) el.textContent = el.text = it.name;
      el.target = it.target;
      el.hidden = false;
      el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`;
    }
    for (; n < POOL; n++) this.pool[n].hidden = true;
    for (; m < POOL; m++) this.marks[m].hidden = true;
  }
}

const FLAGS = { e: ['(*)', 'Estimado o calculado a partir de otros datos'], g: ['(**)', 'Generado por el juego'] };

export function renderInfo(t, cat, actions) {
  const box = $('info');
  box.hidden = !t || t.kind === 'ship';
  if (box.hidden) return;
  const { type, text, src, gen, groups } = describe(t, cat), used = new Set();
  const row = ([k, v, f]) => { if (f) used.add(f); return `<dt>${esc(k)}</dt><dd>${esc(v)}${f ? ` <abbr title="${FLAGS[f][1]}">${FLAGS[f][0]}</abbr>` : ''}</dd>`; };
  const body = groups.map(([title, rows]) => `<h3>${esc(title)}</h3><dl>${rows.map(row).join('')}</dl>`).join('');
  box.innerHTML = `<h2>${esc(t.name)}</h2><div class="kind">${esc(type)}</div><div class="acts"></div><p>${esc(text)}</p>
    <dl><dt>Distancia desde vos</dt><dd id="tdist"></dd></dl>${body}
    <div class="src${gen ? ' gen' : ''}">${esc(src)}</div>${[...used].sort().map((f) => `<div class="legend">${FLAGS[f][0]} ${FLAGS[f][1]}</div>`).join('')}`;
  box.scrollTop = 0;
  for (const [label, fn, main] of actions) {
    const b = document.createElement('button');
    b.textContent = label;
    if (main) b.className = 'on';
    b.onclick = () => { b.blur(); fn(); };
    box.querySelector('.acts').append(b);
  }
}

export function setupSearch(find, onPick) {
  const q = $('q'), ul = $('results');
  let list = [], sel = 0;
  const draw = () => {
    ul.hidden = !list.length;
    ul.innerHTML = list.map((r, i) => `<li class="${i === sel ? 'sel' : ''}" data-i="${i}"><span>${esc(r.name)}</span><small>${esc(r.note)}</small></li>`).join('');
  };
  const close = () => { list = []; draw(); q.value = ''; q.blur(); };
  const pick = (i) => { const r = list[i]; close(); if (r) onPick(r); };
  q.addEventListener('input', () => { list = q.value.trim().length > 1 ? find(q.value.trim().toLowerCase()) : []; sel = 0; draw(); });
  q.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') pick(sel);
    else if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel = (sel + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % (list.length || 1); draw(); e.preventDefault(); }
  });
  q.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; }, 150));
  ul.addEventListener('pointerdown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
}

export const HELP = `
  <h2>DERIVA</h2>
  <p>Nova, la IA de la nave, está siempre arriba a la izquierda. Te guía en cada paso, lee los mensajes que llegan y te muestra el video si tenés uno puesto. <kbd>Enter</kbd> o un clic pasan el mensaje. Cuando no está hablando, un clic en Nova abre las opciones, igual que <kbd>Esc</kbd>. Los datos curiosos y los comentarios se apagan en Opciones.</p>
  <p>[Ñ] abre el chat con Nova. Le podés preguntar distancias, datos de un mundo, cómo está la nave o qué tecla usar, y pedirle que viaje, aterrice, despegue o busque música. Para lo importante primero pregunta: [Y] acepta, y podés contestar «no» o seguir escribiendo. Con una lista de música muestra el enlace para copiar (<kbd>Ctrl</kbd> <kbd>C</kbd>). <kbd>Enter</kbd> envía y cierra el chat, y Nova contesta cuando termina de pensar (en la pestaña Nova queda abierto). <kbd>Esc</kbd> cierra sin enviar. Mientras Nova habla, el chat espera. La charla entera queda en la computadora ([M]), en la pestaña Nova, donde también podés escribir, y se ve en un monitor de la cabina. Las tuberías, las construcciones, los arreglos, las sondas y el Ñandú quedan en tus manos, igual que volar hasta tu primera órbita. El chat necesita internet: lo que escribís y los datos de tu partida que hacen falta para contestar van al servicio de inteligencia artificial, y las búsquedas de música, a YouTube.</p>
  <p>SpaceMaps muestra tu nave, el destino, la ruta más rápida con su tiempo y lo que hay en el camino: rocas, órbitas y desvíos. En viaje se ve en 3D, desde atrás de la nave: el poste de cada roca llega hasta el plano de la ruta y muestra si viene por arriba o por abajo.</p>
  <h3>A pie, por la nave</h3>
  <dl><dt>[W] [A] [S] [D]</dt><dd>Caminar. [Shift] corre. El mouse mira: queda anclado mientras jugás</dd>
  <dt>[F]</dt><dd>Usar lo que tenés enfrente: sentarte a pilotar, la computadora, una máquina, o ampliar la nave desde una pared exterior</dd>
  <dt>[B]</dt><dd>Construir. <kbd>1</kbd> a <kbd>9</kbd> o la rueda eligen; clic coloca; [R] gira; clic derecho cancela. Con un tubo o un caño en la mano, la rueda elige el alto y [Q] [E] cambian de herramienta. Mover muda una máquina, y la llave de paso corta o abre una línea</dd></dl>
  <p>Los cables se tienden solos por el piso, las paredes o el techo. A vos te tocan los tubos (sólidos) y los caños (gases): un clic al principio y otro al final.</p>
  <p>Las sondas descargan en el módulo de sonda. Un tubo desde la boca de descarga lleva todo al depósito, y otro tubo une el depósito con el electrolizador, la fundidora y las demás máquinas. Lo que está en el módulo todavía no se puede usar. Más depósitos dan más lugar. Un caño lleva un solo gas. Las escaleras suman un piso arriba o abajo, y las líneas pasan por su hueco.</p>
  <p>El lector de mano mide lo que mirás: cuánto trabaja una máquina, cuánto pasa por una línea, o el aire, la temperatura y la energía de la nave.</p>
  <p>Cada máquina da calor: si la nave pasa de 45 °C trabajan menos, y a 60 °C se paran. Los radiadores se agregan a cada sala desde el plano. Con el uso se queman cables, se atascan tubos y se tapan filtros: una marca roja te lleva hasta la avería y [F] la arregla. Con repuestos queda bien; sin ellos dura poco.</p>
  <h3>Minerales y combustible</h3>
  <p>Desde la órbita, el escáner de la computadora barre el mundo y marca las vetas (**). Ahí bajan las sondas, y cada veta se agota. La fundidora saca metal, titanio, silicio o azufre según el mineral; el taller hace placas, circuitos y bobinas; la impresora, repuestos. El separador saca deuterio del hielo (**) y lo manda al tanque por caño, o al depósito. Con helio-3 de la Luna o de los planetas gigantes rinde más.</p>
  <p>Si las salas quedan más pesadas de un lado, los motores del otro bajan la potencia y la proa se va sola al acelerar. El plano de la computadora lo muestra en la vista Peso; las otras vistas filtran energía, tubos, caños o calor.</p>
  <h3>Pilotar</h3>
  <dl><dt>[W] [A] [S] [D]</dt><dd>Acelerar, frenar ([S]) y corregir hacia los costados. Al soltar, seguís por inercia</dd>
  <dt>[Espacio] [C]</dt><dd>Subir y bajar</dd><dt>[Q] [E]</dt><dd>Rolar</dd><dt>[W] [W]</dt><dd>Dos toques dejan el motor fijo</dd><dt>[Shift]</dt><dd>Doble aceleración</dd><dt><kbd>Rueda</kbd></dt><dd>Potencia del motor</dd>
  <dt>[R]</dt><dd>Apuntar al destino</dd><dt>[G]</dt><dd>Prender o apagar el piloto automático. Mientras vuela solo, los mandos no responden; [Shift] empuja el doble. En la historia se desbloquea con tu primera órbita a mano en Marte</dd><dt>[X]</dt><dd>Aterrizar o despegar</dd>
  <dt>[T] [Tab]</dt><dd>Marcar lo que está en la mira, o pasar al siguiente destino</dd><dt>[V]</dt><dd>Primera o tercera persona</dd><dt>[H]</dt><dd>Asistencia. Apagada, caés con la gravedad real</dd><dt>[F]</dt><dd>Levantarte del asiento. La nave sigue su viaje</dd><dt><kbd>Mouse</kbd></dt><dd>Mover la cabeza. Si sostenés el clic, girás la nave, salvo en tierra; el botón se elige en Ajustes</dd><dt>[Y]</dt><dd>Hacer lo que pide el botón de la misión, sin soltar el mouse</dd><dt>[Z]</dt><dd>Volver a mirar al frente</dd><dt>[K] [U]</dt><dd>Prender la radio y cambiar de emisora, si agregaste música. También se toca su pantalla, a la derecha del tablero</dd><dt><kbd>Clic</kbd></dt><dd>Un clic corto toca lo que tenés en la mira. Sobre un monitor del costado, cambia lo que muestra. Movés la cabeza hasta apuntarle</dd><dt><kbd>Flechas</kbd></dt><dd>Girar sin mouse</dd></dl>
  <p>Si te acercás demasiado a un mundo volando a mano, la nave frena sola y queda quieta: hay que ponerse en órbita, a mano o con [G]. El tiempo corre siempre igual que afuera: una vuelta a Marte lleva más de dos horas, como en la realidad. Para que los viajes sean cortos, lejos de los mundos el motor se multiplica hasta 600 veces (**) y pasás la velocidad de la luz; cerca vuelve a la normalidad. El consumo sigue la ecuación del cohete. Las máquinas, las sondas y el oxígeno van a un ritmo propio, más rápido que el real (**).</p>
  <p>En viaje pueden aparecer rocas de frente (**). SpaceMaps, la pantalla del medio de la cabina, las marca en la ruta hasta 80 segundos antes, con el desvío. La alarma suena a los 15 y el piloto automático las esquiva solo. A mano, corré la nave con [A], [D], [Espacio] o [C]. Un golpe lastima el casco y puede abrir un agujero: se va el oxígeno hasta que lo tapes a pie. El casco se repara desde la computadora, con metal, o gratis en la base de la Luna.</p>
  <p>Si sale una versión nueva mientras jugás, aparece un aviso abajo: tocá Recargar (o F5) y seguís con tu partida. En Opciones, los ajustes están por secciones. Para ver YouTube, pegá en la sección YouTube el enlace de una lista pública o no listada de YouTube o YouTube Music. En la pestaña Video de la computadora ocupa toda la pantalla, y también se ve en un monitor de la cabina. Cuando no mirás ninguno de los dos, Nova te lo muestra en chico, y el tamaño se elige en Opciones. Apuntale al monitor, sentado o a pie, y aparecen los botones para tocarlos. También sirven la radio y la tecla de reproducir y pausar del teclado. Con «Guardar en favoritas» podés tener hasta 20 listas o videos, con el nombre que quieras: tocá el nombre para ponerlo y la cruz para borrarlo.</p>
  <p>Muchas estrellas giran de a dos: elegí una en el mapa y tocá «Ver las dos estrellas». Buscá por tipo: «agujero negro», «púlsar», «enana marrón», «cefeida», «Wolf-Rayet», «carbono»… También hay supernovas, que aparecen cada tanto en el cielo, mucho más seguido que en la realidad (**).</p>
  <p>Los agujeros negros, los púlsares, las estrellas azules y las supernovas son peligrosos: la nave avisa cuando te acercás a mano y, si seguís, toma el control y se aparta sola.</p>
  <h3>Pantallas</h3>
  <dl><dt>[M]</dt><dd>Computadora: avisos, plano, producción, depósito, planeta y sondas, video y la charla con Nova</dd><dt>[F2]</dt><dd>Mapa. Arrastrar gira, la rueda acerca de metros a millones de años luz, clic elige y doble clic acerca</dd><dt><kbd>/</kbd></dt><dd>Buscar en el mapa</dd><dt><kbd>Retroceso</kbd></dt><dd>Volver a la vista anterior del mapa</dd>
  <dt>[I]</dt><dd>Ficha completa</dd><dt>[O] [L] [N] [J]</dt><dd>Órbitas, nombres, nebulosas y asteroides</dd><dt><kbd>Esc</kbd></dt><dd>Cerrar lo que esté abierto, o abrir las opciones</dd><dt><kbd>F11</kbd></dt><dd>Pantalla completa</dd></dl>
  <p>Todas las teclas se cambian en Ajustes, Controles.</p>
  <h3>Datos</h3>
  <p>Estrellas: <a href="https://www.astronexus.com/projects/hyg" target="_blank" rel="noopener">HYG v4.1</a>, de David Nash (CC BY-SA 4.0), convertida a coordenadas eclípticas y ampliada con estrellas del NASA Exoplanet Archive.
  Exoplanetas: NASA Exoplanet Archive. Órbitas, asteroides y cometas: NASA/JPL (Horizons y SBDB). Cúmulos: catálogos de Dias (abiertos) y Harris (globulares), vía NASA HEASARC. Mapas: NASA SVS, Blue Marble y USGS Astrogeology.</p>
  <p>En las fichas, <b>(*)</b> marca los datos estimados o calculados y <b>(**)</b> lo generado por el juego. El aspecto de los exoplanetas, la forma detallada de la Vía Láctea y de las nebulosas, y las estrellas de los cúmulos lejanos son simulados.</p>
  <button onclick="this.closest('dialog').close()">Cerrar</button>`;
