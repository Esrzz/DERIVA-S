import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Talk, LINES, FACTS, readTime, signal, turnDish, hideProbe } from './talk.js';
import * as crash from './crash.js';

test('Nova dice cada cosa una vez, y lo viejo cede ante lo nuevo', () => {
  const t = new Talk(); assert.ok(t.say('motor')); assert.ok(!t.say('motor')); assert.equal(t.now.text, LINES.motor[0]);
  t.say('tanque'); assert.equal(t.now.id, 'tanque'); assert.equal(t.queue.length, 0); // cambió el paso
  t.say('mando', 'orden'); t.say('apuntar'); assert.equal(t.now.id, 'mando'); for (const x of LINES.mando) { assert.equal(t.now.text, x); t.update(readTime(x) + 0.1); } assert.equal(t.now.id, 'apuntar'); // las órdenes se leen enteras
  t.next(); t.say('dato-moon', 'dato', FACTS.moon); t.update(99, true); assert.ok(t.on); t.say('viaje'); assert.equal(t.now.id, 'viaje');
  const b = new Talk(t.save()); assert.ok(!b.say('mando', 'orden')); assert.ok(!b.say('no existe'));
  for (const x of [...Object.values(LINES).flat(), ...Object.values(FACTS)]) assert.ok(x.length < 175, x);
});
test('La antena llega al máximo solo apuntando a la sonda', () => {
  for (const r of [0, 0.5, 0.999]) { const aim = hideProbe(() => r); assert.ok(aim >= 90 && aim <= 270); assert.ok(signal(0, aim) < 0.2); let a = 0, best = 0; for (let i = 0; i < 24; i++) { a = turnDish(a, 1); if (signal(a, aim) === 1) best++; assert.ok(signal(a, aim) <= 1); } assert.equal(best, 1); assert.ok(signal(aim + 15, aim) > signal(aim + 30, aim)); }
  assert.equal(turnDish(0, -1), 345);
});
test('El aterrizaje forzoso baja sin tocar montañas y termina en su lugar', () => {
  const up = new THREE.Vector3(0.6, 0.5, 0.62).normalize(), sun = new THREE.Vector3(1, 0, 0), R = 1737.4, hill = (d) => R + 3.2 * Math.max(0, 1 - Math.abs(d.angleTo(up) * R - 9) / 4), extra = crash.clearing(up, R, sun, hill);
  let last = null; for (let t = 0; t <= crash.END; t += 1 / 60) { const p = crash.pose(t, up, R, sun, extra), r = p.rel.length(); assert.ok(r >= hill(p.rel.clone().normalize()) - 1e-6, `a los ${t.toFixed(1)} s`); if (last) { assert.ok(p.rel.distanceTo(last.rel) < 0.06); assert.ok(p.quat.angleTo(last.quat) < 0.05); } last = p; }
  assert.ok(last.rel.distanceTo(up.clone().multiplyScalar(R)) < 1e-6);
  const flat = crash.wreck({ name: 'x', dir: up.toArray(), r: 1 }, R, (x, y) => (y > up.y ? 0 : Math.sin(x * 4e4) * 0.2)), d = new THREE.Vector3(...flat.dir).angleTo(up) * R; assert.ok(d > 20 && d < 38); assert.ok(flat.dir[1] > up.y);
});
