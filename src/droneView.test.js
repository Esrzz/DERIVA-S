// Recorrido de las sondas hasta el lugar elegido: sin dibujo, con un mundo inventado que gira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DroneView } from './droneView.js';
import { schedule } from './fleet.js';
import { gmOf } from './gravity.js';
import { orbitRadius } from './rules.js';

const V = (...a) => new THREE.Vector3(...a);
const mars = () => ({ id: 'mars', name: 'Marte', kind: 'body', real: true, radius: 3389.5, look: { ground: {} }, quat: new THREE.Quaternion(), rate: 0.2552 });
const giant = () => ({ id: 'jupiter', name: 'Júpiter', kind: 'body', real: true, radius: 69911, look: { type: 'gas' }, quat: new THREE.Quaternion(), rate: 0.633 });
/** Vuela un viaje completo y devuelve lo peor de cada etapa: salto (km por paso, sin lo que explica la velocidad) y velocidad */
function fly(b, model, dir, tilt = 0.3, pace = 1) {
  const r = orbitRadius(b), w = Math.sqrt(gmOf(b) / r ** 3) * 3600, n = V(Math.sin(tilt), Math.cos(tilt), 0), u0 = V(1, 0, 0).addScaledVector(n, -n.x).normalize(), axis = V(0.1, 1, -0.2).normalize();
  const ship = { ref: b, rel: V(), vel: V(), quat: new THREE.Quaternion(), body: new THREE.Quaternion(), bank: V(), roll: 0, parked: false, speed: 1, length: 0.03, sunDir: V(0, 0, 1), hull: { length: 28 }, model: { docks: [V(1, -2, 0)] } };
  const plan = schedule(b, model, { ground: { hielo: 1 }, air: {} }, 'hielo', 0.1), d = { id: 1, model, n: 1, phase: 'caida', t: 0, body: b.id, plan: { ...plan, trabajo: 1 }, air: true, got: 1, spent: 0, path: null }; if (dir) d.dir = dir;
  const fleet = { list: [d], out: [d], get: () => d }, view = new DroneView(new THREE.Scene()), out = { site: null, vmax: {}, jerk: {}, end: null }; let h = 0, time = 0, was = null, v0 = null; const dt = 1 / 1800; // 2 s de reloj
  const place = () => { ship.rel.copy(u0).applyAxisAngle(n, w * h / pace).multiplyScalar(r); ship.vel.copy(n).cross(ship.rel).multiplyScalar(w / 3600); b.quat.setFromAxisAngle(axis, b.rate * h / pace); };
  for (const ph of ['caida', 'entrada', 'trabajo', 'subida', 'cita']) {
    d.phase = ph; d.t = 0;
    while (d.t < d.plan[ph] - 1e-9) {
      place(); view.tick({ ship, fleet, bodyOf: () => b, time, jd: 2461000 + h / 24, pace }); const s = view.state.get(1); assert.ok(Number.isFinite(s.rel.x + s.q.x), `${ph} ${d.t}`);
      if (was) { const v = s.rel.clone().sub(was).divideScalar(dt * 3600); out.vmax[ph] = Math.max(out.vmax[ph] || 0, v.length()); if (v0) out.jerk[ph] = Math.max(out.jerk[ph] || 0, v.clone().sub(v0).length()); v0 = v; }
      was = s.rel.clone(); if (ph === 'trabajo') out.site = s.rel.clone().applyQuaternion(b.quat.clone().invert()).normalize(); d.t += dt; h += dt; time += 1 / 30;
    }
  }
  out.end = was.distanceTo(ship.rel); return out;
}
test('la sonda baja donde se la mandó, sin saltos, y vuelve a la nave', () => {
  const base = fly(mars(), 'chingolo'), v = Math.sqrt(gmOf(mars()) / 3389.5);
  for (const [lat, lon] of [[0, 0], [0, 90], [0, 180], [0, -90], [45, 30], [-60, 200], [75, 100], [90, 0], [-90, 0], [72, -120], [-73, 10]]) {
    const a = lat * Math.PI / 180, o = lon * Math.PI / 180, dir = [Math.cos(a) * Math.cos(o), Math.sin(a), Math.cos(a) * Math.sin(o)], r = fly(mars(), 'chingolo', dir), name = `${lat},${lon}`;
    if (process.env.VER) console.log(name, r.site.angleTo(V(...dir)).toExponential(1), JSON.stringify(r.vmax), JSON.stringify(r.jerk), r.end);
    assert.ok(r.site.angleTo(V(...dir)) < 1e-3, `lugar ${name}`); assert.ok(r.end < 0.3, `vuelve ${name}: ${r.end}`);
    for (const p in r.vmax) { assert.ok(r.vmax[p] < v * 3.4, `velocidad ${name} ${p}: ${r.vmax[p]}`); assert.ok(r.jerk[p] < Math.max(base.jerk[p] * 2.5, 0.6), `tirón ${name} ${p}: ${r.jerk[p]} contra ${base.jerk[p]}`); }
  }
  if (process.env.VER) console.log('hoy', JSON.stringify(base));
});
test('con el reloj 1:1 y las sondas a su ritmo (60 veces), también baja donde debe y vuelve', () => {
  for (const dir of [undefined, [0, 0, 1], [0.5, 0.5, -0.7071]]) {
    const r = fly(mars(), 'chingolo', dir, 0.3, 60), v = Math.sqrt(gmOf(mars()) / 3389.5); if (process.env.VER) console.log('×60', JSON.stringify(r));
    if (dir) assert.ok(r.site.angleTo(V(...dir)) < 1e-3); assert.ok(r.end < 0.3, `vuelve: ${r.end}`); for (const p in r.vmax) assert.ok(r.vmax[p] < v * 4, `${p}: ${r.vmax[p]}`);
  }
});
test('en un gigante, d.dir es la latitud de la banda', () => {
  const base = fly(giant(), 'carancho'); if (process.env.VER) console.log('hoy', JSON.stringify(base));
  for (const lat of [0, 25, -50]) { const a = lat * Math.PI / 180, r = fly(giant(), 'carancho', [Math.cos(a), Math.sin(a), 0]); if (process.env.VER) console.log(lat, JSON.stringify(r)); assert.ok(Math.abs(Math.asin(r.site.y) - a) < 0.02, `banda ${lat}: ${Math.asin(r.site.y) * 180 / Math.PI}`); assert.ok(r.end < 1, `vuelve ${r.end}`); }
});
