import * as THREE from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { UPos, LY, AU } from './upos.js';
import { Orbit, solveKepler } from './orbits.js';
import { STOPS, MIN, MAX, toSlider, fromSlider, stepRate } from './timescale.js';
import { pickLevel } from './scales.js';
import { Quality } from './quality.js';
import { Autopilot, stopDistance } from './autopilot.js';
import { pose, climb, DURATION, IGNITION } from './intro.js';
import { readFile } from 'node:fs/promises';
import { Relief, decodeRelief, fillGaps, basins, faceDir, latLon } from './relief.js';
import { geography } from './geography.js';
import { geoOf, reliefSpec, reliefOf } from './worlds.js';
import { surfaceGravity, influenceOf } from './gravity.js';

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
  run(q, 22, 4); assert.equal(q.level, 'media');
  run(q, 30, 6); assert.equal(q.level, 'baja'); // mejoró, pero no alcanza
  const c = new Quality(() => {}, null);
  run(c, 30, 30); assert.equal(c.level, 'alta'); // tope de 30: bajar no ayuda
  q.set('alta'); run(q, 20, 20); assert.equal(q.level, 'alta'); // elegida a mano: se respeta
});

test('Piloto automático: llega, no se pasa y rodea un planeta en el camino', () => {
  const at = (x, y, z) => UPos.fromKm(x, y, z), planet = { kind: 'body', radius: 6371, upos: at(0, 0, 0) };
  for (const [x, y] of [[-6771, 0], [-6771, 10], [-50000, 3000]]) for (const D of [4e5, 6e8, 4e13, 2e19]) {
    const target = { kind: 'body', radius: 1737, upos: at(D, 0, 0) }, ship = { pos: at(x, y, 0), hull: { speed: 1 } }, ap = new Autopilot();
    ap.start(target, ship.pos);
    let t = 0, low = Infinity, o;
    for (; t < 200; t += 1 / 30) {
      const h = planet.upos.sub(ship.pos, new THREE.Vector3()).length() - planet.radius;
      low = Math.min(low, h);
      if (!(o = ap.update(ship, [planet, target], h))) break;
      ship.pos.addVec(o.dir, o.speed / 30);
    }
    assert.ok(t < 120, `tarda ${t} s a ${D} km`);
    assert.ok(low > 100, `pasa a ${low} km del planeta`);
    const d = target.upos.sub(ship.pos, new THREE.Vector3()).length();
    assert.ok(d < stopDistance(target) * 1.1 && d > target.radius, `termina a ${d} km`);
  }
});

test('Despegue: nunca se hunde en la Tierra, no da saltos y termina mirando a la Luna', () => {
  const up = new THREE.Vector3(1, 0, 0), r0 = 6371.05;
  for (const a of [0, 0.5, 1.5, 2.6, 3.14, 4.5]) {
    const moon = new THREE.Vector3(Math.cos(a) * 384400, 20000, Math.sin(a) * 384400);
    let last = null, high = r0;
    for (let t = 0; t <= DURATION; t += 0.1) {
      const p = pose(t, up, r0, moon), r = p.rel.length();
      assert.ok(r > high - 1e-6 && r < 30000, `baja en ${t}`); high = r;
      const q = p.quat.clone();
      if (last) assert.ok(last.angleTo(q) < 0.06, `giro brusco en ${t}: ${last.angleTo(q)}`);
      last = q;
    }
    const p = pose(DURATION, up, r0, moon), f = new THREE.Vector3(0, 0, -1).applyQuaternion(p.quat), to = moon.clone().sub(p.rel);
    assert.ok(f.angleTo(to) < 0.01);
    const c = p.rel.clone().negate(), along = c.dot(f); // la Tierra no tapa la Luna
    assert.ok(along < 0 || Math.sqrt(c.lengthSq() - along * along) > 6371);
  }
  assert.equal(climb(IGNITION), 0);
});

const load = async (id) => { const b = await readFile(new URL(`../public/relief/${id}.bin`, import.meta.url)); return decodeRelief(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
test('Relieve real: Everest, fosa de las Marianas, Monte Olimpo y cuenca de Hellas en su lugar', async () => {
  const earth = new Relief({ radius: 6371, dem: await load('earth'), sea: true, rough: 0 }), mars = new Relief({ radius: 3389.5, dem: await load('mars'), rough: 0 });
  assert.ok(earth.height(...latLon(27.99, 86.93), 9) > 4.5);
  assert.ok(earth.height(...latLon(11.35, 142.2), 9) < -7);
  assert.ok(earth.height(...latLon(-38, -64), 9) > 0 && earth.height(...latLon(-38, -64), 9) < 0.6);
  assert.ok(mars.height(...latLon(18.65, 226.2), 9) > 18);
  assert.ok(mars.height(...latLon(-42, 70), 9) < -5);
});

test('Relieve: el suelo es continuo, sin escalones, en Marte, los Alpes y los Andes', async () => {
  const mars = new Relief({ radius: 3389.5, dem: await load('mars'), craters: 0.45, erode: 0.55, seed: 3389.5 % 97 }), earth = new Relief({ radius: 6371, dem: await load('earth'), sea: true, erode: 1, seed: 6371 % 97 });
  for (const [name, r, lat, lon] of [['Marte', mars, -14, -59], ['Marte', mars, -8, -75], ['Alpes', earth, 46, 7.6], ['Andes', earth, -32.6, -70], ['Himalaya', earth, 28, 86.9]]) for (const [step, top] of [[0.0012, 0.003], [0.0001, 0.0004]]) {
    const [x, y, z] = latLon(lat, lon), l = Math.hypot(x, z); let last = null, jump = 0;
    for (let i = 0; i < 12000; i++) {
      const a = i * step / r.radius, X = x + z / l * a, Z = z - x / l * a, q = Math.hypot(X, y, Z), h = r.height(X / q, y / q, Z / q);
      if (last !== null) jump = Math.max(jump, Math.abs(h - last)); last = h;
    }
    assert.ok(jump < top, `${name}: salto de ${(jump * 1000).toFixed(2)} m en ${step * 1000} m`);
  }
});

test('Relieve: las zonas sin medir se completan sin escalones y sin tocar lo medido', async () => {
  const f = await readFile(new URL('../public/relief/pluto.bin', import.meta.url)), d = await decodeRelief(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)), old = d.data.slice();
  const part = fillGaps(d, null); let changed = 0, step = 0;
  assert.ok(part > 0.4 && part < 0.6, `completado ${part}`);
  for (let i = 1; i < old.length; i++) { if (old[i] && old[i] !== d.data[i]) changed++; if (!old[i] !== !old[i - 1] && i % d.w) step = Math.max(step, Math.abs(d.data[i] - d.data[i - 1]) * d.q); }
  assert.equal(changed, 0); assert.ok(step < 2.5, `escalón de ${step} km`);
});
test('Influencia: Caronte no le roba la nave a Plutón, ni la Luna a la Tierra', () => {
  const pluto = { id: 'pluto', radius: 1188.3 }, earth = { id: 'earth', radius: 6371 };
  assert.ok(influenceOf({ id: 'charon', radius: 606, parent: pluto, orbit: { a: 19595, e: 0 } }) < 19595 - 1188.3 * 3);
  const moon = influenceOf({ id: 'moon', radius: 1737.4, parent: earth, orbit: { a: 384400, e: 0.055 } });
  assert.ok(moon > 5e4 && moon < 7e4, `Luna: ${moon}`); // valor real: unos 60.000 km
});
test('Relieve real: Mercurio y Plutón no están girados', async () => {
  const at = (d, lat, lon) => d.data[Math.floor((90 - lat) / 180 * d.h) * d.w + Math.floor((lon + 180) / 360 * d.w)] * d.q;
  assert.ok(at(await load('mercury'), 27.6, 57.4) < -4, 'cuenca Rachmaninoff');
  assert.ok(at(await load('pluto'), 25, 175) < -0.5, 'planicie Sputnik');
});
test('Terreno: la malla coincide con el suelo que se pisa y las celdas vecinas encajan', () => {
  const w = 256, h = 128, data = Int16Array.from({ length: w * h }, (_, i) => 300 * Math.sin(i % w / w * 25) * Math.sin(Math.floor(i / w) / h * 9));
  const r = new Relief({ radius: 1737, dem: { w, h, q: 0.005, data }, craters: 1 }), n = 65;
  const a = r.chunk(4, 14, 5000, 7000), b = r.chunk(4, 14, 5001, 7000), at = (c, i) => new THREE.Vector3(c.center[0] + c.pos[i * 3], c.center[1] + c.pos[i * 3 + 1], c.center[2] + c.pos[i * 3 + 2]);
  for (let j = 0; j < n; j++) assert.ok(at(a, j * n + 64).distanceTo(at(b, j * n)) < 1e-5);
  const p = at(a, 30 * n + 30), d = p.clone().normalize();
  assert.ok(Math.abs(p.length() - 1737 - r.ground(d.x, d.y, d.z, 0.0026)) < 0.0005);
  const N = new THREE.Vector3(a.nor[0], a.nor[1], a.nor[2]).normalize();
  assert.ok(N.dot(at(a, 0).normalize()) > 0.5, 'normales hacia afuera');
});

test('Gravedad: la de cada mundo a partir de su masa', () => {
  const g = (id, radius) => surfaceGravity({ kind: 'body', id, radius });
  assert.ok(Math.abs(g('earth', 6371) - 9.82) < 0.02 && Math.abs(g('moon', 1737.4) - 1.62) < 0.02 && Math.abs(g('mars', 3389.5) - 3.72) < 0.03);
});

test('Relieve: las cuencas secas bajo el nivel del mar no se inundan y los mares siguen siendo mar', async () => {
  const dem = await load('earth'), r = new Relief({ radius: 6371, sea: true, erode: 1, dem, dry: basins(dem) });
  for (const [name, lat, lon] of [['Qattara', 29.7, 27.5], ['Turfán', 42.7, 89.2], ['Mar Muerto', 31.5, 35.5]]) assert.ok(!r.water(...latLon(lat, lon)), `${name} inundada`);
  for (const [name, lat, lon] of [['Mediterráneo', 35, 18], ['Mar Negro', 43, 34], ['Báltico', 57, 19], ['Atlántico', 0, -30], ['Caspio', 41, 50.5]]) assert.ok(r.water(...latLon(lat, lon)), `${name} seco`);
  assert.ok(Math.abs(r.level(...latLon(41, 50.5)) + 0.028) < 1e-6);
});

// Mundos de muestra: océano, desierto, hielo, roca y lava
const world = (seed, temp, type, more = {}, radius = 6000) => ({ kind: 'body', id: `prueba-${seed}`, radius, temp, look: { type, seed, ...more } });
const SAMPLES = { vivo: world(12.3, 262, 'ocean', { atmo: { strength: 0.3 } }), desierto: world(5.1, 300, 'rock', { atmo: { strength: 0.3 } }), hielo: world(8.7, 90, 'rock', {}, 1200), roca: world(3.3, 400, 'rock', {}, 2500), lava: world(9.4, 1900, 'rock', { lava: true }) };
const build = (b, n = 128) => { const g = geography(geoOf(b), n); return { g, r: new Relief({ ...reliefSpec(b), dem: g.dem, rug: g.rug }) }; };

test('Geografía: cada mundo sale siempre igual, distinto de los demás y con alturas creíbles', () => {
  for (const [kind, b] of Object.entries(SAMPLES)) {
    const o = geoOf(b), g = geography(o, 128), again = geography(o, 128); assert.equal(o.kind, kind);
    assert.deepEqual(g.dem.data, again.dem.data); assert.deepEqual(g.a, again.a); assert.deepEqual(g.b, again.b);
    let top = 0, bad = 0, land = 0; for (const v of g.dem.data) { const h = v * g.dem.q; if (!Number.isFinite(h)) bad++; top = Math.max(top, Math.abs(h)); if (h > 0) land++; }
    assert.equal(bad, 0); assert.ok(top > o.relief * 0.15 && top < o.relief * 1.6, `${kind}: ${top.toFixed(1)} km con relieve ${o.relief.toFixed(1)}`);
    if (kind === 'vivo') { const part = land / g.dem.data.length; assert.ok(part > 0.08 && part < 0.7, `tierra ${part}`); }
  }
  assert.notDeepEqual(geography(geoOf(SAMPLES.vivo), 64).dem.data, geography(geoOf({ ...SAMPLES.vivo, look: { ...SAMPLES.vivo.look, seed: 40.2 } }), 64).dem.data);
});

test('Geografía: sin costura entre las caras del cubo, y la malla es el suelo que se pisa', () => {
  for (const [kind, b] of Object.entries(SAMPLES)) {
    const { r } = build(b), p = [0, 0, 0], q = [0, 0, 0]; let worst = 0;
    for (let f = 0; f < 6; f++) for (let k = 0; k <= 200; k++) for (const e of [-1, 1]) for (const s of [0, 1]) {
      const a = -1 + k / 100, i = e * (1 - 1e-9), o = e * (1 + 1e-9);
      if (s) { faceDir(f, a, i, p); faceDir(f, a, o, q); } else { faceDir(f, i, a, p); faceDir(f, o, a, q); }
      worst = Math.max(worst, Math.abs(r.height(...p) - r.height(...q)));
    }
    assert.ok(worst < 1e-4, `${kind}: costura de ${worst * 1000} m`);
    const level = r.levels, c = r.chunk(2, level, 2 ** level >> 1, 2 ** level >> 2);
    for (let i = 0; i < 65 * 65; i += 97) {
      const v = new THREE.Vector3(c.center[0] + c.pos[i * 3], c.center[1] + c.pos[i * 3 + 1], c.center[2] + c.pos[i * 3 + 2]), h = v.length() - b.radius; v.normalize();
      assert.ok(Math.abs(h - r.ground(v.x, v.y, v.z)) < 0.002, `${kind}: la malla se aparta ${(h - r.ground(v.x, v.y, v.z)) * 1000} m`);
    }
  }
});

test('Geografía: más gravedad, montañas más bajas; y ninguna luna chica con montañas enormes', () => {
  const rock = (radius, mass) => reliefOf({ kind: 'body', id: 'x', radius, mass }, 'roca');
  assert.ok(rock(100) <= 7.01 && rock(6371) < 12 && rock(12000) < 12 && rock(6371) > 3);
  for (const b of Object.values(SAMPLES)) assert.ok(reliefOf(b, geoOf(b).kind) < b.radius * 0.012);
});
