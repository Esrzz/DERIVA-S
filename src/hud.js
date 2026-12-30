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
  <h3>Pilotar</h3>
  <dl><dt><kbd>Mouse</kbd></dt><dd>Girar. Clic para capturar el puntero, <kbd>Esc</kbd> para soltarlo</dd>
  <dt><kbd>W A S D</kbd></dt><dd>Acelerar, frenar (<kbd>S</kbd>) y corregir hacia los costados. Al soltar, seguís por inercia; no hay marcha atrás</dd>
  <dt><kbd>Espacio</kbd> <kbd>C</kbd></dt><dd>Subir y bajar</dd><dt><kbd>Q</kbd> <kbd>E</kbd></dt><dd>Rolar</dd>
  <dt><kbd>W</kbd> <kbd>W</kbd></dt><dd>Dos toques dejan el motor fijo, sin sostener la tecla</dd><dt><kbd>Shift</kbd></dt><dd>Doble aceleración</dd><dt><kbd>Rueda</kbd></dt><dd>Potencia del motor</dd>
  <dt><kbd>T</kbd></dt><dd>Marcar como destino lo que está en la mira</dd><dt><kbd>Tab</kbd></dt><dd>Pasar al siguiente planeta o luna cercana. En Gestión recorre los botones</dd>
  <dt><kbd>G</kbd></dt><dd>Piloto automático hacia el destino. Al llegar te deja en órbita. Acelerar te devuelve el control. En la historia se desbloquea con tu primera órbita a mano en Marte</dd><dt><kbd>R</kbd></dt><dd>Solo apuntar al destino</dd>
  <dt><kbd>X</kbd></dt><dd>Aterrizar o despegar. En la historia solo se puede en la Luna y en Marte</dd><dt><kbd>H</kbd></dt><dd>Encender o apagar la asistencia. Apagada, caés con la gravedad real de cada mundo</dd>
  <dt><kbd>V</kbd></dt><dd>Cambiar entre tercera persona y cabina</dd><dt><kbd>I</kbd></dt><dd>Abrir o cerrar la ficha completa</dd><dt><kbd>Flechas</kbd></dt><dd>Girar sin mouse</dd></dl>
  <p>Cuanto más rápido vas, menos podés girar. Cerca de un mundo la computadora limita la velocidad y te pone en órbita. En viaje el reloj corre más rápido: hasta diez horas por cada minuto tuyo.</p>
  <p>El motor es provisorio: fusión por pulsos, inspirado en el estudio Daedalus. Acelera a 1 g y llega a 5.000 km/s. El combustible sigue la ecuación del cohete y las órbitas usan la gravedad real. La computadora compensa la gravedad durante el viaje.</p>
  <h3>Mapa</h3>
  <dl><dt><kbd>Arrastrar</kbd></dt><dd>Girar alrededor del foco</dd><dt><kbd>Rueda</kbd></dt><dd>Acercar o alejar, de metros a millones de años luz</dd>
  <dt><kbd>Clic</kbd></dt><dd>Seleccionar y ver su ficha, sin moverte</dd><dt><kbd>Doble clic</kbd></dt><dd>Viajar hacia el astro</dd><dt><kbd>Retroceso</kbd></dt><dd>Volver a la vista anterior</dd><dt><kbd>W A S D</kbd></dt><dd>Desplazar la vista</dd></dl>
  <h3>General</h3>
  <dl><dt><kbd>Esc</kbd></dt><dd>Menú (si el puntero está capturado, primero lo suelta)</dd><dt><kbd>F</kbd></dt><dd>Pasar de la nave al mapa. El piloto automático sigue mientras mirás</dd><dt><kbd>M</kbd></dt><dd>Gestión de la nave: motor, combustible, oxígeno, bodega, taller y sondas</dd><dt><kbd>/</kbd></dt><dd>Buscar</dd><dt><kbd>P</kbd></dt><dd>Pausar o reanudar</dd>
  <dt><kbd>O</kbd> <kbd>L</kbd> <kbd>B</kbd></dt><dd>Órbitas, etiquetas, asteroides y cometas</dd></dl>
  <h3>Datos</h3>
  <p>Estrellas: <a href="https://www.astronexus.com/projects/hyg" target="_blank" rel="noopener">HYG v4.1</a>, de David Nash (CC BY-SA 4.0), convertida a coordenadas eclípticas y ampliada con estrellas del NASA Exoplanet Archive.
  Exoplanetas: NASA Exoplanet Archive. Órbitas, asteroides y cometas: NASA/JPL (Horizons y SBDB). Cúmulos: catálogos de Dias (abiertos) y Harris (globulares), vía NASA HEASARC. Mapas: NASA SVS, Blue Marble y USGS Astrogeology.</p>
  <p>En las fichas, <b>(*)</b> marca los datos estimados o calculados y <b>(**)</b> lo generado por el juego. El aspecto de los exoplanetas, la forma detallada de la Vía Láctea y de las nebulosas, y las estrellas de los cúmulos lejanos son simulados.</p>
  <button onclick="this.closest('dialog').close()">Cerrar</button>`;
