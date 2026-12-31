import test from 'node:test';
import assert from 'node:assert/strict';
import { UPos, AU } from './upos.js';
import { routeTo, bend, guide, coastDays, place } from './spacemaps.js';

const body = (name, x, y, radius, more = {}) => ({ kind: 'body', name, radius, look: { type: 'rock' }, orbit: null, upos: UPos.fromKm(x, y, 0), ...more });
test('SpaceMaps marca los desvíos y las órbitas que cruza, en orden', () => {
  const sun = body('Sol', 0, 0, 7e5), a = body('A', AU, 0, 6000), wall = body('Pared', 1.2 * AU, 2000, 6000), mid = body('Medio', 0, 1.3 * AU, 6000), far = body('Lejos', 0, 5 * AU, 6000), goal = body('Meta', 1.6 * AU, 0, 3000);
  const r = routeTo(body('', AU, 0, 0).upos, goal, [a, wall, mid, far, goal], sun); assert.ok(Math.abs(r.total - 0.6 * AU) < 1);
  assert.deepEqual(r.marks.filter((k) => k.kind === 'desvio').map((k) => k.name), ['Pared']); assert.ok(r.marks.some((k) => k.kind === 'orbita' && k.name === 'Medio' && Math.abs(k.km - 0.3 * AU) < 1e4)); assert.ok(!r.marks.some((k) => k.name === 'Lejos')); r.marks.reduce((p, k) => (assert.ok(k.km >= p), k.km), 0);
  assert.ok(routeTo(body('', -AU, 0, 0).upos, goal, [goal], sun).marks.some((k) => k.kind === 'desvio' && k.name === 'Sol')); assert.ok(Math.abs(coastDays(AU, 1.524 * AU, 1.32712e11) - 259) < 2);
});
test('SpaceMaps dobla la ruta junto a cada roca y dice qué hacer', () => {
  const rock = { x: 10, y: 0, r: 20, t: 40, hit: true }, m = { rocks: [rock], marks: [], target: 'Marte', auto: true, aim: { x: 0, y: 0, ang: 0 } };
  const RIGHT = { x: 1, y: 0 }, UP = { x: 0, y: 1 }; assert.ok(bend([rock], 14, 40)[0] < -60); assert.ok(bend([rock], 14, 40, RIGHT)[0] > 60); assert.ok(Math.abs(bend([rock], 14, 5)[0]) < 1); assert.deepEqual(bend([{ ...rock, hit: false }], 14, 40), [0, 0]);
  const [ux, uy] = bend([rock], 14, 40, UP); assert.ok(uy > 60 && Math.abs(ux) < 1e-9); assert.ok(Math.abs(Math.hypot(ux - 10, uy) - 74) < 1e-6, 'pasa justo a la distancia segura'); assert.ok(bend([{ ...rock, x: 0, y: 15 }], 14, 40)[1] < -55, 'una de arriba se pasa por abajo');
  assert.match(guide({ ...m, dir: UP }).more, /por arriba/); assert.match(guide({ ...m, dir: RIGHT }).more, /por la derecha/); assert.equal(guide({ ...m, auto: false }).more, 'Viene de la derecha'); assert.equal(guide({ ...m, auto: false, rocks: [{ ...rock, x: -12, y: 12 }] }).more, 'Viene de arriba a la izquierda'); assert.equal(guide({ ...m, auto: false, rocks: [{ ...rock, x: 1 }] }).more, 'Viene de frente');
  assert.match(guide(m).text, /Roca en 40 s/); assert.match(guide({ ...m, rocks: [] }).text, /derecho/); assert.match(guide({ ...m, rocks: [], aim: { x: 1, y: 0, ang: 0.6 } }).text, /derecha/); assert.equal(guide({ ...m, rocks: [], target: '' }).text, 'Sin destino'); assert.equal(guide({ ...m, rocks: [], still: true, arrived: 'En órbita' }).icon, 'llegada');
});
test('SpaceMaps en 3D: lo de arriba queda arriba de su sombra, lo lejano se ve más chico y todo entra en la pantalla', () => {
  for (const t of [5, 20, 40, 80]) { const s = place(100, 100, t, true), u = place(100, 100, t), d = place(100, -100, t); assert.ok(u.y < s.y && d.y > s.y); const mid = place(0, 0, t).x; assert.ok(Math.abs(u.x - s.x) < 40); assert.ok(place(-100, 0, t).x < mid && u.x > mid); }
  assert.ok(place(0, 0, 80).k < place(0, 0, 20).k && place(0, 0, 80).y < place(0, 0, 20).y); const a = place(0, 0, 0), b = place(0, 0, 80); assert.ok(a.y > 205 && a.y < 240 && b.y > 90 && b.y < 110);
});
