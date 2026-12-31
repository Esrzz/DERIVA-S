// Interior de la nave en metros, en su propia escena, dibujado encima del espacio: salas, máquinas, líneas y cabina.
// Todo comparte un solo material con luz calculada por sala (dos tubos en el techo, sol por las ventanas y brillos de máquinas),
// así el costo no crece con la cantidad de salas. Los materiales de Three comunes no se ven bien en esta escena: usar adopt().
import { Page } from './page.js';
import * as THREE from 'three';
import { MACH, ROOMS, HIGH, S, WIDE, RISE, WALL_Y, node, shape, turn } from './deck.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit } from './hulls.js';
import { buildHands, grip, SCAN } from './pilot.js';
import { Monitor, RadioPad, Scanner, radioKey, tubeKey } from './monitor.js';
import { STRIDE } from './walker.js';
import { grime } from './grime.js';

const PI = Math.PI, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], key = (x, z) => `${x},${z}`, at = (k) => k.split(',').map(Number), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LANE = { cable: -0.28, cano: 0, tubo: 0.28 }, LINE_Y = { cable: 0.032, cano: 0.1, tubo: 0.215 }, LINE_R = { cable: 0.02, cano: 0.034, tubo: 0.066 }, LINE_C = { cable: 0xffb02e, cano: 0x5cc4f2, tubo: 0xe9edf0 };
const OUT = { cable: 0.29, cano: 0.27, tubo: 0.23 }, OVER = { cable: 2.225, cano: 2.26, tubo: 2.34 }, CEIL = { cable: 2.44, cano: 2.42, tubo: 2.385 }, DROP = 16; // por la pared: cuánto se arrima, alto sobre las puertas; y alto del techo
const KINDS = ['cable', 'cano', 'tubo'], INSET = 0.07; // las máquinas dejan 7 cm libres hasta el borde de su baldosa
/** Color de cada sala: acento pintado y tono de sus luces */
const LOOK = {
  cabina: [0xc8701c, [0.92, 0.8, 0.64]], sala: [0xc9952b, [1, 0.94, 0.84]], bodega: [0x3f80b0, [0.86, 0.95, 1.04]], motor: [0xb8432b, [1.02, 0.83, 0.66]],
  tanque: [0x2f8f8a, [0.84, 1, 0.98]], hangar: [0xd6a51f, [0.92, 0.97, 1.04]], soporte: [0x5f9a48, [1, 0.99, 0.9]],
};
const HEIGHT = { generador: 1.35, electro: 1.75, horno: 2.05, sabatier: 2.2, cargador: 1.5, puesto: 1.15, computadora: 1.95, o2: 1.85, boca: 1.3, reactor: 2.3, valvula: 1.4, deposito: 2.5, compuerta: 2.2, silo: 2.1, taller: 1.75, impresora: 1.7, separador: 2.4, bateria: 1.75, escalera: 2.56, hueco: 1.05 };
// Qué equipo comprado muestra cada cosa del plano
const FIT = { reactor: 'motor', valvula: 'tanque', deposito: 'tanque', o2: 'oxigeno', electro: 'electro' };

// ------------------------------------------------------------------ teclados y mandos
/** Superficie inclinada t radianes donde se apoyan teclas y mandos: u a la derecha, v hacia quien la usa, h hacia arriba */
class Board {
  constructor(k, x, y, z, t = 0) { this.k = k; this.o = [x, y, z]; this.t = t; this.c = Math.cos(t); this.s = Math.sin(t); }
  at(u, v, h) { return [this.o[0] + u, this.o[1] + h * this.c - v * this.s, this.o[2] + h * this.s + v * this.c]; }
  box(mat, w, h, d, u, v, up, r) { this.k.b(mat, w, h, d, ...this.at(u, v, up), { rot: [this.t, 0, 0], ...(r === undefined ? {} : { r }) }); return this; }
  cyl(mat, r, h, u, v, up, o = {}) { this.k.cyl(mat, r, h, ...this.at(u, v, up), { rot: [this.t, 0, 0], ...o }); return this; }
  txt(mat, s, size, u, v, h, max) { this.k.txt(mat, s, size, ...this.at(u, v, h), [this.t - PI / 2, 0, 0], max); return this; }
  /** Tecla con su texto. kind: kcream, kdark o korange */
  key(s, kind, w, d, u, v, h0 = 0, h = 0.011, size = Math.min(d * 0.5, 0.017)) { this.k.key(kind === 'korange' ? 'orange' : kind, this, w, d, u, v, h0, h); if (s) this.txt(`t${kind}`, s, size, u, v - 0.0008, h0 + h + 0.0004, w * 0.74); return this; }
  /** Placa atornillada con título; devuelve a qué altura se apoya lo demás */
  plate(w, d, u, v, title) { this.box('dsteel', w + 0.008, 0.008, d + 0.008, u, v, 0.002, 0.002).box('plate', w, 0.008, d, u, v, 0.005, 0.002); for (const a of [-1, 1]) for (const b of [-1, 1]) this.cyl('steel', 0.0042, 0.003, u + a * (w / 2 - 0.009), v + b * (d / 2 - 0.009), 0.0095, { seg: 6 }); if (title) this.txt('tplate', title, 0.016, u, v - d / 2 + 0.014, 0.0094, w - 0.05); return 0.009; }
  /** Llave de palanca con tuerca; guard: tapa roja levantada */
  toggle(u, v, h, on, label, guard = false) { const a = on ? -0.42 : 0.42, tip = this.at(u, v + Math.sin(a) * 0.03, h + 0.032); this.cyl('dsteel', 0.0105, 0.005, u, v, h + 0.002, { seg: 6 }).cyl('steel', 0.006, 0.01, u, v, h + 0.006); this.k.hose('steel', [this.at(u, v, h + 0.008), tip], 0.003, 8).sph('steel', 0.0052, ...tip, { seg: 10 }); if (guard) { this.box('red', 0.03, 0.024, 0.004, u, v - 0.02, h + 0.014, 0.0012); for (const s of [-1, 1]) this.box('red', 0.003, 0.014, 0.03, u + s * 0.0145, v - 0.006, h + 0.007, 0.001); } if (label) this.txt('tplate', label, 0.0115, u, v + 0.026, h + 0.0004, 0.052); return this; }
  /** Perilla moleteada con marca y escala alrededor */
  knob(u, v, h, r, turn, label, cap = 'kdark') { this.cyl('dsteel', r * 1.16, 0.004, u, v, h + 0.001).cyl('rubber', r, 0.018, u, v, h + 0.011, { r2: r * 0.9, seg: 20 }).cyl(cap, r * 0.76, 0.003, u, v, h + 0.021, { seg: 20 }); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * PI; this.box('rubber', 0.003, 0.015, 0.003, u + Math.sin(a) * r * 0.97, v - Math.cos(a) * r * 0.97, h + 0.0105, 0.0008); } const p = (q, y) => this.at(u + Math.sin(turn) * r * q, v - Math.cos(turn) * r * q, y); this.k.hose('white', [p(0.2, h + 0.0226), p(0.74, h + 0.0226)], 0.0013, 5); for (let i = 0; i < 9; i++) { const a = -2.3 + i * 0.575; this.cyl(i > 6 ? 'orange' : 'cream', 0.0017, 0.001, u + Math.sin(a) * r * 1.42, v - Math.cos(a) * r * 1.42, h + 0.0004, { seg: 6 }); } if (label) this.txt('tplate', label, 0.0115, u, v + r * 1.75, h + 0.0004, r * 3.2); return this; }
  /** Aviso con su luz: placa, texto y barra encendida */
  lamp(s, u, v, h, w, glow) { this.box('black', w, 0.008, 0.032, u, v, h + 0.003, 0.0016).txt('tplate', s, 0.0125, u, v + 0.0045, h + 0.0075, w - 0.012).box(glow || 'graph', w - 0.016, 0.003, 0.005, u, v - 0.01, h + 0.0072, 0.001); return this; }
  /** Corredera con ranura */
  slide(u, v, h, len, at, label) { this.box('black', 0.008, 0.002, len, u, v, h, 0.0006); for (let i = 0; i < 6; i++) this.box('cream', 0.005, 0.001, 0.0014, u + 0.014, v - len / 2 + i * len / 5, h, 0.0003); const z = v + len * (0.5 - at); this.box('dsteel', 0.005, 0.016, 0.01, u, z, h + 0.007, 0.001).box('kdark', 0.022, 0.012, 0.018, u, z, h + 0.018, 0.0035).box('white', 0.018, 0.001, 0.0018, u, z, h + 0.0242, 0.0003); if (label) this.txt('tplate', label, 0.0115, u, v + len / 2 + 0.016, h + 0.0004, 0.05); return this; }
  /** Teclado numérico de 3 × 4 con columna de funciones */
  pad(u, v, h, p = 0.04) { const N = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '•', '✓']; this.box('black', p * 4.75, 0.003, p * 4.15, u, v, h, 0.001); N.forEach((s, i) => this.key(s, i === 11 ? 'korange' : 'kcream', p * 0.9, p * 0.9, u + (i % 3 - 1.85) * p, v + ((i / 3 | 0) - 1.5) * p, h + 0.001, 0.012, p * 0.5)); ['NAV', 'EST', 'BORRA', 'OK'].forEach((s, i) => this.key(s, i === 3 ? 'korange' : 'kdark', p * 1.45, p * 0.9, u + 1.5 * p, v + (i - 1.5) * p, h + 0.001, 0.012, 0.0145)); return this; }
}
/** Chapa del piso reventada desde afuera */
function torn() { const k = new Paint(); k.cyl('black', 0.2, 0.012, 0, 0.008, 0, { seg: 9 }); for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI, c = Math.cos(a), s = Math.sin(a), h = 0.09 + 0.07 * ((i * 7) % 5) / 4; k.quad(i % 3 ? 'dsteel' : 'steel', [c * 0.19 - s * 0.075, 0.012, s * 0.19 + c * 0.075], [c * 0.19 + s * 0.075, 0.012, s * 0.19 - c * 0.075], [c * 0.27 + s * 0.02, h, s * 0.27 - c * 0.02], [c * 0.27 - s * 0.02, h, s * 0.27 + c * 0.02]); k.quad('graph', [c * 0.19 + s * 0.075, 0.012, s * 0.19 - c * 0.075], [c * 0.19 - s * 0.075, 0.012, s * 0.19 + c * 0.075], [c * 0.27 - s * 0.02, h, s * 0.27 + c * 0.02], [c * 0.27 + s * 0.02, h, s * 0.27 - c * 0.02]); } return k.done(); }
/** Mandos del piloto, con los ojos en el origen: consolas bajo los antebrazos y botonera al pie de las pantallas */
function pilotKeys(k) {
  for (const s of [-1, 1]) {
    const B = new Board(k, s * 0.765, -0.525, -0.42); let h = B.plate(0.3, 0.135, 0, -0.32, s < 0 ? 'PROPULSIÓN' : 'NAVEGACIÓN');
    (s < 0 ? [['MOTOR', 'glowC'], ['CALOR', ''], ['ALERTA', '']] : [['RUMBO', 'glowC'], ['ÓRBITA', 'glowA'], ['RADAR', 'glowC']]).forEach(([t, g], i) => B.lamp(t, (i - 1) * 0.09, -0.312, h, 0.082, g));
    (s < 0 ? ['BOMBA A', 'BOMBA B', 'MEZCLA', 'TREN'] : ['LUCES', 'RADAR', 'RADIO', 'AUX']).forEach((t, i) => { B.toggle((i - 1.5) * 0.062, -0.17, h, i !== 2, t, i === 3); }); B.plate(0.3, 0.115, 0, -0.168);
    h = B.plate(0.3, 0.215, 0, 0.022, ''); if (s > 0) B.pad(0.0, 0.022, h, 0.044); else { ['FLUJO', 'MEZCLA', 'AIRE'].forEach((t, i) => B.slide((i - 1) * 0.056 - 0.075, 0.01, h, 0.13, [0.7, 0.45, 0.9][i], t)); ['MOTOR', 'TREN', 'SONDA', 'AUX'].forEach((t, i) => B.key(t, i === 0 ? 'korange' : i % 2 ? 'kcream' : 'kdark', 0.082, 0.04, 0.092, (i - 1.5) * 0.047 + 0.022, h, 0.013, 0.017)); }
    h = B.plate(0.3, 0.13, 0, 0.21, ''); (s < 0 ? ['FLUJO', 'CALOR', 'AIRE'] : ['BRILLO', 'VOZ', 'ZOOM']).forEach((t, i) => B.knob((i - 1) * 0.092, 0.2, h, 0.022, [-0.9, 0.5, 1.5][i] * s, t, i === 1 ? 'orange' : 'kdark'));
  }
  const F = new Board(k, 0, -0.5048, -0.8222, PI / 2 - 0.42), L = ['MOTOR', 'RUMBO', 'ÓRBITA', 'TREN', 'LUCES', 'RADAR', 'ALERTA', 'SONDA', 'DEPÓSITO', 'ENERGÍA', 'CALOR', 'AIRE', 'MAPA']; F.box('black', 1.25, 0.004, 0.046, 0, 0, 0, 0.0015); // botonera
  L.forEach((t, i) => { const u = (i - 6) * 0.095, hot = i === 6; F.key(t, hot ? 'korange' : 'kdark', 0.086, 0.032, u, 0.0055, 0.002, 0.009, 0.0165).box(hot ? 'graph' : [0, 1, 4, 11].includes(i) ? 'glowC' : i === 2 ? 'glowA' : 'graph', 0.05, 0.0035, 0.0045, u, -0.0165, 0.0035, 0.001); });
}

// ------------------------------------------------------------------ materiales
// Pintura: [color, aspereza, metal, brillo propio, dibujo]. Los dibujos los resuelve el sombreador
const WALL = 1, FLOOR = 2, LAMP = 3, HOT = 4, FLOW = 5, HAZARD = 8, LIQUID = 9, TEXT = 10, CHASE = 11, LOUVER = 12, LEAF = 14, SKIN = 15, GHOST = 16, CORE = 17, CLOTH = 18, LEVEL = 19, FROST = 20, BEACON = 21, DEAD = 255; // DEAD: red de las líneas cortadas o cerradas, siempre sin flujo
const PAL = {
  wall: [0xc6c1b2, 0.62, 0, 0, WALL], low: [0x4a535d, 0.6, 0.1, 0, WALL], ceil: [0xa9a89f, 0.75, 0, 0, WALL], floor: [0x565b61, 0.5, 0.5, 0, FLOOR],
  cream: [0xcfcabb, 0.55], white: [0xe6e4dc, 0.4], slate: [0x434b55, 0.6, 0.15], graph: [0x2a2d32, 0.65, 0.2], black: [0x141517, 0.85], rubber: [0x1c1d20, 0.9],
  steel: [0x9aa0a6, 0.34, 0.85], dsteel: [0x62686f, 0.42, 0.8], copper: [0xa8602c, 0.4, 0.6], gold: [0xd2a24a, 0.35, 0.9], brick: [0x7d5a48, 0.95],
  orange: [0xcf6a1e, 0.5], yellow: [0xdba523, 0.5], red: [0xb93a28, 0.5], blue: [0x2f6ea0, 0.5], teal: [0x2f8580, 0.5], green: [0x5b8a49, 0.5], sky: [0x5cb6e0, 0.45], tube: [0xd9dde0, 0.35],
  hazard: [0xdba523, 0.6, 0, 0, HAZARD], louver: [0x3a4048, 0.5, 0.5, 0, LOUVER], leaf: [0x3c7a34, 0.7, 0, 0, LEAF], leaf2: [0x6b9440, 0.7, 0, 0, LEAF],
  lampW: [0xffe9c8, 1, 0, 0.6], lampC: [0xdcecff, 1, 0, 0.6], lampD: [0xffc07a, 1, 0, 0.3], glowA: [0xff9a2e, 1, 0, 0.26], glowC: [0x6cc8ea, 1, 0, 0.26], glowR: [0xff4a2a, 1, 0, 0.3], grow: [0xff8fd0, 1, 0, 0.4],
  status: [0x808080, 0.5, 0, 0, LAMP], hot: [0xff7a22, 0.9, 0, 0, HOT], liquid: [0x3aa8e0, 0.15, 0, 0, LIQUID], chase: [0x66e08a, 0.5, 0, 0, CHASE], core: [0x5cb0ff, 0.3, 0, 0, CORE],
  level: [0x57e08a, 0.5, 0, 0, LEVEL], frost: [0x9fb4c0, 0.45, 0.3, 0, FROST], beacon: [0xff3018, 0.5, 0, 0, BEACON],
  kdark: [0x343a42, 0.55], tkdark: [0x343a42, 0.55, 0, 0, TEXT], kcream: [0xcfcabb, 0.5], tkcream: [0xcfcabb, 0.5, 0, 0, TEXT], tkorange: [0xcf6a1e, 0.5, 0, 0, TEXT], tplate: [0x1d1f23, 0.7, 0, 0, TEXT], plate: [0x1d1f23, 0.7],
  tcream: [0xcfcabb, 0.6, 0, 0, TEXT], twall: [0xc6c1b2, 0.62, 0, 0, TEXT], tdark: [0x24272c, 0.6, 0, 0, TEXT], tyellow: [0xdba523, 0.6, 0, 0, TEXT],
};
const acc = (c) => [c, 0.55]; // pintura de acento lisa

const LIGHT = /* glsl */`
  uniform sampler2D uRooms, uShade, uNoise; uniform vec4 uShadeBox; uniform vec3 uEye, uSun; uniform float uSunK, uDim, uTime; uniform vec4 uDynP[4]; uniform vec3 uDynC[4];
  float h31(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f *= f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
  ivec2 cellOf(vec3 q) { return ivec2(floor((q.x + 2.5) / 5.0), floor((q.z + 0.5) / 5.0)); }
  // cuánto sol entra por las ventanas de la sala hasta el punto l (desde el centro de la sala)
  float sunAt(vec3 l, int flags, bool cabin) {
    vec3 L = uSun; float s = 0.0;
    if (abs(L.x) > 1e-3 && (flags & (L.x > 0.0 ? 1 : 2)) != 0) {
      vec3 q = l + L * ((sign(L.x) * 2.5 - l.x) / L.x);
      if (cabin) s = smoothstep(-1.8, -1.76, q.z) * smoothstep(-0.2, -0.24, q.z) * smoothstep(0.9, 0.94, q.y) * smoothstep(2.1, 2.06, q.y);
      else s = smoothstep(0.28, 0.25, min(length(vec2(q.z - 1.0, q.y - 1.5)), length(vec2(q.z + 1.0, q.y - 1.5))));
    }
    if (cabin && L.z < -1e-3) { vec3 q = l + L * ((-2.5 - l.z) / L.z); s = max(s, smoothstep(2.0, 1.96, abs(q.x)) * smoothstep(0.75, 0.79, q.y) * smoothstep(2.35, 2.31, q.y) * smoothstep(0.03, 0.05, abs(abs(q.x) - 1.02))); }
    if (cabin && l.y < 0.72) s *= L.y > 0.0 ? smoothstep(-1.75, -1.6, l.z + L.z * (0.74 - l.y) / L.y) : 0.0; // el tablero tapa lo de abajo
    return s;
  }
  // vec2 de luz: difusa y brillo de un tubo del techo
  vec2 tube(vec3 l, vec3 N, vec3 R, float x, float rough) {
    vec3 d = vec3(x - l.x, 2.5 - l.y, clamp(l.z, -1.65, 1.65) - l.z); float d2 = dot(d, d); vec3 L = d / sqrt(d2 + 1e-4);
    float dif = (max(dot(N, L), 0.0) * 0.86 + 0.14 * max(dot(N, L) * 0.5 + 0.5, 0.0)) / (0.55 + d2 * 0.42);
    vec3 A = vec3(x, 2.5, -1.65) - l, D = vec3(0.0, 0.0, 3.3); float rd = R.z * 3.3, t = clamp((dot(R, A) * rd - A.z * 3.3) / max(10.89 - rd * rd, 0.01), 0.0, 1.0);
    vec3 c = A + D * t; c += (dot(c, R) * R - c) * clamp(0.08 / max(length(dot(c, R) * R - c), 1e-4), 0.0, 1.0);
    float a = max(rough * rough, 0.03), nh = max(dot(R, normalize(c)), 0.0), sp = pow(nh, 1.4 / (a * a) + 1.0) * (0.35 + 0.05 / a) * step(0.0, dot(N, c));
    return vec2(dif, sp / (0.7 + dot(c, c) * 0.2));
  }
  vec3 shade(vec3 P, vec3 N, vec3 alb, float rough, float metal, float gloss) {
    ivec2 cell = cellOf(P + N * 0.12); vec4 room = texelFetch(uRooms, ivec2(cell.x + 128, clamp(cell.y, 0, 31)), 0); int flags = int(room.a * 255.0 + 0.5); bool cabin = cell == ivec2(0);
    vec3 l = vec3(P.x - 5.0 * float(cell.x), P.y, P.z - 5.0 * float(cell.y) - 2.0), V = normalize(uEye - P), R = reflect(-V, N); if (dot(room.rgb, vec3(1.0)) < 0.01) room.rgb = vec3(0.5);
    vec3 lamp = room.rgb * 1.25 * (cabin ? uDim : 1.0); // el color de la sala se guarda a 1/1,25
    // oclusión en rincones, y sombra blanda de los equipos sobre el piso
    vec3 w = 2.46 - abs(l), aw = 1.0 - abs(N); float fl = max(l.y, 0.0), ce = max(2.6 - l.y, 0.0);
    float ao = (1.0 - 0.38 * exp(-max(w.x, 0.0) * 4.0) * aw.x) * (1.0 - 0.38 * exp(-max(w.z, 0.0) * 4.0) * aw.z) * (1.0 - 0.45 * exp(-fl * 3.5) * aw.y) * (1.0 - 0.3 * exp(-ce * 4.0) * aw.y);
    float sh = texture2D(uShade, (P.xz - uShadeBox.xy) * uShadeBox.zw).r; ao *= 1.0 - sh * 0.72 * exp(-fl * 5.0) * smoothstep(-0.2, 0.7, N.y);
    vec2 a = tube(l, N, R, -1.0, rough), b = tube(l, N, R, 1.0, rough); vec3 cA = lamp * vec3(1.05, 0.98, 0.88), cB = lamp * vec3(0.9, 0.99, 1.08);
    vec3 amb = lamp * mix(vec3(0.105, 0.095, 0.085), vec3(0.16, 0.168, 0.18), N.y * 0.5 + 0.5) + vec3(0.012, 0.016, 0.024);
    vec3 dif = (cA * a.x + cB * b.x) * 1.75 * mix(ao, 1.0, 0.25) + amb * ao, F = mix(vec3(0.04), alb, metal); float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0); F += (max(vec3(1.0 - rough), F) - F) * fr;
    // entorno inventado: techo claro, horizonte medio, piso oscuro
    vec3 env = lamp * mix(mix(vec3(0.07, 0.065, 0.06), vec3(0.3, 0.29, 0.28), smoothstep(-0.7, 0.15, R.y)), vec3(0.62, 0.64, 0.66), smoothstep(0.25, 0.95, R.y)), spe = (cA * a.y + cB * b.y) * 1.3 * gloss + env * mix(1.0, 0.55, rough) * ao;
    float sun = uSunK > 0.001 ? sunAt(l + N * 0.004, flags, cabin) * uSunK : 0.0;
    if (sun > 0.0) { float nl = max(dot(N, uSun), 0.0); vec3 c = vec3(1.0, 0.95, 0.87) * sun * 3.4; dif += c * nl; spe += c * nl * pow(max(dot(R, uSun), 0.0), 2.0 / max(rough * rough, 0.02)) * (1.0 - rough) * 2.0; }
    for (int i = 0; i < 4; i++) { vec3 d = uDynP[i].xyz - P; if (uDynP[i].w < 0.5 || cellOf(uDynP[i].xyz) != cell) continue; float d2 = dot(d, d); vec3 L = d / sqrt(d2 + 1e-4); dif += uDynC[i] * (max(dot(N, L), 0.0) * 0.85 + 0.15) / (0.12 + d2) * (1.0 - smoothstep(4.0, 12.0, d2)); }
    return alb * (1.0 - metal) * dif + F * spe * mix(1.0, 1.25, metal) + alb * metal * dif * 0.22;
  }
  vec3 film(vec3 c) { c *= 0.92; return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }`;
const VERT = /* glsl */`
  attribute vec4 tint, surf; uniform sampler2D uState; varying vec3 vP, vN, vO; varying vec4 vC, vS, vL; varying vec2 vU; varying float vSlot;
  void main() {
    vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    int code = int(surf.z * 255.0 + 0.5); vSlot = surf.w * 255.0;
    vL = texelFetch(uState, ivec2(int(vSlot + 0.5), code >= 5 && code <= 7 ? code - 4 : 0), 0);
    vC = vec4(pow(tint.rgb, vec3(2.2)), tint.a); vS = vec4(surf.xy, float(code), 0.0); vU = uv; vO = position; p = modelMatrix * p; vP = p.xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * viewMatrix * p;
  }`;
const FRAG = /* glsl */`
  uniform sampler2D uText; uniform float uFocus, uPlain; varying vec3 vP, vN, vO; varying vec4 vC, vS, vL; varying vec2 vU; varying float vSlot;
  ${LIGHT}
  float line(float x, float w) { float f = abs(fract(x) - 0.5) * 2.0, e = fwidth(x) * 2.0; return smoothstep(1.0 - w - e, 1.0 - w + e * 0.25, f) * clamp(w / max(e, 1e-4) * 2.0, 0.0, 1.0); }
  vec4 tri(vec3 q, vec3 w) { vec3 a = dFdx(q), b = dFdy(q); // las caras planas, que son casi todas, leen una sola vez
    if (w.x > 0.96) return textureGrad(uNoise, q.zy, a.zy, b.zy); if (w.y > 0.96) return textureGrad(uNoise, q.xz, a.xz, b.xz); if (w.z > 0.96) return textureGrad(uNoise, q.xy, a.xy, b.xy);
    return textureGrad(uNoise, q.zy, a.zy, b.zy) * w.x + textureGrad(uNoise, q.xz, a.xz, b.xz) * w.y + textureGrad(uNoise, q.xy, a.xy, b.xy) * w.z; }
  /** Relieve de altura h (metros) sobre la normal, sin tangentes */
  vec3 bump(vec3 N, float h) { vec3 a = dFdx(vP), b = dFdy(vP), r1 = cross(b, N), r2 = cross(N, a); float det = dot(a, r1); return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }
  void main() {
    int code = int(vS.z + 0.5); vec3 N = normalize(vN), c = vC.rgb, glow = vC.rgb * vC.a * 4.0; float rough = vS.x, metal = vS.y, gloss = 1.0; vec3 an = abs(N); if (vC.a > 0.01) c *= 0.3;
    vec2 uv = an.x > an.y && an.x > an.z ? vP.zy : an.y > an.z ? vP.xz : vP.xy; float work = vL.a, far = length(uEye - vP), near = smoothstep(4.5, 1.2, far);
    if (vC.a < 0.01 && code != ${GHOST} && code != ${LAMP}) {
      vec3 Q = uPlain < 0.5 ? vP : vO, w = an * an; w *= w; w /= w.x + w.y + w.z; vec4 A = tri(Q * 0.31, w), B = tri(Q * 1.27 + 0.37, w); float fold = length(fwidth(N)) / max(length(fwidth(vP)), 1e-5), h; // fold: cuánto dobla la superficie, para hallar los cantos
      if (code == ${CLOTH}) { // tela del traje: arrugas, costillas del tejido y roce
        vec4 D = vU.y > 0.0 ? texture2D(uNoise, vU * vec2(2.0, 1.6)) : tri(vO * 3.1, w), F = vU.y > 0.0 ? texture2D(uNoise, vU.yx * vec2(3.0, 5.0)) : tri(vO * 9.0, w); bool rubber = dot(c, vec3(0.333)) < 0.06;
        h = (D.r * 0.0026 + F.r * 0.0005) * (rubber ? 0.35 : 1.0) + F.g * 0.00018 * near; c *= (rubber ? 1.5 : 0.5) * (0.72 + 0.34 * D.r + 0.16 * F.g); c = mix(c, c * vec3(0.72, 0.66, 0.58), smoothstep(0.42, 0.8, D.a) * 0.55); rough = rubber ? 0.55 + 0.3 * F.g : 0.8 + 0.18 * F.g; metal = 0.0; N = bump(N, h);
      } else { // uso: manchas, chorreado, polvo cerca del piso, rayones y pintura saltada en los cantos
        vec4 F = tri(Q * 5.3 + 0.71, w); float g = A.r * 0.55 + B.r * 0.45, side = step(an.y, 0.7), dust = uPlain < 0.5 ? exp(-max(vP.y, 0.0) * 4.0) * side : 0.0;
        c *= 0.76 + 0.4 * g + 0.1 * (F.g - 0.5) * near; float drip = side * smoothstep(0.55, 0.8, texture2D(uNoise, vec2(uv.x * 0.83, uv.y * 0.05 + 0.3)).r) * smoothstep(0.35, 0.7, A.a + 0.25 * B.r); c *= 1.0 - 0.3 * drip; c = mix(c, vec3(0.055, 0.047, 0.038), clamp(dust * smoothstep(0.25, 0.7, g + 0.2 * F.r) * 0.55, 0.0, 0.6));
        float scr = max(B.b * 0.8, F.b * near * 0.7) * smoothstep(0.3, 0.6, A.g + A.r * 0.4), edge = smoothstep(26.0, 60.0, fold) * step(fold, 900.0) * smoothstep(7.0, 2.0, far), chip = edge * smoothstep(0.38, 0.62, B.r * 0.55 + F.r * 0.45 + 0.08) + smoothstep(0.86, 0.98, B.a * 0.7 + F.a * 0.45) * 0.45 * near; if (uPlain > 0.5) { chip *= 0.45; scr *= 0.5; } bool paint = metal < 0.5;
        c = mix(c, paint ? mix(c * 0.45, vec3(min(0.3, 0.035 + 1.5 * dot(c, vec3(0.333)))), 0.55) : c * 1.35, clamp(chip * 0.75 + scr * 0.3, 0.0, 0.85)); if (paint) metal = mix(metal, 0.7, chip * 0.7); c *= 1.0 - 0.35 * edge * (1.0 - chip) * 0.4;
        rough = clamp(rough + (g - 0.5) * 0.34 + (F.g - 0.5) * 0.16 * near - scr * 0.12 + dust * 0.2 + (B.a - 0.35) * 0.16, 0.09, 1.0); N = bump(N, (F.g * 0.00022 + B.r * 0.0011 - scr * 0.00035) * near); gloss = 1.0 - 0.4 * dust;
      }
    }
    if (code == ${WALL}) { // paneles con junta y remaches
      vec2 p = (an.y > 0.7 ? uv + vec2(0.5) : vec2(uv.x + 0.5, uv.y)) / vec2(1.0, an.y > 0.7 ? 1.0 : 0.65); float j = max(line(p.x + 0.5, 0.012), line(p.y + 0.5, 0.018)); c *= 0.95 + 0.1 * h31(vec3(floor(p), 3.0)); c *= 1.0 - 0.6 * j; gloss = 1.0 - j;
      vec2 r = abs(fract(p) - 0.5) - vec2(0.45, 0.43); float b = smoothstep(0.014, 0.008, length(r * vec2(1.0, 0.65))) * smoothstep(6.0, 2.0, far); c = mix(c, c * 0.45, b);
    } else if (code == ${FLOOR}) { // pasillos de chapa y el resto de rejilla; las juntas marcan las baldosas
      vec2 l = vec2(vP.x - 5.0 * floor((vP.x + 2.5) / 5.0), vP.z - 5.0 * floor((vP.z + 0.5) / 5.0) - 2.0), t = fract(vP.xz + 0.5) - 0.5; bool walk = min(abs(l.x), abs(l.y)) < 0.5; float seam = max(line(vP.x, 0.028), line(vP.z, 0.028)), fade = smoothstep(9.0, 2.5, far);
      if (walk) { vec2 q = vP.xz * 11.0; float o = mod(floor(q.x) + floor(q.y), 2.0); vec2 f = fract(q) - 0.5; if (o > 0.5) f = f.yx; f = mat2(0.7071, 0.7071, -0.7071, 0.7071) * f; float d = smoothstep(0.1, 0.05, abs(f.x)) * smoothstep(0.42, 0.34, abs(f.y)) * step(max(abs(t.x), abs(t.y)), 0.46);
        c = c * 1.45 * (1.0 + d * 0.5 * fade); rough = mix(rough, 0.3, d * fade); }
      else { float edge = step(0.455, max(abs(t.x), abs(t.y))), ax = 0.6 * smoothstep(0.12, 0.02, fwidth(vP.x * 22.0) * 0.3), bars = 1.0 - smoothstep(0.55, 0.7, abs(fract(vP.x * 22.0) - 0.5) * 2.0), cross = 1.0 - smoothstep(0.7, 0.8, abs(fract(vP.z * 6.0) - 0.5) * 2.0), k = max(max(1.0 - bars, 1.0 - cross), edge);
        k = mix(0.55, k, clamp(1.0 - fwidth(vP.x * 22.0), 0.0, 1.0)); c *= mix(0.1, 0.95, k); metal *= k; gloss = k; rough = mix(1.0, rough, k); }
      c *= 1.0 - 0.75 * seam; gloss *= 1.0 - seam; vec2 r = abs(t) - 0.44; c *= 1.0 - 0.5 * smoothstep(0.022, 0.012, length(r)) * fade;
      if (min(abs(l.x), abs(l.y)) < 0.5 && abs(abs(abs(l.x) < 0.5 ? l.x : l.y) - 0.47) < 0.012) c = mix(c, vec3(0.75, 0.42, 0.08), 0.55 * step(0.5, max(abs(l.x), abs(l.y)))); // guía ámbar del pasillo
    } else if (code == ${LAMP}) { glow = vL.rgb * 1.15; c = vL.rgb * 0.4; }
    else if (code == ${HOT}) { float f = 0.75 + 0.25 * noise(vec3(vO.xy * 9.0, uTime * 2.6)) + 0.12 * sin(uTime * 11.0); c *= 0.12; glow = mix(vec3(0.05, 0.008, 0.002), mix(vC.rgb, vec3(1.0, 0.72, 0.3), 0.16 * f) * 2.3 * f, work); }
    else if (code >= 5 && code <= 7) { // pulso que corre por la línea; vU.x = metros desde el origen
      float k = fract(vU.x * (code == 5 ? 0.55 : 0.4) - uTime * (code == 5 ? 1.5 : 0.8)), b = code == 7 ? smoothstep(0.62, 0.7, k) * smoothstep(0.98, 0.9, k) : pow(k, 5.0) * smoothstep(1.0, 0.985, k);
      vec3 gl = code == 5 ? vec3(1.0, 0.6, 0.12) : code == 6 ? vec3(0.2, 0.72, 1.0) : vec3(0.95, 0.97, 1.0); glow = gl * work * (b * (code == 7 ? 0.6 : 1.5) + 0.03); }
    else if (code == ${HAZARD}) { float k = smoothstep(-0.06, 0.06, sin((uv.x + uv.y) * 42.0)); c = mix(c, vec3(0.018), k); }
    else if (code == ${LIQUID}) { // burbujas que suben
      vec2 q = vec2(atan(N.x, N.z) * 2.6, vO.y * 13.0 - uTime * 2.2 * step(0.02, work)), i = floor(q), f = fract(q) - 0.5; float h = h31(vec3(i, 7.0)), d = length(f - (vec2(h, fract(h * 7.0)) - 0.5) * 0.55), b = smoothstep(0.24, 0.17, d) * step(0.42, h) * (0.4 + 0.6 * smoothstep(0.05, 0.16, d));
      glow = vC.rgb * (0.2 + 0.5 * work) + vec3(0.7, 0.95, 1.0) * b * work * 1.6; c *= 0.4; gloss = 1.6; }
    else if (code == ${TEXT}) { float a = texture2D(uText, vU).r; vec3 ink = dot(c, vec3(0.33)) > 0.12 ? vec3(0.02, 0.022, 0.026) : vec3(0.8, 0.76, 0.66); c = mix(c, ink, a * 0.92); }
    else if (code == ${CHASE}) { float k = vU.x; glow = work > 0.02 ? vC.rgb * (step(k, fract(uTime * 0.35) * 1.2) * 1.5 + 0.1) : vL.rgb * 0.25 * step(k, 0.2); c *= 0.1; }
    else if (code == ${LOUVER}) { float k = fract(uv.y * 26.0); c *= mix(0.25, 1.25, smoothstep(0.15, 0.6, k)); }
    else if (code == ${LEAF}) { N = normalize(N + vec3(0.0, 0.8, 0.0)); c *= 0.75 + 0.5 * noise(vP * 40.0); }
    else if (code == ${CORE}) { float r = length(vU - 0.5) * 2.0, p = 0.5 + 0.5 * sin(uTime * (3.0 + 9.0 * work) - r * 9.0); glow = mix(vC.rgb * 0.14, mix(vC.rgb, vec3(1.0), 0.35 * (1.0 - r) * p) * (0.75 + 0.75 * p), clamp(work, 0.0, 1.0)); c *= 0.1; }
    else if (code == ${LEVEL}) { float on = step(vU.x, work); glow = (work < 0.21 ? vec3(1.0, 0.36, 0.06) : vC.rgb) * (on * 1.5 + 0.05); c *= 0.1; } // un segmento por escalón de carga
    else if (code == ${FROST}) { vec3 q = vO * 1.7, w = an / (an.x + an.y + an.z); float k = smoothstep(0.38, 0.62, tri(q, w).r * 0.6 + tri(q * 5.0, w).g * 0.35 + 0.16 * sin(vO.y * 7.0)); c = mix(c, vec3(0.72, 0.82, 0.9), k); rough = mix(rough, 0.92, k); metal *= 1.0 - k; }
    else if (code == ${BEACON}) { float k = pow(0.5 + 0.5 * sin(uTime * 7.0), 3.0); glow = vC.rgb * (0.15 + 2.6 * k); c *= 0.3; }
    else if (code == ${GHOST}) { // equipo que falta: solo trazos y trama
      vec2 g = mod(gl_FragCoord.xy, 2.0); float fr = 1.0 - abs(dot(N, normalize(uEye - vP))), k = step(0.62, fr) + line(vP.y * 7.0 - uTime * 0.3, 0.12); if (k < 0.5 && (g.x < 1.0 || g.y < 1.0)) discard;
      gl_FragColor = vec4(film(vec3(0.12, 0.42, 0.55) * (0.35 + fr + k * 0.6)), 1.0);
      #include <colorspace_fragment>
      return; }
    vec3 o = shade(vP, N, c, clamp(rough, 0.06, 1.0), metal, gloss) + glow;
    if (uFocus > 0.5 && abs(vSlot - uFocus) < 0.5 && (code < 5 || code > 7)) { float fr = pow(1.0 - abs(dot(N, normalize(uEye - vP))), 2.0); o += vec3(1.0, 0.55, 0.12) * fr * fr * 0.5; }
    gl_FragColor = vec4(film(o), 1.0);
    #include <colorspace_fragment>
  }`;

// Teclado de la computadora, distribución latinoamericana: [texto, ancho en teclas, color]. Sin texto y sin color, un hueco
const row = (t) => [...t].map((c) => [c, 1]), KEYS = [
  [['Esc', 1, 'korange'], ['', 1, ''], ...[1, 2, 3, 4].map((n) => [`F${n}`, 1]), ['', 0.5, ''], ...[5, 6, 7, 8].map((n) => [`F${n}`, 1, 'kdark']), ['', 0.5, ''], ...[9, 10, 11, 12].map((n) => [`F${n}`, 1])],
  [...row("|1234567890'¿"), ['⟵', 2, 'kdark']], [['Tab', 1.5, 'kdark'], ...row('QWERTYUIOP´+'), ['}', 1.5, 'kdark']], [['Bloq', 1.75, 'kdark'], ...row('ASDFGHJKLÑ{'), ['Intro', 2.25, 'korange']],
  [['Mayús', 2.25, 'kdark'], ...row('ZXCVBNM,.-'), ['Mayús', 2.75, 'kdark']], [['Ctrl', 1.25, 'kdark'], ['Fn', 1.25, 'kdark'], ['Alt', 1.25, 'kdark'], ['', 6.25, 'kcream'], ['Alt', 1.25, 'kdark'], ['◆', 1.25, 'kdark'], ['Menú', 1.25, 'kdark'], ['Ctrl', 1.25, 'kdark']]];
const LABELS = ['MOTOR', 'RUMBO', 'ÓRBITA', 'TREN', 'LUCES', 'RADAR', 'SONDA', 'RADIO', 'AIRE', 'DEPÓSITO', 'MAPA', 'ALERTA', 'CALOR', 'NAVEGACIÓN', 'PROPULSIÓN', 'ENERGÍA', 'SOPORTE VITAL', 'NAV', 'EST', 'BORRA', 'OK', 'BOMBA A', 'BOMBA B', 'MEZCLA', 'FLUJO', 'BRILLO', 'VOZ', 'ZOOM', 'RED 1', 'RED 2', 'RED 3', 'RED 4', 'AUX', '0', '•', '✓'];

// ------------------------------------------------------------------ rótulos: una sola textura con todos los textos
const WORDS = [...Object.values(ROOMS).map((r) => r.name.toUpperCase()), ...Object.values(MACH).map((m) => m.name.toUpperCase()), 'AMPLIAR', 'PRECAUCIÓN', 'OXÍGENO', 'CARGA', 'TANQUE', 'ALTA TENSIÓN', 'NO OBSTRUIR', '▲', '▼', 'H₂O', 'N₂', '+6 T', '01', '02', '03', '04', 'HERRAMIENTAS', 'EXTINTOR', 'DERIVA', 'VACÍO', 'SONDAS'];
WORDS.push(...KEYS.flat().map((q) => q[0]).filter(Boolean), ...LABELS);
const ATLAS = { w: 1024, h: 1024, line: 44, at: new Map(), tex: null };
function atlas() {
  if (ATLAS.tex) return ATLAS.tex;
  const c = document.createElement('canvas'); c.width = ATLAS.w; c.height = ATLAS.h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.font = '700 36px "Bahnschrift", "Segoe UI", sans-serif'; x.textBaseline = 'middle';
  let u = 4, v = 0; for (const t of new Set(WORDS)) { const w = Math.ceil(x.measureText(t).width) + 12; if (u + w > ATLAS.w) { u = 4; v += ATLAS.line; } x.fillText(t, u + 6, v + 23); ATLAS.at.set(t, [u, v, w]); u += w + 6; }
  const t = ATLAS.tex = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// ------------------------------------------------------------------ armado de geometría
const _iq = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _n = new THREE.Vector3(), _c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0), AX = { x: [0, 0, PI / 2], y: [0, 0, 0], z: [PI / 2, 0, 0] };
// Caja con cantos rebajados: 24 vértices; los triángulos se orientan una sola vez
const BOX = (() => {
  const id = (sx, sy, sz, a) => ((sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)) * 3 + a, idx = [], P = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) P[id(sx, sy, sz, a)] = [sx, sy, sz].map((v, i) => (i === a ? v : v * 0.8));
  const tri = (a, b, c) => { const [A, B, C] = [P[a], P[b], P[c]], u = B.map((v, i) => v - A[i]), v = C.map((w, i) => w - A[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; idx.push(...(n[0] * A[0] + n[1] * A[1] + n[2] * A[2] > 0 ? [a, b, c] : [a, c, b])); }, quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const put = (a, va, b, vb, c, vc, f) => { const s = []; s[a] = va; s[b] = vb; s[c] = vc; return id(s[0], s[1], s[2], f); };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of [-1, 1]) quad(put(a, s, b, -1, c, -1, a), put(a, s, b, 1, c, -1, a), put(a, s, b, 1, c, 1, a), put(a, s, b, -1, c, 1, a)); for (const s of [-1, 1]) for (const t of [-1, 1]) quad(put(b, s, c, t, a, -1, b), put(b, s, c, t, a, 1, b), put(b, s, c, t, a, 1, c), put(b, s, c, t, a, -1, c)); }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) tri(id(sx, sy, sz, 0), id(sx, sy, sz, 1), id(sx, sy, sz, 2)); return idx;
})();
const CACHE = new Map(), shared = (k, f) => { let g = CACHE.get(k); if (!g) CACHE.set(k, g = f()); return g; }; // primitivas repetidas

/** Cilindro abierto visto por dentro */
const inner = (r, h) => { const g = new THREE.CylinderGeometry(r, r, h, 32, 1, true), n = g.attributes.normal.array, x = g.index.array; for (let i = 0; i < n.length; i++) n[i] *= -1; for (let i = 0; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]]; return g; };

/** Junta piezas pintadas en una sola geometría. slot: máquina a la que pertenecen (0, ninguna) */
class Paint {
  constructor() { this.pos = []; this.nor = []; this.tint = []; this.surf = []; this.uv = []; this.idx = []; this.o = [0, 0, 0]; }
  get n() { return this.pos.length / 3; }
  /** mat: nombre de PAL o [color, aspereza, metal, brillo, dibujo] */
  raw(mat, pos, nor, idx, m = null, uv = null) {
    const p = typeof mat === 'string' ? PAL[mat] : mat; if (!p) throw new Error(`pintura: ${mat}`);
    const h = p[0], c = [h >> 16, h >> 8 & 255, h & 255, (p[3] || 0) * 255], s = [(p[1] ?? 0.6) * 255, (p[2] || 0) * 255, p[4] || 0, p[5] || 0], base = this.n, [ox, oy, oz] = this.o, e = m?.elements;
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i], y = pos[i + 1], z = pos[i + 2], a = nor[i], b = nor[i + 1], d = nor[i + 2];
      if (e) { [x, y, z] = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; [a, b, d] = [e[0] * a + e[4] * b + e[8] * d, e[1] * a + e[5] * b + e[9] * d, e[2] * a + e[6] * b + e[10] * d]; const l = Math.hypot(a, b, d) || 1; a /= l; b /= l; d /= l; }
      this.pos.push(x + ox, y + oy, z + oz); this.nor.push(a, b, d); this.tint.push(c[0], c[1], c[2], c[3]); this.surf.push(s[0], s[1], s[2], s[3]); this.uv.push(uv ? uv[i / 3 * 2] : 0, uv ? uv[i / 3 * 2 + 1] : 0);
    }
    for (const i of idx) this.idx.push(base + i); return this;
  }
  /** Geometría de Three; la escala tiene que ser pareja o de un cuerpo suave */
  add(mat, g, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], uv = false) {
    _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scale)); const a = g.attributes, idx = g.index ? g.index.array : Array.from({ length: a.position.count }, (_, i) => i); let nor = a.normal.array;
    if (scale[0] !== scale[1] || scale[1] !== scale[2]) { nor = new Float32Array(nor); for (let i = 0; i < nor.length; i++) nor[i] /= scale[i % 3] ** 2; } // la matriz vuelve a multiplicar por la escala
    return this.raw(mat, a.position.array, nor, idx, _m, uv ? a.uv.array : null);
  }
  /** Caja centrada en x, y, z. r: canto · rot: giro */
  b(mat, w, h, d, x, y, z, { r = Math.min(0.018, Math.min(w, h, d) * 0.28), rot = null } = {}) {
    const H = [w / 2, h / 2, d / 2], pos = [], nor = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) [sx, sy, sz].forEach((s, i) => { pos.push(s * (i === a ? H[i] : H[i] - r)); nor.push(i === a ? s : 0); });
    return this.raw(mat, pos, nor, BOX, _m.compose(_p.set(x, y, z), rot ? _q.setFromEuler(_e.set(...rot)) : _q.identity(), _s.set(1, 1, 1)));
  }
  /** Cilindro centrado; ax: eje · r2: radio de la otra punta */
  cyl(mat, r, h, x, y, z, { ax = 'y', r2 = r, seg = r > 0.25 ? 28 : r > 0.06 ? 18 : 10, open = false, uv = false, rot = AX[ax] } = {}) { return this.add(mat, shared(`c${r},${r2},${h},${seg},${open}`, () => new THREE.CylinderGeometry(r2, r, h, seg, 1, open)), [x, y, z], rot, [1, 1, 1], uv); }
  /** Aro; ax: eje que lo atraviesa */
  tor(mat, R, r, x, y, z, { ax = 'y', arc = 2 * PI, seg = R > 0.3 ? 36 : 20, side = 8, rot = null } = {}) { return this.add(mat, shared(`t${R},${r},${seg},${side},${arc}`, () => new THREE.TorusGeometry(R, r, side, seg, arc)), [x, y, z], rot || (ax === 'y' ? [PI / 2, 0, 0] : ax === 'x' ? [0, PI / 2, 0] : [0, 0, 0])); }
  sph(mat, r, x, y, z, { sy = 1, half = false, rot = [0, 0, 0], seg = r > 0.2 ? 24 : 12 } = {}) { return this.add(mat, shared(`s${r},${half},${seg}`, () => new THREE.SphereGeometry(r, seg, half ? seg / 4 : seg / 2, 0, 2 * PI, 0, half ? PI / 2 : PI)), [x, y, z], rot, [1, sy, 1]); }
  disc(mat, r, x, y, z, rot = [0, 0, 0], uv = true) { return this.add(mat, shared(`d${r}`, () => new THREE.CircleGeometry(r, 28)), [x, y, z], rot, [1, 1, 1], uv); }
  plane(mat, w, h, x, y, z, rot = [0, 0, 0], uv = true) { return this.add(mat, shared(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h)), [x, y, z], rot, [1, 1, 1], uv); }
  /** Cuatro esquinas; mira hacia donde a→b→c gira a la izquierda */
  quad(mat, a, b, c, d) { _n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(_p.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize(); const n = [_n.x, _n.y, _n.z]; return this.raw(mat, [...a, ...b, ...c, ...d], [...n, ...n, ...n, ...n], [0, 1, 2, 0, 2, 3]); }
  /** Caño por una lista de puntos; ts: metros recorridos en cada uno, para los pulsos */
  hose(mat, pts, r, side = 8, ts = null, cap = false) {
    const pos = [], nor = [], idx = [], uv = [], n = pts.length, V = pts.map((p) => new THREE.Vector3(...p)); let S0 = null;
    for (let i = 0; i < n; i++) {
      const T = V[Math.min(n - 1, i + 1)].clone().sub(V[i]).normalize(); if (i) T.add(V[i].clone().sub(V[i - 1]).normalize()).normalize(); if (i === n - 1) T.copy(V[i]).sub(V[i - 1]).normalize();
      const X = S0 ? S0.addScaledVector(T, -S0.dot(T)).normalize() : (Math.abs(T.y) > 0.9 ? new THREE.Vector3(1, 0, 0).cross(T) : T.clone().cross(Y)).normalize(), Z = X.clone().cross(T); S0 = X.clone(); let R = r;
      if (i && i < n - 1) R = r / Math.max(0.5, Math.sqrt((1 + V[i + 1].clone().sub(V[i]).normalize().dot(V[i].clone().sub(V[i - 1]).normalize())) / 2)); // codos en inglete sin angostarse
      for (let j = 0; j <= side; j++) { const a = j / side * 2 * PI, c = Math.cos(a), s = Math.sin(a), N = [X.x * c + Z.x * s, X.y * c + Z.y * s, X.z * c + Z.z * s]; pos.push(V[i].x + N[0] * R, V[i].y + N[1] * R, V[i].z + N[2] * R); nor.push(...N); uv.push(ts ? ts[i] : 0, j / side); if (i && j < side) { const q = (i - 1) * (side + 1) + j; idx.push(q, q + 1, q + side + 1, q + 1, q + side + 2, q + side + 1); } }
    }
    this.raw(mat, pos, nor, idx, null, uv); if (cap) for (const p of [pts[0], pts[n - 1]]) this.sph(mat, r, ...p, { seg: 8 }); return this;
  }
  /** Curva suave por unos pocos puntos */
  bend(mat, pts, r, side = 8, n = 14) { return this.hose(mat, new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))).getPoints(n).map((v) => v.toArray()), r, side); }
  bar(mat, a, b, r, side = 8) { return this.hose(mat, [a, b], r, side); }
  /** Texto del atlas en una chapa de alto h; max: ancho máximo */
  txt(mat, str, h, x, y, z, rot = [0, 0, 0], max = 9) {
    atlas(); const a = ATLAS.at.get(str); if (!a) return this; let w = h * a[2] / ATLAS.line; if (w > max) { h *= max / w; w = max; }
    const u0 = a[0] / ATLAS.w, u1 = (a[0] + a[2]) / ATLAS.w, v1 = 1 - a[1] / ATLAS.h, v0 = 1 - (a[1] + ATLAS.line) / ATLAS.h;
    return this.raw(mat, [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(...rot)), _s.set(1, 1, 1)), [u0, v0, u1, v0, u1, v1, u0, v1]);
  }
  /** Tecla de verdad: base ancha, lados inclinados, canto rebajado y cara de arriba. B: tablero donde va · u, v: centro · h0: altura de apoyo */
  key(mat, B, w, d, u, v, h0, h = 0.011) {
    const i = Math.min(0.0036, w * 0.13), ring = (g, y, s = 0) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => B.at(u + a * (w / 2 - g), v + b * (d / 2 - g) - s, y)), R = [ring(0, h0), ring(i, h0 + h * 0.84, 0.0007), ring(i + Math.min(0.0022, w * 0.08), h0 + h, 0.0009)];
    for (let n = 0; n < 2; n++) for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; this.quad(mat, R[n][j], R[n][q], R[n + 1][q], R[n + 1][j]); } return this.quad(mat, ...R[2]);
  }
  /** Bulones en círculo o fila */
  bolts(mat, r, R, n, x, y, z, ax = 'z') { for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, c = Math.cos(a) * R, s = Math.sin(a) * R; this.cyl(mat, r, r, x + (ax === 'x' ? 0 : c), y + (ax === 'y' ? 0 : s), z + (ax === 'z' ? 0 : ax === 'x' ? c : s), { ax, seg: 6 }); } return this; }
  /** Pasa a arreglos compactos, listos para copiar */
  done() { return { pos: new Float32Array(this.pos), nor: Int8Array.from(this.nor, (v) => Math.round(v * 127)), tint: Uint8Array.from(this.tint), surf: Uint8Array.from(this.surf), uv: new Float32Array(this.uv), idx: new Uint32Array(this.idx), n: this.n }; }
}
function geometry(o) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.nor, o.nor.length / o.n, true)); g.setAttribute('tint', new THREE.BufferAttribute(o.tint, 4, true)); g.setAttribute('surf', new THREE.BufferAttribute(o.surf, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(o.uv, 2)); g.setIndex(new THREE.BufferAttribute(o.idx, 1)); return g;
}
/** Copia piezas ya armadas a una sola geometría: [{o: pieza, r: cuartos de vuelta, x, y, z, slot, ghost}] */
function merge(list) {
  let n = 0, m = 0; for (const { o } of list) { n += o.n; m += o.idx.length; }
  const out = { pos: new Float32Array(n * 3), nor: new Int8Array(n * 4), tint: new Uint8Array(n * 4), surf: new Uint8Array(n * 4), uv: new Float32Array(n * 2), idx: new Uint32Array(m), n }; let v = 0, i = 0;
  for (const { o, r = 0, x = 0, y = 0, z = 0, slot, ghost } of list) {
    const c = [1, 0, -1, 0][r & 3], s = [0, 1, 0, -1][r & 3];
    for (let k = 0; k < o.n; k++) { const a = k * 3, b = (v + k) * 3, d = (v + k) * 4, X = o.pos[a], Z = o.pos[a + 2], P = o.nor[a], R = o.nor[a + 2]; out.pos[b] = X * c + Z * s + x; out.pos[b + 1] = o.pos[a + 1] + y; out.pos[b + 2] = Z * c - X * s + z; out.nor[d] = P * c + R * s; out.nor[d + 1] = o.nor[a + 1]; out.nor[d + 2] = R * c - P * s; }
    out.tint.set(o.tint, v * 4); out.surf.set(o.surf, v * 4); out.uv.set(o.uv, v * 2);
    if (slot !== undefined) for (let k = 0; k < o.n; k++) out.surf[(v + k) * 4 + 3] = slot; if (ghost) for (let k = 0; k < o.n; k++) out.surf[(v + k) * 4 + 2] = GHOST;
    for (let k = 0; k < o.idx.length; k++) out.idx[i + k] = o.idx[k] + v; v += o.n; i += o.idx.length;
  }
  return out;
}
const proto = new Map(), made = (k, f) => { let o = proto.get(k); if (!o) { const p = new Paint(); f(p); proto.set(k, o = p.done()); } return o; };

// ------------------------------------------------------------------ salas
// Las paredes se arman mirando a +z, con la pared en z = −2,5 respecto del centro de la sala; u a la derecha, d hacia adentro.
const FACE = 0.04, seed = (n) => { let s = n * 7919 + 17; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
function wall(k, type, kind, panel, n) {
  const A = acc(LOOK[type][0]), z0 = -2.5, d = z0 + FACE, rnd = seed(n), B = (m, w, h, dp, u, y, from = 0.03, o) => k.b(m, w, h, dp, u, y, z0 + from + dp / 2, o), flat = (m, u0, u1, y0, y1, z = d) => k.quad(m, [u0, y0, z], [u1, y0, z], [u1, y1, z], [u0, y1, z]);
  const front = type === 'cabina' && kind === 'window', side = type === 'cabina' && kind === 'side', door = kind === 'door', soft = type === 'cabina' ? 'low' : 'wall';
  // Paños con sus aberturas
  const sheet = (m, y0, y1, holes) => { const s = new THREE.Shape([[-2.5, y0], [2.5, y0], [2.5, y1], [-2.5, y1]].map((p) => new THREE.Vector2(...p))); s.holes = holes; k.add(m, new THREE.ShapeGeometry(s, 20), [0, 0, d]); };
  const round = (x, y, r) => new THREE.Path().absarc(x, y, r, 0, 2 * PI, true), box = (a, b, c, e) => new THREE.Path([[a, c], [a, e], [b, e], [b, c]].map((p) => new THREE.Vector2(...p)));
  if (door) for (const s of [-1, 1]) { const [a, b] = s < 0 ? [-2.5, -0.7] : [0.7, 2.5]; flat('low', a, b, 0, 0.9); flat(soft, a, b, 0.9, 2.2); }
  else if (front) { flat('low', -2.5, 2.5, 0, 0.75); flat('low', -2.5, -2, 0.75, 2.35); flat('low', 2, 2.5, 0.75, 2.35); flat('low', -2.5, 2.5, 2.35, 2.6); }
  else { flat('low', -2.5, 2.5, 0, 0.9); if (kind === 'port') sheet(soft, 0.9, 2.2, [round(-1, 1.5, 0.28), round(1, 1.5, 0.28)]); else if (side) sheet(soft, 0.9, 2.2, [box(...(n % 2 ? [0.2, 1.8] : [-1.8, -0.2]), 0.901, 2.1)]); else flat(soft, -2.5, 2.5, 0.9, 2.2); }
  if (door) flat(soft, -0.7, 0.7, 2.1, 2.2);
  if (!front) k.quad('ceil', [-2.5, 2.2, d], [2.5, 2.2, d], [2.5, 2.6, d + 0.4], [-2.5, 2.6, d + 0.4]); // cornisa inclinada
  // Zócalo, banda de color y cañerías altas
  const runs = door ? [[-2.44, -0.86], [0.86, 2.44]] : [[-2.44, 2.44]];
  for (const [a, b] of runs) {
    const w = b - a, u = (a + b) / 2; B('graph', w, 0.11, 0.05, u, 0.055); if (front) continue;
    if (!side) { B(A, w, 0.075, 0.022, u, 0.905); B('dsteel', w, 0.014, 0.03, u, 0.95); }
    k.bar('dsteel', [a, 2.13, z0 + 0.085], [b, 2.13, z0 + 0.085], 0.019, 8); k.bar(type === 'tanque' || type === 'soporte' ? 'sky' : 'copper', [a, 2.075, z0 + 0.075], [b, 2.075, z0 + 0.075], 0.011, 6);
  }
  // Costillas y esquineros
  const rib = (u, w = 0.13) => { B('dsteel', w, 2.2, 0.075, u, 1.1); B('graph', w * 0.42, 2.06, 0.03, u, 1.1, 0.085); if (!front) k.b('dsteel', w, 0.6, 0.075, u, 2.4, z0 + FACE + 0.17, { rot: [PI / 4, 0, 0] }); for (let i = 0; i < 4; i++) k.cyl('steel', 0.011, 0.012, u, 0.3 + i * 0.5, z0 + 0.116, { ax: 'z', seg: 6 }); };
  if (!front) for (const u of [-1.5, 1.5]) if (!side || (n % 2 ? u < 0 : u > 0)) rib(u); for (const u of [-2.43, 2.43]) B('dsteel', 0.12, 2.3, 0.12, u, 1.15, 0.02);
  if (kind === 'port') for (const u of [-1, 1]) porthole(k, u, 1.5, z0);
  if (front) {
    const F = (m, w, h, dp, u, y, from) => B(m, w, h, dp, u, y, from); F('dsteel', 4.2, 0.1, 0.16, 0, 0.73, -0.08); F('dsteel', 4.2, 0.1, 0.16, 0, 2.38, -0.08); for (const s of [-1, 1]) { F('dsteel', 0.1, 1.7, 0.16, s * 2.04, 1.55, -0.08); F('slate', 0.075, 1.62, 0.12, s * 1.02, 1.55, -0.06); F('graph', 0.025, 1.6, 0.03, s * 1.02, 1.55, 0.06); B(A, 0.02, 1.5, 0.012, s * 2.12, 1.55, 0.05); k.cyl('steel', 0.014, 0.016, s * 2.04, 2.38, z0 + 0.085, { ax: 'z', seg: 6 }); }
    B('graph', 4.0, 0.03, 0.03, 0, 0.795, 0.03);
  }
  if (side) { const c = n % 2 ? 1 : -1; B('dsteel', 1.76, 0.08, 0.14, c, 0.88, -0.05); B('dsteel', 1.76, 0.08, 0.14, c, 2.12, -0.05); for (const s of [-1, 1]) B('dsteel', 0.08, 1.3, 0.14, c + s * 0.83, 1.5, -0.05); B('rubber', 1.6, 0.02, 0.1, c, 0.925, -0.04); }
  if (door) { // marco, umbral, luces guía y rótulo
    for (const s of [-1, 1]) { B('dsteel', 0.15, 2.18, 0.13, s * 0.775, 1.09, -0.03); B(A, 0.05, 2.1, 0.02, s * 0.79, 1.07, 0.1); B('graph', 0.02, 2.06, 0.05, s * 0.706, 1.05, 0); B('lampW', 0.012, 1.5, 0.014, s * 0.8 + s * 0.04, 1.2, 0.1, { r: 0.002 }); k.b('dsteel', 0.17, 0.17, 0.12, s * 0.7, 2.1, z0 + 0.03, { rot: [0, 0, PI / 4] }); }
    B('dsteel', 1.7, 0.16, 0.13, 0, 2.18, -0.03); B('graph', 1.4, 0.03, 0.05, 0, 2.1, 0); B('hazard', 1.4, 0.014, 0.16, 0, 0.004, -0.03, { r: 0.003 }); // el rótulo con el destino lo pone room()
    B('graph', 0.12, 0.2, 0.03, 1.0, 1.25); k.b('glowC', 0.05, 0.05, 0.006, 1.0, 1.29, z0 + 0.065); k.b('dsteel', 0.07, 0.025, 0.012, 1.0, 1.2, z0 + 0.065); // botonera
  }
  if (panel) { // por acá se puede ampliar la nave
    B('hazard', 1.5, 2.06, 0.03, 0, 1.06); B('dsteel', 1.36, 1.92, 0.055, 0, 1.06); for (const s of [-1, 1]) { B('slate', 0.6, 1.8, 0.03, s * 0.32, 1.06, 0.075); B(A, 0.5, 0.05, 0.01, s * 0.32, 1.72, 0.1); B('hazard', 0.5, 0.07, 0.01, s * 0.32, 0.26, 0.1); for (const y of [0.45, 1.06, 1.66]) B('steel', 0.05, 0.13, 0.03, s * 0.655, y, 0.08); }
    k.cyl('graph', 0.21, 0.02, 0, 1.12, z0 + 0.115, { ax: 'z' }); k.tor('steel', 0.21, 0.014, 0, 1.12, z0 + 0.12, { ax: 'z' }); k.b('glowC', 0.2, 0.05, 0.012, 0, 1.12, z0 + 0.13); k.b('glowC', 0.05, 0.2, 0.012, 0, 1.12, z0 + 0.13); k.txt('tdark', 'AMPLIAR', 0.1, 0, 1.5, z0 + 0.108);
  }
  // Equipo amarrado a la pared: nunca pasa de 15 cm
  if (front || side && kind === 'side' && type !== 'cabina') return;
  const bays = []; for (const s of [-1, 1]) { bays.push([s * 1.99, 0.78, 0.13, type === 'cabina' && side ? 0.8 : 1.95]); if (!side) bays.push([s * (door ? 1.15 : 1.0), door ? 0.42 : 0.82, 0.13, door || kind === 'port' ? 0.82 : 1.95]); } if (!door && !panel && !side) bays.push([0, 0.84, 0.13, 1.95]);
  bays.forEach(([u, w, y0, y1], i) => { if (!(side && u * (n % 2 ? 1 : -1) > 0)) dress(k, type, u, w, y0, y1, z0 + FACE, A, i + n, rnd); });
}
function porthole(k, u, y, z0) {
  k.add('dsteel', inner(0.28, 0.2), [u, y, z0 - 0.06], [PI / 2, 0, 0]); // el túnel se ve por dentro
  k.tor('steel', 0.3, 0.032, u, y, z0 + 0.05, { ax: 'z', seg: 32 }).tor('graph', 0.345, 0.018, u, y, z0 + 0.045, { ax: 'z', seg: 32 }).tor('rubber', 0.272, 0.012, u, y, z0 + 0.03, { ax: 'z', seg: 32 }).bolts('dsteel', 0.012, 0.3, 10, u, y, z0 + 0.086); k.b('orange', 0.05, 0.09, 0.03, u + 0.35, y, z0 + 0.06);
}
/** Lo que cuelga de un paño de pared entre costillas; z: cara de la pared */
function dress(k, type, u, w, y0, y1, z, A, n, rnd) {
  const tall = y1 > 1.2, B = (m, W, H, D, x, y, from = 0, o) => k.b(m, W, H, D, u + x, y, z + from + D / 2, o), pick = (n * 7 + Math.floor(rnd() * 3)) % 3;
  const lamps = (x, y, c = 3) => { for (let i = 0; i < c; i++) B(['glowC', 'glowA', 'green'][(i + n) % 3], 0.022, 0.012, 0.006, x + i * 0.04, y, 0.08); };
  if (type === 'bodega') { // contenedores con cinchas
    let y = y0 + 0.02; const paints = [A, 'orange', 'cream', 'slate', 'teal']; for (let i = 0; y < y1 - 0.25; i++) { const h = Math.min(y1 - y, [0.44, 0.56, 0.36][(i + n) % 3]), c = paints[(i * 2 + n) % 5]; B(c, w - 0.06, h - 0.03, 0.095, 0, y + h / 2, 0, { r: 0.02 }); B('graph', w - 0.14, h - 0.14, 0.012, 0, y + h / 2, 0.088); B(c, w - 0.2, h - 0.2, 0.012, 0, y + h / 2, 0.092); for (const s of [-1, 1]) B('dsteel', 0.05, 0.05, 0.105, s * (w / 2 - 0.05), y + 0.04); k.txt('tcream', ['DERIVA', 'CARGA', '01', '02', '03'][(i + n) % 5], 0.07, u - w * 0.22, y + h - 0.13, z + 0.106); y += h; }
    for (const s of [-1, 1]) { B('rubber', 0.045, y - y0, 0.108, s * w * 0.27, (y + y0) / 2); B('steel', 0.06, 0.05, 0.118, s * w * 0.27, y0 + (y - y0) * 0.55); }
  } else if (type === 'motor') { // camisa térmica o caños gruesos
    if (pick === 0) { for (let i = 0; i < Math.floor((y1 - y0) / 0.2); i++) B('gold', w - 0.04, 0.19, 0.05 + 0.018 * (i % 2), 0, y0 + 0.1 + i * 0.2, 0, { r: 0.045 }); for (const s of [-1, 1]) B('graph', 0.03, y1 - y0, 0.075, s * w * 0.3, (y0 + y1) / 2); }
    else for (let i = 0; i < 3; i++) { const x = (i - 1) * w * 0.29, r = [0.055, 0.042, 0.05][i]; k.cyl(['copper', 'cream', A][i], r, y1 - y0, u + x, (y0 + y1) / 2, z + 0.058, { seg: 14 }); for (const t of [0.12, 0.5, 0.88]) k.cyl('dsteel', r + 0.008, 0.05, u + x, y0 + (y1 - y0) * t, z + 0.058, { seg: 14 }); if (tall && i === 1) { k.tor('red', 0.06, 0.009, u + x, 1.2, z + 0.1, { ax: 'z' }); k.cyl('steel', 0.012, 0.05, u + x, 1.2, z + 0.085, { ax: 'z' }); } }
    if (tall && n % 3 === 0) k.txt('tyellow', 'ALTA TENSIÓN', 0.075, u, y1 - 0.06, z + 0.112, [0, 0, 0], w * 0.8);
  } else if (type === 'soporte') {
    if (pick < 2 || tall) for (let y = y0 + 0.05; y < y1 - 0.3; y += 0.6) { // canteros con luz de cultivo
      B('white', w - 0.04, 0.1, 0.11, 0, y + 0.05); B('graph', w - 0.08, 0.02, 0.09, 0, y + 0.1, 0.005); B('dsteel', w - 0.04, 0.035, 0.1, 0, y + 0.55); B('grow', w - 0.12, 0.012, 0.03, 0, y + 0.528, 0.04, { r: 0.002 });
      for (let i = 0; i < 44; i++) { const x = (rnd() - 0.5) * (w - 0.14), h = 0.1 + rnd() * 0.24, a = (rnd() - 0.5) * 0.9, q = u + x, b = y + 0.1, zz = z + 0.03 + rnd() * 0.045, wd = 0.011 + rnd() * 0.014, m = rnd() < 0.6 ? 'leaf' : 'leaf2', tx = q + Math.sin(a) * h, ty = b + Math.cos(a) * h, mx = q + Math.sin(a) * h * 0.55, my = b + Math.cos(a) * h * 0.55; k.quad(m, [q, b, zz], [mx + wd, my, zz + 0.012], [tx, ty, zz + 0.02], [mx - wd, my, zz + 0.004]); }
    } else for (let i = 0; i < 5; i++) { const x = (i - 2) * w * 0.18; k.cyl(i % 2 ? 'white' : 'teal', 0.05, 0.5, u + x, y0 + 0.3, z + 0.055, { seg: 14 }).sph(i % 2 ? 'white' : 'teal', 0.05, u + x, y0 + 0.55, z + 0.055, { seg: 12 }).cyl('steel', 0.018, 0.05, u + x, y0 + 0.62, z + 0.055); if (i === 2) B('graph', w, 0.04, 0.11, 0, y0 + 0.4); }
  } else if (type === 'tanque') { // colectores horizontales aislados
    for (let i = 0, y = y0 + 0.12; y < y1; y += 0.2, i++) { k.cyl(['teal', 'cream', 'steel'][(i + n) % 3], i % 3 === 2 ? 0.032 : 0.055, w + 0.05, u, y, z + 0.062, { ax: 'x', seg: 14 }); for (const s of [-1, 1]) k.cyl('dsteel', 0.066, 0.035, u + s * w * 0.34, y, z + 0.062, { ax: 'x', seg: 14 }); }
    if (tall) { B('graph', 0.2, 0.2, 0.125, 0, 1.3); k.disc('white', 0.07, u, 1.3, z + 0.127); k.b('red', 0.008, 0.055, 0.004, u + 0.012, 1.32, z + 0.13, { rot: [0, 0, -0.6] }); }
  } else if (type === 'hangar') { // herramientas y cables colgados
    B('graph', w - 0.04, y1 - y0 - 0.04, 0.02, 0, (y0 + y1) / 2); if (tall) { if (n % 3 === 0) k.txt('tyellow', 'HERRAMIENTAS', 0.075, u, y1 - 0.08, z + 0.024, [0, 0, 0], w * 0.85); for (let i = 0; i < 5; i++) { const x = (i - 2) * w * 0.17, h = 0.24 + 0.09 * ((i * 3 + n) % 4); B(['orange', 'steel', 'red', 'steel', 'yellow'][i], 0.035, h * 0.45, 0.035, x, 1.58 - h * 0.25, 0.03); B('steel', 0.018, h * 0.6, 0.018, x, 1.58 - h * 0.75, 0.04); B(i % 2 ? 'steel' : 'dsteel', 0.06, 0.05, 0.03, x, 1.58 - h * 1.05, 0.035); } }
    for (let i = 0; i < 3; i++) k.tor(i % 2 ? 'orange' : 'rubber', 0.13 + 0.012 * i, 0.014, u - w * 0.2, y0 + 0.36, z + 0.04 + i * 0.022, { ax: 'z', side: 6 }); B('yellow', w * 0.34, 0.4, 0.09, w * 0.22, y0 + 0.26, 0.02); B('graph', w * 0.2, 0.03, 0.03, w * 0.22, y0 + 0.5, 0.05);
  } else if (type === 'cabina') { // gavetas acolchadas
    for (let y = y0, i = 0; y < y1 - 0.2; y += 0.42, i++) { const h = Math.min(0.4, y1 - y); B(i % 3 === 1 ? 'graph' : 'slate', w - 0.05, h - 0.02, 0.07, 0, y + h / 2, 0, { r: 0.022 }); B(i % 3 === 1 ? A : 'dsteel', w * 0.3, 0.022, 0.03, 0, y + h * 0.72, 0.06); }
  } else { // sala: tableros, armarios y matafuego
    if (tall && pick === 0) { B('slate', w - 0.06, 1.0, 0.08, 0, 1.35, 0, { r: 0.015 }); for (let i = 0; i < 4; i++) { B('graph', w - 0.16, 0.17, 0.012, 0, 0.99 + i * 0.22, 0.076); for (let j = 0; j < 5; j++) B(j === (i + n) % 5 ? 'orange' : 'dsteel', 0.035, 0.06, 0.03, -w * 0.27 + j * 0.085, 0.98 + i * 0.22, 0.085); lamps(w * 0.2, 1.04 + i * 0.22, 2); } k.txt('tyellow', 'ALTA TENSIÓN', 0.06, u, 1.9, z + 0.012, [0, 0, 0], w * 0.7); }
    else if (tall && pick === 1) { k.cyl('red', 0.062, 0.42, u - 0.12, 0.62, z + 0.07).sph('red', 0.062, u - 0.12, 0.83, z + 0.07).cyl('graph', 0.02, 0.09, u - 0.12, 0.92, z + 0.07); B('graph', 0.16, 0.03, 0.13, -0.12, 0.55); k.txt('tcream', 'EXTINTOR', 0.06, u - 0.12, 1.1, z + 0.012); B('cream', w * 0.4, 0.5, 0.1, w * 0.26, 0.68); B('red', 0.1, 0.03, 0.01, w * 0.26, 0.76, 0.1); B('red', 0.03, 0.1, 0.01, w * 0.26, 0.76, 0.1); B('louver', w - 0.1, 0.4, 0.035, 0, 1.6); }
    else { const c = [A, 'slate', 'cream'][n % 3]; for (const s of [-1, 1]) { B(c, w / 2 - 0.04, y1 - y0, 0.095, s * w / 4, (y0 + y1) / 2, 0, { r: 0.015 }); B('louver', w / 2 - 0.14, 0.16, 0.012, s * w / 4, y0 + 0.16, 0.09); B('steel', 0.022, 0.13, 0.03, s * 0.055, (y0 + y1) / 2, 0.09); } if (tall) k.txt('tcream', ['01', '02', '03', '04'][n % 4], 0.12, u - w / 4, y1 - 0.18, z + 0.098); }
  }
}
/** Resta rectángulos [x0, x1, z0, z1] a otro */
const carve = (r, holes) => holes.reduce((l, h) => l.flatMap(([a, b, c, d]) => { if (h[0] >= b || h[1] <= a || h[2] >= d || h[3] <= c) return [[a, b, c, d]]; const u = Math.max(a, h[0]), v = Math.min(b, h[1]); return [[a, u, c, d], [v, b, c, d], [u, v, c, Math.max(c, h[2])], [u, v, Math.min(d, h[3]), d]].filter((q) => q[1] - q[0] > 0.03 && q[3] - q[2] > 0.03); }), [r]);
/** Piso y techo de una sala. up, down: huecos de las escaleras en el techo y en el piso */
function floors(k, type, up = [], down = []) {
  const A = acc(LOOK[type][0]), hole = type === 'hangar', cut = (m, w, h, d, x, y, z, o) => { for (const [a, b, c, e] of carve([x - w / 2, x + w / 2, z - d / 2, z + d / 2], up)) k.b(m, b - a, h, e - c, (a + b) / 2, y, (c + e) / 2, o); }, long = (m, x, r, y) => { for (const [, , c, e] of carve([x - 0.02, x + 0.02, -2.06, 2.06], up)) k.bar(m, [x, y, c], [x, y, e], r, 6); };
  if (down.length) { const s = new THREE.Shape([[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]].map((p) => new THREE.Vector2(...p))); s.holes = down.map(([a, b, c, d]) => new THREE.Path([[a, -c], [b, -c], [b, -d], [a, -d]].map((p) => new THREE.Vector2(...p)))); if (hole) s.holes.push(new THREE.Path().absarc(0, 0, 0.52, 0, 2 * PI, true)); k.add('floor', new THREE.ShapeGeometry(s, 24), [0, 0, 0], [-PI / 2, 0, 0]); } else
  if (hole) { const s = new THREE.Shape([[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]].map((p) => new THREE.Vector2(...p))); s.holes = [new THREE.Path().absarc(0, 0, 0.52, 0, 2 * PI, true)]; k.add('floor', new THREE.ShapeGeometry(s, 24), [0, 0, 0], [-PI / 2, 0, 0]); } else k.plane('floor', 5, 5, 0, 0, 0, [-PI / 2, 0, 0]);
  for (const [a, b, c, d] of carve([-2.5, 2.5, -2.5, 2.5], up)) k.plane('ceil', b - a, d - c, (a + b) / 2, HIGH, (c + d) / 2, [PI / 2, 0, 0]);
  for (const [a, b, c, d] of up) { for (const x of [a, b]) k.b('hazard', 0.05, 0.05, d - c + 0.05, x, HIGH - 0.02, (c + d) / 2, { r: 0.004 }); for (const z of [c, d]) k.b('hazard', b - a, 0.05, 0.05, (a + b) / 2, HIGH - 0.02, z, { r: 0.004 }); }
  for (const s of [-1, 1]) { // dos luminarias: una cálida y otra fría
    cut('dsteel', 0.3, 0.08, 3.6, s, 2.56, 0); cut('graph', 0.2, 0.02, 3.44, s, 2.516, 0); cut(type === 'cabina' ? 'lampD' : s < 0 ? 'lampW' : 'lampC', 0.13, 0.014, 3.36, s, 2.506, 0, { r: 0.002 }); for (const z of [-0.85, 0, 0.85]) cut('graph', 0.22, 0.012, 0.031, s, 2.497, z); long('rubber', s * 1.35, 0.018, 2.565); long(type === 'motor' ? 'copper' : 'orange', s * 1.42, 0.013, 2.57);
  }
  for (const z of [-1.5, 1.5]) { cut('dsteel', 4.3, 0.09, 0.13, 0, 2.555, z); cut('graph', 4.2, 0.02, 0.05, 0, 2.505, z); }
  cut('cream', 0.56, 0.13, 4.6, 0, 2.535, 0); for (const z of [-1, 0, 1]) cut('louver', 0.4, 0.016, 0.42, 0, 2.466, z); for (const z of [-1.95, 1.95]) cut(A, 0.57, 0.135, 0.09, 0, 2.535, z);
}

// ------------------------------------------------------------------ máquinas, con el frente a +z y la baldosa (0, 0) en el origen
const base = (k, w, d, c = 'graph') => { // patín común: ahí van las bocas
  const W = w - INSET * 2, D = d - INSET * 2; k.b(c, W, 0.34, D, 0, 0.2, 0, { r: 0.02 }); k.b('dsteel', W + 0.02, 0.05, D + 0.02, 0, 0.385, 0, { r: 0.012 }); k.b('hazard', W - 0.1, 0.022, 0.006, 0, 0.35, D / 2 + 0.006, { r: 0.001 }); for (const x of [-1, 1]) for (const z of [-1, 1]) k.b('dsteel', 0.1, 0.04, 0.1, x * (W / 2 - 0.06), 0.02, z * (D / 2 - 0.06));
};
const lampAt = (k, x, y, z, w = 0.16) => { k.b('graph', w + 0.04, 0.07, 0.05, x, y, z); k.b('status', w, 0.036, 0.02, x, y, z + 0.022, { r: 0.004 }); };
const gauge = (k, r, x, y, z, a = -0.7) => { k.cyl('dsteel', r + 0.012, 0.03, x, y, z, { ax: 'z', seg: 18 }).disc('white', r, x, y, z + 0.016).b('red', r * 0.12, r * 0.8, 0.003, x + Math.sin(-a) * r * 0.35, y + Math.cos(a) * r * 0.35, z + 0.018, { rot: [0, 0, a], r: 0 }); };
const wheel = (k, m, r, x, y, z) => { k.tor(m, r, r * 0.13, x, y, z, { ax: 'z' }); for (let i = 0; i < 3; i++) k.b(m, r * 1.9, r * 0.13, r * 0.13, x, y, z, { rot: [0, 0, i * PI / 3] }); k.cyl('steel', r * 0.2, 0.05, x, y, z, { ax: 'z' }); };
const MAKE = {
  generador(k) { // turbina acostada con aletas y bobinado
    base(k, 1, 2); const y = 0.83; k.cyl('yellow', 0.35, 0.8, 0, y, -0.34, { ax: 'z' }); for (let i = 0; i < 7; i++) k.cyl('graph', 0.385, 0.03, 0, y, -0.68 + i * 0.112, { ax: 'z' }); k.sph('yellow', 0.35, 0, y, -0.74, { half: true, rot: [-PI / 2, 0, 0], sy: 0.4 });
    k.cyl('graph', 0.28, 0.34, 0, y, 0.2, { ax: 'z' }); for (let i = 0; i < 6; i++) k.tor('copper', 0.29, 0.026, 0, y, 0.08 + i * 0.05, { ax: 'z', side: 6 });
    k.cyl('dsteel', 0.36, 0.4, 0, y, 0.6, { ax: 'z', open: true }).add('graph', inner(0.33, 0.4), [0, y, 0.6], [PI / 2, 0, 0]).cyl('graph', 0.33, 0.02, 0, y, 0.44, { ax: 'z' }).tor('orange', 0.35, 0.03, 0, y, 0.8, { ax: 'z' }); for (const r of [0.12, 0.23]) k.tor('steel', r, 0.007, 0, y, 0.8, { ax: 'z', side: 5 }); for (let i = 0; i < 4; i++) k.b('steel', 0.66, 0.012, 0.012, 0, y, 0.8, { rot: [0, 0, i * PI / 4] });
    for (const z of [-0.6, 0.1]) for (const s of [-1, 1]) k.b('dsteel', 0.08, 0.26, 0.1, s * 0.27, 0.5, z); k.bend('rubber', [[0.3, 0.4, -0.1], [0.42, 0.7, -0.05], [0.36, 1.1, 0.1], [0.1, 1.2, 0.2]], 0.028); k.b('slate', 0.3, 0.15, 0.36, 0, 1.24, -0.2); lampAt(k, 0, 1.25, 0.0, 0.2); k.txt('tyellow', 'GENERADOR', 0.085, 0, 0.23, 0.934);
  },
  electro(k) { // tres celdas con agua que burbujea
    base(k, 2, 1); k.b('white', 1.84, 0.5, 0.36, 0, 0.66, -0.24); k.b('dsteel', 1.84, 0.06, 0.8, 0, 0.44, 0);
    for (const x of [-0.6, -0.12, 0.36]) { k.cyl('liquid', 0.165, 0.78, x, 0.9, 0.13, { seg: 24 }); for (const y of [0.5, 1.3]) k.cyl('dsteel', 0.195, 0.09, x, y, 0.13, { seg: 24 }); k.cyl('steel', 0.178, 0.02, x, 0.9, 0.13, { seg: 24 }); for (let i = 0; i < 3; i++) k.bar('steel', [x + Math.sin(i * 2.09 + 0.5) * 0.185, 0.5, 0.13 + Math.cos(i * 2.09 + 0.5) * 0.185], [x + Math.sin(i * 2.09 + 0.5) * 0.185, 1.3, 0.13 + Math.cos(i * 2.09 + 0.5) * 0.185], 0.008, 6); k.bend(x < 0 ? 'sky' : 'white', [[x, 1.34, 0.13], [x, 1.5, 0.1], [x + 0.03, 1.56, -0.1], [x + 0.05, 1.5, -0.24]], 0.024); }
    k.cyl('sky', 0.07, 1.5, -0.1, 1.46, -0.27, { ax: 'x' }); k.b('white', 0.5, 0.95, 0.5, 0.67, 0.92, -0.12, { r: 0.03 }); k.b('graph', 0.36, 0.26, 0.02, 0.67, 1.18, 0.135); k.b('glowC', 0.28, 0.02, 0.008, 0.67, 1.24, 0.148); k.b('glowC', 0.2, 0.02, 0.008, 0.63, 1.19, 0.148); k.b('glowA', 0.12, 0.02, 0.008, 0.59, 1.14, 0.148); lampAt(k, 0.67, 1.45, -0.02, 0.26); k.txt('tcream', 'H₂O', 0.13, 0.67, 0.75, 0.133); k.txt('tcream', 'ELECTROLIZADOR', 0.09, 0, 0.23, 0.434);
  },
  horno(k) { // cuba revestida con boca incandescente
    base(k, 2, 2); k.cyl('brick', 0.74, 0.16, 0, 0.5, -0.1).cyl('orange', 0.8, 0.86, 0, 0.98, -0.1, { r2: 0.74 }); for (const y of [0.62, 1.0, 1.36]) k.cyl('graph', 0.82 - (y - 0.5) * 0.07, 0.07, 0, y, -0.1); k.bolts('steel', 0.022, 0.79, 14, 0, 1.36, -0.1, 'y');
    k.cyl('dsteel', 0.74, 0.26, 0, 1.53, -0.1, { r2: 0.34 }).cyl('graph', 0.2, 0.42, 0, 1.82, -0.1).cyl('dsteel', 0.235, 0.06, 0, 1.92, -0.1);
    k.b('graph', 0.86, 0.62, 0.3, 0, 0.98, 0.66, { r: 0.05 }); k.b('hot', 0.58, 0.3, 0.03, 0, 1.0, 0.81, { r: 0.01 }); for (let i = 0; i < 5; i++) k.b('graph', 0.022, 0.32, 0.03, -0.22 + i * 0.11, 1.0, 0.83); k.b('steel', 0.7, 0.05, 0.07, 0, 0.8, 0.83).b('steel', 0.7, 0.05, 0.05, 0, 1.2, 0.82); k.b('orange', 0.86, 0.1, 0.05, 0, 1.33, 0.8);
    k.b('yellow', 0.42, 0.34, 0.42, -0.68, 1.42, 0.45, { rot: [0, 0.4, 0] }).cyl('yellow', 0.13, 0.5, -0.68, 1.05, 0.45, { r2: 0.27, seg: 4, rot: [0, 0.4 + PI / 4, 0] }).b('graph', 0.36, 0.02, 0.36, -0.68, 1.595, 0.45, { rot: [0, 0.4, 0] }); k.bend('dsteel', [[-0.68, 0.85, 0.45], [-0.68, 0.7, 0.45], [-0.6, 0.62, 0.3], [-0.4, 0.62, 0.1]], 0.085);
    k.b('dsteel', 0.5, 0.05, 0.36, 0.62, 0.46, 0.66); for (let i = 0; i < 3; i++) k.b(i === 1 ? 'hot' : 'steel', 0.11, 0.07, 0.28, 0.47 + i * 0.15, 0.52, 0.66); k.b('slate', 0.3, 0.62, 0.2, 0.75, 1.05, 0.52, { rot: [0, 0.5, 0] }); gauge(k, 0.075, 0.8, 1.2, 0.63); k.b('glowA', 0.12, 0.02, 0.01, 0.8, 1.03, 0.625, { rot: [0, 0.5, 0] });
    for (const s of [-1, 1]) k.bend('copper', [[s * 0.76, 0.5, -0.5], [s * 0.86, 0.9, -0.45], [s * 0.8, 1.4, -0.4], [s * 0.4, 1.66, -0.25]], 0.035); lampAt(k, 0, 1.52, 0.6, 0.32); k.b('dsteel', 0.04, 0.05, 0.34, 0, 1.5, 0.44); k.txt('tyellow', 'FUNDIDORA', 0.11, 0, 0.23, 0.934);
  },
  sabatier(k) { // dos columnas y un serpentín
    base(k, 2, 1); k.cyl('green', 0.29, 1.3, -0.52, 1.18, -0.05).sph('green', 0.29, -0.52, 1.83, -0.05, { half: true, sy: 0.75 }).cyl('dsteel', 0.33, 0.08, -0.52, 0.5, -0.05); for (const y of [0.78, 1.72]) k.cyl('dsteel', 0.305, 0.05, -0.52, y, -0.05);
    k.b('graph', 0.24, 0.52, 0.08, -0.52, 1.25, 0.22, { r: 0.03 }); k.b([0xe05cff, 0.6, 0, 0, HOT], 0.13, 0.4, 0.02, -0.52, 1.25, 0.262, { r: 0.006 }); k.cyl('steel', 0.05, 0.2, -0.52, 2.08, -0.05);
    k.cyl('cream', 0.21, 1.0, 0.18, 1.02, -0.12).sph('cream', 0.21, 0.18, 1.52, -0.12, { half: true, sy: 0.7 }); const pts = []; for (let i = 0; i <= 70; i++) { const a = i / 10 * 2 * PI; pts.push([0.18 + Math.cos(a) * 0.245, 0.55 + i * 0.0125, -0.12 + Math.sin(a) * 0.245]); } k.hose('copper', pts, 0.024, 6);
    k.bend('steel', [[-0.52, 2.12, -0.05], [-0.4, 2.2, -0.05], [0.05, 2.05, -0.1], [0.18, 1.62, -0.12]], 0.04).bend('sky', [[-0.76, 0.36, 0.26], [-0.79, 0.62, 0.27], [-0.74, 0.92, 0.2], [-0.58, 1.0, 0.0]], 0.03);
    k.b('slate', 0.42, 0.72, 0.4, 0.66, 0.82, 0.05, { r: 0.03 }); gauge(k, 0.07, 0.57, 1.04, 0.255); gauge(k, 0.07, 0.76, 1.04, 0.255, 0.5); k.b('louver', 0.32, 0.26, 0.012, 0.66, 0.72, 0.254); lampAt(k, 0.66, 1.26, 0.1, 0.26); k.txt('tcream', 'REACTOR SABATIER', 0.09, 0, 0.23, 0.434);
  },
  cargador(k) { // columna con manguera enrollada
    base(k, 1, 1); k.b('slate', 0.56, 0.98, 0.42, 0, 0.9, -0.1, { r: 0.04 }).b('yellow', 0.57, 0.12, 0.43, 0, 1.33, -0.1, { r: 0.03 }).b('graph', 0.3, 0.52, 0.02, -0.08, 0.98, 0.115);
    for (let i = 0; i < 6; i++) { k.b('dsteel', 0.24, 0.065, 0.01, -0.08, 0.77 + i * 0.082, 0.125, { r: 0.003 }); k.raw('chase', [-0.18, 0.745 + i * 0.082, 0.133, 0.02, 0.745 + i * 0.082, 0.133, 0.02, 0.795 + i * 0.082, 0.133, -0.18, 0.795 + i * 0.082, 0.133], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], null, Array(4).fill([i / 6 + 0.05, 0]).flat()); }
    for (let i = 0; i < 4; i++) k.tor('orange', 0.17 - i * 0.006, 0.022, 0.32, 0.92, -0.16 + i * 0.05, { ax: 'x', side: 6 }); k.cyl('dsteel', 0.05, 0.2, 0.3, 0.92, -0.1, { ax: 'x' }); k.bend('orange', [[0.33, 0.76, 0.02], [0.3, 0.55, 0.22], [0.12, 0.5, 0.26], [0.17, 0.72, 0.25]], 0.022); k.b('graph', 0.09, 0.2, 0.09, 0.17, 0.78, 0.2).cyl('steel', 0.03, 0.08, 0.17, 0.91, 0.2); lampAt(k, 0, 1.45, -0.06, 0.24); k.txt('tyellow', 'CARGADOR DE SONDAS', 0.07, 0, 0.23, 0.434, [0, 0, 0], 0.7);
  },
  computadora(k) { // estación de pared; la pantalla va aparte
    k.b('slate', 0.86, 0.8, 0.5, 0, 0.42, -0.2, { r: 0.03 }).b('graph', 0.8, 0.08, 0.42, 0, 0.04, -0.2).b('louver', 0.6, 0.36, 0.012, 0, 0.4, 0.052); k.b('dsteel', 0.88, 0.05, 0.62, 0, 0.85, -0.12, { rot: [0.12, 0, 0] });
    const B = new Board(k, 0, 0.85, -0.12, 0.12), U = 0.0342, X = -0.105, top = 0.025; // teclado con carcasa, apoyamuñecas, luces y cable
    B.box('graph', 0.548, 0.02, 0.262, X, 0.052, top + 0.01, 0.007).box('black', 15 * U + 0.008, 0.004, 6 * U + 0.018, X, 0.062, top + 0.02, 0.0015).box('rubber', 0.52, 0.016, 0.052, X, 0.216, top + 0.008, 0.006).box('orange', 0.548, 0.003, 0.003, X, -0.0785, top + 0.0205, 0.0008);
    KEYS.forEach((R, i) => { let u = X - 7.5 * U; const v = 0.062 + (i - 2.5) * U + (i ? 0.004 : -0.004), h0 = top + 0.0215 + (5 - i) * 0.0008; for (const [t, w, kind = 'kcream'] of R) { if (t || kind) B.key(t, kind, w * U - 0.0032, U - 0.0032, u + w * U / 2, v, h0, 0.0115, t.length > 1 ? 0.0135 : 0.0185); u += w * U; } }); for (const j of [3, 6]) B.box('kdark', 0.009, 0.001, 0.0018, X + (1.75 + j + 0.5 - 7.5) * U, 0.062 + 0.5 * U + 0.0125, top + 0.0348, 0.0004); // marcas de F y J
    B.txt('tcream', 'DERIVA', 0.012, X - 0.23, -0.0665, top + 0.0204); for (let i = 0; i < 3; i++) B.cyl(i ? 'dsteel' : 'glowC', 0.0028, 0.002, X + 0.21 + i * 0.016, -0.0665, top + 0.0205, { seg: 10 }); k.bend('rubber', [B.at(X + 0.2, -0.075, top + 0.01), B.at(X + 0.22, -0.14, top + 0.006), B.at(X + 0.12, -0.19, top + 0.006), [0.02, 0.9, -0.37]], 0.005, 6);
    B.box('graph', 0.16, 0.022, 0.2, 0.305, 0.06, top + 0.011, 0.008).cyl('dsteel', 0.05, 0.006, 0.305, 0.035, top + 0.024, { seg: 28 }); k.tor('black', 0.041, 0.005, ...B.at(0.305, 0.035, top + 0.027), { rot: [PI / 2 + 0.12, 0, 0], seg: 28 }).sph('orange', 0.037, ...B.at(0.305, 0.035, top + 0.028), { seg: 28 }); // bola de mando, hundida en su aro
    for (const s of [-1, 1]) B.key('', s < 0 ? 'kcream' : 'kdark', 0.062, 0.04, 0.305 + s * 0.034, 0.13, top + 0.021, 0.009); B.box('rubber', 0.004, 0.006, 0.04, 0.305, 0.13, top + 0.025, 0.001);
    k.b('dsteel', 0.2, 0.5, 0.12, 0, 1.2, -0.38).b('graph', 0.94, 0.6, 0.07, 0, 1.51, -0.3, { r: 0.02 }); for (const s of [-1, 1]) k.b('graph', 0.04, 0.6, 0.05, s * 0.452, 1.51, -0.25, { r: 0.01 }); // monitor 16:9 con la pantalla hundida en el marco
    k.b('graph', 0.94, 0.038, 0.05, 0, 1.782, -0.25, { r: 0.01 }).b('graph', 0.94, 0.068, 0.05, 0, 1.243, -0.25, { r: 0.01 }).b('orange', 0.12, 0.007, 0.004, 0, 1.243, -0.224, { r: 0.001 }).b('status', 0.022, 0.008, 0.004, 0.41, 1.243, -0.224, { r: 0.001 }); for (const s of [-1, 1]) k.bend('rubber', [[s * 0.3, 1.2, -0.36], [s * 0.36, 1.0, -0.4], [s * 0.34, 0.86, -0.38]], 0.014, 6);
    k.b('slate', 0.86, 0.12, 0.16, 0, 1.92, -0.38); k.txt('tdark', 'COMPUTADORA', 0.075, 0, 1.92, -0.298);
  },
  o2(k) { // botellón de alta presión
    base(k, 1, 1); k.cyl('sky', 0.31, 0.92, 0, 0.92, -0.06).sph('sky', 0.31, 0, 1.38, -0.06, { half: true, sy: 0.8 }).cyl('dsteel', 0.33, 0.1, 0, 0.47, -0.06); for (const y of [0.72, 1.2]) k.cyl('white', 0.318, 0.08, 0, y, -0.06).cyl('dsteel', 0.326, 0.02, 0, y, -0.06); for (const s of [-1, 1]) k.b('dsteel', 0.05, 1.15, 0.07, s * 0.37, 0.95, -0.12); k.b('dsteel', 0.79, 0.05, 0.07, 0, 1.52, -0.12);
    k.cyl('steel', 0.055, 0.16, 0, 1.7, -0.06); k.tor('red', 0.1, 0.014, 0, 1.79, -0.06); k.b('red', 0.19, 0.014, 0.02, 0, 1.79, -0.06).b('red', 0.02, 0.014, 0.19, 0, 1.79, -0.06); k.bend('steel', [[0.05, 1.68, -0.06], [0.24, 1.66, 0.02], [0.36, 1.3, 0.14], [0.34, 0.42, 0.18]], 0.018); gauge(k, 0.07, 0, 1.0, 0.27); k.txt('tcream', 'OXÍGENO', 0.1, 0, 0.23, 0.434); lampAt(k, 0, 0.62, 0.3, 0.2);
  },
  silo(k) { // dos tolvas con visor de carga; por arriba, el colector que reparte
    base(k, 2, 2); k.b('slate', 1.7, 0.16, 1.5, 0, 0.48, -0.05, { r: 0.02 });
    for (const x of [-0.45, 0.45]) { k.cyl('dsteel', 0.24, 0.24, x, 0.66, -0.12, { r2: 0.4, seg: 28 }).cyl('cream', 0.41, 1.02, x, 1.28, -0.12, { seg: 28 }).sph('cream', 0.41, x, 1.79, -0.12, { half: true, sy: 0.42 }); for (const y of [0.86, 1.28, 1.7]) k.cyl('blue', 0.417, 0.05, x, y, -0.12, { seg: 28 }); k.cyl('steel', 0.09, 0.12, x, 1.98, -0.12).tor('tube', 0.1, 0.022, x, 2.03, -0.12); }
    k.cyl('tube', 0.075, 0.9, 0, 2.06, -0.12, { ax: 'x' }); k.bend('tube', [[0, 2.06, -0.12], [0, 2.05, -0.45], [0, 1.7, -0.62], [0, 0.5, -0.66]], 0.07); for (const x of [-0.82, 0.82]) for (const z of [-0.6, 0.42]) k.b('graph', 0.07, 1.62, 0.07, x, 1.2, z, { r: 0.008 }); for (const z of [-0.6, 0.42]) k.b('graph', 1.7, 0.06, 0.06, 0, 1.98, z);
    k.b('graph', 0.3, 1.24, 0.1, 0, 1.12, 0.42, { r: 0.014 }).b('black', 0.17, 1.16, 0.02, 0, 1.12, 0.472); for (let i = 0; i < 12; i++) { const y = 0.56 + i * 0.094, h = 0.074; k.raw('level', [-0.066, y, 0.485, 0.066, y, 0.485, 0.066, y + h, 0.485, -0.066, y + h, 0.485], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], null, Array(4).fill([(i + 0.4) / 12, 0]).flat()); }
    for (const x of [-0.5, 0.5]) { k.cyl('graph', 0.17, 0.06, x, 0.6, 0.72, { ax: 'z' }).tor('tube', 0.15, 0.03, x, 0.6, 0.755, { ax: 'z' }).cyl('black', 0.12, 0.01, x, 0.6, 0.755, { ax: 'z' }); k.b('slate', 0.4, 0.34, 0.5, x, 0.58, 0.46, { r: 0.02 }); } gauge(k, 0.07, -0.45, 1.28, 0.31); gauge(k, 0.07, 0.45, 1.28, 0.31, 0.4); lampAt(k, 0, 1.82, 0.46, 0.2); k.txt('tcream', 'DEPÓSITO', 0.13, 0, 0.23, 0.934);
  },
  boca(k) { // tolva y compuertas del módulo de sonda
    base(k, 2, 1); k.b('slate', 1.82, 0.62, 0.62, 0, 0.72, -0.11, { r: 0.03 }); k.b('blue', 1.84, 0.1, 0.64, 0, 1.03, -0.11, { r: 0.03 });
    for (const [x, m] of [[-0.45, 'tube'], [0.45, 'sky']]) { k.cyl('graph', 0.25, 0.06, x, 0.72, 0.21, { ax: 'z' }); k.tor(m, 0.235, 0.034, x, 0.72, 0.24, { ax: 'z' }).bolts('steel', 0.014, 0.235, 8, x, 0.72, 0.275); k.cyl('black', 0.19, 0.01, x, 0.72, 0.24, { ax: 'z' }); for (let i = 0; i < 6; i++) { const a = i * PI / 3; k.b('dsteel', 0.17, 0.02, 0.008, x + Math.cos(a) * 0.1, 0.72 + Math.sin(a) * 0.1, 0.25, { rot: [0, 0, a + 0.5] }); } }
    k.cyl('dsteel', 0.2, 0.2, -0.45, 1.16, -0.12, { r2: 0.33, seg: 4, rot: [0, PI / 4, 0] }).b('graph', 0.42, 0.01, 0.42, -0.45, 1.262, -0.12); k.cyl('sky', 0.09, 0.44, 0.3, 1.2, -0.15, { ax: 'x' }).cyl('white', 0.09, 0.44, 0.62, 1.2, -0.15, { ax: 'x' }); wheel(k, 'red', 0.08, 0.45, 1.2, 0.0); lampAt(k, 0, 1.02, 0.22, 0.2); k.txt('tcream', 'BOCA DE DESCARGA', 0.1, 0, 0.23, 0.434);
  },
  reactor(k) { // núcleo contra la pared de atrás: su tobera sigue afuera
    base(k, 3, 2); const y = 1.32; k.cyl('cream', 0.86, 0.9, 0, y, -0.38, { ax: 'z' }).cyl('dsteel', 0.9, 0.1, 0, y, 0.08, { ax: 'z' }).cyl('dsteel', 0.9, 0.1, 0, y, -0.62, { ax: 'z' }); for (const z of [-0.42, -0.26, -0.1]) k.tor('copper', 0.87, 0.05, 0, y, z, { ax: 'z' });
    k.cyl('slate', 0.84, 0.36, 0, y, 0.3, { ax: 'z', r2: 0.6 }).cyl('graph', 0.6, 0.16, 0, y, 0.52, { ax: 'z' }).tor('orange', 0.52, 0.045, 0, y, 0.61, { ax: 'z' }).disc('core', 0.42, 0, y, 0.608).bolts('steel', 0.022, 0.74, 16, 0, y, 0.3).bolts('steel', 0.02, 0.52, 12, 0, y, 0.65); for (let i = 0; i < 3; i++) k.b('graph', 0.84, 0.035, 0.03, 0, y, 0.625, { rot: [0, 0, i * PI / 3 + PI / 6] }); k.tor('steel', 0.42, 0.018, 0, y, 0.625, { ax: 'z' });
    for (const s of [-1, 1]) { k.b('dsteel', 0.22, 0.6, 0.9, s * 0.72, 0.66, -0.35, { rot: [0, 0, s * 0.35] }); k.cyl('white', 0.17, 1.0, s * 1.22, 0.95, -0.2).sph('white', 0.17, s * 1.22, 1.45, -0.2, { half: true }).cyl('red', 0.175, 0.06, s * 1.22, 1.25, -0.2); k.bend('copper', [[s * 1.22, 1.58, -0.2], [s * 1.2, 1.85, -0.2], [s * 1.0, 1.95, -0.3], [s * 0.7, 1.86, -0.36]], 0.045); k.bend('sky', [[s * 1.3, 0.42, 0.45], [s * 1.28, 0.9, 0.4], [s * 1.0, 1.05, 0.34], [s * 0.72, 1.1, 0.3]], 0.04); k.b('slate', 0.44, 0.5, 0.36, s * 1.12, 0.66, 0.62, { r: 0.03 }); }
    gauge(k, 0.09, 1.02, 0.74, 0.805); gauge(k, 0.09, 1.23, 0.74, 0.805, 0.4); k.b('louver', 0.34, 0.3, 0.012, -1.12, 0.68, 0.804); lampAt(k, 0, 0.62, 0.72, 0.5); k.b('dsteel', 0.6, 0.12, 0.3, 0, 0.55, 0.58); k.txt('tyellow', 'REACTOR', 0.13, 0, 0.23, 0.934); k.txt('tyellow', 'ALTA TENSIÓN', 0.08, 1.0, 0.23, 0.934, [0, 0, 0], 0.6);
  },
  valvula(k) { // colector con volante rojo
    base(k, 1, 1); k.cyl('teal', 0.13, 0.86, 0, 0.84, -0.1); for (const y of [0.46, 0.7, 1.14]) k.cyl('dsteel', 0.18, 0.05, 0, y, -0.1).bolts('steel', 0.014, 0.15, 8, 0, y + 0.035, -0.1, 'y'); k.sph('teal', 0.2, 0, 0.92, -0.1); k.cyl('steel', 0.035, 0.26, 0, 0.92, 0.12, { ax: 'z' }); wheel(k, 'red', 0.2, 0, 0.92, 0.24);
    k.bend('teal', [[0, 1.2, -0.1], [0, 1.36, -0.12], [0, 1.4, -0.3], [0, 1.4, -0.42]], 0.085); for (const s of [-1, 1]) k.bend('steel', [[s * 0.12, 0.95, -0.1], [s * 0.33, 0.95, -0.1], [s * 0.35, 0.7, -0.08], [s * 0.35, 0.4, -0.05]], 0.028); gauge(k, 0.075, 0.24, 1.22, 0.02); k.cyl('dsteel', 0.02, 0.14, 0.2, 1.18, -0.06, { ax: 'x' }); lampAt(k, 0, 0.5, 0.2, 0.2); k.txt('tcream', 'TANQUE', 0.09, 0, 0.23, 0.434);
  },
  deposito(k) { // tanque de piso a techo
    k.b('graph', 2.7, 0.14, 2.7, 0, 0.09, 0, { r: 0.03 }); k.b('hazard', 2.5, 0.05, 0.006, 0, 0.1, 1.352, { r: 0 }); k.cyl('white', 1.24, 1.7, 0, 1.2, 0, { seg: 40 }).cyl('dsteel', 1.26, 0.16, 0, 0.3, 0, { seg: 40 }).cyl('white', 1.24, 0.34, 0, 2.22, 0, { r2: 0.85, seg: 40 }).cyl('dsteel', 0.5, 0.2, 0, 2.48, 0);
    for (const y of [0.75, 1.35, 1.95]) k.cyl('teal', 1.255, 0.1, 0, y, 0, { seg: 40 }).cyl('dsteel', 1.262, 0.02, 0, y, 0, { seg: 40 });
    k.b('graph', 0.34, 1.5, 0.12, 0, 1.2, 1.24, { r: 0.04 }); k.b('liquid', 0.13, 1.3, 0.03, 0, 1.2, 1.3, { r: 0.012 }); for (let i = 0; i < 9; i++) k.b('white', i % 2 ? 0.04 : 0.07, 0.008, 0.006, 0.115, 0.65 + i * 0.137, 1.302, { r: 0 }); lampAt(k, 0, 2.03, 1.27, 0.24); k.txt('tcream', 'TANQUE', 0.2, -0.62, 1.05, 1.085, [0, -0.52, 0]); gauge(k, 0.1, 0.32, 1.1, 1.22);
    for (const s of [-1, 1]) { k.bar('orange', [-1.3, 0.16, s * 0.2], [-1.3, 2.3, s * 0.2], 0.02); for (const x of [-1, 1]) for (const z of [-1, 1]) if (s > 0) k.b('dsteel', 0.16, 0.9, 0.16, x * 1.12, 0.6, z * 1.12, { rot: [0, PI / 4, 0] }); } for (let i = 0; i < 8; i++) k.bar('orange', [-1.3, 0.34 + i * 0.26, -0.2], [-1.3, 0.34 + i * 0.26, 0.2], 0.014, 6); k.bend('steel', [[0.95, 0.16, 0.95], [1.05, 0.9, 0.9], [1.0, 1.9, 0.8], [0.6, 2.35, 0.5]], 0.05);
  },
  compuerta(k) { // foso de sondas con mirilla al vacío y cuatro brazos
    const ring = (m, a, b, h, y) => { const s = new THREE.Shape().absarc(0, 0, a, 0, 2 * PI, false); s.holes = [new THREE.Path().absarc(0, 0, b, 0, 2 * PI, true)]; k.add(m, new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 28 }), [0, y, 0], [-PI / 2, 0, 0]); };
    ring('hazard', 1.4, 1.24, 0.1, 0); ring('dsteel', 1.24, 0.6, 0.06, 0); ring('steel', 0.6, 0.5, 0.12, 0); k.add('graph', inner(0.5, 0.34), [0, -0.07, 0]); k.bolts('dsteel', 0.02, 0.55, 14, 0, 0.13, 0, 'y'); for (let i = 0; i < 4; i++) k.b('graph', 0.6, 0.012, 0.05, Math.cos(i * PI / 2 + PI / 4) * 0.92, 0.066, Math.sin(i * PI / 2 + PI / 4) * 0.92, { rot: [0, -(i * PI / 2 + PI / 4), 0] });
    for (const x of [-1, 1]) for (const z of [-1, 1]) { const X = x * 1.24, Z = z * 1.24; k.b('slate', 0.3, 0.5, 0.3, X, 0.25, Z, { r: 0.03 }).cyl('dsteel', 0.07, 1.6, X, 1.2, Z).b('yellow', 0.2, 0.2, 0.2, X, 2.0, Z, { r: 0.03 }); k.bar('steel', [X, 2.0, Z], [x * 0.62, 1.62, z * 0.62], 0.035).bar('orange', [X, 1.35, Z], [x * 0.9, 1.75, z * 0.9], 0.02); k.b('graph', 0.12, 0.2, 0.12, x * 0.6, 1.54, z * 0.6, { rot: [0, PI / 4, 0] }); k.b('glowA', 0.05, 0.02, 0.05, x * 0.6, 1.43, z * 0.6); }
    k.b('slate', 0.5, 0.75, 0.2, 0, 0.42, 1.36, { r: 0.03 }).b('graph', 0.38, 0.2, 0.02, 0, 0.64, 1.462).b('glowC', 0.28, 0.02, 0.006, 0, 0.68, 1.474); lampAt(k, 0, 0.47, 1.45, 0.26); k.txt('tyellow', 'SONDAS', 0.09, 0, 0.27, 1.462); for (const x of [-1, 1]) for (const z of [-1, 1]) k.b('hazard', 0.24, 0.02, 0.24, x * 1.24, 0.505, z * 1.24);
  },
  taller(k) { // torno paralelo: bancada, cabezal con plato, carro, contrapunta y panel de herramientas
    base(k, 2, 2); k.b('slate', 1.78, 0.42, 0.72, 0, 0.62, 0.1, { r: 0.03 }).b('louver', 0.5, 0.24, 0.012, -0.45, 0.62, 0.466).b('dsteel', 0.5, 0.3, 0.014, 0.4, 0.62, 0.466); k.b('steel', 0.16, 0.02, 0.03, 0.4, 0.7, 0.48);
    k.b('dsteel', 1.84, 0.05, 0.86, 0, 0.85, 0.1).b('black', 1.7, 0.012, 0.74, 0, 0.877, 0.1); for (const z of [-0.06, 0.2]) k.b('steel', 1.24, 0.09, 0.07, 0.26, 0.93, z, { r: 0.012 }); k.cyl('steel', 0.016, 1.2, 0.28, 0.93, 0.33, { ax: 'x' }).cyl('copper', 0.012, 1.2, 0.28, 0.88, 0.33, { ax: 'x' });
    k.b('green', 0.44, 0.52, 0.46, -0.62, 1.14, 0.06, { r: 0.045 }).b('cream', 0.45, 0.09, 0.47, -0.62, 1.32, 0.06, { r: 0.03 }).cyl('dsteel', 0.13, 0.05, -0.385, 1.13, 0.07, { ax: 'x' }); for (let i = 0; i < 3; i++) k.cyl('dsteel', 0.034, 0.03, -0.75 + i * 0.12, 1.2, 0.3, { ax: 'z' }).b('red', 0.012, 0.055, 0.012, -0.75 + i * 0.12, 1.215, 0.32, { rot: [0, 0, i - 1] }); lampAt(k, -0.62, 1.43, 0.06, 0.2);
    k.b('dsteel', 0.24, 0.07, 0.42, 0.2, 1.0, 0.1).b('green', 0.17, 0.07, 0.2, 0.2, 1.06, 0.16).b('steel', 0.09, 0.06, 0.09, 0.2, 1.12, 0.17).b('steel', 0.03, 0.025, 0.13, 0.18, 1.13, 0.1); wheel(k, 'dsteel', 0.07, 0.2, 0.97, 0.37);
    k.b('green', 0.2, 0.2, 0.24, 0.72, 1.05, 0.07, { r: 0.035 }).cyl('steel', 0.032, 0.2, 0.56, 1.13, 0.07, { ax: 'x' }).cyl('steel', 0.002, 0.07, 0.43, 1.13, 0.07, { ax: 'x', r2: 0.032 }).tor('dsteel', 0.07, 0.01, 0.85, 1.1, 0.07, { ax: 'x' });
    k.b('graph', 1.7, 0.72, 0.05, 0, 1.36, -0.72); for (const x of [-0.8, 0.8]) k.b('dsteel', 0.07, 1.35, 0.07, x, 1.05, -0.76); for (let i = 0; i < 9; i++) { const h = 0.12 + 0.05 * (i * 5 % 4), x = -0.66 + i * 0.165; k.b(['orange', 'steel', 'red'][i % 3], 0.03, h * 0.6, 0.03, x, 1.6 - h * 0.3, -0.67).b('steel', 0.016, h, 0.014, x, 1.56 - h, -0.67).b('dsteel', 0.05, 0.02, 0.05, x, 1.64, -0.675); }
    k.b('dsteel', 1.6, 0.03, 0.3, 0, 1.08, -0.6); for (let i = 0; i < 5; i++) k.b(['yellow', 'blue', 'red', 'cream', 'orange'][i], 0.22, 0.11, 0.2, -0.6 + i * 0.29, 1.15, -0.6, { r: 0.012 }); k.bend('rubber', [[0.5, 1.7, -0.7], [0.5, 1.74, -0.4], [0.36, 1.6, -0.12], [0.32, 1.42, 0.02]], 0.014, 6).cyl('orange', 0.02, 0.09, 0.31, 1.38, 0.04, { r2: 0.05 }).b('lampW', 0.03, 0.01, 0.03, 0.31, 1.335, 0.04);
    k.txt('tyellow', 'TALLER DE PIEZAS', 0.1, 0, 1.71, -0.69);
  },
  impresora(k) { // cámara de impresión: el puente y el cabezal van aparte, se mueven
    base(k, 2, 1); k.b('slate', 1.26, 0.2, 0.78, -0.26, 0.52, 0, { r: 0.02 }).b('dsteel', 1.02, 0.03, 0.6, -0.26, 0.64, 0).b('black', 0.9, 0.012, 0.5, -0.26, 0.66, 0); for (const x of [-0.86, 0.34]) for (const z of [-0.35, 0.35]) k.b('graph', 0.06, 0.96, 0.06, x, 1.08, z, { r: 0.008 });
    k.b('orange', 1.28, 0.13, 0.8, -0.26, 1.6, 0, { r: 0.03 }).b('graph', 1.14, 0.03, 0.03, -0.26, 1.52, 0.36).b('graph', 1.2, 0.9, 0.03, -0.26, 1.08, -0.37); k.b('lampC', 0.9, 0.012, 0.03, -0.26, 1.53, 0.28, { r: 0.002 }); for (const x of [-0.8, 0.28]) k.cyl('steel', 0.012, 0.6, x, 1.36, 0, { ax: 'z' });
    k.cyl('steel', 0.13, 0.05, -0.36, 0.69, 0.04, { seg: 8 }).cyl('steel', 0.07, 0.11, -0.36, 0.75, 0.04).b('steel', 0.16, 0.05, 0.12, -0.02, 0.69, -0.08); // la pieza a medio hacer
    k.b('white', 0.5, 1.16, 0.74, 0.65, 1.0, 0, { r: 0.04 }).b('graph', 0.36, 0.26, 0.02, 0.65, 1.32, 0.376).b('glowC', 0.26, 0.018, 0.006, 0.65, 1.39, 0.388).b('glowA', 0.15, 0.018, 0.006, 0.595, 1.34, 0.388).b('glowC', 0.2, 0.018, 0.006, 0.62, 1.29, 0.388); lampAt(k, 0.65, 1.52, 0.36, 0.24);
    for (const [x, c] of [[0.54, 'orange'], [0.76, 'blue']]) k.cyl(c, 0.085, 0.05, x, 0.92, 0.4, { ax: 'z' }).tor('dsteel', 0.095, 0.01, x, 0.92, 0.42, { ax: 'z' }).cyl('graph', 0.025, 0.07, x, 0.92, 0.4, { ax: 'z' }); k.bend('rubber', [[0.5, 1.6, -0.1], [0.36, 1.68, -0.1], [0.1, 1.69, -0.08], [-0.2, 1.66, 0]], 0.02, 6); k.txt('tyellow', 'IMPRESORA DE REPUESTOS', 0.08, -0.26, 1.6, 0.403);
  },
  separador(k) { // tres columnas de destilación con escarcha
    base(k, 2, 1); [[-0.62, 0.2, 1.72], [-0.1, 0.16, 1.86], [0.32, 0.12, 1.6]].forEach(([x, r, h], i) => { const y0 = 0.41; k.cyl('frost', r, h, x, y0 + h / 2, -0.1, { seg: 28 }).sph('frost', r, x, y0 + h, -0.1, { half: true, sy: 0.6 }).cyl('dsteel', r + 0.035, 0.07, x, y0 + 0.03, -0.1); for (let j = 1; j < 5; j++) k.cyl('dsteel', r + 0.014, 0.028, x, y0 + h * j / 5, -0.1); k.bolts('steel', 0.012, r + 0.02, 10, x, y0 + 0.075, -0.1, 'y'); if (i < 2) k.bend('steel', [[x, y0 + h + r * 0.5, -0.1], [x + 0.06, y0 + h + 0.18, -0.1], [x + 0.36, y0 + h + 0.15, -0.1], [x + (i ? 0.42 : 0.52), y0 + h * 0.86, -0.1]], 0.026); });
    for (let i = 0; i < 5; i++) k.bar(i % 2 ? 'sky' : 'copper', [-0.62, 0.72 + i * 0.3, 0.02], [0.32, 0.62 + i * 0.27, -0.06], 0.014, 6); for (const x of [-0.88, 0.5]) k.b('dsteel', 0.05, 1.7, 0.05, x, 1.22, -0.34); for (const y of [0.9, 1.6]) k.b('dsteel', 1.42, 0.05, 0.04, -0.19, y, -0.35);
    k.b('blue', 0.34, 0.8, 0.5, 0.72, 0.8, 0.02, { r: 0.03 }).b('graph', 0.26, 0.2, 0.015, 0.72, 1.05, 0.275).b('glowC', 0.18, 0.016, 0.006, 0.72, 1.1, 0.285).b('glowC', 0.1, 0.016, 0.006, 0.68, 1.05, 0.285); gauge(k, 0.055, 0.65, 0.84, 0.28); gauge(k, 0.055, 0.8, 0.84, 0.28, 0.6); lampAt(k, 0.72, 1.24, 0.1, 0.2); k.cyl('white', 0.1, 0.5, 0.74, 1.5, -0.1).sph('white', 0.1, 0.74, 1.75, -0.1, { half: true }).cyl('red', 0.103, 0.04, 0.74, 1.62, -0.1);
    k.txt('tyellow', 'SEPARADOR DE DEUTERIO', 0.09, -0.64, 0.23, 0.434, [0, 0, 0], 0.54);
  },
  bateria(k) { // seis módulos en un rack; la columna de segmentos marca la carga
    base(k, 1, 1); for (const x of [-0.38, 0.38]) for (const z of [-0.34, 0.24]) k.b('graph', 0.06, 1.3, 0.06, x, 1.05, z, { r: 0.008 }); k.b('graph', 0.82, 0.05, 0.66, 0, 1.68, -0.05).b('yellow', 0.8, 0.06, 0.03, 0, 1.68, 0.285);
    for (let i = 0; i < 6; i++) { const y = 0.52 + i * 0.193; k.b(i % 2 ? 'slate' : 'cream', 0.68, 0.17, 0.58, 0, y, -0.06, { r: 0.014 }); for (const x of [-0.27, 0.06]) k.b('steel', 0.016, 0.09, 0.03, x, y, 0.245); k.b('louver', 0.2, 0.1, 0.008, -0.11, y, 0.232); k.cyl('copper', 0.016, 0.05, 0.2, y + 0.03, 0.25, { ax: 'z' }).cyl('red', 0.016, 0.05, 0.2, y - 0.04, 0.25, { ax: 'z' }); if (i < 5) k.bend('orange', [[0.2, y + 0.03, 0.27], [0.23, y + 0.09, 0.31], [0.2, y + 0.153, 0.27]], 0.012, 6, 6); }
    k.b('black', 0.09, 1.16, 0.03, 0.3, 1.0, 0.25); for (let i = 0; i < 12; i++) { const y = 0.45 + i * 0.094, h = 0.074; k.raw('level', [0.268, y, 0.267, 0.332, y, 0.267, 0.332, y + h, 0.267, 0.268, y + h, 0.267], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], null, Array(4).fill([(i + 0.4) / 12, 0]).flat()); }
    lampAt(k, -0.12, 1.68, 0.29, 0.2); k.txt('tyellow', 'BATERÍA', 0.1, 0, 0.23, 0.434);
  },
  escalera(k) { // el pie en +z; los últimos escalones asoman en el piso de arriba
    const L = Math.hypot(RISE, 2.84), a = Math.atan2(RISE, 2.84), at = (t) => [RISE * t, 1.42 - 2.84 * t]; for (const s of [-1, 1]) { k.b('slate', 0.05, 0.2, L, s * 0.405, RISE / 2 - 0.06, -0.02, { rot: [a, 0, 0] }).b('orange', 0.012, 0.03, L, s * 0.433, RISE / 2 - 0.06, -0.02, { rot: [a, 0, 0], r: 0.002 }); }
    for (let i = 1; i < 13; i++) { const [y, z] = at(i / 13); k.b('dsteel', 0.77, 0.035, 0.24, 0, y - 0.02, z - 0.05).b('hazard', 0.76, 0.012, 0.03, 0, y + 0.002, z + 0.06, { r: 0.002 }).b('lampW', 0.3, 0.008, 0.008, 0, y - 0.045, z + 0.06, { r: 0.001 }); }
    for (const s of [-1, 1]) { const up = (t, h) => { const [y, z] = at(t); return [s * 0.44, y + h, z]; }; k.hose('orange', [up(0.02, 0.05), up(0.02, 0.85), up(0.98, 0.95)], 0.021, 8); k.bar('dsteel', up(0.04, 0.45), up(0.98, 0.5), 0.011, 6); for (const t of [0.3, 0.62, 0.98]) k.bar('dsteel', up(t, 0), up(t, t > 0.9 ? 0.95 : 0.88), 0.014, 6); k.b('dsteel', 0.12, 0.03, 0.2, s * 0.42, 0.015, 1.36); }
  },
  hueco(k) { // boca de la escalera, con baranda en tres lados y la chapa entre los dos pisos
    const y = -1.3, W = 0.5, D = 1.5, q = (m, a, b) => k.quad(m, [a[0], y, a[1]], [b[0], y, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]]); q('graph', [-W, D], [-W, -D]); q('graph', [W, -D], [W, D]); q('graph', [-W, -D], [W, -D]); q('graph', [W, D], [-W, D]);
    for (const s of [-1, 1]) { k.b('hazard', 0.06, 0.02, 3.02, s * W, 0.008, 0, { r: 0.004 }); for (const h of [0.5, 1]) k.bar(h > 0.9 ? 'orange' : 'dsteel', [s * 0.47, h, -1.4], [s * 0.47, h, 1.46], h > 0.9 ? 0.022 : 0.013, 8); for (const z of [-1.4, -0.45, 0.5, 1.46]) k.bar('dsteel', [s * 0.47, 0, z], [s * 0.47, 1, z], 0.018, 8); }
    for (const z of [-D, D]) k.b('hazard', 1, 0.02, 0.06, 0, 0.008, z, { r: 0.004 }); for (const h of [0.5, 1]) k.bar(h > 0.9 ? 'orange' : 'dsteel', [-0.47, h, 1.46], [0.47, h, 1.46], h > 0.9 ? 0.022 : 0.013, 8); for (const z of [-0.8, 0.8]) for (const s of [-1, 1]) k.b('lampW', 0.012, 0.03, 0.4, s * 0.49, -0.5, z, { r: 0.002 });
  },
  puesto(k) { // consolas que rodean al piloto; el tablero central lo pone Cockpit
    const A = 'orange'; k.b('graph', 4.86, 0.62, 0.2, 0, 0.33, -0.36); // antepecho
    k.b('slate', 4.86, 0.05, 0.62, 0, 0.7, -0.14, { rot: [0.05, 0, 0] }); k.b('dsteel', 4.86, 0.03, 0.05, 0, 0.695, 0.17);
    for (const s of [-1, 1]) { // consolas laterales
      k.b('graph', 0.8, 0.62, 1.55, s * 2.02, 0.33, 0.62, { r: 0.03 }).b('slate', 0.82, 0.05, 1.6, s * 2.02, 0.66, 0.62);
      const B = new Board(k, s * 2.0, 0.685, 0.89); let h = B.plate(0.46, 0.2, -s * 0.09, -0.58, s < 0 ? 'ENERGÍA' : 'SOPORTE VITAL'); (s < 0 ? ['RED 1', 'RED 2', 'RED 3', 'RED 4', 'DEPÓSITO', 'AUX'] : ['AIRE', 'CALOR', 'FLUJO', 'BOMBA A', 'BOMBA B', 'ALERTA']).forEach((t, i) => B.toggle(-s * 0.09 + (i - 2.5) * 0.07, -0.565, h, i !== 4, t, i === 5)); // dos filas de mandos y, cerca del piloto, el teclado
      h = B.plate(0.46, 0.26, -s * 0.09, -0.3, ''); if (s < 0) [0, 1, 2, 3, 4].forEach((i) => B.slide(0.09 + (i - 2) * 0.085, -0.315, h, 0.17, [0.8, 0.55, 0.3, 0.65, 0.9][i], ['RED 1', 'RED 2', 'RED 3', 'RED 4', 'AUX'][i])); else ['AIRE', 'CALOR', 'FLUJO'].forEach((t, i) => B.knob(-0.09 + (i - 1) * 0.145, -0.31, h, 0.036, [-1.2, 0.3, 1.1][i], t, i ? 'kdark' : 'orange'));
      h = B.plate(0.46, 0.3, -s * 0.09, 0.02, s < 0 ? 'DEPÓSITO' : 'SONDA'); B.pad(-s * 0.09, 0.03, h, 0.056); for (let i = 0; i < 4; i++) B.lamp(['RADIO', 'MAPA', 'LUCES', 'TREN'][i], -s * 0.09 + (i - 1.5) * 0.112, 0.26, 0, 0.1, i === 1 ? 'glowA' : i === 3 ? '' : 'glowC');
      k.b('louver', 0.012, 0.4, 0.9, s * 1.614, 0.3, 0.6); k.b(A, 0.014, 0.035, 1.5, s * 1.612, 0.58, 0.62); for (let i = 0; i < 3; i++) { k.cyl('dsteel', 0.012, 0.14, s * 2.3, 0.75, 0.3 + i * 0.22); k.sph(i ? 'red' : 'yellow', 0.024, s * 2.3, 0.83, 0.3 + i * 0.22); }
    }
    for (const s of [-1, 1]) { k.b('dsteel', 0.05, 0.022, 1.7, s * 0.2, 0.012, 0.75); } k.b('status', 0.3, 0.014, 0.012, 0, 0.71, 0.2);
  },
};
/** Pieza lista de una máquina, con la baldosa de menor x, z en el origen */
const machine = (kind) => made(`m:${kind}`, (k) => { const m = MACH[kind]; k.o = [(m.w - 1) / 2, 0, (m.d - 1) / 2]; if (kind === 'puesto') k.o[2] = 0; (MAKE[kind] || crude)(k, m); });
const crude = (k, m) => { base(k, m.w, m.d); k.b('slate', m.w - 0.3, 0.8, m.d - 0.3, 0, 0.8, 0); lampAt(k, 0, 1.1, (m.d - 0.3) / 2, 0.2); }; // equipo sin modelo propio
/** Corrimiento para que la pieza girada ocupe las baldosas de shape() */
const offset = (kind, x, z, r) => { const m = MACH[kind], c = []; for (const a of [0, m.w - 1]) for (const b of [0, m.d - 1]) c.push(turn([a, b], r)); return [x - Math.min(...c.map((p) => p[0])), z - Math.min(...c.map((p) => p[1]))]; };
/** Boca de una línea: mira a +z, con la cara de la máquina en z = 0. out: sale de la máquina */
const mouth = (line, dir) => made(`b:${line}:${dir}`, (k) => {
  const c = [LINE_C[line], 0.5], y = LINE_Y[line], r = LINE_R[line];
  if (line === 'cable') k.b('graph', 0.16, 0.12, 0.05, 0, 0.075, 0.015).b([c[0], 0.5, 0, 0.12], 0.12, 0.03, 0.02, 0, 0.112, 0.035).cyl('copper', 0.03, 0.05, 0, y + 0.02, 0.035, { ax: 'z' });
  else { k.cyl('dsteel', r * 1.75, 0.03, 0, y, 0.01, { ax: 'z', seg: 20 }).tor(c, r * 1.5, r * 0.26, 0, y, 0.03, { ax: 'z' }).cyl('black', r * 1.05, 0.012, 0, y, 0.022, { ax: 'z', seg: 16 }).bolts('steel', 0.007, r * 1.5, 6, 0, y, 0.03 + r * 0.26); }
  if (dir) { k.b(c, 0.12, 0.1, 0.008, 0, line === 'tubo' ? 0.06 : 0.25, 0.006, { r: 0.002 }); k.txt([c[0], 0.5, 0, 0, TEXT], dir === 'in' ? '▲' : '▼', 0.085, 0, line === 'tubo' ? 0.06 : 0.25, 0.012); const s = dir === 'in' ? 1 : -1, z = 0.17; k.raw([c[0], 0.6, 0, 0.05], [-0.07, 0.004, z + s * 0.045, 0.07, 0.004, z + s * 0.045, 0, 0.004, z - s * 0.045], [0, 1, 0, 0, 1, 0, 0, 1, 0], s > 0 ? [0, 1, 2] : [0, 2, 1]); }
});

// ------------------------------------------------------------------ líneas
const SKINS = { cable: [0x2b2620, 0.7, 0, 0, FLOW], cano: [0x58a9d0, 0.35, 0.2, 0, FLOW + 1], tubo: [0x747b82, 0.28, 0.1, 0, FLOW + 2] };
/** Tramo de una baldosa. arms: [{d: rumbo, len, g: cuánto crece la distancia por metro, wall: '' | 'door' | 'wall'}] · D: metros desde el origen */
function tile(k, line, x, z, arms, D, net) {
  const y = LINE_Y[line], r = LINE_R[line], X = x + LANE[line], Z = z + LANE[line], skin = [...SKINS[line], net], bend = { cable: 0.07, cano: 0.1, tubo: 0.15 }[line], side = { cable: 6, cano: 9, tubo: 12 }[line], pt = (d, l, h = y) => [X + DIRS[d][0] * l, h, Z + DIRS[d][1] * l], c = [LINE_C[line], 0.5];
  const clamp = (d, l) => { const [a, , b] = pt(d, l), w = DIRS[d][0] ? [0.035, 1] : [1, 0.035], R = r * 2 + 0.03; k.b('dsteel', w[0] === 1 ? R + 0.06 : 0.05, 0.012, w[1] === 1 ? R + 0.06 : 0.05, a, 0.006, b); if (line === 'cable') k.b(c, w[0] === 1 ? R : 0.03, 0.05, w[1] === 1 ? R : 0.03, a, 0.032, b); else { k.cyl('dsteel', r + 0.009, 0.045, a, y, b, { ax: DIRS[d][0] ? 'x' : 'z', seg: 14 }); k.b('dsteel', 0.035, y - r + 0.01, 0.035, a, (y - r) / 2, b); } };
  const run = (d, l0, l1, g) => k.hose(skin, [pt(d, l0), pt(d, l1)], r, side, [D + l0 * g, D + l1 * g]), [a, b] = arms;
  if (arms.length === 2 && (a.d + 2) % 4 === b.d) { k.hose(skin, [pt(a.d, a.len), pt(b.d, 0), pt(b.d, b.len)], r, side, [D + a.len * a.g, D, D + b.len * b.g]); clamp(a.d, 0); }
  else if (arms.length === 2) { const u = DIRS[a.d], v = DIRS[b.d], pts = [pt(a.d, a.len)], ts = [D + a.len * a.g]; for (let i = 0; i <= 6; i++) { const t = i / 6 * PI / 2, s = bend * (1 - Math.sin(t)), w = bend * (1 - Math.cos(t)); pts.push([X + u[0] * s + v[0] * w, y, Z + u[1] * s + v[1] * w]); ts.push(D + (s * a.g + w * b.g)); } pts.push(pt(b.d, b.len)); ts.push(D + b.len * b.g); k.hose(skin, pts, r, side, ts); if (line !== 'cable') for (const e of arms) k.cyl('dsteel', r + 0.007, 0.03, ...pt(e.d, bend + 0.015), { ax: DIRS[e.d][0] ? 'x' : 'z', seg: 14 }); clamp(a.len >= b.len ? a.d : b.d, Math.min(0.32, Math.max(a.len, b.len) * 0.7)); }
  else { for (const e of arms) run(e.d, 0, e.len, e.g); if (arms.length > 2) { const R = r * 2 + 0.05; k.b(line === 'cable' ? 'graph' : 'dsteel', R + 0.03, line === 'cable' ? 0.075 : R, R + 0.03, X, line === 'cable' ? 0.04 : y, Z); k.b(c, R * 0.6, 0.012, R * 0.6, X, line === 'cable' ? 0.08 : y + R / 2, Z); } else { k.sph(c, r * 1.35, X, y, Z); k.b('dsteel', r * 2 + 0.06, 0.012, r * 2 + 0.06, X, 0.006, Z); if (line !== 'cable') k.b('dsteel', 0.035, y - r, 0.035, X, (y - r) / 2, Z); } if (arms.length === 1 && arms[0].len > 0.4) clamp(arms[0].d, 0.3); }
  for (const e of arms) if (e.wall) { // pasamuros: brida en la pared, o canaleta en el umbral
    const ax = DIRS[e.d][0] ? 'x' : 'z', [p, , q] = pt(e.d, 0.5 - LANE[line] * (DIRS[e.d][0] + DIRS[e.d][1]) - (e.wall === 'door' ? 0 : 0.05)); if (e.wall === 'door') { k.b('dsteel', ax === 'x' ? 0.18 : r * 2 + 0.07, y + r + 0.012, ax === 'z' ? 0.18 : r * 2 + 0.07, p, (y + r + 0.012) / 2, q); k.b(c, ax === 'x' ? 0.05 : r * 2 + 0.075, y + r + 0.016, ax === 'z' ? 0.05 : r * 2 + 0.075, p, (y + r + 0.016) / 2, q); } else k.cyl('dsteel', r + 0.05, 0.05, p, Math.max(y, 0.0), q, { ax, seg: 18 }).cyl(c, r + 0.03, 0.075, p, y, q, { ax, seg: 18 });
  }
}

/** Punto por donde pasa una línea en su baldosa. gates: baldosas con puerta, donde la de la pared sube por encima */
function anchor(deck, l, h, x, z, gates) {
  if (h !== 1) return [x + LANE[l], h ? (h > 0 ? CEIL[l] : -LINE_R[l] * 0.55) : LINE_Y[l], z + LANE[l]]; const p = [x, gates.has(key(x, z)) ? OVER[l] : WALL_Y[l], z]; for (const d of deck.hugs(x, z)) { p[0] += DIRS[d][0] * OUT[l]; p[2] += DIRS[d][1] * OUT[l]; } return p;
}
/** Recorrido de un tramo fuera del piso, listo para dibujar. arms: [{d, g, wall}] · drop: metros en el piso si baja hasta él */
function route(deck, l, h, x, z, arms, D, net, drop, gates) {
  const A = anchor(deck, l, h, x, z, gates), hoses = [], bends = [], rings = [], put = (pts, d1) => { pts = pts.filter((p, i) => !i || Math.hypot(...p.map((v, n) => v - pts[i - 1][n])) > 1e-3); const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(...pts[i].map((v, n) => v - pts[i - 1][n]))); if (cum.at(-1) < 1e-3) return; hoses.push([pts, cum.map((c) => D + (d1 - D) * c / cum.at(-1))]); bends.push(...pts.slice(1, -1)); };
  for (const { d, g, wall } of arms) {
    const [a, b] = DIRS[d]; let C; if (h !== 1) { C = [A[0] + a * 0.5, A[1], A[2] + b * 0.5]; put([A, C], D + g * 0.5); }
    else { const B = anchor(deck, l, h, x + a, z + b, gates), y = Math.max(A[1], B[1]), w = deck.hugs(x + a, z + b), side = deck.hugs(x, z).find((q) => q % 2 !== d % 2 && w.includes(q)), u = side === undefined ? [0, 0] : DIRS[side]; C = [x + a * 0.5 + (a ? 0 : u[0] * OUT[l]), y, z + b * 0.5 + (b ? 0 : u[1] * OUT[l])]; put([A, [A[0], y, A[2]], a ? [A[0], y, C[2]] : [C[0], y, A[2]], C], D + g * 0.5); }
    if (wall && !(wall === 'door' && h !== 1)) rings.push([C, a ? 'x' : 'z']);
  }
  if (drop !== null) { const F = [x + LANE[l], LINE_Y[l], z + LANE[l]]; put([A, [A[0], F[1], A[2]], F], drop); }
  const flat = arms.length === 2 && (arms[0].d + 2) % 4 === arms[1].d && drop === null; return { l, h, net, A, hoses, bends, rings, joint: !flat, along: arms[0] ? DIRS[arms[0].d][0] ? 'x' : 'z' : 'x', wall: h === 1 ? deck.hugs(x, z) : [] };
}
function high(k, { l, h, net, A, hoses, bends, rings, joint, along, wall }) {
  const r = LINE_R[l], skin = [...SKINS[l], net], side = { cable: 6, cano: 9, tubo: 12 }[l], m = l === 'cable' ? 'graph' : 'dsteel', c = [LINE_C[l], 0.5];
  for (const [pts, ts] of hoses) { k.hose(skin, pts, r, side, ts); if (h < 0) { const [a, b] = [pts[0], pts[1]]; if (Math.abs(a[1] - b[1]) < 1e-3) { const X = Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]), L = Math.hypot(a[0] - b[0], a[2] - b[2]), x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2, w = r + 0.035; k.b('black', X ? L : w * 2, 0.004, X ? w * 2 : L, x, 0.003, z, { r: 0 }); for (const s of [-1, 1]) k.b('dsteel', X ? L : 0.018, 0.016, X ? 0.018 : L, x + (X ? 0 : s * w), 0.007, z + (X ? s * w : 0), { r: 0.003 }); for (const q of [-0.13, 0.13]) k.b(q > 0 ? c : 'dsteel', X ? 0.02 : w * 2, 0.012, X ? w * 2 : 0.02, x + (X ? q : 0), 0.012 + r * 0.45, z + (X ? 0 : q), { r: 0.003 }); } } }
  for (const p of [...bends, ...(joint ? [A] : [])]) k.sph(m, r * 1.32, ...p); for (const [p, ax] of rings) k.cyl('dsteel', r + 0.05, 0.06, ...p, { ax, seg: 18 }).cyl(c, r + 0.03, 0.085, ...p, { ax, seg: 18 });
  if (h === 2) { k.b('dsteel', 0.03, HIGH - A[1], 0.03, A[0], (HIGH + A[1]) / 2, A[2]).b(c, along === 'x' ? 0.03 : r * 2 + 0.03, r * 2 + 0.03, along === 'x' ? r * 2 + 0.03 : 0.03, ...A); }
  for (const d of wall) { const [a, b] = DIRS[d], t = 0.5 - OUT[l]; k.b('dsteel', a ? t : 0.03, 0.03, b ? t : 0.03, A[0] + a * t / 2, A[1], A[2] + b * t / 2); } if (wall.length === 1) k.b(c, along === 'x' ? 0.03 : r * 2 + 0.03, r * 2 + 0.03, along === 'x' ? r * 2 + 0.03 : 0.03, ...A);
}

/** Llave de paso sobre una línea que corre en z. Abierta: palanca a lo largo y verde; cerrada: cruzada y roja. En el cable, una cuchilla que baja o queda levantada */
const valve = (line, open) => made(`v:${line}:${+open}`, (k) => {
  const y = LINE_Y[line], r = LINE_R[line], c = open ? [0x2fae5c, 0.45] : [0xd8301c, 0.45], g = open ? [0x40ff80, 1, 0, 0.32] : [0xff3a20, 1, 0, 0.45];
  if (line === 'cable') { k.b('graph', 0.17, 0.09, 0.3, 0, 0.05, 0, { r: 0.012 }).b('yellow', 0.175, 0.02, 0.05, 0, 0.09, 0.11); for (const z of [-0.09, 0.08]) k.b('copper', 0.05, 0.06, 0.03, 0, 0.115, z); const a = open ? 0 : 1.05, L = 0.2, q = [0.08 - Math.cos(a) * L / 2, 0.14 + Math.sin(a) * L / 2]; k.b('copper', 0.03, 0.018, L, 0, q[1], q[0], { rot: [a, 0, 0] }).b(c, 0.05, 0.045, 0.1, 0, 0.14 + Math.sin(a) * (L + 0.04), 0.08 - Math.cos(a) * (L + 0.04), { rot: [a, 0, 0], r: 0.012 }); k.b(g, 0.03, 0.014, 0.03, 0.055, 0.1, 0.0); return; }
  const h = y + r * 1.6; k.cyl('dsteel', r * 1.55, 0.13, 0, y, 0, { ax: 'z', seg: 18 }); for (const z of [-0.085, 0.085]) k.cyl('steel', r * 1.95, 0.025, 0, y, z, { ax: 'z', seg: 18 }).bolts('dsteel', 0.007, r * 1.65, 6, 0, y, z * 1.18); k.cyl('steel', 0.018, 0.13, 0, h + 0.03, 0).cyl(c, 0.032, 0.03, 0, h + 0.09, 0);
  k.tor(c, 0.085, 0.012, 0, h + 0.1, 0); k.b(c, open ? 0.036 : 0.34, 0.022, open ? 0.34 : 0.036, 0, h + 0.112, 0, { r: 0.007 }); for (const s of [-1, 1]) k.b(g, 0.044, 0.026, 0.044, open ? 0 : s * 0.155, h + 0.116, open ? s * 0.155 : 0, { r: 0.006 });
});
/** Lo que se ve de una avería en la línea: chapa rota o abrazadera golpeada y su baliza */
const broken = (kind, line) => made(`a:${kind}:${line}`, (k) => {
  const y = LINE_Y[line] || 0.1, r = LINE_R[line] || 0.03; if (kind === 'corte') { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.bar('copper', [0, y, s * 0.02], [Math.sin(i * 2.4) * 0.035, y + 0.03 + 0.02 * (i % 3), s * (0.05 + 0.012 * i)], 0.004, 5); k.b('black', 0.09, 0.004, 0.2, 0, 0.004, 0); }
  else { k.cyl(kind === 'fuga' ? 'copper' : 'orange', r * 1.3, 0.17, 0, y, 0, { ax: 'z', seg: 16 }); for (const z of [-0.075, 0.075]) k.cyl('dsteel', r * 1.5, 0.022, 0, y, z, { ax: 'z', seg: 16 }); if (kind === 'fuga') k.b('black', 0.012, 0.008, 0.09, 0, y + r * 1.3, 0, { rot: [0, 0.5, 0] }); else k.b('dsteel', 0.08, 0.04, 0.1, r * 0.6, y + r * 1.15, 0.01, { rot: [0.2, 0.3, -0.5] }); }
  k.b('graph', 0.07, 0.05, 0.07, 0.16, 0.025, 0.16).cyl('beacon', 0.026, 0.055, 0.16, 0.075, 0.16, { seg: 12 }).sph('beacon', 0.026, 0.16, 0.1, 0.16, { half: true });
});
/** Chispas, vapor y humo: placas que miran al ojo y se mueven solas en el sombreador; sin costo de CPU */
const PUFF = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: { value: 0 } }, vertexShader: `attribute vec3 from; attribute vec4 how; uniform float uTime; varying vec2 vQ; varying vec4 vC;
  float h(float n) { return fract(sin(n * 91.7) * 4375.5); }
  void main() { float kind = how.y, s = how.x, rate = kind < 0.5 ? 1.7 : kind < 1.5 ? 1.35 : 0.42, u = uTime * rate + s, n = floor(u), t = u - n, a = h(s * 7.0 + n) * 6.283, b = h(s * 3.0 + n * 1.7), c = h(s + n * 2.3); vec3 p = from, v; float size; vQ = position.xy; vec4 mid;
    if (kind < 0.5) { float on = step(0.35, h(floor(uTime * 2.3) + how.z)); v = vec3(cos(a) * (0.3 + b), 1.0 + 1.6 * c, sin(a) * (0.3 + b)); float q = t * 0.55; p += v * q - vec3(0.0, 4.2 * q * q, 0.0); v.y -= 8.4 * q; size = 0.0055 * on * (1.0 - t); vC = vec4(vec3(1.0, 0.62 + 0.3 * c, 0.25) * 3.2, 0.0);
      if (p.y < 0.01) p.y = 0.01; mid = viewMatrix * vec4(p, 1.0); vec2 d = (viewMatrix * vec4(v, 0.0)).xy; d = d / max(length(d), 1e-3); mid.xy += d * position.y * size * 5.0 + vec2(-d.y, d.x) * position.x * size; }
    else { bool jet = kind < 1.5; v = jet ? vec3(how.z + (b - 0.5) * 0.3, 1.25, how.w + (c - 0.5) * 0.3) : vec3((b - 0.5) * 0.4, 0.62, (c - 0.5) * 0.4); float q = jet ? 1.0 - pow(1.0 - t, 2.2) : t; p += v * q * (jet ? 1.05 : 1.0); if (!jet) p.x += 0.06 * sin(uTime * 0.9 + s * 6.0) * t; size = jet ? 0.018 + 0.2 * q : 0.1 + 0.24 * t; vC = jet ? vec4(vec3(0.86, 0.91, 0.95), 0.75) : vec4(vec3(0.2, 0.19, 0.185), 0.95); vC.a *= smoothstep(0.0, 0.08, t) * (1.0 - t); vC.rgb *= vC.a; mid = viewMatrix * vec4(p, 1.0); float r = a + t; mid.xy += mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * size; }
    gl_Position = projectionMatrix * mid; vC.w = kind < 0.5 ? -1.0 : vC.w; }`,
  fragmentShader: `varying vec2 vQ; varying vec4 vC; void main() { float d = dot(vQ, vQ), k = vC.w < 0.0 ? smoothstep(1.0, 0.1, d) : exp(-d * 2.0) * (0.75 + 0.25 * sin(vQ.x * 5.0 + vQ.y * 3.0)) * step(d, 1.0) * smoothstep(1.0, 0.5, d); gl_FragColor = vec4(vC.rgb * k, max(vC.w, 0.0) * k); }` });
/** Piezas que trabajan aparte de su máquina: [dibujo, lugar, movimiento(malla, trabajo, fase)] */
const WORKING = {
  taller: [[(k) => { k.cyl('steel', 0.115, 0.08, 0, 0, 0, { ax: 'x' }).cyl('dsteel', 0.118, 0.015, 0.01, 0, 0, { ax: 'x' }).cyl('copper', 0.036, 0.42, 0.24, 0, 0, { ax: 'x' }).cyl('steel', 0.05, 0.12, 0.15, 0, 0, { ax: 'x' }); for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3; k.b('dsteel', 0.05, 0.06, 0.035, 0.055, Math.cos(a) * 0.07, Math.sin(a) * 0.07, { rot: [a, 0, 0] }); } }, [-0.325, 1.13, 0.07], (m, t) => { m.rotation.x = t * 14; }]],
  impresora: [[(k) => { k.cyl('steel', 0.012, 1.1, 0, 0.03, 0, { ax: 'x' }).cyl('steel', 0.012, 1.1, 0, -0.03, 0, { ax: 'x' }); for (const x of [-0.54, 0.54]) k.b('graph', 0.06, 0.12, 0.08, x, 0, 0); }, [-0.26, 1.3, 0], (m, t) => { m.position.z = 0.17 * Math.sin(t * 0.43); m.position.y = 1.2 + 0.1 * Math.sin(t * 0.05); }],
    [(k) => { k.b('orange', 0.13, 0.15, 0.13, 0, 0, 0, { r: 0.02 }).b('graph', 0.1, 0.05, 0.1, 0, -0.095, 0).cyl('copper', 0.006, 0.07, 0, -0.15, 0, { r2: 0.022 }).b('glowA', 0.02, 0.02, 0.02, 0, -0.19, 0).b('glowC', 0.05, 0.012, 0.006, 0, 0.03, 0.067); for (const s of [-1, 1]) k.cyl('dsteel', 0.026, 0.02, s * 0.03, 0.0, 0.066, { ax: 'z' }); }, [-0.26, 1.3, 0.0], (m, t) => { m.position.z = 0.17 * Math.sin(t * 0.43); m.position.y = 1.2 + 0.1 * Math.sin(t * 0.05); m.position.x = -0.26 + 0.38 * Math.sin(t * 1.9); }]],
};

/** Pasa un grupo hecho con materiales comunes al material de esta escena: una sola malla */
function adopt(group, paint) {
  group.updateMatrixWorld(true); const inv = group.matrixWorld.clone().invert(), k = new Paint();
  group.traverse((o) => { if (!o.isMesh || o.material.map) return; const m = o.material, g = o.geometry, M = inv.clone().multiply(o.matrixWorld), idx = g.index ? g.index.array : Array.from({ length: g.attributes.position.count }, (_, i) => i), lit = !!m.isMeshStandardMaterial, C = m.vertexColors && g.attributes.color, from = k.tint.length;
    k.raw([m.color.getHex(), m.roughness ?? 1, (m.metalness ?? 0), lit ? 0 : 0.15, m.customProgramCacheKey() === 'tela' ? CLOTH : 0], g.attributes.position.array, g.attributes.normal.array, idx, M, C ? g.attributes.uv.array : null);
    if (C) for (let i = 0; i < C.count; i++) { _c.setRGB(C.getX(i), C.getY(i), C.getZ(i)).convertLinearToSRGB(); k.tint[from + i * 4] = _c.r * 255; k.tint[from + i * 4 + 1] = _c.g * 255; k.tint[from + i * 4 + 2] = _c.b * 255; } });
  const mesh = new THREE.Mesh(geometry(k.done()), paint); mesh.frustumCulled = false; return mesh;
}

const SCREEN = (map) => new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `uniform sampler2D map; varying vec2 vU; void main() { vec3 c = texture2D(map, vU).rgb; vec2 e = abs(vU - 0.5) * 2.0; gl_FragColor = vec4(c * (1.08 - 0.22 * dot(e, e) * 0.5) + vec3(0.006, 0.008, 0.01), 1.0);
  #include <colorspace_fragment>
}` });
const HOLO = (extra = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uFill: { value: 0.3 } }, vertexShader: 'varying vec3 vN, vP; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: `uniform vec3 uColor; uniform float uTime, uFill; varying vec3 vN, vP; void main() { vec3 V = normalize(cameraPosition - vP); float f = 1.0 - abs(dot(normalize(vN), V)), l = 0.75 + 0.25 * step(0.5, fract(vP.y * 22.0 - uTime * 1.4)); gl_FragColor = vec4(uColor * (0.55 + 0.9 * f), clamp((uFill + 0.75 * pow(f, 1.6)) * l, 0.0, 0.92));
  #include <colorspace_fragment>
}`, ...extra });
// Caja de realce: aristas y esquinas del mismo grosor a cualquier tamaño
const FRAME = (extra = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color(0xffa62e) }, uSize: { value: new THREE.Vector3(1, 1, 1) }, uTime: { value: 0 }, uFill: { value: 0.05 }, uAll: { value: 0 } }, vertexShader: 'varying vec3 vO; void main() { vO = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uColor, uSize; uniform float uTime, uFill, uAll; varying vec3 vO; void main() { vec3 d = (0.5 - abs(vO)) * uSize; float a = min(d.x, min(d.y, d.z)), c = max(d.x, max(d.y, d.z)), b = d.x + d.y + d.z - a - c, w = max(fwidth(b), 0.0) * 0.8 + 0.009, e = 1.0 - smoothstep(w, w + fwidth(b) + 0.001, b);
    float k = e * max(uAll, 1.0 - smoothstep(0.2, 0.22, c)), g = exp(-b * 14.0) * 0.16; gl_FragColor = vec4(uColor * 1.2, clamp(k * (0.85 + 0.15 * sin(uTime * 5.0)) + g + uFill, 0.0, 1.0));
  #include <colorspace_fragment>
}`, ...extra });
const GLASS = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec3 vN, vP; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vN, vP; void main() { vec3 V = normalize(cameraPosition - vP); float f = pow(1.0 - abs(dot(V, normalize(vN))), 4.0), s = smoothstep(0.93, 1.0, sin((vP.x + vP.z) * 2.1 + vP.y * 1.4)) * 0.012; gl_FragColor = vec4(vec3(0.62, 0.76, 0.86), 0.012 + s + f * 0.22);
  #include <colorspace_fragment>
}` });
const WHOLE = [0, 0, 1, 1], TOOLS = ['cano', 'tubo', 'quitar'], OK = 0x4fe08a, NO = 0xff4a32, FONT = '"Bahnschrift", "Segoe UI", sans-serif', approach = (a, b, k) => a + (b - a) * k;
const NEED = { ghost: [0.3, 0.3, 0.32], off: [0.16, 0.17, 0.19], ok: [0.02, 0.62, 0.1], wait: [1, 0.4, 0.01], bad: [1, 0.03, 0.01] };

export class Interior {
  constructor(cockpit) {
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true; this.top = new THREE.Scene(); // top: las manos, que nunca se meten en las paredes
    this.seat = new THREE.Vector3(0, 1.25, 1.4); this.camera = new THREE.PerspectiveCamera(60, 1, 0.03, 120); this.cockpit = cockpit; this.time = 0; this.stats = { build: 0, parts: 0 };
    this.state = new Float32Array(256 * 4 * 4); this.stateTex = new THREE.DataTexture(this.state, 256, 4, THREE.RGBAFormat, THREE.FloatType); this.roomData = new Uint8Array(256 * 32 * 4); this.roomTex = new THREE.DataTexture(this.roomData, 256, 32); this.roomTex.needsUpdate = true;
    this.shadeTex = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RedFormat); this.shadeTex.unpackAlignment = 1; this.shadeTex.needsUpdate = true;
    const U = this.u = { uState: { value: this.stateTex }, uRooms: { value: this.roomTex }, uShade: { value: this.shadeTex }, uNoise: { value: grime() }, uShadeBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uText: { value: atlas() }, uEye: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunK: { value: 0 }, uDim: { value: 1 }, uTime: { value: 0 }, uFocus: { value: 0 }, uPlain: { value: 0 }, uDynP: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uDynC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) } };
    this.paint = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG }); this.clean = new THREE.ShaderMaterial({ uniforms: { ...U, uPlain: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }); // clean: lo que se mueve, sin manchas fijas al mundo
    this.shells = new Map(); this.machs = new Map(); this.pipes = new Map(); this.slots = new Map(); this.glows = []; this.key = ''; this.deck = null;
    this.glass = new THREE.Mesh(new THREE.BufferGeometry(), GLASS()); this.glass.frustumCulled = false; this.glass.renderOrder = 5; this.scene.add(this.glass);
    this.puffs = new THREE.Mesh(new THREE.BufferGeometry(), PUFF()); this.puffs.frustumCulled = false; this.puffs.renderOrder = 6; this.puffs.visible = false; this.scene.add(this.puffs); this.extra = null; this.movers = []; this.knocks = []; this.sig = 0; this.nets = []; this.rotor = null; const c = document.createElement('canvas'); c.width = 1536; c.height = 864; this.page = new Page(c, () => { this.planTex.needsUpdate = true; }); this.planTex = new THREE.CanvasTexture(c); this.planTex.colorSpace = THREE.SRGBColorSpace; this.planTex.anisotropy = 8; this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.864, 0.486), SCREEN(this.planTex)); this.scene.add(this.screen); this.planT = 0;
    this.frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), FRAME()); this.frame.visible = false; this.frame.renderOrder = 8; this.frame.frustumCulled = false; this.scene.add(this.frame); this.focusKey = '';
    this.ghost = new THREE.Group(); this.ghost.visible = false; this.scene.add(this.ghost); this.ghostMat = HOLO(); this.floorMat = HOLO(); this.floorMat.uniforms.uFill.value = 0.34; this.volMat = FRAME({ depthTest: false }); this.volMat.uniforms.uAll.value = 1; this.volMat.uniforms.uFill.value = 0.07; this.ghostKey = '';
    this.mount(cockpit); this.cab.traverse((o) => { o.renderOrder = -901; }); this.hands = new Map(); this.hold = new THREE.Group(); this.top.add(this.hold); this.tool = undefined; this.swap = 0; this.step = 0; this.bob = 0; this.sit = 0; this.helm = { x: 0, y: 0, roll: 0, power: 0 }; this.shown = 0;
  }
  /** Monta tablero, palancas, pantallas y piloto en la cabina. Desde acá, cockpit.render ya no sirve: lo dibuja esta escena */
  mount(c) {
    const cab = this.cab = new THREE.Group(); cab.position.copy(this.seat); this.scene.add(cab); if (!c) return; const f = c.first, swap = (g) => { const m = adopt(g, this.clean); g.clear(); g.add(m); return g; };
    cab.add(swap(c.base), ...c.levers.map(swap)); const bezel = adopt(c.panel, this.clean); for (const g of c.panel.children) { const s = g.children.find((o) => o.material.map); s.material = SCREEN(s.material.map); s.frustumCulled = false; g.clear(); g.add(s); } c.panel.add(bezel); cab.add(c.panel);
    f.chair.position.set(0, 0, 0); swap(f.chair); swap(f.body); for (const a of f.arms) { const m = adopt(a.skin, this.clean); f.remove(a.skin); a.skin = m; swap(a.hand); f.add(m); } f.last[0] = 9; cab.add(f); this.pilot = f; for (const a of f.arms) if (a.finger) swap(a.finger);
    // Monitores del costado, cada uno en su brazo sobre el mostrador, y la radio a la derecha del tablero. Sus pantallas se tocan
    this.pads = { izq: new Monitor(), der: new Monitor(), radio: new RadioPad() }; this.touch = []; const k = new Kit(), box = (K, m, w, h, d, r, p, rot) => K.add(m, new RoundedBoxGeometry(w, h, d, 2, r), p, rot);
    const pad = (id, w, h, parent, pos, rot, more) => { const g = new THREE.Group(), K = new Kit(); g.position.set(...pos); g.rotation.set(rot[0], rot[1], 0, 'YXZ'); box(K, 'frame', w + 0.034, h + 0.034, 0.03, 0.01, [0, 0, -0.0172]); more?.(K); const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), SCREEN(this.pads[id].tex)); s.frustumCulled = false; s.userData.pad = id; g.add(adopt(K.build(c.mats), this.clean), s); parent.add(g); this.touch.push(s); };
    for (const s of [-1, 1]) { pad(s < 0 ? 'izq' : 'der', 0.56, 0.35, cab, [s * 1.14, -0.09, -1.28], [-0.05, -s * 0.7], (K) => box(K, 'dash', 0.2, 0.14, 0.05, 0.012, [0, 0, -0.045])); const b = [s * 1.24, -0.52, -1.5], e = [s * 1.24, -0.13, -1.41]; k.add('dash', new THREE.CylinderGeometry(0.07, 0.08, 0.03, 24), b).bar('frame', b, e, 0.02, 14).add('dash', new THREE.SphereGeometry(0.032, 16, 12), e).bar('frame', e, [s * 1.17, -0.11, -1.32], 0.018, 12).bar('trim', [b[0], -0.4, -1.472], [b[0], -0.37, -1.465], 0.0225, 14); }
    cab.add(adopt(k.build(c.mats), this.clean)); const keys = new Paint(); pilotKeys(keys); const kb = new THREE.Mesh(geometry(keys.done()), this.clean); kb.frustumCulled = false; cab.add(kb);
    const zone = (id, w, h, pos, tilt) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h)); m.position.set(...pos); m.rotation.x = tilt; m.visible = false; m.userData.pad = id; cab.add(m); this.touch.push(m); }; // no se dibujan: solo dicen dónde se tocó
    zone('teclas', 1.25, 0.05, [0, -0.5, -0.812], -0.42); for (const s of [-1, 1]) zone('consola', 0.3, 0.68, [s * 0.765, -0.5, -0.475], -PI / 2);
    pad('radio', 0.212, 0.15, c.panel, [0.702, 0.098, 0.078], [-0.3, -0.42], (K) => { box(K, 'trim', 0.12, 0.006, 0.006, 0.002, [0, -0.098, -0.006]); K.bar('frame', [0, -0.05, -0.03], [-0.02, -0.2, -0.08], 0.018, 12); });
  }
  /** Pantalla que hay en la dirección dir desde el ojo: {id, u, v, at} con u, v de 0 a 1 desde arriba a la izquierda. null si no hay ninguna a mano */
  hit(eye, dir) {
    if (this.cabin === false || !this.touch) return null; const R = this.caster ||= new THREE.Raycaster(); R.set(eye, dir); R.far = 2.4; const h = R.intersectObjects(this.touch, false)[0]; return h ? { id: h.object.userData.pad, u: h.uv.x, v: 1 - h.uv.y, at: this.cab.worldToLocal(h.point.clone()) } : null;
  }
  /** Esquinas de esa parte del monitor ('pc': la computadora) vistas desde el ojo, en ejes de la cámara: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda */
  frameOf(id, eye, quat, area = WHOLE) {
    const s = id === 'pc' ? this.screen : this.touch?.find((o) => o.userData.pad === id); if (!s) return null; s.updateWorldMatrix(true, false); const { width: w, height: h } = s.geometry.parameters, inv = _iq.copy(quat).invert(), [a, b, c, d] = area;
    return [[a, b], [c, b], [c, d], [a, d]].map(([u, v]) => s.localToWorld(new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0.001)).sub(eye).applyQuaternion(inv));
  }
  /** El piloto estira la mano hasta ese punto; fn corre cuando el dedo toca */
  tap(at, fn) { const p = this.press; if (this.sit < 0.5 || !this.pilot) return fn(); if (p) { p.fn?.(); Object.assign(p, { fn, hold: 0 }); p.to.copy(at); } else this.press = { k: 0, to: at.clone(), at: at.clone(), fn, hold: 0 }; }
  finger(dt) {
    const p = this.press; if (!p) return; const on = this.sit > 0.5; if (!on) { p.fn?.(); this.press = null; return this.pilot.touch(null); }
    p.k = clamp(p.k + (p.fn || p.hold > 0 ? dt / 0.3 : -dt / 0.38), 0, 1); p.at.lerp(p.to, 1 - Math.exp(-dt * 16)); if (p.fn && p.k === 1 && p.at.distanceTo(p.to) < 0.01) { const f = p.fn; p.fn = null; p.hold = 0.42; f(); } else if (!p.fn) p.hold -= dt;
    if (p.k <= 0) { this.press = null; return this.pilot.touch(null); } this.pilot.touch(p.at, p.k * p.k * (3 - 2 * p.k));
  }
  /** Pantallas vivas. s.board: datos del juego · s.pages: qué muestra cada monitor · s.hover: la que está en la mira · s.radio · s.scan */
  live(dt, s) {
    const H = s.hover, side = (id) => (H?.id !== id ? 0 : s.pages?.[id] === 'video' && H.v > 0.14 ? tubeKey(H.u, H.v) : s.pages?.[id] === 'chat' && H.v > 0.14 ? 0 : H.u < 0.5 ? -1 : 1), key = H?.id === 'radio' ? radioKey(H.u, H.v) : '', sig = `${side('izq')}${side('der')}${s.pages?.izq}${s.pages?.der}${!!s.panel}`; this.padT = (this.padT || 0) - dt; this.radT = (this.radT || 0) - dt; this.scanT = (this.scanT || 0) - dt;
    if (this.pads && s.board && this.cabin !== false) {
      if (this.padT <= 0 || sig !== this.padSig) { this.padT = s.quick ? 0.08 : 0.5; this.padSig = sig; const w = s.board(); for (const id of ['izq', 'der']) this.pads[id].draw(s.pages[id], w, side(id)); }
      const push = this.press?.hold > 0.2 ? this.press.key : '', rs = `${key}${push}`; if (this.radT <= 0 || rs !== this.radSig) { const r = s.radio(); this.radT = r.on ? 0.1 : 0.5; this.radSig = rs; this.pads.radio.draw(r, key, push); }
    }
    if (this.scan && !s.seated && !s.tool && s.scan && this.scanT <= 0) { this.scanT = 0.25; this.scan.draw(s.scan(), this.time); }
  }

  // -------------------------------------------------------------- plano → geometría
  /** Huella de llaves y averías, que cambian sin que cambie deck.version */
  mark(deck) {
    let h = 7; const eat = (v) => { if (typeof v === 'string') for (let i = 0; i < v.length; i++) h = Math.imul(h, 31) + v.charCodeAt(i) | 0; else h = Math.imul(h, 31) + (v | 0) + 5 | 0; };
    if (deck.valves) for (const k of deck.valves.keys()) { eat(k); eat(deck.valves.get(k) ? 1 : 2); } if (deck.faults) for (const f of deck.faults) { eat(f.kind); eat(f.line); eat(f.x); eat(f.z); eat(f.h); eat(f.item); } return h;
  }
  setDeck(deck, fit = {}) {
    this.sig = this.mark(deck); KINDS.forEach((l, i) => { this.nets[i] = deck.nets(l); });
    const k = `${deck.version}|${fit.motor}|${fit.tanque}|${fit.oxigeno}|${fit.electro}`; if (deck === this.deck && k === this.key) return; const t0 = performance.now(); this.deck = deck; this.key = k; this.fit = fit; let parts = 0;
    const rk = (r) => key(r.i, r.j), doors = new Map(), gates = new Set(), spots = new Set(deck.spots().map(({ i, j }) => key(i, j))), missing = (m) => FIT[m.kind] !== undefined && fit[FIT[m.kind]] !== undefined && !fit[FIT[m.kind]];
    for (const d of deck.doors()) { doors.set(`${rk(d.a)}|${d.dir}`, d.b); doors.set(`${rk(d.b)}|${d.dir + 2}`, d.a); const g = deck.gate(d.b, d.a); gates.add(`${key(d.x, d.z)}|${key(...g)}`).add(`${key(...g)}|${key(d.x, d.z)}`); }
    this.doorOf = doors; // para saber qué salas se ven
    const gate = this.gates = new Set([...gates].map((t) => t.split('|')[0])), pit = (r, kind) => deck.items.filter((m) => m.kind === kind && deck.roomAt(m.x, m.z) === r).map((m) => { const { tiles } = deck.shape(m), xs = tiles.map((t) => t[0] - S * r.i), zs = tiles.map((t) => t[1] - S * r.j - 2); return [Math.min(...xs) - 0.5, Math.max(...xs) + 0.5, Math.min(...zs) - 0.5, Math.max(...zs) + 0.5]; });
    this.stairs = deck.items.filter((m) => MACH[m.kind].stair).map((m) => ({ up: MACH[m.kind].stair, room: deck.roomAt(m.x, m.z), to: deck.roomAt(m.x + MACH[m.kind].stair * WIDE, m.z), x: m.x, z: m.z })).filter((s) => s.to);
    const live = new Set(deck.items.map((m) => String(m.id))); for (const id of this.slots.keys()) if (!live.has(id)) this.slots.delete(id); const used = new Set(this.slots.values()); let free = 1; for (const id of live) if (!this.slots.has(id)) { while (used.has(free) && free < 255) free++; used.add(free); this.slots.set(id, free); }
    const put = (store, id, sig, list, x, z) => { // rehace una parte solo si cambió
      const old = store.get(id); if (old?.sig === sig) return; if (old) { this.scene.remove(old.mesh); old.mesh.geometry.dispose(); store.delete(id); } const l = list(); if (!l.length) return; parts++;
      const mesh = new THREE.Mesh(geometry(merge(l)), this.paint); mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 1.3, z), 4); mesh.matrixAutoUpdate = false; this.scene.add(mesh); store.set(id, { sig, mesh });
    };
    this.roomData.fill(0); const glass = new Paint(), pane = (x, z, r) => { const g = new THREE.CircleGeometry(r, 24); glass.add('white', g, [x, 1.5, z], [0, PI / 2, 0]); };
    // Salas
    for (const r of deck.rooms) {
      const X = S * r.i, Z = S * r.j + 2, id = rk(r), sides = DIRS.map(([a, b], d) => { const n = doors.get(`${id}|${d}`); if (n) return ['door', false, n.type]; if (r.type === 'cabina') return [d === 3 ? 'window' : d === 1 ? 'plain' : 'side', d === 1 && spots.has(key(r.i, r.j + 1))]; return [d % 2 || deck.room(r.i + a, r.j + b) ? 'plain' : 'port', spots.has(key(r.i + a, r.j + b))]; });
      const L = LOOK[r.type][1], o = ((r.i + 128) + 256 * r.j) * 4; for (let n = 0; n < 3; n++) this.roomData[o + n] = clamp(L[n] / 1.25, 0, 1) * 255; this.roomData[o + 3] = ['port', 'side'].reduce((f, w) => f | (sides[0][0] === w ? 1 : 0) | (sides[2][0] === w ? 2 : 0), 0);
      if (sides[0][0] === 'port') { pane(X + 2.55, Z - 1, 0.28); pane(X + 2.55, Z + 1, 0.28); } if (sides[2][0] === 'port') { pane(X - 2.55, Z - 1, 0.28); pane(X - 2.55, Z + 1, 0.28); } if (r.type === 'hangar') glass.plane('white', 1, 1, X, -0.2, Z, [-PI / 2, 0, 0]);
      if (r.type === 'cabina') { glass.plane('white', 4, 1.6, 0, 1.55, -0.55); for (const s of [-1, 1]) glass.plane('white', 1.6, 1.2, s * 2.55, 1.5, 1, [0, PI / 2, 0]); }
      const up = pit(r, 'escalera'), down = pit(r, 'hueco'); put(this.shells, id, r.type + JSON.stringify([sides, up, down]), () => [{ o: made(`f:${r.type}:${JSON.stringify([up, down])}`, (p) => floors(p, r.type, up, down)), x: X, z: Z, slot: 0 }, ...sides.flatMap(([kind, panel, to], d) => {
        const n = kind === 'side' ? (d === 2 ? 1 : 2) : (Math.abs(r.i * 3 + r.j * 5) + d) % 4, q = (3 - d) & 3, at = { r: q, x: X, z: Z, slot: 0 }, out = [{ o: made(`w:${r.type}:${kind}:${+panel}:${n}`, (p) => wall(p, r.type, kind, panel, n)), ...at }];
        if (to) out.push({ o: made(`s:${to}`, (p) => { p.b(acc(LOOK[to][0]), 1.1, 0.125, 0.012, 0, 2.185, -2.392); p.b('graph', 1.04, 0.1, 0.012, 0, 2.185, -2.388); p.txt('tdark', ROOMS[to].name.toUpperCase(), 0.098, 0, 2.185, -2.38, [0, 0, 0], 1.0); }), ...at });
        if (kind !== 'window' && d % 2 === 0) out.push({ o: made(`n:${r.type}`, (p) => p.txt([0xa9a89f, 0.75, 0, 0, TEXT], ROOMS[r.type].name.toUpperCase(), 0.24, 0, 2.4, -2.248, [PI / 4, 0, 0], 2.6)), ...at }); return out;
      })], X, Z);
    }
    // Conexiones: por dónde entra cada línea a cada equipo
    const stubs = new Map(), sockets = new Map(), info = Object.fromEntries(KINDS.map((l) => [l, deck.nets(l)])), root = Object.fromEntries(KINDS.map((l) => [l, new Map()]));
    for (const m of deck.items) {
      const { tiles, ports } = deck.shape(m), own = new Set(tiles.map((t) => key(...t))), toward = (x, z) => DIRS.findIndex(([a, b]) => own.has(key(x + a, z + b))), list = []; sockets.set(m, list);
      const join = (l, x, z, dir, g, io) => { const d = toward(x, z), t = `${l}|${key(x, z)}`, on = deck.grounded(l, x, z), n = deck.netAt(l, x, z); if (d < 0) return; list.push([l, x, z, d, io]); if (!on.length) return; if (!stubs.has(t)) stubs.set(t, []); if (!stubs.get(t).some((s) => s.d === d)) stubs.get(t).push({ d, g }); if (n !== undefined && g < 0 && (dir === 'out' || !root[l].has(n))) root[l].set(n, on.find((t) => info[l].get(t) === n)); };
      for (const p of ports) join(p.line, p.x, p.z, p.dir, p.dir === 'in' ? 1 : -1, p.dir);
      for (const [q, l] of (MACH[m.kind].touch || []).entries()) {
        const [cx, cz] = [tiles.reduce((s, t) => s + t[0], 0) / tiles.length, tiles.reduce((s, t) => s + t[1], 0) / tiles.length], best = new Map(); let dead = null; for (const t of deck.around(m)) { const n = deck.netAt(l, ...t), w = Math.hypot(t[0] - cx, t[1] - cz); if (n !== undefined && !(best.get(n)?.w <= w)) best.set(n, { t, w }); if (n === undefined && deck.grounded(l, ...t).length && !(dead?.w <= w)) dead = { t, w }; }
        const outs = (n) => deck.items.some((o) => deck.shape(o).ports.some((p) => p.line === l && p.dir === 'out' && deck.netAt(l, p.x, p.z) === n)); for (const [n, { t }] of best) join(l, ...t, '', l === 'cable' ? (MACH[m.kind].gen ? -1 : 1) : m.kind === 'o2' || outs(n) || (m.kind === 'silo' && deck.grid(l)[n]?.bay) ? 1 : -1, '');
        if (dead && ![...best.values()].some((b) => b.w <= dead.w)) join(l, ...dead.t, '', l === 'cable' && MACH[m.kind].gen ? -1 : 1, ''); // la baldosa averiada sigue unida, sin flujo
        else if (!best.size) { const M = MACH[m.kind], a = turn([q ? M.w - 1 : 0, M.d], m.r), [ox, oz] = offset(m.kind, m.x, m.z, m.r); join(l, a[0] + ox, a[1] + oz, '', 1, ''); }
      }
    }
    // Máquinas de cada sala
    const byRoom = new Map(deck.rooms.map((r) => [rk(r), []])); for (const m of deck.items) byRoom.get(rk(m.room || deck.roomAt(m.x, m.z)))?.push(m);
    for (const r of deck.rooms) {
      const items = byRoom.get(rk(r)); put(this.machs, rk(r), JSON.stringify(items.map((m) => [m.id, m.kind, m.x, m.z, m.r, missing(m), this.slots.get(String(m.id)), sockets.get(m)])), () => items.flatMap((m) => {
        const [x, z] = offset(m.kind, m.x, m.z, m.r), slot = this.slots.get(String(m.id)), gone = missing(m), out = [{ o: machine(m.kind), r: m.r, x, z, slot, ghost: gone }];
        if (gone) { const { tiles } = deck.shape(m); for (const [a, b] of tiles) out.push({ o: made('hueco', (p) => { for (let i = 0; i < 4; i++) { const [u, v] = DIRS[i]; p.b('hazard', u ? 0.05 : 0.94, 0.006, u ? 0.94 : 0.05, u * 0.45, 0.004, v * 0.45, { r: 0.001 }); } }), x: a, z: b, slot }); }
        else for (const [l, a, b, d, io] of sockets.get(m)) { const [u, v] = DIRS[d], q = DIRS.findIndex(([p, w]) => p === -u && w === -v); out.push({ o: mouth(l, io), r: [1, 0, 3, 2][q], x: a + u * (0.5 + INSET) + (u ? 0 : LANE[l]), z: b + v * (0.5 + INSET) + (v ? 0 : LANE[l]), slot }); } return out;
      }), S * r.i, S * r.j + 2);
    }
    // Líneas: la distancia al origen de la red da el sentido de los pulsos
    const far = {}; for (const l of KINDS) {
      const D = far[l] = new Map(), M = deck.lines[l], ties = deck.ties(l); for (const [k, n] of info[l]) if (!root[l].has(n)) root[l].set(n, k);
      for (const start of root[l].values()) { const go = [start]; D.set(start, 0); for (let i = 0; i < go.length; i++) { const [x, z, h] = at(go[i]), add = (u, k) => { if (M.has(u) && !D.has(u) && info[l].get(u) === info[l].get(go[i])) { D.set(u, D.get(go[i]) + k); go.push(u); } }; DIRS.forEach(([a, b], d) => { if (M.get(go[i]) & 1 << d) add(node(x + a, z + b, h), 1); }); for (const u of ties.get(go[i]) || []) { const [p, q] = at(u); if (q === z && (p - x) % WIDE === 0) add(u, 2); } } }
      for (const [k, bits] of M) if (info[l].get(k) === undefined) { const [x, z, h] = at(k); let d = 0; DIRS.forEach(([a, b], n) => { if (bits & 1 << n) d = Math.max(d, D.get(node(x + a, z + b, h)) || 0); }); D.set(k, d + 1); }
    }
    const lines = new Map(deck.rooms.map((r) => [rk(r), []])), rise = Object.fromEntries(KINDS.map((l) => [l, new Set(deck.risers(l).flatMap(([[x, z]]) => [key(x, z), key(x + WIDE, z)]))])); for (const l of KINDS) for (const [k, bits] of deck.lines[l]) {
      const [x, z, h] = at(k), room = deck.roomAt(x, z); if (!room) continue; const D = far[l].get(k) || 0, arms = [], net = info[l].get(k) !== undefined ? info[l].get(k) % DEAD : DEAD, flat = key(x, z);
      DIRS.forEach(([a, b], d) => { const u = node(x + a, z + b, h); if (!(bits & 1 << d) || !deck.lines[l].has(u)) return; arms.push({ d, len: 0.5, g: Math.sign((far[l].get(u) || 0) - D) || 1, wall: deck.roomAt(x + a, z + b) === room ? '' : gates.has(`${flat}|${key(x + a, z + b)}`) ? 'door' : 'wall' }); });
      const on = deck.grounded(l, x, z), first = on[0] === k; if (first && rise[l].has(flat)) { const low = deck.roomAt(x + WIDE, z) && rise[l].has(key(x + WIDE, z)), o = deck.grounded(l, x + (low ? WIDE : -WIDE), z)[0], X = x + LANE[l], Z = z + LANE[l], y = LINE_Y[l]; lines.get(rk(room)).push({ l, h: 3, net, A: [X, y, Z], hoses: [[low ? [[X, y, Z], [X, RISE, Z]] : [[X, y, Z], [X, -0.1, Z]], [D, low ? far[l].get(o) || 0 : D + 0.1]]], bends: [], rings: [[[X, low ? HIGH : 0.01, Z], 'y']], joint: true, along: 'x', wall: [] }); }
      if (h) { const F = `${l}|${flat}`, st = stubs.get(F) || [], join = bits & DROP && (st.length || on.length > 1 || rise[l].has(flat)), d = first ? D + 1 : on.length ? (far[l].get(on[0]) || 0) + (at(on[0])[2] ? 1 : 0) : 0; if (join && first && st.length) lines.get(rk(room)).push([l, x, z, st.map((s) => ({ d: s.d, g: s.g, len: 0.5 + INSET - LANE[l] * (DIRS[s.d][0] + DIRS[s.d][1]), wall: '' })), D + 1, net]); lines.get(rk(room)).push(route(deck, l, h, x, z, arms, D, net, join ? d : null, gate)); continue; }
      for (const s of stubs.get(`${l}|${k}`) || []) if (!arms.some((a) => a.d === s.d)) arms.push({ d: s.d, g: s.g, len: 0.5 + INSET - LANE[l] * (DIRS[s.d][0] + DIRS[s.d][1]), wall: '' });
      lines.get(rk(room)).push([l, x, z, arms, D, net]);
    }
    for (const r of deck.rooms) { const l = lines.get(rk(r)); put(this.pipes, rk(r), JSON.stringify(l), () => { if (!l.length) return []; const p = new Paint(); for (const t of l) if (t.l) high(p, t); else tile(p, ...t); return [{ o: p.done() }]; }, S * r.i, S * r.j + 2); }
    for (const store of [this.shells, this.machs, this.pipes]) for (const [id, o] of store) if (!byRoom.has(id)) { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); store.delete(id); }
    this.roomTex.needsUpdate = true; this.glass.geometry.dispose(); this.glass.geometry = geometry(glass.done()); this.shadow(deck, missing); this.moving(deck, missing); this.trouble(deck); this.planT = 0; this.ghostKey = this.focusKey = ' ';
    this.stats = { build: performance.now() - t0, parts };
  }
  /** Sombra blanda bajo los equipos: un mapa de la cubierta a 5 puntos por metro */
  shadow(deck, missing) {
    const b = deck.box, q = 5, w = Math.ceil((b.x1 - b.x0) * q), h = Math.ceil((b.z1 - b.z0) * q), d = new Uint8Array(w * h);
    for (const m of deck.items) { if (missing(m)) continue; const { tiles } = deck.shape(m), x0 = Math.min(...tiles.map((t) => t[0])) - 0.43, x1 = Math.max(...tiles.map((t) => t[0])) + 0.43, z0 = Math.min(...tiles.map((t) => t[1])) - 0.43, z1 = Math.max(...tiles.map((t) => t[1])) + 0.43;
      for (let j = Math.max(0, Math.floor((z0 - 0.6 - b.z0) * q)); j < Math.min(h, (z1 + 0.6 - b.z0) * q); j++) for (let i = Math.max(0, Math.floor((x0 - 0.6 - b.x0) * q)); i < Math.min(w, (x1 + 0.6 - b.x0) * q); i++) { const x = b.x0 + (i + 0.5) / q, z = b.z0 + (j + 0.5) / q, e = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); d[j * w + i] = Math.max(d[j * w + i], 255 * Math.max(0, 1 - e / 0.5)); } }
    this.shadeTex.dispose(); const t = this.shadeTex = new THREE.DataTexture(d, w, h, THREE.RedFormat); t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.u.uShade.value = t; this.u.uShadeBox.value.set(b.x0, b.z0, 1 / (b.x1 - b.x0), 1 / (b.z1 - b.z0));
  }
  /** Piezas que giran, luces de las máquinas y pantalla de la computadora */
  moving(deck, missing) {
    const at = (m, x, y, z) => { const M = MACH[m.kind], [ox, oz] = offset(m.kind, m.x, m.z, m.r), [a, b] = turn([x + (M.w - 1) / 2, z + (M.d - 1) / 2], m.r); return [a + ox, y, b + oz]; }, turns = [0, PI / 2, PI, -PI / 2];
    this.glows = [{ pos: [0, 1.05, 0.62], color: [0.34, 0.24, 0.12], k: () => 0.35 + 0.65 * this.sit }]; this.spin = [];
    for (const m of deck.items) {
      if (missing(m)) continue; const id = String(m.id), w = () => this.workOf(id);
      if (m.kind === 'horno') this.glows.push({ pos: at(m, 0, 0.95, 1.12), color: [2.6, 0.95, 0.22], k: () => w() * (0.86 + 0.14 * Math.sin(this.time * 9 + m.x)) }); if (m.kind === 'reactor') this.glows.push({ pos: at(m, 0, 1.3, 1.25), color: [0.7, 1.25, 2.2], k: () => 0.12 + w() * (0.9 + 0.1 * Math.sin(this.time * 6)) });
      if (m.kind === 'sabatier') this.glows.push({ pos: at(m, -0.52, 1.2, 0.6), color: [0.75, 0.25, 0.95], k: () => w() * 0.6 }); if (m.kind === 'electro') this.glows.push({ pos: at(m, -0.12, 0.9, 0.65), color: [0.12, 0.42, 0.62], k: () => 0.15 + w() * 0.7 }); if (m.kind === 'cargador') this.glows.push({ pos: at(m, -0.1, 1, 0.5), color: [0.1, 0.42, 0.18], k: w });
      if (m.kind === 'generador') this.spin.push({ id, m: new THREE.Matrix4().compose(new THREE.Vector3(...at(m, 0, 0.83, 0.64)), new THREE.Quaternion().setFromAxisAngle(Y, turns[m.r]), new THREE.Vector3(1, 1, 1)), a: m.x, v: 0 });
      if (m.kind === 'computadora') { this.screen.position.set(...at(m, 0, 1.52, -0.256)); this.screen.rotation.y = turns[m.r]; }
    }
    for (const o of this.movers) this.scene.remove(o.g); this.movers = [];
    for (const m of deck.items) if (WORKING[m.kind] && !missing(m)) { const id = String(m.id), g = new THREE.Group(), list = WORKING[m.kind].map(([draw, pos, move], i) => { const a = new THREE.Mesh(shared(`x:${m.kind}:${i}`, () => geometry(made(`x:${m.kind}:${i}`, draw))), this.clean); a.position.set(...pos); g.add(a); return [a, move]; }); g.position.set(...at(m, 0, 0, 0)); g.rotation.y = turns[m.r]; this.scene.add(g); this.movers.push({ g, id, list, t: m.x * 3 + m.z, x: g.position.x, z: g.position.z }); }
    for (const r of deck.rooms) if (r.type === 'soporte') for (const s of [-1, 1]) this.glows.push({ pos: [S * r.i + s * 2, 1.1, S * r.j + 2], color: [0.5, 0.2, 0.36], k: () => 0.8 });
    if (!this.rotor || this.rotor.instanceMatrix.count < this.spin.length) {
      if (this.rotor) { this.scene.remove(this.rotor); this.rotor.dispose(); } const o = made('rotor', (k) => { for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI; k.b('steel', 0.24, 0.085, 0.012, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0, { rot: [0.6, 0, a] }); } k.cyl('orange', 0.065, 0.09, 0, 0, 0.02, { ax: 'z' }); });
      this.rotor = new THREE.InstancedMesh(geometry(o), this.clean, Math.max(4, this.spin.length * 2)); this.rotor.frustumCulled = false; this.scene.add(this.rotor);
    }
    this.rotor.count = this.spin.length;
  }
  /** Llaves de paso y averías */
  trouble(deck) {
    if (this.extra) { this.scene.remove(this.extra); this.extra.geometry.dispose(); this.extra = null; } for (const k of this.knocks) this.scene.remove(k.mesh); this.knocks = []; const list = [], from = [], how = [], pos = [], idx = [];
    const axis = (l, x, z, h) => ((deck.lines[l]?.get(node(x, z, h)) || 0) & 5 ? 1 : 0), spot = (l, x, z, h) => { const p = anchor(deck, l, h || 0, x, z, this.gates); p[1] -= LINE_Y[l]; return p; }, puff = (n, kind, p, dx = 0, dz = 0) => { for (let i = 0; i < n; i++) { const b = from.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(u, v, 0); from.push(...p); how.push(i / n + 0.013 * i, kind, dx, dz); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } };
    if (deck.valves) for (const [k, open] of deck.valves) { const [l, t] = k.split('|'); if (!t || LANE[l] === undefined) continue; const [x, z, h] = at(t), p = spot(l, x, z, h); list.push({ o: valve(l, !!open), r: axis(l, x, z, h), x: p[0], y: p[1], z: p[2] }); }
    for (const f of deck.faults || []) {
      if (f.kind === 'filtro') { const m = deck.items.find((o) => String(o.id) === String(f.item)); if (!m) continue; const { tiles } = deck.shape(m), n = tiles.length; puff(24, 2, [tiles.reduce((s, t) => s + t[0], 0) / n, (HEIGHT[m.kind] || 1.4) - 0.06, tiles.reduce((s, t) => s + t[1], 0) / n]); continue; }
      if (f.kind === 'brecha') { list.push({ o: shared('brecha', torn), r: f.id & 3, x: f.x, y: 0, z: f.z }); puff(40, 1, [f.x, 0.12, f.z], 0.12, 0.12); this.glows.push({ pos: [f.x, 0.5, f.z], color: [0.9, 0.1, 0.04], k: () => (0.5 + 0.5 * Math.sin((this.time % 3600) * 7)) ** 3 }); continue; }
      if (LANE[f.line] === undefined || f.x === undefined) continue; const [X, up, Z] = spot(f.line, f.x, f.z, f.h), r = axis(f.line, f.x, f.z, f.h), o = broken(f.kind, f.line), y = LINE_Y[f.line] + up;
      if (f.kind === 'atasco') { const mesh = new THREE.Mesh(shared(`a:${f.line}`, () => geometry(o)), this.clean); mesh.position.set(X, up, Z); mesh.rotation.y = r * PI / 2; this.scene.add(mesh); this.knocks.push({ mesh, x: X, y: up, z: Z, s: f.x * 1.7 + f.z }); } else list.push({ o, r, x: X, y: up, z: Z });
      if (f.kind === 'corte') puff(30, 0, [X, y + 0.03, Z], f.x + f.z * 0.37); else if (f.kind === 'fuga') puff(34, 1, [X, y + 0.04, Z], r ? 0.1 : 0.45, r ? 0.45 : 0.1);
      this.glows.push({ pos: [X, y + 0.3, Z], color: f.kind === 'corte' ? [0.9, 0.7, 0.4] : [0.8, 0.07, 0.03], k: f.kind === 'corte' ? () => (Math.sin(this.time * 47) * Math.sin(this.time * 13.1) > 0.25 ? 1 : 0.05) : () => (0.5 + 0.5 * Math.sin((this.time % 3600) * 7)) ** 3 });
    }
    if (list.length) { this.extra = new THREE.Mesh(geometry(merge(list)), this.paint); this.extra.frustumCulled = false; this.extra.renderOrder = -1; this.scene.add(this.extra); }
    const g = this.puffs.geometry; g.dispose(); this.puffs.visible = idx.length > 0; if (idx.length) { const n = this.puffs.geometry = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); n.setAttribute('from', new THREE.Float32BufferAttribute(from, 3)); n.setAttribute('how', new THREE.Float32BufferAttribute(how, 4)); n.setIndex(idx); }
  }
  workOf(id) { return this.works?.get(id) || 0; }

  // -------------------------------------------------------------- cuadro a cuadro
  update(dt, s = {}) {
    const deck = this.deck; if (!deck) return; dt = clamp(dt, 0, 0.1); if (this.mark(deck) !== this.sig || KINDS.some((l, i) => deck.nets(l) !== this.nets[i])) { this.key = ''; this.setDeck(deck, this.fit); } this.time = s.time ?? this.time + dt; const k = 1 - Math.exp(-dt * 9), T = this.time % 3600; this.u.uTime.value = T; const W = this.works ||= new Map(), st = this.state;
    this.sit = approach(this.sit, s.seated ? 1 : 0, 1 - Math.exp(-dt * 6)); const h = s.helm || {}; for (const a in this.helm) this.helm[a] = approach(this.helm[a], clamp(h[a] || 0, -1, 1), k);
    for (const m of deck.items) { // luz de estado y nivel de trabajo
      const id = String(m.id), o = this.slots.get(id) * 4, M = MACH[m.kind], gone = FIT[m.kind] && this.fit[FIT[m.kind]] !== undefined && !this.fit[FIT[m.kind]], own = s.work?.[m.id] ?? (m.kind === 'reactor' ? 0.25 + 0.75 * Math.max(0, h.power || 0) : 0), to = gone ? 0 : m.kind === 'bateria' ? clamp((m.kwh ?? 0) / 120, 0, 1) : m.kind === 'silo' ? clamp(s.load || 0, 0, 1) : m.kind === 'boca' ? (s.haul ? 1 : 0) : +own, w = approach(W.get(id) || 0, to, 1 - Math.exp(-dt * 2.5)); W.set(id, w);
      const c = gone ? NEED.ghost : s.warn?.[m.id] ? NEED.bad : to > 0.01 || (M.fixed && m.kind !== 'reactor') ? NEED.ok : m.kind === 'reactor' ? NEED.ok : m.mode && m.mode !== 'off' ? NEED.wait : NEED.off, blink = c === NEED.bad ? 0.45 + 0.55 * (Math.sin(T * 6) > -0.2) : c === NEED.wait ? 0.7 + 0.3 * Math.sin(T * 2.5) : 1; for (let i = 0; i < 3; i++) st[o + i] = c[i] * blink; st[o + 3] = w;
    }
    KINDS.forEach((l, r) => { for (let n = 0, N = Math.min(DEAD, s.flow?.[l]?.length || 0), o = 256 * 4 * (r + 1) + 3; n < 256; n++, o += 4) st[o] = approach(st[o], n < N && s.flow[l][n] ? 1 : 0, k); }); this.stateTex.needsUpdate = true;
    this.spin.forEach((p, i) => { p.v = approach(p.v, this.workOf(p.id), 1 - Math.exp(-dt * 1.2)); p.a = (p.a + p.v * 26 * dt) % (2 * PI); this.rotor.setMatrixAt(i, _m.makeRotationZ(p.a).premultiply(p.m)); }); if (this.spin.length) this.rotor.instanceMatrix.needsUpdate = true;
    for (const o of this.movers) { o.t += this.workOf(o.id) * dt; for (const [m, move] of o.list) move(m, o.t); } this.puffs.material.uniforms.uTime.value = T % 600;
    for (const o of this.knocks) { const p = (T * 1.9 + o.s) % 1, q = p < 0.3 ? Math.exp(-p * 16) * Math.sin(p * 95) : 0; o.mesh.position.set(o.x + q * 0.012, o.y + Math.abs(q) * 0.014, o.z + q * 0.009); }
    if (this.pilot) { // con el piloto de pie, la butaca corre hacia el tablero y deja el paso
      const g = this.pilot, on = this.sit > 0.5; g.body.visible = on; for (const a of g.arms) { a.skin.visible = on; a.hand.visible = on && !a.point; if (a.finger) a.finger.visible = on && a.point; } g.chair.position.z = -0.36 * (1 - this.sit);
      this.cockpit.levers.forEach((l, i) => { const q = grip(this.helm, i, _g); l.position.copy(q.pos); l.quaternion.copy(q.quat); }); if (on) g.pose(this.helm); this.finger(dt); if (on) { g.body.rotation.z = -this.helm.roll * 0.02; }
      this.shown -= dt; if (this.shown <= 0 && s.screens && this.cabin !== false) { this.shown = 0.2; this.fine = 0; this.cockpit.draw(s.screens); } else if (s.lively && s.screens && this.cabin !== false && (this.fine = (this.fine || 0) + dt) > 0.07) { this.fine = 0; this.cockpit.map(s.screens); } // con Nova en el mapa se dibuja más seguido
    }
    this.u.uDim.value = 1 - 0.5 * this.sit; this.carry(dt, s); this.live(dt, s); this.planT -= dt; if (this.planT <= 0 && this.cabin !== false) { this.planT = 1; if (s.page) this.page.show(s.page()); }
    for (const m of [this.frame.material, this.ghostMat, this.floorMat, this.volMat]) m.uniforms.uTime.value = T;
  }
  /** Manos y herramienta, con vaivén al caminar; al cambiar bajan y suben con la nueva */
  carry(dt, s) {
    const want = s.tool ? (TOOLS.includes(s.tool) ? s.tool : 'plano') : null, walk = clamp(s.walk || 0, 0, 1); this.bob = approach(this.bob, walk, 1 - Math.exp(-dt * 8)); const p = this.step = (s.step || 0) * PI / STRIDE; // el mismo paso que mueve la vista y que suena
    if (want !== this.tool) { this.swap = Math.min(1, this.swap + dt * 6); if (this.swap >= 1 || this.tool === undefined) { this.tool = want; if (!this.hands.has(want)) { const g = buildHands(want), m = new THREE.Group(); m.add(adopt(g, this.clean)); g.traverse((o) => o.geometry?.dispose()); if (!want) { this.scan = new Scanner(); const s = new THREE.Mesh(new THREE.PlaneGeometry(SCAN.w, SCAN.h), SCREEN(this.scan.tex)); s.position.set(...SCAN.pos); s.rotation.x = SCAN.tilt; s.frustumCulled = false; m.add(s); } this.hands.set(want, m); } this.hold.clear(); this.hold.add(this.hands.get(want)); } } else this.swap = Math.max(0, this.swap - dt * 5);
    this.sway = [Math.sin(p) * 0.011 * this.bob + Math.sin(this.time * 0.9) * 0.002, -Math.abs(Math.sin(p - 0.45)) * 0.012 * this.bob - this.swap * 0.3 - this.sit * 0.4 + Math.sin(this.time * 1.3) * 0.002, Math.sin(p) * 0.003 * this.bob];
  }

  // -------------------------------------------------------------- vista previa y realce
  preview(p) {
    const k = p ? JSON.stringify([p.machine, p.x, p.z, p.r, p.line, p.h, p.tiles, p.room, p.ok, p.part]) : ''; if (k === this.ghostKey) return; this.ghostKey = k; const g = this.ghost; g.visible = !!p; for (const o of g.children) if (!o.userData.keep) o.geometry.dispose(); g.clear(); if (!p) return;
    const ok = p.ok ?? !!p.room, col = p.part ? '#ffb454' : ok ? OK : NO; for (const m of [this.ghostMat, this.floorMat, this.volMat]) m.uniforms.uColor.value.set(col); const mesh = (o, mat, order = 6) => { const m = new THREE.Mesh(o.isBufferGeometry ? o : geometry(o), mat); m.frustumCulled = false; m.renderOrder = order; g.add(m); return m; }, floor = new Paint();
    const pad = (x, z) => { for (const [a, b] of DIRS) floor.b('white', a ? 0.035 : 0.92, 0.012, a ? 0.92 : 0.035, x + a * 0.445, 0.012, z + b * 0.445, { r: 0.002 }); floor.plane('white', 0.8, 0.8, x, 0.012, z, [-PI / 2, 0, 0]); };
    if (p.machine) { const r = p.r & 3, [x, z] = offset(p.machine, p.x, p.z, r), list = [{ o: machine(p.machine), r, x, z }], s = shape(p.machine, p.x, p.z, r); for (const t of s.tiles) pad(...t); // chevron: hacia dónde queda el frente
      const M = MACH[p.machine], [a, b] = turn([(M.w - 1) / 2, M.d - 0.38], r), [u, v] = turn([0, 1], r), X = a + x, Z = b + z; floor.raw('white', [X - v * 0.2, 0.014, Z + u * 0.2, X + v * 0.2, 0.014, Z - u * 0.2, X + u * 0.26, 0.014, Z + v * 0.26], [0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2]);
      const ports = new Paint(); for (const q of s.ports) { const own = new Set(s.tiles.map((t) => key(...t))), d = DIRS.findIndex(([m, n]) => own.has(key(q.x + m, q.z + n))), [m, n] = DIRS[d], l = q.line, px = q.x + (m ? 0 : LANE[l]), pz = q.z + (n ? 0 : LANE[l]); ports.hose([LINE_C[l], 0.4, 0, 0.25], [[px + m * 0.57, LINE_Y[l] + 0.06, pz + n * 0.57], [px - m * 0.1, LINE_Y[l] + 0.06, pz - n * 0.1]], LINE_R[l], 10, null, true); }
      mesh(merge(list), this.ghostMat); if (ports.n) mesh(ports.done(), this.paint, 0); }
    else if (p.line) { const l = p.line, line = new Paint(), T = p.tiles || []; T.forEach(([x, z], i) => { pad(x, z); const arms = []; for (const n of [T[i - 1], T[i + 1]]) if (n) { const d = DIRS.findIndex(([a, b]) => x + a === n[0] && z + b === n[1]); if (d >= 0) arms.push({ d, len: 0.5, g: 1, wall: '' }); } if (p.h) { arms.forEach((a) => { const [u, v] = DIRS[a.d]; a.wall = this.deck.roomAt(x + u, z + v) === this.deck.roomAt(x, z) ? '' : 'wall'; }); high(line, route(this.deck, l, p.h, x, z, arms, i, 0, i && i < T.length - 1 ? null : i, this.gates)); } else tile(line, l, x, z, arms, i, 0); }); if (T.length) mesh(line.done(), this.ghostMat); }
    else if (p.room) { const { type, i, j } = p.room, b = new THREE.Mesh(this.frame.geometry, this.volMat); b.userData.keep = true; b.scale.set(4.9, HIGH, 4.9); b.position.set(S * i, HIGH / 2, S * j + 2); this.volMat.uniforms.uSize.value.copy(b.scale); b.frustumCulled = false; b.renderOrder = 7; g.add(b); const f = ROOMS[type]?.fixed || [], list = f.map(([kind, x, z, r]) => { const [ox, oz] = offset(kind, S * i + x, S * j + z, r); return { o: machine(kind), r, x: ox, z: oz }; }); if (list.length) { this.xray ||= HOLO({ depthTest: false }); this.xray.uniforms.uColor.value.set(col); this.xray.uniforms.uFill.value = 0.04; mesh(merge(list), this.xray, 7); } }
    if (floor.n) mesh(floor.done(), this.floorMat);
  }
  focus(f) {
    let item = f?.item && typeof f.item !== 'object' ? this.deck?.get(f.item) : f?.item; if (item && MACH[item.kind].stair) item = null; const k = item ? `m${item.id}` : f?.tile ? `t${f.tile},${f.h || 0},${f.line}` : f?.wall ? `w${f.wall.i},${f.wall.j},${f.wall.room.i},${f.wall.room.j}` : ''; if (k === this.focusKey) return; this.focusKey = k; const m = this.frame, b = m.scale; m.visible = !!k; this.u.uFocus.value = item ? this.slots.get(String(item.id)) || 0 : 0;
    if (item) { const { tiles } = shape(item.kind, item.x, item.z, item.r), xs = tiles.map((t) => t[0]), zs = tiles.map((t) => t[1]), h = (HEIGHT[item.kind] || 1.4) + 0.06; b.set(Math.max(...xs) - Math.min(...xs) + 0.96, h, Math.max(...zs) - Math.min(...zs) + 0.96); m.position.set((Math.max(...xs) + Math.min(...xs)) / 2, h / 2 + 0.005, (Math.max(...zs) + Math.min(...zs)) / 2); }
    else if (f?.tile && f.h) { const p = anchor(this.deck, f.line, f.h, ...f.tile, this.gates), w = LINE_R[f.line] * 2 + 0.16, r = (this.deck.lines[f.line].get(node(...f.tile, f.h)) || 0) & 5; b.set(r ? 0.98 : w, w, r ? w : 0.98); m.position.set(...p); }
    else if (f?.tile) { b.set(0.98, f.line === 'tubo' ? 0.36 : 0.2, 0.98); m.position.set(f.tile[0], b.y / 2 + 0.005, f.tile[1]); }
    else if (f?.wall) { const { i, j, room } = f.wall, a = i - room.i, c = j - room.j; b.set(a ? 0.2 : 1.56, 2.12, a ? 1.56 : 0.2); m.position.set(S * room.i + a * 2.38, 1.07, S * room.j + 2 + c * 2.38); }
    m.material.uniforms.uSize.value.copy(b); m.material.uniforms.uFill.value = f?.wall ? 0.06 : f?.tile ? 0.1 : 0.015;
  }

  /** Salas que se ven desde el ojo, pasando de puerta en puerta */
  seen(eye, from = null) {
    const d = this.deck, here = from || [d.roomAt(Math.round(eye.x), Math.round(eye.z))], out = new Set(); if (!here[0]) return null; const M = _m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const go = (r, box, from, n) => { out.add(key(r.i, r.j)); if (n > 14) return; for (let q = 0; q < 4; q++) { const to = this.doorOf.get(`${key(r.i, r.j)}|${q}`); if (!to || to === from) continue; const [a, b] = DIRS[q], X = S * r.i + a * 2.5, Z = S * r.j + 2 + b * 2.5; let u0 = 9, u1 = -9, v0 = 9, v1 = -9, near = 0;
      for (const s of [-0.72, 0.72]) for (const y of [0, 2.12]) { const x = X + (a ? 0 : s), z = Z + (b ? 0 : s), w = M[3] * x + M[7] * y + M[11] * z + M[15]; if (w < 0.05) { near++; continue; } const u = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w, v = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (near === 4) { if (Math.hypot(eye.x - X, eye.z - Z) > 0.9) continue; go(to, box, r, n + 1); continue; } const c = near ? box : [Math.max(box[0], u0), Math.min(box[1], u1), Math.max(box[2], v0), Math.min(box[3], v1)]; if (c[0] < c[1] && c[2] < c[3]) go(to, c, r, n + 1); } };
    for (const r of here) go(r, [-1, 1, -1, 1], null, 0); return out;
  }
  render(renderer, camera, eye, quat, sunDir, light = 1) {
    if (!this.deck) return; const c = this.camera; if (c.fov !== camera.fov || c.aspect !== camera.aspect) { c.fov = camera.fov; c.aspect = camera.aspect; c.updateProjectionMatrix(); } c.quaternion.copy(quat); this.eye = eye; const auto = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); let calls = 0; const see = this.look(eye, null, sunDir, light); if (this.cockpit) this.cockpit.panel.scale.setScalar(approach(1, Math.min(1, Math.tan(c.fov * PI / 360) * c.aspect * 0.86 * 0.96 / 0.6), this.sit)); // en ventana angosta, las tres pantallas entran igual
    let cabin = this.cab.visible; renderer.render(this.scene, c); calls += renderer.info.render.calls;
    // Por las escaleras se ve el otro piso: la misma escena desde el ojo corrido a sus coordenadas
    _n.set(0, 0, -1).applyQuaternion(quat); const nx = _n.x, nz = _n.z; for (const dir of [1, -1]) { const to = new Set(); for (const s of this.stairs || []) if (s.up === dir && (!see || see.has(key(s.room.i, s.room.j))) && (Math.hypot(s.x - eye.x, s.z - eye.z) < 3 || nx * (s.x - eye.x) + nz * (s.z - eye.z) > -1.5)) to.add(s.to); if (!to.size) continue; this.look(_far.set(eye.x + dir * WIDE, eye.y - dir * RISE, eye.z), [...to], sunDir, light); cabin ||= this.cab.visible; renderer.render(this.scene, c); calls += renderer.info.render.calls; }
    this.cabin = cabin;
    if (this.sit < 0.6 && this.sway) { c.position.copy(eye); c.updateMatrixWorld(); const [x, y, z] = this.sway; this.hold.position.set(x, y, z).applyQuaternion(quat).add(eye); this.hold.quaternion.copy(quat); renderer.clearDepth(); renderer.render(this.top, c); calls += renderer.info.render.calls; } this.stats.calls = calls; renderer.autoClear = auto;
  }
  /** Pone el ojo y prende solo lo que se ve desde ahí. from: salas por las que se empieza a mirar */
  look(eye, from, sunDir, light) {
    const c = this.camera; c.position.copy(eye); c.updateMatrixWorld(); const see = this.seen(eye, from); // de adelante hacia atrás, y las paredes al final: lo tapado no se pinta
    [this.machs, this.pipes, this.shells].forEach((store, n) => { for (const [id, o] of store) { const m = o.mesh, c = m.geometry.boundingSphere.center; m.visible = !see || see.has(id); m.renderOrder = -900 + Math.round(Math.hypot(c.x - eye.x, c.z - eye.z)) * 3 + n; } });
    this.cab.visible = this.screen.visible = !see || see.has('0,0');
    const U = this.u; U.uEye.value.copy(eye); U.uSun.value.copy(sunDir).normalize(); U.uSunK.value = light; const D = this.nearD ||= new Float64Array(4), G = this.nearG ||= [null, null, null, null]; D.fill(22); G.fill(null);
    for (const g of this.glows) { const d = Math.hypot(g.pos[0] - eye.x, g.pos[2] - eye.z); let i = 3; if (d >= D[3]) continue; while (i > 0 && D[i - 1] > d) { D[i] = D[i - 1]; G[i] = G[i - 1]; i--; } D[i] = d; G[i] = g; } // las cuatro más cercanas
    for (let i = 0; i < 4; i++) { const o = G[i], p = U.uDynP.value[i]; if (o) { p.set(o.pos[0], o.pos[1], o.pos[2], 1); U.uDynC.value[i].set(o.color[0], o.color[1], o.color[2]).multiplyScalar(o.k()); } else p.w = 0; } return see;
  }
  dispose() { for (const s of [this.scene, this.top]) s.traverse((o) => o.geometry?.dispose()); this.paint.dispose(); this.clean.dispose(); this.puffs.material.dispose(); for (const t of [this.stateTex, this.roomTex, this.shadeTex, this.planTex]) t.dispose(); }
}
const _g = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }, _far = new THREE.Vector3();
