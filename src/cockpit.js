// Cabina en primera persona. Va en su propia escena, en metros, y se dibuja encima del espacio.
import * as THREE from 'three';
import { dist, speed, con } from './format.js';

export class Cockpit {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.03, 20);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.scene.add(this.sun, new THREE.HemisphereLight(0x8fa8c8, 0x20160c, 0.22));
    this.glow = new THREE.PointLight(0xffb45a, 0.25, 3); this.glow.position.set(0, -0.35, -0.6); this.scene.add(this.glow);
    const frame = new THREE.MeshStandardMaterial({ color: 0x34373d, roughness: 0.65, metalness: 0.2 }), dash = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.85 }),
      trim = new THREE.MeshStandardMaterial({ color: 0xc8701c, roughness: 0.6 });
    const add = (g, m, p = [0, 0, 0], r = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); this.scene.add(o); return o; };
    const bar = (a, b, w, m = frame) => {
      const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), o = add(new THREE.CylinderGeometry(w, w, d.length(), 16), m);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); o.position.copy(A).addScaledVector(d, 0.5);
      add(new THREE.SphereGeometry(w, 16, 12), m, a); add(new THREE.SphereGeometry(w, 16, 12), m, b);
    };
    for (const s of [-1, 1]) {
      bar([s * 0.74, -0.44, -1.15], [s * 0.5, 0.54, -0.95], 0.028);      // parantes delanteros
      bar([s * 0.5, 0.54, -0.95], [s * 0.62, 0.62, -0.1], 0.03);
      bar([s * 0.74, -0.44, -1.15], [s * 1.5, -0.4, -0.35], 0.04);       // borde lateral
      add(new THREE.BoxGeometry(0.75, 0.5, 1.2), dash, [s * 1.2, -0.7, -0.75], [0, s * 0.6, 0]);
    }
    bar([-0.5, 0.54, -0.95], [0.5, 0.54, -0.95], 0.03);
    const hood = new THREE.CylinderGeometry(1.25, 1.25, 0.05, 48, 1, false, Math.PI - 0.68, 1.36);
    add(hood, dash, [0, -0.48, 0.02]); add(new THREE.TorusGeometry(1.25, 0.012, 8, 48, 1.36), trim, [0, -0.47, 0.02], [Math.PI / 2, 0, -Math.PI / 2 - 0.68]);
    add(new THREE.BoxGeometry(1.3, 0.3, 0.12), dash, [0, -0.455, -0.985], [-0.42, 0, 0]);
    this.screens = [-1, 0, 1].map((i) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 288;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const p = [i * 0.4, -0.385, -0.9 + Math.abs(i) * 0.03], r = [-0.42, -i * 0.12, 0];
      add(new THREE.BoxGeometry(0.385, 0.225, 0.02), frame, [p[0], p[1] - 0.004, p[2] - 0.014], r);
      add(new THREE.PlaneGeometry(0.355, 0.2), new THREE.MeshBasicMaterial({ map: tex }), p, r);
      return { c, ctx: c.getContext('2d'), tex };
    });
    this.t = 0;
  }
  draw(s) {
    const [L, C, R] = this.screens, ink = '#ffc479', dim = '#8d7a5f';
    const base = (o, title) => {
      const x = o.ctx; x.fillStyle = '#0a0b0d'; x.fillRect(0, 0, 512, 288);
      x.fillStyle = dim; x.font = '26px "Segoe UI", sans-serif'; x.textAlign = 'left'; x.fillText(title, 24, 42); o.tex.needsUpdate = true; return x;
    };
    const big = (x, t, y, size = 60) => { x.fillStyle = ink; x.font = `600 ${size}px "Segoe UI", sans-serif`; x.fillText(t, 24, y, 464); };
    const small = (x, t, y) => { x.fillStyle = dim; x.font = '28px "Segoe UI", sans-serif'; x.fillText(t, 24, y, 464); };
    let x = base(L, 'Velocidad'); big(x, speed(s.speed || 0), 118);
    x.fillStyle = '#2a251d'; x.fillRect(24, 160, 464, 22); x.fillStyle = ink; x.fillRect(24, 160, 464 * s.power, 22); small(x, `Motor ${Math.round(s.power * 100)} %`, 232);
    x = base(C, 'Rumbo'); x.strokeStyle = dim; x.lineWidth = 2;
    for (const r of [40, 80, 118]) { x.beginPath(); x.arc(256, 160, r, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(120, 160); x.lineTo(392, 160); x.moveTo(256, 40); x.lineTo(256, 284); x.stroke();
    if (s.target) {
      const a = Math.atan2(s.aim.y, s.aim.x), k = Math.min(1, s.aim.ang / 1.6) * 118;
      x.fillStyle = ink; x.beginPath(); x.arc(256 + Math.cos(a) * k, 160 - Math.sin(a) * k, 9, 0, 7); x.fill();
      x.font = '24px "Segoe UI", sans-serif'; x.fillText(s.target, 24, 270, 200);
    }
    x = base(R, s.ref ? `Altura sobre ${con('', s.ref)}` : 'Espacio interestelar'); big(x, s.ref ? dist(s.alt) : '—', 118);
    small(x, s.target ? `${s.target}: ${dist(s.targetDist)}` : 'Sin destino', 184); small(x, s.date, 232);
  }
  /** sun: dirección al Sol en el marco de la nave */
  render(renderer, camera, sunDir, light, state, dt) {
    this.t -= dt;
    if (this.t <= 0) { this.t = 0.2; this.draw(state); }
    this.camera.fov = camera.fov; this.camera.aspect = camera.aspect; this.camera.updateProjectionMatrix();
    this.sun.position.copy(sunDir); this.sun.intensity = 2.6 * light;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
