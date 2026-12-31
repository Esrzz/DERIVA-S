// Baliza de visita en Marte: un mástil con luz y una bandera flameando. En metros.
import * as THREE from 'three';
import { Kit } from './hulls.js';
import { smooth } from './util.js';

const W = 3.4, H = 2.1, TOP = 6.4, UP = 2.2; // tela, mástil y segundos que tarda en izarse
/** Emblema: un planeta con su órbita y la nave. Se lee igual de los dos lados */
function emblem() {
  const c = document.createElement('canvas'); c.width = 680; c.height = 420; const g = c.getContext('2d');
  g.fillStyle = '#e8792a'; g.fillRect(0, 0, 680, 420); g.fillStyle = '#17192a'; g.fillRect(0, 60, 680, 300);
  g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(340, 210, 74, 0, 7); g.fill(); g.strokeStyle = '#e8792a'; g.lineWidth = 15; g.beginPath(); g.ellipse(340, 210, 172, 50, -0.32, 0, 7); g.stroke();
  g.save(); g.beginPath(); g.rect(0, 0, 680, 420); g.clip(); g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(340, 210, 74, Math.PI - 0.32, -0.32); g.fill(); g.restore();
  g.fillStyle = '#ffc27a'; g.beginPath(); g.moveTo(520, 118); g.lineTo(546, 172); g.lineTo(494, 172); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const _d = new THREE.Vector3();
export class FlagView {
  constructor(scene) {
    const std = (p) => new THREE.MeshStandardMaterial(p), k = new Kit(); this.time = { value: 0 }; this.lamp = new THREE.MeshBasicMaterial({ color: 0xff8a3c });
    k.bar('metal', [0, -0.6, 0], [0, TOP, 0], 0.055, 14).add('dark', new THREE.CylinderGeometry(0.34, 0.5, 0.3, 20), [0, 0.12, 0]).box('hull', 0.62, 0.62, 0.42, 0.75, 0.31, 0.1).box('accent', 0.64, 0.09, 0.44, 0.75, 0.5, 0.1).add('lamp', new THREE.SphereGeometry(0.11, 14, 10), [0, TOP + 0.08, 0]);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.bar('metal', [0, 1.3, 0], [Math.cos(a) * 1.15, -0.1, Math.sin(a) * 1.15], 0.035); }
    this.pole = k.build({ hull: std({ color: 0xd9d7d0, roughness: 0.6 }), accent: std({ color: 0xe0801f, roughness: 0.6 }), dark: std({ color: 0x2a2c31, roughness: 0.8 }), metal: std({ color: 0xb9bdc4, roughness: 0.4, metalness: 0.3 }), lamp: this.lamp });
    const cloth = std({ map: emblem(), side: THREE.DoubleSide, roughness: 0.85 }), time = this.time;
    cloth.onBeforeCompile = (s) => { // la onda nace en el mástil y crece hacia la punta
      s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform float uT; float wave(vec2 p) { float k = p.x / ${W.toFixed(1)}; return k * (0.34 * sin(p.x * 2.6 - uT * 5.2 + p.y * 0.7) + 0.1 * sin(p.x * 6.1 - uT * 8.3 - p.y * 1.9)); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(wave(position.xy) - wave(position.xy + vec2(0.05, 0.0)), wave(position.xy) - wave(position.xy + vec2(0.0, 0.05)), 0.05));')
        .replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += wave(position.xy); transformed.y -= 0.03 * position.x * position.x;');
    };
    this.cloth = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 36, 12).translate(W / 2 + 0.05, -H / 2, 0), cloth); this.cloth.rotation.y = 0.25;
    this.group = new THREE.Group(); this.group.visible = false; this.group.scale.setScalar(0.001); this.body = new THREE.Group(); this.body.add(this.pole, this.cloth); this.group.add(this.body); scene.add(this.group); this.group.traverse((o) => { o.frustumCulled = false; }); this.key = '';
  }
  /** b: Marte · spot: {dir, f} lugar y rumbo de la nave al plantarla · t: segundos desde que se plantó */
  update(b, spot, t, on, time) {
    this.group.visible = on && !!spot && !!b?.relief; if (!this.group.visible) return;
    const key = spot.dir.join(); if (key !== this.key || this.relief !== b.relief) {
      this.key = key; this.relief = b.relief; const up = new THREE.Vector3(...spot.dir).normalize(), f = new THREE.Vector3(...spot.f); f.addScaledVector(up, -f.dot(up)).normalize(); const s = f.clone().cross(up), g0 = b.relief.ground(up.x, up.y, up.z);
      const tall = (x, z) => { _d.copy(up).addScaledVector(s, x / 1000 / b.radius).addScaledVector(f, -z / 1000 / b.radius).normalize(); return (b.relief.ground(_d.x, _d.y, _d.z) - g0) * 1000; };
      let best = -Infinity; for (let z = 20; z <= 30; z += 2) for (let a = -0.42; a < -0.2; a += 0.07) { const y = tall(a * z, -z), k = y - Math.abs(z - 23) * 0.05; if (k > best) { best = k; this.body.position.set(a * z, y, -z); } }
      this.up = up; this.R = b.radius + g0; this.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(s, up, f.clone().negate()));
    }
    this.group.position.copy(this.up).multiplyScalar(this.R).applyQuaternion(b.quat).add(b.view); this.group.quaternion.copy(b.quat).multiply(this.q);
    this.time.value = time % 1000; this.cloth.position.y = 2.6 + (TOP - 0.15 - 2.6) * smooth(0, 1, Math.min(1, t / UP)); this.lamp.color.setRGB(1, 0.5, 0.2).multiplyScalar(time % 1.6 < 0.5 ? 1 : 0.2);
  }
}
