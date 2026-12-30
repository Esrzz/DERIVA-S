// Aspecto del puesto automático: máquinas provisorias alrededor del punto donde se instaló la primera. En metros.
import * as THREE from 'three';
import { Kit } from './hulls.js';

const MAKE = {
  reactor(k) { k.tube('hull', 1.5, 1.5, -1.5, 1.5, 0, 1.9, 24).box('dark', 3.4, 0.5, 3.6, 0, 0.25, 0); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; k.box('rad', 0.12, 2.6, 2, Math.cos(a) * 2.6, 4.6, Math.sin(a) * 2.6, [0, -a, 0.35]); } k.bar('metal', [0, 3, 0], [0, 4.6, 0], 0.5, 16).add('accent', new THREE.CylinderGeometry(1.1, 1.1, 0.3, 24), [0, 3.5, 0]); },
  extractor(k) { for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) k.bar('metal', [x, 0, z], [x * 0.3, 7, z * 0.3], 0.13); k.bar('accent', [0, 0, 0], [0, 7.4, 0], 0.28, 14).box('dark', 1.4, 0.9, 1.4, 0, 7.2, 0).box('hull', 1.8, 1.3, 2.4, 2.9, 0.8, 0); },
  excavadora(k) { for (const s of [-1, 1]) { k.box('dark', 0.7, 0.9, 4, s * 1.4, 0.5, 0); } k.box('accent', 2.4, 1.3, 2.8, 0, 1.6, 0.3).box('hull', 1.3, 1, 1.2, 0, 2.7, 0.8).bar('metal', [0, 2, -0.8], [0, 3.1, -3.2], 0.22).bar('metal', [0, 3.1, -3.2], [0, 0.9, -4.8], 0.18).box('dark', 1.6, 0.8, 0.9, 0, 0.7, -4.9); },
  fundidora(k) { k.box('hull', 4.6, 2.8, 5.6, 0, 1.4, 0).box('accent', 4.7, 0.35, 5.7, 0, 2.5, 0).add('metal', new THREE.CylinderGeometry(0.7, 0.9, 4.4, 20), [1.1, 4.4, 1.2]).add('metal', new THREE.CylinderGeometry(0.5, 0.6, 3.2, 20), [-1, 4, 1.4]).box('hot', 1.8, 0.9, 0.1, 0, 1, -2.84); },
  electrolizador(k) { k.box('dark', 4.2, 0.4, 3.2, 0, 0.2, 0); for (const x of [-1.3, 0, 1.3]) k.add('hull', new THREE.CapsuleGeometry(0.55, 1.8, 8, 20), [x, 1.9, 0]); k.bar('accent', [-1.6, 3.2, 0], [1.6, 3.2, 0], 0.12).box('hull', 1.2, 1.4, 1, 0, 1, 1.4); },
  deposito(k) { for (const x of [-1.9, 1.9]) k.add('hull', new THREE.SphereGeometry(1.7, 28, 18), [x, 2.2, 0]).add('accent', new THREE.TorusGeometry(1.72, 0.07, 6, 40), [x, 2.2, 0], [Math.PI / 2, 0, 0]); for (const x of [-3, -0.9, 0.9, 3]) for (const z of [-0.8, 0.8]) k.bar('metal', [x, 0, z], [x * 0.95, 1.7, z], 0.1); },
};
export class OutpostView {
  constructor(scene) {
    const std = (p) => new THREE.MeshStandardMaterial(p);
    this.mats = { hull: std({ color: 0xd9d7d0, roughness: 0.6 }), accent: std({ color: 0xe0801f, roughness: 0.6 }), dark: std({ color: 0x2a2c31, roughness: 0.8 }), metal: std({ color: 0x8b8f96, roughness: 0.5, metalness: 0.3 }), rad: std({ color: 0xc9ccd2, roughness: 0.7, side: THREE.DoubleSide }), lamp: new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), hot: new THREE.MeshBasicMaterial({ color: 0xff8a3c }) };
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this.key = ''; this.models = {};
  }
  model(id) { if (!this.models[id]) { const k = new Kit(); MAKE[id](k); if (id !== 'deposito') k.bar('metal', [2.6, 0, 2.6], [2.6, 5.2, 2.6], 0.06); k.box('lamp', 0.5, 0.16, 0.5, id === 'deposito' ? 0 : 2.6, id === 'deposito' ? 3.4 : 5.2, id === 'deposito' ? 0 : 2.6); this.models[id] = k.build(this.mats); } return this.models[id].clone(); }
  /** b: el mundo, con su relieve cargado · post: el puesto */
  update(b, post, near) {
    const on = near && !!post.dir && !!b?.relief && post.built > 0; this.group.visible = on; if (!on) return;
    const key = JSON.stringify([post.count, post.dir]);
    if (key !== this.key || this.relief !== b.relief) {
      this.key = key; this.relief = b.relief; this.group.clear();
      const up = new THREE.Vector3(...post.dir), e = new THREE.Vector3(0, 1, 0).cross(up).normalize(), n = up.clone().cross(e); this.up = up; this.R = b.radius + b.relief.ground(...post.dir);
      this.group.userData.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(e, up, n.clone().negate()));
      let i = 0; for (const id of Object.keys(MAKE)) for (let c = 0; c < Math.min(post.count[id] || 0, 6); c++, i++) {
        const a = 0.5 + i * 1.047 + (i >= 6 ? 0.5 : 0), r = 26 + Math.floor(i / 6) * 13, x = Math.cos(a) * r, z = Math.sin(a) * r;
        const d = up.clone().addScaledVector(e, x / 1000 / b.radius).addScaledVector(n, -z / 1000 / b.radius).normalize(), m = this.model(id);
        m.position.set(x, (b.relief.ground(d.x, d.y, d.z) - (this.R - b.radius)) * 1000 - 0.15, z); m.rotation.y = Math.PI / 2 - a; this.group.add(m);
      }
      this.group.scale.setScalar(0.001); this.group.traverse((o) => { o.frustumCulled = false; });
    }
    this.group.position.copy(this.up).multiplyScalar(this.R).applyQuaternion(b.quat).add(b.view);
    this.group.quaternion.copy(b.quat).multiply(this.group.userData.q);
  }
}
