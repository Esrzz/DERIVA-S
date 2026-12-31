// Dibujo de las rocas que cruzan el camino y de los pedazos que saltan al chocar.
import * as THREE from 'three';

/** Roca despareja: una esfera facetada con abolladuras y cráteres */
function rock(seed) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), g = new THREE.IcosahedronGeometry(1, 9), p = g.attributes.position, v = new THREE.Vector3(), col = new Float32Array(p.count * 3), dir = () => new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
  const lumps = Array.from({ length: 9 }, () => [dir(), 0.1 + rnd() * 0.22, 2 + rnd() * 3]), pits = Array.from({ length: 22 }, () => [dir(), 0.1 + rnd() * rnd() * 0.38]), wave = Array.from({ length: 6 }, (_, i) => [dir().multiplyScalar(3 + i * 2.6), rnd() * 6, 0.045 / (1 + i * 0.55)]), flat = [0.78 + rnd() * 0.2, 0.68 + rnd() * 0.2, 1.05];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let h = 0.8, dark = 0; for (const [d, a, k] of lumps) h += a * Math.max(0, v.dot(d)) ** k; for (const [d, f, a] of wave) h += a * Math.sin(v.dot(d) + f);
    for (const [d, r] of pits) { const q = v.distanceTo(d) / r; if (q < 1.35) { h += q < 1 ? -0.34 * r * (1 - q * q) : 0.1 * r * Math.sin((q - 1) / 0.35 * Math.PI); if (q < 1) dark += 0.25 * (1 - q); } }
    const c = (0.3 + 0.14 * (h - 0.8)) * (1 - Math.min(0.5, dark)); col.set([c * 1.12, c, c * 0.88], i * 3); p.setXYZ(i, v.x * h * flat[0], v.y * h * flat[1], v.z * h * flat[2]);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

export class RockView {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05, flatShading: true }); this.mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.22 + 0.5 * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0));'); }; /* a contraluz también se tiene que ver */ this.geos = [11, 29, 47].map(rock); this.pool = []; this.bits = [];
    this.chunks = new THREE.InstancedMesh(this.geos[1], this.mat, 26); this.chunks.frustumCulled = false; this.chunks.visible = false; this.group.add(this.chunks); this.group.scale.setScalar(0.001);
  }
  /** Pedazos que saltan desde el golpe. at, back: en metros, ejes del mundo */
  burst(at, back, size, power) { const r = () => Math.random() - 0.5; this.bits = Array.from({ length: 26 }, () => ({ p: at.clone().add(new THREE.Vector3(r(), r(), r()).multiplyScalar(size)), v: back.clone().multiplyScalar(-(20 + 60 * Math.random())).add(new THREE.Vector3(r(), r(), r()).multiplyScalar(90)), s: (0.15 + 0.9 * Math.random() ** 2) * (0.6 + power), q: new THREE.Quaternion().random(), t: 0 })); }
  update(rocks, origin, dt, on) {
    this.group.visible = on && !!(rocks.list.length || this.bits.length); if (!this.group.visible) { if (!on) this.bits = []; return; } this.group.position.copy(origin);
    rocks.list.forEach((r, i) => { const m = this.pool[i] ||= this.group.add(new THREE.Mesh(this.geos[0], this.mat)).children.at(-1); m.visible = true; m.geometry = this.geos[r.shape]; m.position.copy(r.p); m.scale.setScalar(r.r * r.show * r.show * (3 - 2 * r.show) || 1e-6); r.ang = (r.ang || r.id) + r.turn * dt; m.quaternion.setFromAxisAngle(r.spin, r.ang); }); for (let i = rocks.list.length; i < this.pool.length; i++) this.pool[i].visible = false;
    this.bits = this.bits.filter((b) => (b.t += dt) < 7); this.chunks.visible = !!this.bits.length; this.chunks.count = this.bits.length; this.bits.forEach((b, i) => { b.p.addScaledVector(b.v, dt); this.chunks.setMatrixAt(i, _m.compose(b.p, b.q, _s.setScalar(b.s))); }); if (this.bits.length) this.chunks.instanceMatrix.needsUpdate = true;
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();
