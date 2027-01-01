// La perforadora de las sondas: una caja que la sonda lanza al suelo, conectada por un tubo. Taladra adentro y manda el material hacia arriba (**).
// Medidas en metros, en el marco de la sonda: el suelo está en y = −foot.
import * as THREE from 'three';
import { clamp, smooth } from './util.js';

/** size: lado de la caja · bay: dónde viaja guardada (centro de su base) · land: a cuántos metros hacia +Z cae */
export const CRATE = {
  chingolo: { size: 0.5, bay: [0, -0.34, 0.98], land: 2.5 },
  benteveo: { size: 0.8, bay: [0, -0.7, 2.2], land: 4.0 },
  carancho: { size: 0.9, bay: [0, -1.4, 3.4], land: 5.6 },
};
const ORE = { regolito: '#8a6a4a', hematita: '#b5512f', ilmenita: '#6b6478', silice: '#e4d9bd', sulfatos: '#e0c84a', hielo: '#c4ecff' };
const TAU = Math.PI * 2, SEGS = 40, SIDES = 10, ROCKS = 14;

/** Lo que queda en la sonda: el carretel de la manguera y las guías donde va la caja. heavy: con el módulo de taladro pesado */
export function reel(k, c, heavy) {
  const [x, y, z] = c.bay, s = c.size, side = [0, 0, Math.PI / 2], back = z - s * 0.62, mid = y + s * 0.6;
  k.add('dark', new THREE.CylinderGeometry(s * 0.2, s * 0.2, s * 0.5, 18), [x, mid, back], side);
  for (const d of [-0.27, 0.27]) k.add('metal', new THREE.CylinderGeometry(s * 0.3, s * 0.3, s * 0.05, 22), [x + d * s, mid, back], side).box('grey', s * 0.08, s * 0.9, s * 0.1, x + d * s * 2, mid - s * 0.1, back);
  for (let i = -2; i <= 2; i++) k.add('grey', new THREE.TorusGeometry(s * 0.22, s * 0.045, 6, 20), [x + i * s * 0.09, mid, back], [0, Math.PI / 2, 0]);
  k.bar('metal', [x - s * 0.54, y + s * 1.08, back], [x + s * 0.54, y + s * 1.08, back], s * 0.05, 8);
  if (heavy) k.add('yellow', new THREE.CylinderGeometry(s * 0.17, s * 0.17, s * 0.42, 14), [x, mid + s * 0.38, back], side).add('red', new THREE.SphereGeometry(s * 0.06, 8, 6), [x, mid + s * 0.62, back]);
}

/** La caja, con el centro de su base en el origen. Las patas usan la articulación 1 (se clavan) y el volante lateral la 4 (gira) */
export function crateGeo(k, s, heavy) {
  const w = s, h = s * 0.74, y0 = s * 0.16, cy = y0 + h / 2, top = y0 + h;
  k.box(heavy ? 'yellow' : 'hull', w, h, w * 0.92, 0, cy, 0).box('dark', w * 1.04, s * 0.09, w * 0.96, 0, y0 + s * 0.05, 0).box('dark', w * 1.04, s * 0.07, w * 0.96, 0, top - s * 0.03, 0);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) k.bar('metal', [dx * w * 0.52, y0, dz * w * 0.48], [dx * w * 0.52, top + s * 0.08, dz * w * 0.48], s * 0.035, 8).add('dark', new THREE.SphereGeometry(s * 0.055, 8, 6), [dx * w * 0.52, top + s * 0.08, dz * w * 0.48]);
  // boca del tubo, ventilación y baliza
  k.add('metal', new THREE.CylinderGeometry(s * 0.17, s * 0.22, s * 0.16, 20), [0, top + s * 0.06, 0]).add('dark', new THREE.TorusGeometry(s * 0.15, s * 0.035, 8, 24), [0, top + s * 0.15, 0], [Math.PI / 2, 0, 0]).bolts(top + s * 0.14, s * 0.19, 10, s * 0.018);
  for (let i = 0; i < 5; i++) k.box('dark', s * 0.022, s * 0.03, s * 0.3, -w * 0.4 + i * s * 0.05, top + s * 0.01, -s * 0.2);
  k.bar('metal', [w * 0.38, top, -w * 0.3], [w * 0.38, top + s * 0.26, -w * 0.3], s * 0.012, 5).add('red', new THREE.SphereGeometry(s * 0.04, 10, 8), [w * 0.38, top + s * 0.28, -w * 0.3]);
  // mirilla al frente y atrás, con la luz de adentro
  for (const d of [-1, 1]) { const z = d * w * 0.465; k.box('dark', w * 0.46, h * 0.44, s * 0.03, 0, cy, z).box('lamp', w * 0.34, s * 0.035, s * 0.04, 0, cy + h * 0.1, z).box('metal', s * 0.05, h * 0.34, s * 0.045, 0, cy - h * 0.02, z);
    for (const q of [-1, 1]) k.box('metal', w * 0.5, s * 0.028, s * 0.045, 0, cy + q * h * 0.23, z); }
  // volante del perforador, a un costado
  const fx = w * 0.56;
  k.add('dark', new THREE.CylinderGeometry(s * 0.27, s * 0.27, s * 0.05, 28), [w * 0.52, cy, 0], [0, 0, Math.PI / 2]);
  k.joint(4, 1, [fx, cy, 0], [1, 0, 0]).add('metal', new THREE.TorusGeometry(s * 0.21, s * 0.028, 8, 28), [fx, cy, 0], [0, Math.PI / 2, 0]).add('accent', new THREE.CylinderGeometry(s * 0.06, s * 0.06, s * 0.08, 12), [fx, cy, 0], [0, 0, Math.PI / 2]);
  for (let i = 0; i < 3; i++) k.box('metal', s * 0.035, s * 0.4, s * 0.045, fx, cy, 0, [i * TAU / 6, 0, 0]);
  k.joint(0);
  // cuatro apoyos que se abren y clavan su pica en el suelo
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), n = Math.sin(a), at = (r, y) => [c * r, y, n * r];
    k.joint(1, 2.0, at(w * 0.62, y0 + s * 0.2), [-n, 0, c]).bar('metal', at(w * 0.62, y0 + s * 0.2), at(w * 1.02, s * 0.05), s * 0.04, 8).add('dark', new THREE.CylinderGeometry(s * 0.09, s * 0.12, s * 0.05, 14), at(w * 1.02, s * 0.04)).add('metal', new THREE.ConeGeometry(s * 0.035, s * 0.18, 8), at(w * 1.02, -s * 0.05), [Math.PI, 0, 0]).joint(0); }
  return k.merge();
}

/** Manguera y pedazos: el color de la luz llega en uLight (Sol y de relleno) */
const lit = (vertex, fragment, uniforms, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader: `#include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN, vV; varying float vK; attribute float along;
  void main() { ${vertex}
    vN = normalize(normalMatrix * n); vec4 m = modelViewMatrix * q; vV = -m.xyz; gl_Position = projectionMatrix * m;
    #include <logdepthbuf_vertex>
  }`, fragmentShader: `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uColor, uSun, uAmb; varying vec3 vN, vV; varying float vK;
  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(vN), v = normalize(vV); ${fragment}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`, ...extra });

export class Mine {
  /** geo: la caja · mat: su material (de las sondas, propio de esta caja) */
  constructor(id, heavy, geo, mat) {
    const c = CRATE[id]; this.c = c; this.size = c.size * (heavy ? 1.25 : 1); this.r = this.size * 0.17;
    this.mat = mat; this.group = new THREE.Group(); this.box = new THREE.Mesh(geo, mat); this.group.add(this.box);
    const n = (SEGS + 1) * (SIDES + 1), g = new THREE.BufferGeometry(), idx = [], along = new Float32Array(n);
    for (const name of ['position', 'normal']) { const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
    for (let i = 0; i <= SEGS; i++) for (let j = 0; j <= SIDES; j++) along[i * (SIDES + 1) + j] = i;
    for (let i = 0; i < SEGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * (SIDES + 1) + j, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setAttribute('along', new THREE.BufferAttribute(along, 1)); g.setIndex(idx);
    const light = () => ({ uColor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } });
    // transparente, con anillos de refuerzo: se ve lo que sube por adentro
    this.hose = new THREE.Mesh(g, lit('vec4 q = vec4(position, 1.0); vec3 n = normal; vK = along;',
      `float rim = 1.0 - abs(dot(n, v)), ring = step(0.72, fract(vK * 0.75)), d = max(0.0, dot(n, normalize(vec3(0.4, 0.8, 0.45))));
      vec3 c = mix(uColor, vec3(0.16, 0.17, 0.19), ring) * (uAmb * 2.0 + uSun * (0.08 + 0.22 * d)) + uSun * 0.12 * pow(rim, 3.0);
      gl_FragColor = vec4(c, mix(0.18 + 0.55 * rim * rim, 0.9, ring));`, light(), { transparent: true, depthWrite: false }));
    this.hose.material.uniforms.uColor.value.set('#b9c6cf'); this.hose.renderOrder = 2;
    const rock = new THREE.IcosahedronGeometry(1, 0);
    this.rocks = new THREE.InstancedMesh(rock, lit('vec4 q = instanceMatrix * vec4(position, 1.0); vec3 n = mat3(instanceMatrix) * normal; vK = 0.0;',
      'float d = max(0.0, dot(n, normalize(vec3(0.35, 0.75, 0.55)))); gl_FragColor = vec4(uColor * (uAmb * 2.0 + uSun * (0.12 + 0.3 * d) + 0.3), 1.0);', light()), ROCKS);
    this.group.add(this.rocks, this.hose); this.group.traverse((o) => { o.frustumCulled = false; });
    this.p = [0, 1, 2, 3].map(() => new THREE.Vector3()); this.at = new THREE.Vector3(); this.tan = new THREE.Vector3(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3();
    this.flow = 0; this.last = 0; this.shape = -1;
  }
  /** Punto de la manguera: u de 0 (sonda) a 1 (caja) */
  curve(u, out) { const [a, b, c, d] = this.p, v = 1 - u; return out.set(0, 0, 0).addScaledVector(a, v * v * v).addScaledVector(b, 3 * v * v * u).addScaledVector(c, 3 * v * u * u).addScaledVector(d, u * u * u); }
  /** open: 0 guardada … 1 trabajando · busy: si está perforando · foot: altura del suelo bajo la sonda · res: qué saca */
  update(open, busy, foot, res, time, sun, amb) {
    const c = this.c, S = this.size, [bx, by, bz] = c.bay, fly = clamp(open / 0.6, 0, 1), anchor = smooth(0.55, 0.75, open), hook = smooth(0.7, 1, open), work = busy ? open : 0;
    const dt = clamp(time - this.last, 0, 0.1); this.last = time; this.flow += dt * work;
    // vuelo: sale de su nicho, hace un arco y cae parada
    const box = this.box.position, land = c.land + (S - c.size);
    box.set(bx, by + (-foot - by) * fly * fly + Math.sin(fly * Math.PI) * S * 1.4, bz + (land - bz) * fly);
    this.box.rotation.set(Math.sin(fly * Math.PI) * -0.35, 0, 0);
    const u = this.mat.userData.u; u.uA.value[1] = 1 - anchor; u.uSpin.value = this.flow * 7; u.uSun.value.copy(sun); u.uAmb.value.copy(amb); u.uGlow.value = work > 0.9 ? 1.2 + 0.5 * Math.sin(time * 9) : 0.35; u.uBlink.value = time * 1.2 % 1 < 0.15 ? 1 : 0.08;
    const shake = work > 0.9 ? S * 0.008 : 0; box.x += Math.sin(time * 53) * shake; box.y += Math.abs(Math.sin(time * 41)) * shake; box.z += Math.sin(time * 47) * shake;
    this.hose.visible = hook > 0.01; this.rocks.visible = hook > 0.99;
    for (const o of [this.hose.material.uniforms, this.rocks.material.uniforms]) { o.uSun.value.copy(sun); o.uAmb.value.copy(amb); }
    if (!this.hose.visible) return;
    const [p0, p1, p2, p3] = this.p, port = by + c.size * 0.6;
    p0.set(bx, port, bz - c.size * 0.4); p3.set(box.x, box.y + S * 1.05, box.z); p1.set(bx, port + S * 0.5, bz + (land - bz) * 0.6); p2.set(box.x, p3.y + S * 1.5, box.z);
    // la manguera se desenrolla desde la sonda y vibra un poco mientras pasa material
    const pos = this.hose.geometry.attributes.position, nor = this.hose.geometry.attributes.normal;
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS * hook; this.curve(t, this.at); this.curve(Math.min(1, t + 0.01), this.tan).sub(this.curve(Math.max(0, t - 0.01), this.a));
      this.tan.normalize(); this.a.set(1, 0, 0).addScaledVector(this.tan, -this.tan.x).normalize(); this.b.crossVectors(this.tan, this.a);
      const r = this.r * (1 + (i % 2 ? 0.07 : 0)) * (1 + 0.05 * work * Math.sin(i * 1.3 + this.flow * 14));
      for (let j = 0; j <= SIDES; j++) { const a = j / SIDES * TAU, x = Math.cos(a), y = Math.sin(a), k = i * (SIDES + 1) + j, nx = this.a.x * x + this.b.x * y, ny = this.a.y * x + this.b.y * y, nz = this.a.z * x + this.b.z * y;
        pos.setXYZ(k, this.at.x + nx * r, this.at.y + ny * r, this.at.z + nz * r); nor.setXYZ(k, nx, ny, nz); }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    if (!this.rocks.visible) return;
    // pedazos que suben: de la caja (u = 1) a la sonda (u = 0); cada uno con su tamaño y su giro
    this.rocks.material.uniforms.uColor.value.set(ORE[res] || '#b58a5a');
    for (let i = 0; i < ROCKS; i++) {
      const v = (i / ROCKS + this.flow * 0.22 + 0.025 * Math.sin(i * 12.9)) % 1, k = this.r * (0.55 + 0.25 * ((i * 7) % 5) / 4) * smooth(0, 0.04, v) * smooth(1, 0.96, v);
      this.curve(1 - v, this.at); this.q.setFromEuler(this.e.set(i * 2.1 + this.flow * 3, i * 4.7, this.flow * 2 + i));
      this.rocks.setMatrixAt(i, this.m.compose(this.at, this.q, this.s.set(k, k * (0.7 + 0.08 * (i % 4)), k)));
    }
    this.rocks.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mat.dispose(); this.hose.material.dispose(); this.hose.geometry.dispose(); this.rocks.material.dispose(); this.rocks.geometry.dispose(); }
}
