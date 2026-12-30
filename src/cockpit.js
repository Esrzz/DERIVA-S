// Cabina en metros, en su propia escena, dibujada encima del espacio. Dos vistas: con los ojos del piloto y desde afuera de la butaca.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Kit } from './hulls.js';
import { buildPilot, grip, HANDS, PIVOTS } from './pilot.js';
import { dist, speed, con, fmt } from './format.js';

const TILT = -0.42, FONT = '"Segoe UI", sans-serif', HALF = 0.6; // HALF: medio ancho de las tres pantallas

export class Cockpit {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.03, 20);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.hemi = new THREE.HemisphereLight(0x8fa8c8, 0x20160c, 0.22);
    this.glow = new THREE.PointLight(0xffb45a, 0.25, 3); this.glow.position.set(0, -0.3, -0.62);
    this.key = new THREE.PointLight(0xdfe9ff, 0, 6, 1.6); this.key.position.set(0.9, 0.75, -1.1); // luces de cabina, solo desde afuera
    this.rim = new THREE.PointLight(0x9fc0ff, 0, 6, 1.6); this.rim.position.set(-1.1, 0.7, 0.7);
    this.scene.add(this.sun, this.sun.target, this.hemi, this.glow, this.key, this.rim);
    const std = (p) => new THREE.MeshStandardMaterial(p), mats = this.mats = {
      frame: std({ color: 0x3b3f46, roughness: 0.6, metalness: 0.25 }), dash: std({ color: 0x1d1f24, roughness: 0.85 }), panel: std({ color: 0x4a4e55, roughness: 0.7, metalness: 0.15 }), wall: std({ color: 0xb9b8b2, roughness: 0.8 }),
      trim: std({ color: 0xc8701c, roughness: 0.6 }), lamp: new THREE.MeshBasicMaterial({ color: 0xffc479 }), cool: new THREE.MeshBasicMaterial({ color: 0x8fd3e8 }),
    };
    this.sides = [new THREE.Group(), new THREE.Group()]; this.levers = []; this.base = this.shellFor(mats); this.scene.add(this.base, ...this.sides, ...this.levers, this.brow); this.steer({}); this.shell = this.roomFor(mats); this.scene.add(this.shell);
    // Pantallas: van juntas en un grupo que se achica cuando la ventana es angosta
    this.panel = new THREE.Group(); this.panel.position.set(0, -0.362, -0.9); this.scene.add(this.panel);
    this.screens = [-1, 0, 1].map((i) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 288;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const g = new THREE.Group(); g.position.set(i * 0.398, 0, Math.abs(i) * 0.03); g.rotation.set(TILT, -i * 0.12, 0, 'YXZ'); this.panel.add(g);
      const b = new THREE.Mesh(new RoundedBoxGeometry(0.386, 0.226, 0.03, 2, 0.01), mats.frame), s = new THREE.Mesh(new THREE.PlaneGeometry(0.355, 0.2), new THREE.MeshBasicMaterial({ map: tex }));
      b.position.z = -0.017; s.position.z = 0.0005; g.add(b, s);
      return { c, ctx: c.getContext('2d'), tex };
    });
    this.first = buildPilot({ head: false, live: true }); this.scene.add(this.first);
    this.full = null; // el astronauta entero se arma recién cuando hace falta
    this.t = 0;
  }

  /** Lo que se ve en primera persona: parantes, tablero, consolas y palancas */
  shellFor(mats) {
    let k = new Kit(); const base = k, rod = (a, b, r, m = 'frame') => { k.bar(m, a, b, r, 14); k.add(m, new THREE.SphereGeometry(r, 14, 10), a).add(m, new THREE.SphereGeometry(r, 14, 10), b); };
    const box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.3 ? 2 : 1, r), p, rot);
    for (const s of [-1, 1]) {
      const a = [s * 0.86, -0.45, -1.12], b = [s * 0.56, 0.6, -0.92], c = [s * 0.66, 0.66, -0.05], d = [s * 1.12, -0.42, -0.1];
      k = new Kit(); rod(a, b, 0.028); rod(b, c, 0.03); rod(a, d, 0.04); rod(d, c, 0.028); // cada costado aparte: desde afuera se quita el que tapa
      k.bar('trim', [s * 0.845, -0.46, -1.09], [s * 1.09, -0.43, -0.12], 0.012, 8); this.sides[s < 0 ? 0 : 1].add(k.build(mats)); k = base;
      // Consola lateral con teclas, bajo el antebrazo
      box('dash', 0.4, 0.42, 1.0, 0.03, [s * 0.76, -0.75, -0.42]); box('panel', 0.34, 0.02, 0.86, 0.006, [s * 0.755, -0.535, -0.42]);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) box((i + j * 2) % 5 ? 'frame' : j ? 'cool' : 'lamp', 0.05, 0.016, 0.034, 0.004, [s * (0.67 + j * 0.075), -0.52, -0.1 - i * 0.075]);
      box('frame', 0.05, 0.05, 0.16, 0.01, [s * 0.84, -0.51, -0.68]); k.bar('trim', [s * 0.84, -0.5, -0.68], [s * 0.84, -0.42, -0.7], 0.012, 8);
      // Palanca: base, fuelle y empuñadura que atraviesa el guante
      const [x, y, z] = HANDS[s < 0 ? 0 : 1];
      box('panel', 0.17, 0.09, 0.19, 0.014, [x + s * 0.06, -0.53, z]); box('panel', 0.13, 0.03, 0.13, 0.01, [x + s * 0.02, y - 0.165, z]);
      k = new Kit(); k.add('dash', new THREE.CylinderGeometry(0.026, 0.05, 0.07, 18), [x, y - 0.125, z]); k.bar('dash', [x, y - 0.1, z], [x, y + 0.075, z], 0.02, 16); box('dash', 0.046, 0.036, 0.058, 0.014, [x, y + 0.086, z - 0.004]); k.add('trim', new THREE.CylinderGeometry(0.009, 0.01, 0.014, 14), [x, y + 0.106, z - 0.008]);
      const g = k.build(mats), P = PIVOTS[s < 0 ? 0 : 1]; for (const o of g.children) o.geometry.translate(-P[0], -P[1], -P[2]); this.levers.push(g); k = base; // cada una gira sobre su pie
    }
    // Repisa del tablero: anillo, no tapa las piernas
    const s = new THREE.Shape(); s.absarc(0, 0, 1.26, Math.PI / 2 - 0.74, Math.PI / 2 + 0.74, false); s.absarc(0, 0, 0.94, Math.PI / 2 + 0.74, Math.PI / 2 - 0.74, true);
    k.add('dash', new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 40 }), [0, -0.515, 0.02], [-Math.PI / 2, 0, 0]);
    k.add('trim', new THREE.TorusGeometry(1.26, 0.011, 8, 48, 1.48), [0, -0.468, 0.02], [-Math.PI / 2, 0, Math.PI / 2 - 0.74]);
    box('dash', 1.42, 0.3, 0.1, 0.02, [0, -0.415, -0.975], [TILT, 0, 0]); box('panel', 1.3, 0.05, 0.05, 0.01, [0, -0.515, -0.845], [TILT, 0, 0]);
    for (let i = 0; i < 17; i++) box(i % 6 === 2 ? 'lamp' : i % 6 === 5 ? 'cool' : 'frame', 0.032, 0.016, 0.014, 0.004, [(i - 8) * 0.07, -0.506, -0.819], [TILT, 0, 0]);
    box('dash', 1.0, 0.5, 0.12, 0.03, [0, -0.78, -0.98]);
    k = new Kit(); rod([-0.56, 0.6, -0.92], [0.56, 0.6, -0.92], 0.03); box('panel', 2.1, 0.06, 2.3, 0.02, [0, -1.25, -0.12]); this.brow = k.build(mats); k = base; // parante alto y piso: solo sin la sala alrededor
    return k.build(mats);
  }

  /** Lo que solo se ve desde afuera: rejillas, mamparo, techo y equipos */
  roomFor(mats) {
    const k = new Kit(), box = (m, w, h, d, r, p, rot) => k.add(m, new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.3 ? 2 : 1, r), p, rot);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) box('frame', 0.92, 0.012, 0.4, 0.006, [s * 0.5, -1.217, -1 + i * 0.44]);
    box('wall', 2.1, 1.25, 0.07, 0.03, [0, -0.62, 1.0]); box('frame', 2.12, 0.05, 0.1, 0.015, [0, 0.02, 1.0]);
    for (const s of [-1, 1]) { box('panel', 0.62, 0.9, 0.2, 0.03, [s * 0.68, -0.62, 0.86]); for (let i = 0; i < 4; i++) { box('dash', 0.54, 0.17, 0.02, 0.008, [s * 0.68, -0.29 - i * 0.215, 0.755]); box(i % 2 ? 'cool' : 'lamp', 0.05, 0.016, 0.008, 0.003, [s * 0.86, -0.25 - i * 0.215, 0.742]); k.bar('trim', [s * 0.52, -0.33 - i * 0.215, 0.735], [s * 0.7, -0.33 - i * 0.215, 0.735], 0.008, 8); } }
    k.bar('frame', [-0.66, 0.66, -0.05], [0.66, 0.66, -0.05], 0.028, 14);
    return k.build(mats);
  }

  /** Palancas y manos según el mando {x, y, roll, power}, de −1 a 1 */
  steer(h) { this.levers.forEach((l, i) => { const g = grip(h, i); l.position.copy(g.pos); l.quaternion.copy(g.quat); }); this.first?.pose(h); }

  draw(s) {
    const [L, C, R] = this.screens, ink = '#ffc479', dim = '#a08b6c', cold = '#9fd8ea', bad = '#ff7a5c';
    const base = (o, title) => {
      const x = o.ctx; x.fillStyle = '#0a0b0d'; x.fillRect(0, 0, 512, 288);
      x.fillStyle = dim; x.font = `26px ${FONT}`; x.textAlign = 'left'; x.fillText(title, 24, 40, 300); o.tex.needsUpdate = true; return x;
    };
    const big = (x, t, y, size = 60) => { x.fillStyle = ink; x.font = `600 ${size}px ${FONT}`; x.fillText(t, 24, y, 464); };
    const small = (x, t, y) => { x.fillStyle = dim; x.font = `28px ${FONT}`; x.fillText(t, 24, y, 464); };
    const corner = (x, t) => { x.fillStyle = ink; x.font = `600 26px ${FONT}`; x.textAlign = 'right'; x.fillText(t, 488, 40, 200); x.textAlign = 'left'; };
    const bar = (x, name, v, y, color = ink, text = `${Math.round(v * 100)} %`) => {
      const low = v < 0.2; x.fillStyle = low && color !== ink ? bad : dim; x.font = `26px ${FONT}`; x.fillText(name, 24, y + 20, 140);
      x.fillStyle = '#2a251d'; x.fillRect(172, y, 220, 22); x.fillStyle = low && color !== ink ? bad : color; x.fillRect(172, y, 220 * Math.min(1, Math.max(0, v)), 22);
      x.textAlign = 'right'; x.fillText(text, 488, y + 20, 94); x.textAlign = 'left';
    };
    const has = Number.isFinite, extra = has(s.fuel) || has(s.o2);
    let x = base(L, 'Velocidad'); if (has(s.accel)) corner(x, `${fmt(s.accel, 1)} g`); big(x, speed(s.speed || 0), extra ? 104 : 118);
    if (extra) { let y = 142; bar(x, 'Motor', s.power || 0, y); if (has(s.fuel)) bar(x, 'Tanque', s.fuel, y += 46, cold, s.fuelText); if (has(s.o2)) bar(x, 'Oxígeno', s.o2, y += 46, cold, s.o2Text); } else bar(x, 'Motor', s.power || 0, 172);
    x = base(C, 'Rumbo'); if (s.warp > 1.05) corner(x, `Tiempo ×${fmt(s.warp, s.warp < 10 ? 1 : 0)}`);
    x.strokeStyle = dim; x.lineWidth = 2;
    for (const r of [40, 80, 118]) { x.beginPath(); x.arc(256, 160, r, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(120, 160); x.lineTo(392, 160); x.moveTo(256, 40); x.lineTo(256, 284); x.stroke();
    if (s.target && s.aim) {
      const a = Math.atan2(s.aim.y, s.aim.x), k = Math.min(1, s.aim.ang / 1.6) * 118;
      x.fillStyle = ink; x.beginPath(); x.arc(256 + Math.cos(a) * k, 160 - Math.sin(a) * k, 9, 0, 7); x.fill();
      if (!s.alert) { x.font = `24px ${FONT}`; x.fillText(s.target, 24, 270, 130); }
    }
    if (s.alert) { // aviso: ocupa el pie de la pantalla central, en hasta dos renglones
      x.font = `600 28px ${FONT}`; const words = String(s.alert).split(' '), rows = ['']; for (const w of words) { const n = rows[rows.length - 1], t = n ? `${n} ${w}` : w; if (n && rows.length < 2 && x.measureText(t).width > 456) rows.push(w); else rows[rows.length - 1] = t; }
      const h = 20 + rows.length * 34; x.fillStyle = '#b8331b'; x.fillRect(0, 288 - h, 512, h); x.fillStyle = '#fff'; x.textAlign = 'center'; rows.forEach((t, i) => x.fillText(t, 256, 288 - h + 37 + i * 34, 480)); x.textAlign = 'left';
    }
    x = base(R, s.ref ? `Altura sobre ${con('', s.ref)}` : 'Espacio interestelar'); big(x, s.ref ? dist(s.alt) : '—', 100);
    x.fillStyle = ink; x.font = `600 28px ${FONT}`; x.fillText(s.status || '', 24, 146, 464);
    small(x, s.target ? `${s.target}: ${dist(s.targetDist)}` : 'Sin destino', 188); small(x, s.date || '', s.back ? 270 : 230);
    if (s.back) { x.fillStyle = s.back.ok ? dim : bad; x.font = `28px ${FONT}`; x.fillText(`${s.back.name}: ${s.back.ok ? 'alcanza' : s.back.text}`, 24, 230, 464); }
  }

  /** Dibuja la escena propia encima de lo que ya está en pantalla */
  paint(renderer, sunDir, light, state, dt) {
    this.t -= dt < 0 ? 1 : dt;
    if (this.t <= 0) { this.t = 0.2; this.draw(state); }
    this.camera.updateProjectionMatrix();
    this.sun.position.copy(sunDir); this.sun.intensity = 2.6 * light;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  /** Primera persona, con los ojos en el origen. sunDir: dirección al Sol en el marco de la nave */
  render(renderer, camera, sunDir, light, state, dt) {
    const c = this.camera; c.fov = camera.fov; c.aspect = camera.aspect; c.position.set(0, 0, 0); c.quaternion.identity();
    this.panel.scale.setScalar(Math.min(1, Math.tan(c.fov * Math.PI / 360) * c.aspect * 0.86 * 0.96 / HALF)); // en ventana angosta, las tres entran igual
    this.steer(state.helm || {}); this.shell.visible = false; this.sides[0].visible = this.sides[1].visible = true; this.first.visible = true; if (this.full) this.full.visible = false;
    this.key.intensity = this.rim.intensity = 0; this.hemi.intensity = 0.22; this.glow.intensity = 0.25;
    this.paint(renderer, sunDir, light, state, dt);
  }

  /**
   * La misma cabina desde afuera de la butaca, a unos 2 m y en tres cuartos. angle: giro en radianes alrededor del piloto.
   * El fondo es lo que el juego ya dibujó: para que coincida, orientar antes su cámara con quat(nave) · cabinQuat(angle)
   */
  renderCabin(renderer, camera, sunDir, light, state, dt, angle = 0) {
    if (!this.full) { this.full = buildPilot(); this.scene.add(this.full); }
    const c = this.camera; c.fov = 48; c.aspect = camera.aspect; this.cabinView(angle, c);
    this.steer({}); this.panel.scale.setScalar(1); this.shell.visible = c.position.z < 0.9; this.sides[0].visible = c.position.x > -0.5; this.sides[1].visible = c.position.x < 0.5; this.first.visible = false; this.full.visible = true;
    this.key.intensity = 2.6; this.rim.intensity = 1.8; this.hemi.intensity = 0.75; this.glow.intensity = 0.5;
    this.paint(renderer, sunDir, light, state, dt);
  }
  /** Ubica una cámara para la vista desde afuera; en ventana angosta se aleja para que entre todo */
  cabinView(angle, cam) {
    const a = 1.28 + angle, d = 2.15 * Math.max(1, 1.25 / Math.max(0.3, cam.aspect)) ** 0.7;
    cam.position.set(Math.sin(a) * d, 0.16 * d - 0.1, -0.12 - Math.cos(a) * d); cam.lookAt(0, -0.42, -0.2); return cam;
  }
  /** Orientación de esa cámara respecto de la nave */
  cabinQuat(angle = 0, aspect = 1.78) { _c.aspect = aspect; return this.cabinView(angle, _c).quaternion; }
}
const _c = new THREE.PerspectiveCamera();
