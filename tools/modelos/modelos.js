// Vista previa de las naves (con sus planos y ampliaciones), el piloto y la cabina, sin el juego. Arrastrar gira, la rueda acerca.
import * as THREE from 'three';
import { buildHull } from '/src/hulls.js';
import { Deck, ROOMS } from '/src/deck.js';
import { buildPilot } from '/src/pilot.js';
import { DroneView } from '/src/droneView.js';
import { Cockpit } from '/src/cockpit.js';

const $ = (id) => document.getElementById(id), PIEZAS = ['motor', 'tanque', 'oxigeno', 'bodega', 'cabina'];
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true }); document.body.prepend(renderer.domElement);
renderer.autoClear = false;
// Mismas escalas y luces que el juego: la geometría en metros dentro de un mundo en km
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 1e-3, 1e22), mundo = new THREE.Group(); mundo.scale.setScalar(0.001); scene.add(mundo);
const sol = new THREE.DirectionalLight(0xffffff, 2.8), relleno = new THREE.HemisphereLight(0x9db4d6, 0x3a2a1c, 0.35); scene.add(sol, relleno);
const estrellas = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 4500 }, () => (Math.random() - 0.5) * 2000), 3)), new THREE.PointsMaterial({ color: 0x9aa4b5, size: 1.5, sizeAttenuation: false })); scene.add(estrellas);
const V = { giro: 0.7, alto: 0.3, lejos: 1.25, angulo: 0, centro: null }; let modelo = null, cual = '', cabina = null, antes = 0, plano = null;
export const estado = { speed: 1240, power: 0, ref: 'Luna', alt: 184, target: 'Marte', targetDist: 7.8e7, aim: { x: 0.4, y: 0.3, ang: 0.5 }, date: '21 jun 2026', extras: { fuel: 0.72, o2: 0.93, accel: 1.4, warp: 60, alert: '' } };

for (const p of PIEZAS) { const l = document.createElement('label'); l.innerHTML = `<input type="checkbox" checked data-p="${p}"> ${p}`; $('piezas').append(l, ' '); l.firstChild.onchange = (e) => modelo?.setPart?.(p, e.target.checked); $('resaltar').add(new Option(p, p)); }
$('resaltar').onchange = (e) => modelo?.highlight?.(e.target.value || null);
$('que').onchange = (e) => ver(e.target.value);
for (const [id, R] of Object.entries(ROOMS)) if (id !== 'cabina') $('sala').add(new Option(R.name, id));
const lugares = () => { $('lugar').replaceChildren(...(plano?.spots() || []).filter((s) => !plano.canRoom($('sala').value, s.i, s.j)).map((s) => new Option(`columna ${s.i}, fila ${s.j}`, `${s.i},${s.j}`))); $('sumar').disabled = !$('lugar').options.length; };
$('sala').onchange = lugares;
$('sumar').onclick = () => { const [i, j] = $('lugar').value.split(',').map(Number); sumar([$('sala').value, i, j]); };
$('sacar').onclick = () => { if (plano.rooms.length > 1 && plano.dropRoom(plano.rooms.at(-1))) ver(cual, plano); };
$('sondas').onchange = () => ver(cual, plano || undefined);
/** Suma salas [tipo, i, j] al plano que se está viendo; devuelve las que no entraron */
export function sumar(...salas) { const no = salas.filter((s) => !plano.addRoom(...s)); ver(cual, plano); return no; }

/** Sonda suelta, posada y con las alas abiertas; mods: módulos comprados */
function sonda(model, mods) {
  const D = new DroneView(new THREE.Scene()), v = D.view({ id: 1, model, mods }, D.kind(model)), u = v.mat.userData.u; u.uA.value[4] = 1; u.uAmb.value.setRGB(0.1, 0.096, 0.09); u.uSun.value.setRGB(2.8, 2.8, 2.8); for (const m of [v.shield, v.flame, v.plasma, v.chute]) m.visible = false;
  const g = new THREE.Group(); v.g.scale.setScalar(1); g.add(v.g); g.spec = { length: D.kind(model).S * 1.6, width: 0 }; g.update = (p, t) => { u.uSpin.value = t * 3; }; g.dispose = () => v.mat.dispose(); return g;
}
export function ver(que, deck = null) {
  if (modelo) { mundo.remove(modelo); modelo.dispose(); modelo = null; }
  if (que.startsWith('sonda:')) { const [, model, mods = ''] = que.split(':'); cual = que; plano = null; $('ampliar').hidden = true; mundo.add(modelo = sonda(model, mods ? mods.split(',') : [])); return; }
  cual = que; $('que').value = que; plano = ['primera', 'tercera', 'piloto'].includes(que) ? null : deck || new Deck(que); $('ampliar').hidden = !plano;
  if (que === 'primera' || que === 'tercera') { cabina ||= new Cockpit(); $('datos').textContent = ''; return; }
  const t = performance.now(); modelo = plano ? buildHull(que, plano, window.modelos?.nave) : buildPilot(); const ms = performance.now() - t; mundo.add(modelo); if (plano) lugares();
  if ($('sondas').checked) for (const d of modelo.docks || []) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), new THREE.MeshBasicMaterial({ color: 0x55c0ff, wireframe: true })); m.position.copy(d); m.position.y -= 1.25; modelo.add(m); }
  for (const i of $('piezas').querySelectorAll('input')) modelo.setPart?.(i.dataset.p, i.checked);
  modelo.highlight?.($('resaltar').value || null);
  let mallas = 0, tri = 0; modelo.traverse((o) => { if (o.isMesh) { mallas++; tri += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
  $('datos').textContent = `${mallas} mallas, ${tri.toLocaleString('es-AR')} triángulos` + (plano ? `, ${plano.rooms.length} salas, ${modelo.spec.length.toFixed(1)} × ${modelo.spec.width.toFixed(1)} m, ${ms.toFixed(0)} ms` : '');
}
export function cuadro(t = performance.now()) {
  const dt = Math.min(0.1, (t - antes) / 1000); antes = t;
  const w = window.modelos.ancho || innerWidth, h = window.modelos.alto || innerHeight, s = +$('sol').value, dir = new THREE.Vector3(Math.sin(s), 0.55, Math.cos(s)).normalize(); renderer.setSize(w, h); camera.aspect = w / h; camera.near = cual === 'piloto' ? 1e-5 : 1e-3; camera.updateProjectionMatrix();
  estado.power = +$('potencia').value; sol.position.copy(dir); renderer.clear(); $('rotulos').replaceChildren();
  if (cual === 'primera' || cual === 'tercera') {
    const e = { ...estado, ...($('extras').checked ? estado.extras : {}) }; camera.position.set(0, 0, 0);
    if (cual === 'tercera') camera.quaternion.copy(cabina.cabinQuat(V.angulo, camera.aspect)); else camera.quaternion.identity();
    renderer.render(scene, camera);
    if (cual === 'tercera') cabina.renderCabin(renderer, camera, dir, 1, e, dt, V.angulo); else cabina.render(renderer, camera, dir, 1, e, dt);
    return;
  }
  const L = (Math.max(modelo.spec?.length || 1.6, modelo.spec?.width || 0)) * V.lejos * 0.001, c = V.centro || (cual === 'piloto' ? [0, -0.5, 0] : [0, 0, 0]), C = new THREE.Vector3(...c).multiplyScalar(0.001);
  camera.position.set(Math.sin(V.giro) * Math.cos(V.alto), Math.sin(V.alto), Math.cos(V.giro) * Math.cos(V.alto)).multiplyScalar(L).add(C); camera.lookAt(C); camera.updateMatrixWorld();
  modelo.update?.(estado.power, t / 1000, +$('patas').value);
  renderer.render(scene, camera);
  if ($('nombres').checked && modelo.anchors) for (const p of PIEZAS) { const v = modelo.anchors[p].clone().multiplyScalar(0.001).project(camera), e = document.createElement('span'); e.textContent = p; e.style.left = `${(v.x + 1) / 2 * w}px`; e.style.top = `${(1 - v.y) / 2 * h}px`; $('rotulos').append(e); }
}
const lienzo = renderer.domElement;
lienzo.onpointerdown = (e) => lienzo.setPointerCapture(e.pointerId);
lienzo.onpointermove = (e) => { if (!e.buttons) return; V.giro -= e.movementX * 0.006; V.angulo -= e.movementX * 0.004; V.alto = Math.max(-1.5, Math.min(1.5, V.alto + e.movementY * 0.006)); };
lienzo.onwheel = (e) => { V.lejos = Math.max(0.15, Math.min(5, V.lejos * Math.exp(e.deltaY * 0.001))); };
/** nave: { up, star } para ver las mejoras y las etapas del motor estelar */
window.modelos = { nave: undefined, V, ver, sumar, get plano() { return plano; }, cuadro, estado, renderer, get modelo() { return modelo; }, get cabina() { return cabina; } };
ver('colibri');
renderer.setAnimationLoop((t) => { if (!window.modelos.quieto) cuadro(t); });
