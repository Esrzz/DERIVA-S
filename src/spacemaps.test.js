import test from 'node:test';
import assert from 'node:assert/strict';
import { UPos, AU } from './upos.js';
import { routeTo, bend, guide, coastDays } from './spacemaps.js';

const body = (name, x, y, radius, more = {}) => ({ kind: 'body', name, radius, look: { type: 'rock' }, orbit: null, upos: UPos.fromKm(x, y, 0), ...more });
test('SpaceMaps marca los desvíos y las órbitas que cruza, en orden', () => {
  const sun = body('Sol', 0, 0, 7e5), a = body('A', AU, 0, 6000), wall = body('Pared', 1.2 * AU, 2000, 6000), mid = body('Medio', 0, 1.3 * AU, 6000), far = body('Lejos', 0, 5 * AU, 6000), goal = body('Meta', 1.6 * AU, 0, 3000);
  const r = routeTo(body('', AU, 0, 0).upos, goal, [a, wall, mid, far, goal], sun); assert.ok(Math.abs(r.total - 0.6 * AU) < 1);
  assert.deepEqual(r.marks.filter((k) => k.kind === 'desvio').map((k) => k.name), ['Pared']); assert.ok(r.marks.some((k) => k.kind === 'orbita' && k.name === 'Medio' && Math.abs(k.km - 0.3 * AU) < 1e4)); assert.ok(!r.marks.some((k) => k.name === 'Lejos')); r.marks.reduce((p, k) => (assert.ok(k.km >= p), k.km), 0);
  assert.ok(routeTo(body('', -AU, 0, 0).upos, goal, [goal], sun).marks.some((k) => k.kind === 'desvio' && k.name === 'Sol')); assert.ok(Math.abs(coastDays(AU, 1.524 * AU, 1.32712e11) - 259) < 2);
});
test('SpaceMaps dobla la ruta junto a cada roca y dice qué hacer', () => {
  const rock = { x: 10, y: 0, r: 20, t: 40, hit: true }, m = { rocks: [rock], marks: [], target: 'Marte', auto: true, aim: { x: 0, y: 0, ang: 0 } };
  assert.ok(bend([rock], 14, 40) < -60); assert.ok(bend([rock], 14, 40, 1) > 60); assert.ok(Math.abs(bend([rock], 14, 5)) < 1); assert.equal(bend([{ ...rock, hit: false }], 14, 40), 0);
  assert.match(guide(m).text, /Roca en 40 s/); assert.match(guide({ ...m, rocks: [] }).text, /derecho/); assert.match(guide({ ...m, rocks: [], aim: { x: 1, y: 0, ang: 0.6 } }).text, /derecha/); assert.equal(guide({ ...m, rocks: [], target: '' }).text, 'Sin destino'); assert.equal(guide({ ...m, rocks: [], still: true, arrived: 'En órbita' }).icon, 'llegada');
});
