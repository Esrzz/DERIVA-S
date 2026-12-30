// Base de lanzamiento: plataforma, hangares, torre y tanques. En metros; el origen está a nivel del suelo.
import * as THREE from 'three';
import { Kit, plated } from './hulls.js';

export function buildBase() {
  const k = new Kit(), std = (p) => new THREE.MeshStandardMaterial(p);
  const mats = {
    pad: plated({ color: 0x77746d, roughness: 0.95 }, 9), road: std({ color: 0x3c3d40, roughness: 1 }), paint: std({ color: 0xe8e2d2, roughness: 0.9 }), accent: std({ color: 0xd9771c, roughness: 0.7 }),
    wall: plated({ color: 0xc9c5ba, roughness: 0.8 }, 4), roof: plated({ color: 0x6b7178, roughness: 0.7 }, 3), dark: std({ color: 0x26282c, roughness: 0.8 }), metal: std({ color: 0x92969c, roughness: 0.5, metalness: 0.4 }),
    tank: std({ color: 0xe4e2dc, roughness: 0.45 }), glass: std({ color: 0x14222e, roughness: 0.1, metalness: 0.3, emissive: 0x30404a, emissiveIntensity: 0.5 }), lit: new THREE.MeshBasicMaterial({ color: 0xffd894 }), red: new THREE.MeshBasicMaterial({ color: 0xff3a22 }),
  };
  const at = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r], ring = (m, r0, r1, y) => k.add(m, new THREE.RingGeometry(r0, r1, 96).rotateX(-Math.PI / 2), [0, y, 0]);
  k.add('pad', new THREE.CylinderGeometry(78, 84, 3, 96), [0, -1.35, 0]);
  ring('paint', 69, 70.5, 0.17); ring('accent', 30, 31.6, 0.17); ring('paint', 11, 11.7, 0.17);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, [x, z] = at(a, 50); k.box('paint', 1.2, 0.05, 30, x, 0.16, z, [0, -a, 0]); }
  for (let i = 0; i < 36; i++) { const a = i / 36 * 6.2832, [x, z] = at(a, 75.5); k.add('lit', new THREE.SphereGeometry(0.28, 8, 6), [x, 0.4, z]).add('dark', new THREE.CylinderGeometry(0.4, 0.5, 0.3, 10), [x, 0.2, z]); }
  // caminos que salen de la plataforma
  for (const a of [0.62, 2.5, 4.35]) { const [x, z] = at(a, 210); k.box('road', 14, 1.2, 270, x, -0.52, z, [0, -a, 0]); for (let r = 95; r < 340; r += 16) { const [p, q] = at(a, r); k.box('paint', 0.35, 0.05, 6, p, 0.11, q, [0, -a, 0]); } }
  const hangar = (a, r, w, l, h) => {
    const [x, z] = at(a, r), rot = [0, -a, 0], put = (m, g, px, py, pz, extra = [0, 0, 0]) => { const v = new THREE.Vector3(px, py, pz).applyAxisAngle(new THREE.Vector3(0, 1, 0), -a); k.add(m, g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...extra))), [x + v.x, v.y, z + v.z], rot); };
    put('wall', new THREE.BoxGeometry(w, h, l), 0, h / 2, 0);
    put('roof', new THREE.CylinderGeometry(w / 2 + 0.6, w / 2 + 0.6, l + 1.4, 40, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.42, 1), 0, h, 0);
    put('dark', new THREE.BoxGeometry(w * 0.72, h * 0.86, 0.6), 0, h * 0.43, l / 2 + 0.1); put('accent', new THREE.BoxGeometry(w * 0.76, 0.7, 0.8), 0, h * 0.9, l / 2 + 0.1);
    for (let i = 0; i < 7; i++) put('lit', new THREE.BoxGeometry(0.2, 0.9, 2.2), w / 2 + 0.03, h * 0.72, -l / 2 + (i + 1) * l / 8);
  };
  hangar(0.36, 230, 58, 88, 26); hangar(0.8, 260, 46, 70, 20); hangar(3.5, 240, 64, 96, 28); hangar(5.35, 230, 50, 76, 22); hangar(1.75, 250, 40, 60, 18);
  { const [x, z] = at(5.86, 190); // torre de control
    k.add('wall', new THREE.CylinderGeometry(4.2, 5.4, 44, 24), [x, 22, z]).add('glass', new THREE.CylinderGeometry(9, 6.6, 6, 24), [x, 47, z]).add('roof', new THREE.CylinderGeometry(9.6, 9.6, 1.2, 24), [x, 50.6, z]).bar('metal', [x, 51, z], [x, 66, z], 0.25).add('red', new THREE.SphereGeometry(0.6, 10, 8), [x, 66, z]).box('wall', 34, 9, 18, x + 14, 4.5, z - 10); }
  for (let i = 0; i < 4; i++) { const [x, z] = at(2.05 + i * 0.1, 172 + (i % 2) * 22); k.add('tank', new THREE.SphereGeometry(8, 32, 20), [x, 11, z]); for (let j = 0; j < 6; j++) { const b = j / 6 * 6.2832; k.bar('metal', [x + Math.cos(b) * 6.5, 0, z + Math.sin(b) * 6.5], [x + Math.cos(b) * 7.6, 11, z + Math.sin(b) * 7.6], 0.28); } }
  { const [x, z] = at(4.0, 185); k.add('wall', new THREE.CylinderGeometry(3, 4, 12, 20), [x, 6, z]).add('tank', new THREE.SphereGeometry(13, 36, 12, 0, 6.2832, 0, 1.05), [x, 28, z], [2.2, 0.4, 0]).bar('metal', [x, 12, z], [x + 1, 21, z + 2], 0.7); }
  for (const a of [0.1, 1.2, 2.85, 4.75]) { // mástiles de luz
    const [x, z] = at(a, 98);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.bar('metal', [x + i * 1.6, 0, z + j * 1.6], [x + i * 0.6, 34, z + j * 0.6], 0.16);
    for (let y = 0; y < 34; y += 4.25) { const w = 1.6 - y / 34, w2 = 1.6 - (y + 4.25) / 34; k.bar('metal', [x - w, y, z - w], [x + w2, y + 4.25, z - w2], 0.09).bar('metal', [x + w, y, z + w], [x - w2, y + 4.25, z + w2], 0.09).bar('metal', [x - w, y, z + w], [x - w2, y + 4.25, z - w2], 0.09).bar('metal', [x + w, y, z - w], [x + w2, y + 4.25, z + w2], 0.09); }
    k.box('dark', 5, 1.6, 0.8, x, 35, z, [0, -a, 0]); for (let i = -1.5; i <= 1.5; i++) k.add('lit', new THREE.CircleGeometry(0.55, 14), [x + Math.cos(a) * i * 1.2 - Math.sin(a) * 0.45, 35, z + Math.sin(a) * i * 1.2 + Math.cos(a) * 0.45], [0, -a, 0]);
  }
  for (let i = 0; i < 10; i++) { const [x, z] = at(1.2 + i * 0.05, 118 + (i % 3) * 7); k.box(['accent', 'wall', 'roof'][i % 3], 2.5, 2.6, 6, x, 1.3, z, [0, i * 0.7, 0]); }
  const g = k.build(mats); g.scale.setScalar(0.001);
  g.traverse((o) => { o.frustumCulled = false; });
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), blob = (w, h, y) => { x.save(); x.translate(64, y); x.scale(w, h); const r = x.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, 'rgba(0,0,0,.95)'); r.addColorStop(0.65, 'rgba(0,0,0,.8)'); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(-1, -1, 2, 2); x.restore(); };
  blob(15, 60, 64); blob(56, 20, 84);
  g.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: 0 }));
  g.shadow.renderOrder = 1; g.add(g.shadow);
  g.red = mats.red;
  return g;
}
