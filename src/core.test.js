import test from 'node:test';
import assert from 'node:assert/strict';
import { UPos, LY, AU } from './upos.js';
import { Orbit, solveKepler } from './orbits.js';
import { STOPS, MIN, MAX, toSlider, fromSlider, stepRate } from './timescale.js';
import { pickLevel } from './scales.js';
import { Quality } from './quality.js';

test('UPos conserva metros a 50.000 años luz', () => {
  const a = UPos.fromLy(50000, -12000, 300);
  const b = a.clone().add(0.001, -0.002, 0.5);
  const d = b.sub(a, {});
  assert.ok(Math.abs(d.x - 0.001) < 2e-6 && Math.abs(d.y + 0.002) < 2e-6 && Math.abs(d.z - 0.5) < 2e-6);
  assert.ok(Math.abs(a.toLy({}).x - 50000) < 1e-9);
});

test('UPos soporta viajes de ida y vuelta entre estrellas', () => {
  const p = UPos.fromKm(384400, 0, 0);
  p.add(4.2 * LY, 0, 0).add(-4.2 * LY, 0, 0);
  assert.ok(Math.abs(p.sub(new UPos(), {}).x - 384400) < 1e-2);
});

test('Kepler: residuo nulo también con excentricidad alta', () => {
  for (const e of [0, 0.0167, 0.5, 0.85, 0.98]) for (let M = 0; M < 6.28; M += 0.1) {
    const E = solveKepler(M, e);
    assert.ok(Math.abs(E - e * Math.sin(E) - M) < 1e-10, `e=${e} M=${M}`);
  }
});

test('Órbita: periastro, período y sentido directo', () => {
  const o = new Orbit({ a: AU, e: 0.2, i: 0, node: 0, peri: 0, m0: 0, epoch: 0, period: 365.25 });
  const p0 = o.positionAt(0, {});
  assert.ok(Math.abs(p0.x - 0.8 * AU) < 1);
  assert.ok(Math.abs(o.positionAt(365.25, {}).x - p0.x) < 1);
  assert.ok(o.positionAt(1, {}).z < 0); // antihorario visto desde +Y
});

test('Control de tiempo: ida y vuelta, y pasos en orden', () => {
  for (const s of STOPS) assert.equal(fromSlider(toSlider(s)), s);
  assert.equal(stepRate(1, 1), 60);
  assert.equal(stepRate(1, -1), MIN);
  assert.equal(stepRate(MAX, 1), MAX);
});

test('Escalas: el zoom recorre los niveles en orden y sin parpadeo', () => {
  const at = (d, cur) => pickLevel({ worldRatio: 384400 / d, systemRatio: (30 * AU) / d, span: d, toGalaxy: 26000 * LY + d }, cur);
  const seen = [];
  let cur = 0;
  for (let d = 1e4; d < 5e6 * LY; d *= 1.05) { cur = at(d, cur); if (seen.at(-1) !== cur) seen.push(cur); }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6]);
  assert.equal(at(30 * AU), 2); // justo en la órbita del último planeta
  const edge = 410 * LY;
  assert.equal(at(edge, 3), 3);
  assert.equal(at(edge, 4), 4);
});

test('Calidad automática: baja solo con lentitud sostenida y la pestaña oculta no cuenta', () => {
  const run = (q, fps, sec) => { for (let i = 0; i < fps * sec; i++) q.tick(1 / fps); };
  const q = new Quality(() => {}, null);
  run(q, 60, 10); assert.equal(q.level, 'alta');
  run(q, 1, 30); assert.equal(q.level, 'alta'); // 1 cuadro por segundo = pestaña en segundo plano
  run(q, 25, 5); assert.equal(q.level, 'media');
  run(q, 25, 20); assert.equal(q.level, 'baja');
  q.set('alta'); run(q, 20, 20); assert.equal(q.level, 'alta'); // elegida a mano: se respeta
});
