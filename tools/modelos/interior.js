// Vista previa del interior de la nave, sin el juego.
import * as THREE from 'three';
import { Deck, MACH } from '/src/deck.js';
import { Cockpit } from '/src/cockpit.js';
import { Interior } from '/src/interior.js';
import { Bloom } from '/src/post.js';

const $ = (id) => document.getElementById(id), renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true }); document.body.prepend(renderer.domElement); renderer.autoClear = false;
const sky = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.1, 5000), V = { x: 0, y: 1.65, z: 3.4, yaw: 0, pitch: 0, sun: [0.5, 0.5, -0.7], light: 1, w: 0, h: 0 }, keys = new Set();
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), dots = []; for (let i = 0; i < 5000; i++) { const v = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(2000); dots.push(...v); }
sky.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dots, 3)), new THREE.PointsMaterial({ color: 0xb8c2d4, size: 1.6, sizeAttenuation: false })));
const luna = new THREE.Mesh(new THREE.SphereGeometry(420, 64, 40), new THREE.MeshStandardMaterial({ color: 0xa8763f, roughness: 1 })), sol = new THREE.DirectionalLight(0xffffff, 3); luna.position.set(-330, 60, -1300); sky.add(luna, sol, sol.target);
const inside = new Interior(new Cockpit()), estado = { seated: false, walk: 0, tool: null, helm: { x: 0, y: 0, roll: 0, power: 0.4 }, work: {}, warn: {}, flow: {}, screens: { speed: 1240, power: 0.4, ref: 'Luna', alt: 184, target: 'Marte', targetDist: 7.8e7, aim: { x: 0.4, y: 0.3, ang: 0.5 }, date: '21 jun 2026', status: 'En órbita', fuel: 0.72, o2: 0.93, fuelText: '7,2 t', o2Text: '18 días', accel: 1.4, warp: 60 } };
let deck = null, fit = {}, antes = 0; const quat = new THREE.Quaternion(), eye = new THREE.Vector3(), dir = new THREE.Vector3();
export function nave(id, todo = true) { deck = new Deck(id); if (todo) deck.items.forEach((m) => deck.wire(m, true)); api.deck = deck; corre(true); return deck; }
export function corre(on) { for (const m of deck.items) if (!MACH[m.kind].fixed) { if (m.mode) m.mode = 'auto'; estado.work[m.id] = on ? 1 : 0; } for (const l of ['cable', 'cano', 'tubo']) estado.flow[l] = deck.grid(l).map(() => on); }
/** Banco de máquinas nuevas, llaves de paso y averías */
export function prueba() {
  deck = api.deck = new Deck('colibri'); for (const m of [...deck.items]) deck.remove(m); const no = [];
  for (const q of [['taller', -2, 5, 1], ['impresora', 2, 5, 3], ['separador', 2, 8, 3], ['bateria', -2, 8, 1], ['generador', -2, 10, 1]]) if (MACH[q[0]]) { const m = deck.place(...q); if (m) { if (q[0] === 'bateria') m.kwh = 78; deck.wire(m, true); } else no.push([q[0], deck.canPlace(...q)]); }
  const pick = (l, n) => { const k = [...deck.lines[l].keys()]; return k[Math.floor(k.length * n)]; }, tile = (l, n) => { const [x, z] = pick(l, n).split(',').map(Number); return { line: l, x, z }; }; deck.valves = new Map(); deck.faults = [];
  for (const [l, n, v] of [['tubo', 0.3, true], ['tubo', 0.75, false], ['cano', 0.3, true], ['cano', 0.7, false], ['cable', 0.3, true], ['cable', 0.6, false]]) if (deck.lines[l].size) deck.valves.set(`${l}|${pick(l, n)}`, v);
  deck.faults.push({ id: 1, kind: 'atasco', ...tile('tubo', 0.5) }, { id: 2, kind: 'fuga', ...tile('cano', 0.5) }, { id: 3, kind: 'corte', ...tile('cable', 0.45) }, { id: 4, kind: 'filtro', item: deck.items.find((m) => m.kind === 'impresora')?.id });
  const nets = deck.nets.bind(deck), memo = {}, dead = (l) => new Set([...deck.faults.filter((f) => f.line === l).map((f) => `${f.x},${f.z}`), ...[...deck.valves].filter(([k, v]) => !v && k.startsWith(l)).map(([k]) => k.split('|')[1])]);
  deck.nets = (l) => { const o = nets(l); if (memo[l]?.o !== o) { const n = new Map(o); for (const k of dead(l)) n.delete(k); memo[l] = { o, n }; } return memo[l].n; }; corre(true); return { no, faults: deck.faults, valves: [...deck.valves] };
}
export function cuadro(dt, t) {
  const w = V.w || innerWidth, h = V.h || innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); quat.setFromEuler(new THREE.Euler(V.pitch, V.yaw, 0, 'YXZ')); if (estado.seated) eye.copy(inside.seat); else eye.set(V.x, V.y, V.z); dir.set(...V.sun).normalize(); sol.position.copy(dir); camera.position.set(0, 0, 0); camera.quaternion.copy(quat); renderer.clear(); renderer.render(sky, camera);
  const a = performance.now(); inside.setDeck(deck, fit); inside.update(dt, { ...estado, time: t }); inside.render(renderer, camera, eye, quat, dir, V.light); api.ms = performance.now() - a; if (api.brillo) (api.bloom ||= new Bloom(renderer)).render(renderer);
}
const api = window.interior = { V, estado, inside, renderer, nave, prueba, corre, cuadro, deck, get fit() { return fit; }, set fit(f) { fit = f; }, quieto: false, brillo: true, THREE };
nave('colibri');
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyC') estado.seated = !estado.seated; const n = +e.key; if (n >= 1 && n <= 6) estado.tool = [null, 'cable', 'cano', 'tubo', 'horno', 'quitar'][n - 1]; }); addEventListener('keyup', (e) => keys.delete(e.code)); $('nave').onchange = (e) => (e.target.value === 'prueba' ? prueba() : nave(e.target.value));
renderer.domElement.onpointermove = (e) => { if (!e.buttons) return; V.yaw -= e.movementX * 0.004; V.pitch = Math.max(-1.5, Math.min(1.5, V.pitch - e.movementY * 0.004)); };
renderer.setAnimationLoop((ms) => { if (api.quieto) return; const t = ms / 1000, dt = Math.min(0.1, t - antes); antes = t; const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0); V.x += (-Math.sin(V.yaw) * f + Math.cos(V.yaw) * s) * dt * 2.6; V.z += (-Math.cos(V.yaw) * f - Math.sin(V.yaw) * s) * dt * 2.6; estado.walk = f || s ? 1 : 0; cuadro(dt, t); $('datos').textContent = `${inside.stats.calls} llamadas, ${api.ms.toFixed(1)} ms`; });
