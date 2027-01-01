import * as walkerMod from './walker.js';
import * as THREE from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { UPos, LY, AU } from './upos.js';
import { Orbit, solveKepler } from './orbits.js';
import { STOPS, MIN, MAX, toSlider, fromSlider, stepRate } from './timescale.js';
import { pickLevel } from './scales.js';
import { Quality } from './quality.js';
import { Autopilot, stopDistance, tripPlan, range } from './autopilot.js';
import { pose, climb, clearing, DURATION, IGNITION } from './intro.js';
import { Steady } from './mouse.js';
import { readFile } from 'node:fs/promises';
import { Relief, decodeRelief, fillGaps, basins, faceDir, latLon } from './relief.js';
import { geography } from './geography.js';
import { geoOf, reliefSpec, reliefOf } from './worlds.js';
import { surfaceGravity, influenceOf, gmOf } from './gravity.js';
import { Ship } from './ship.js';
import { Craft, G0, balance } from './craft.js';
import { Orbiter, orbitSpeed } from './orbit.js';
import { turnRate, turnTo } from './flight.js';
import { MASS } from './facts.js';
import { GOODS, resourcesOf, sitesOf } from './resources.js';
import { Fleet, sum, DRONES, schedule, total, blocked, MODS, statsOf } from './fleet.js';
import { UPGRADES, pay, rates, run, machines, flows, bottleneck } from './works.js';
import { FAULTS, start, wear, repair, broken } from './faults.js';
import { BUILDS, buildOf, makersOf, rawOf, usesOf, worldsOf } from './sources.js';
import { FreeCam } from './freecam.js';
import { Deck, MACH, ROOMS, RADIATOR } from './deck.js';
import { Insertion, apsides, ZONE, scaleOf, canInsert } from './insertion.js';
import { rules, canLand, orbitRadius, limitRadius, captureRadius } from './rules.js';
import { MOON_SITES, bestSite } from './sites.js';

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

test('Piloto automático: llega, no se pasa y rodea un planeta en el camino', (c) => {
  rules.explore = true; c.after(() => { rules.explore = false; }); // el motor rápido: también entre estrellas
  const at = (x, y, z) => UPos.fromKm(x, y, z), planet = { look: { type: 'rock' }, kind: 'body', radius: 6371, upos: at(0, 0, 0) };
  for (const [x, y] of [[-6771, 0], [-6771, 10], [-50000, 3000]]) for (const D of [4e5, 6e8, 4e13, 2e19]) {
    const target = { kind: 'body', id: 'moon', real: true, look: { type: 'rock' }, radius: 1737, upos: at(D, 0, 0) }, ship = { pos: at(x, y, 0), hull: { speed: 1 } }, ap = new Autopilot();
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

test('Despegue: sale de la Luna sin hundirse ni dar saltos y termina en órbita, mirando a Marte', () => {
  const R = 1737.4, up = new THREE.Vector3(1, 0, 0), r0 = R - 1.9;
  for (const a of [0, 0.5, 1.5, 2.2, 4.5]) {
    const mars = new THREE.Vector3(Math.cos(a) * 1.3e8, 4e6, Math.sin(a) * 1.3e8);
    let last = null, high = r0;
    for (let t = 0; t <= DURATION; t += 0.1) {
      const p = pose(t, up, r0, mars), r = p.rel.length();
      assert.ok(r > high - 1e-6 && r < R * 1.3, `baja en ${t}`); high = r;
      const q = p.quat.clone();
      if (last) assert.ok(last.angleTo(q) < 0.06, `giro brusco en ${t}: ${last.angleTo(q)}`);
      last = q;
    }
    const p = pose(DURATION, up, r0, mars), f = new THREE.Vector3(0, 0, -1).applyQuaternion(p.quat), to = mars.clone().sub(p.rel);
    assert.ok(f.angleTo(to) < 0.01);
    const c = p.rel.clone().negate(), along = c.dot(f); // la Luna no tapa Marte
    assert.ok(along < 0 || Math.sqrt(c.lengthSq() - along * along) > R, `tapado con ${a}`);
  }
});

test('Base de salida: siempre hay una con el Sol sobre el horizonte', () => {
  for (let i = 0; i < 24; i++) for (let k = 0; k < 24; k++) {
    const v = (a) => new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), sun = v(i / 24 * 6.283), s = new THREE.Vector3(...bestSite(sun, v(k / 24 * 6.283)).dir).dot(sun);
    assert.ok(s > 0.05, `Sol a ${s}`);
  }
  assert.equal(MOON_SITES.length, 12);
});

// ---------------------------------------------------------------- vuelo
const planet = (id, radius, mass, extra = {}) => ({ id, name: id, kind: 'body', real: true, radius, mass, look: { type: 'rock' }, upos: new UPos(), quat: new THREE.Quaternion(), ...extra });
const DT = 1 / 30, NOSE = new THREE.Vector3(0, 0, -1);
/** Nave en un sistema de un solo mundo, a `d` km de su centro, mirándolo */
const flight = (b, d, hull = 'colibri') => {
  const s = new Ship(hull); s.place(b, new THREE.Vector3(0, 0, d), new THREE.Vector3(0, 0, -1));
  const free = () => s.rel.length() - (limitRadius(b) || b.radius);
  return { s, free, run(sec, keys = {}, order) { for (let t = 0; t < sec - 1e-9; t += DT) { s.helm.turn(DT, s.quat, s.hull, s.speed); s.move(DT, keys, free(), { bodies: [b] }, order?.(), { alt: free(), up: s.rel.clone().normalize(), g: 0, near: canLand(b), radius: b.radius, assist: true }); } } };
};

test('Vuelo: acelera a 1 g como dice la física, sigue por inercia y no tiene marcha atrás', () => {
  for (const hull of ['colibri', 'hornero', 'condor']) {
    const { s, run } = flight(planet('neptune', 24600, 17), 4e10, hull), g = s.craft.accel;
    run(6); assert.ok(s.warp > 599); const full = s.craft.fuel;
    run(10, { KeyW: true }); assert.ok(Math.abs(s.speed / (g * 600 * 10) - 1) < 0.01, `${hull}: ${s.speed} km/s en 10 s`);
    s.craft.fuel = full;
    s.vel.setLength(4990); run(20, { KeyW: true }); assert.ok(Math.abs(s.speed - 5000) < 1e-6, `${hull}: tope ${s.speed}`);
    run(5); assert.ok(Math.abs(s.speed - 5000) < 1e-6, 'pierde velocidad sin tocar nada');
    s.vel.setLength(50); const dir = s.vel.clone().normalize();
    run(30, { KeyS: true }); assert.ok(s.speed < 1e-6, `${hull}: no frena`);
    assert.ok(s.vel.dot(dir) >= -1e-9, 'va marcha atrás');
  }
});

test('Combustible: sigue la ecuación del cohete, y sin él no hay empuje', () => {
  const c = new Craft('colibri'); assert.ok(Math.abs(c.dv - 10000 * Math.log(2)) < 1e-6);
  for (let i = 0; i < 1000; i++) c.burn(3); assert.ok(Math.abs(c.dv - (10000 * Math.log(2) - 3000)) < 1e-6);
  const { s, run } = flight(planet('neptune', 24600, 17), 4e10); s.craft.fuel = 0; run(5, { KeyW: true }); assert.equal(s.speed, 0);
  c.fill(); c.breathe(86400); assert.ok(Math.abs(c.o2 - (12 - 0.84)) < 1e-9);
  c.store('hielo', 99); assert.equal(c.load, 6);
  const d = new Craft('colibri'); d.restore(JSON.parse(JSON.stringify(c.save()))); assert.deepEqual(d.save(), c.save());
});

test('Vuelo: a velocidad de crucero se gira mucho menos, y girar no cambia el rumbo', () => {
  const { s, run } = flight(planet('neptune', 24600, 17), 2e8);
  const spin = (v) => { s.vel.copy(NOSE).applyQuaternion(s.quat).multiplyScalar(v); s.speed = v; s.warp = 60; s.helm.stop(); const q = s.quat.clone(); for (let t = 0; t < 1; t += DT) { s.steer(1, 0); s.helm.turn(DT, s.quat, s.hull, v); } return q.angleTo(s.quat); };
  const slow = spin(0), fast = spin(5000);
  assert.ok(slow > 0.7 && fast < slow * 0.2, `quieta ${slow}, crucero ${fast}`);
  assert.ok(turnRate({ turn: 1.6 }, 0) < turnRate({ turn: 6 }, 0));
  const v = s.vel.clone(); run(1); assert.ok(s.vel.angleTo(v) < 1e-6);
});

test('Órbita: captura sin pasarse, a la velocidad real, y dura', () => {
  const cases = [planet('moon', 1737.4, 0.0123), planet('mars', 3389.5, 0.1074), planet('earth', 6371, 1), planet('jupiter', 69911, 317.8, { look: { type: 'gas' } }), planet('saturn', 58232, 95.2, { look: { type: 'gas' }, ring: {} }), planet('phobos', 11.3, 1.8e-9)];
  for (const b of cases) for (const hull of ['colibri', 'condor']) {
    const { s, run, free } = flight(b, b.radius * 60 + 2e5, hull), o = new Orbiter(), floor = limitRadius(b) || b.radius;
    s.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), b.radius / s.rel.length()));
    let t = 0; while (s.rel.length() > captureRadius(b) && t < 200) { run(DT, { KeyW: true }); t += DT; }
    assert.ok(t < 200, `${b.id}: no llega`);
    o.start(s, b); let low = Infinity, done = 0;
    for (t = 0; t < 40; t += DT) { if (o.update(DT, s, floor)) done = t; low = Math.min(low, s.rel.length()); }
    assert.ok(done && done < 25, `${b.id} ${hull}: tarda ${done} s`);
    assert.ok(low > orbitRadius(b) * 0.97, `${b.id}: baja a ${low / b.radius} radios`);
    const was = s.rel.clone();
    for (t = 0; t < 60; t += DT) o.update(DT, s, floor);
    assert.ok(Math.abs(s.rel.length() / orbitRadius(b) - 1) < 1e-3 && Math.abs(s.speed / Math.sqrt(gmOf(b) / orbitRadius(b)) - 1) < 1e-2);
    const turned = (orbitSpeed(b, orbitRadius(b)) * 60 / orbitRadius(b)) % (2 * Math.PI), seen = was.angleTo(s.rel);
    assert.ok(Math.abs(Math.min(turned, 2 * Math.PI - turned) - seen) < 0.05, `${b.id}: giró ${seen}, esperado ${turned}`); // 1:1 con el reloj
    assert.ok(Math.abs(s.warp - 1) < 1e-6 && Math.abs(turned / seen - 1) < 0.02);
    assert.ok(free() > 0);
  }
});

test('Órbita: también sube desde el suelo sin tocarlo', () => {
  const b = planet('moon', 1737.4, 0.0123), { s } = flight(b, 1737.4 + 0.03), o = new Orbiter(); o.start(s, b);
  let ok = 0, last = 0; for (let t = 0; t < 120 && !ok; t += DT) { if (o.update(DT, s, b.radius)) ok = t; assert.ok(s.rel.length() > last - 0.5); last = s.rel.length(); }
  assert.ok(ok > 10 && ok < 100, `tarda ${ok} s`);
});

test('Reglas: en la historia solo se aterriza en la Luna y Marte; en lo demás hay un límite que no se cruza', () => {
  const moon = planet('moon', 1737.4, 0.0123), mars = planet('mars', 3389.5, 0.1), venus = planet('venus', 6051.8, 0.815), jup = planet('jupiter', 69911, 317.8, { look: { type: 'gas' } });
  assert.deepEqual([moon, mars, venus, jup].map(canLand), [true, true, false, false]);
  for (const b of [venus, jup]) {
    const { s, run } = flight(b, orbitRadius(b));
    for (let i = 0; i < 60; i++) { run(1, { KeyW: true, ShiftLeft: true }); assert.ok(s.rel.length() >= limitRadius(b) - 1e-6, `${b.id} ${i}: ${s.rel.length() - limitRadius(b)} km`); }
    assert.ok(limitRadius(b) > b.radius * 1.5 && limitRadius(b) < orbitRadius(b));
  }
  rules.explore = true; assert.deepEqual([venus, jup].map(canLand), [true, false]); rules.explore = false;
});

test('Nombre de la sonda: corto, sin signos raros y nunca vacío', () => {
  const f = new Fleet(); f.add('chingolo', '  Pepa   <b>&"x" $& '); assert.equal(f.list[1].name, 'Pepa bx'); f.add('chingolo', ''); assert.equal(f.list[2].name, 'Chingolo 3');
  assert.equal(f.rename(f.list[1], 'Una sonda con nombre largo'), 'Una sonda con'); assert.equal(f.rename(f.list[1], ' <> '), 'Una sonda con'); assert.equal(new Fleet(JSON.parse(JSON.stringify(f.save()))).list[1].name, 'Una sonda con');
});

test('Viaje: de la Luna a Marte en unos 8 minutos, con el piloto y la inercia reales', () => {
  const moon = planet('moon', 1737.4, 0.0123), mars = planet('mars', 3389.5, 0.1074, { upos: UPos.fromKm(1.35e8, 0, 3e6) });
  for (const [hull, max] of [['colibri', 700], ['condor', 700]]) {
    const s = new Ship(hull), ap = new Autopilot(); s.place(moon, new THREE.Vector3(0, 0, orbitRadius(moon)), NOSE); ap.start(mars, s.pos);
    let t = 0, d = Infinity;
    for (; t < 900; t += DT) {
      const free = Math.min(...[moon, mars].map((b) => s.pos.sub(b.upos, new THREE.Vector3()).length() - b.radius));
      d = mars.upos.sub(s.pos, new THREE.Vector3()).length(); if (d < captureRadius(mars)) break;
      if (d < 3e5) s.setRef(mars); assert.ok(free > 0, 'toca un mundo');
      s.move(DT, {}, free, { bodies: [moon, mars] }, ap.update(s, [moon, mars], free), {});
      assert.ok(s.speed <= 5000);
    }
    assert.ok(t > 300 && t < max, `${hull}: ${t} s, quedan ${d} km`);
    const o = new Orbiter(); s.setRef(mars); o.start(s, mars); for (let k = 0; k < 40; k += DT) o.update(DT, s, mars.radius);
    assert.ok(o.settled);
  }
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

test('¿Alcanza para volver?: suma los tramos y avisa qué falta', () => {
  const drive = { cap: 5000, warp: 600 }, c = new Craft('colibri'), far = 1.5e8;
  const one = tripPlan(c, far, drive), solo = range(c, [far], drive), both = range(c, [far, far], drive);
  assert.ok(Math.abs(one.fuel - solo.fuel) < 1e-9 && Math.abs(one.minutes - solo.minutes) < 1e-9);
  assert.ok(both.ok && both.fuel > one.fuel * 1.5 && both.fuel < one.fuel * 2, 'la vuelta gasta menos: la nave pesa menos');
  assert.equal(range(c, [far, 9e10], drive).lack, 'oxígeno');
  c.fuel = 0.5; assert.equal(range(c, [far], drive, 4000).lack, 'combustible'); // no puede ni frenar
  assert.ok(range(c, [far], drive, 300).fuel <= 0.5);
});

test('Título: el ancho de la letra va en una regla aparte (junto a «font», la versión publicada lo pierde)', async () => {
  const css = await readFile(new URL('./style.css', import.meta.url), 'utf8');
  for (const [rule] of css.matchAll(/\{[^}]*\}/g)) assert.ok(!(/font:/.test(rule) && /font-stretch:/.test(rule)), rule);
});

test('Recursos: todos los mundos reales tienen, todos sirven para algo y ninguno sobra', () => {
  const ids = Object.keys(MASS), used = new Set(['hielo', 'regolito', 'oxigeno']);
  for (const { cost } of [...Object.values(UPGRADES), ...Object.values(DRONES), ...Object.values(MACH), ...Object.values(ROOMS), ...Object.values(MODS), RADIATOR]) for (const r in cost || {}) { assert.ok(GOODS[r], r); used.add(r); }
  const made = new Set(); for (const R of Object.values(MACH).flatMap((m) => (m.recipes ? Object.values(m.recipes) : [m]))) { for (const x in R.in || {}) { assert.ok(GOODS[x], x); used.add(x); } for (const x in R.out || {}) { assert.ok(GOODS[x], x); made.add(x); } } for (const F of Object.values(FAULTS)) if (F.spare) used.add(F.spare[0]); used.add('brocas').add('deuterio'); const found = new Set(made);
  for (const id of ids) { const gas = ['jupiter', 'saturn', 'uranus', 'neptune'].includes(id), w = resourcesOf({ id, look: { type: gas ? 'gas' : 'rock' } }), all = { ...w.ground, ...w.air }; assert.ok(!w.est && Object.keys(all).length, id); for (const [r, v] of Object.entries(all)) { assert.ok(GOODS[r] && v > 0 && v < 4, `${id} ${r}`); found.add(r); } if (gas) assert.equal(Object.keys(w.ground).length, 0); }
  for (const r in GOODS) assert.ok(used.has(r) && found.has(r), `${r} no se usa o no está en ningún lado`);
  assert.ok(resourcesOf({ id: 'x', kind: 'body', temp: 1200, look: { type: 'gas' } }).est);
});

const scanned = () => { const f = new Fleet(); f.survey.seen.mars = 1; return f; };
const MARS = planet('mars', 3389.5, 0.1074, { name: 'Marte', temp: 210 });
test('Sondas: tiempos reales, mismo resultado de a pasos que de un salto, y la carga se conserva', () => {
  const site = sitesOf(MARS)[0], s = schedule(MARS, 'chingolo', site, 'hielo', 0.25);
  assert.ok(Math.abs(s.entrada * 60 - 7) < 1e-9 && s.caida > 0.8 && s.caida < 1.2 && s.trabajo === 1.25 && s.subida * 60 > 5 && s.subida * 60 < 10 && total(s) > 3.5 && total(s) < 6);
  const go = (dt) => { const f = scanned(), c = new Craft('colibri'); assert.ok(f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); assert.ok(!f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); for (let h = 0; h < 12; h += dt) f.run(dt, 'mars', c); return [f, c]; };
  const [f, c] = go(12), [g, d] = go(0.01); assert.equal(f.list[0].phase, 'nave'); assert.equal(g.list[0].phase, 'nave');
  assert.ok(Math.abs(c.bay.hielo - 0.25) < 1e-6 && Math.abs(d.bay.hielo - 0.25) < 1e-6, `${c.bay.hielo} ${d.bay.hielo}`);
  assert.ok(Math.abs(f.log[0].h - g.log[0].h) < 1e-6 && Math.abs(f.log[0].h - total(s)) < 1e-6); assert.ok(f.list[0].charge < 1);
  { const f = scanned(), c = new Craft('colibri'); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); f.run(12, '', c); assert.equal(f.list[0].phase, 'espera'); assert.ok(!c.bay.hielo); f.run(0.01, 'mars', c); assert.ok(Math.abs(c.bay.hielo - 0.25) < 1e-6, 'descarga cuando la nave vuelve'); }
  { const f = scanned(), c = new Craft('colibri'); c.drop('metal', 5.9); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); f.run(12, 'mars', c); assert.ok(Math.abs(c.wait - 6) < 1e-9 && Math.abs(sum(f.list[0].cargo) - 0.15) < 1e-6, 'lo que no entra queda en la sonda'); assert.ok(!f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); }
  const h = new Fleet(JSON.parse(JSON.stringify(f.save()))); assert.deepEqual(h.save(), f.save());
  const venus = planet('venus', 6051.8, 0.815, { temp: 737 }), jup = planet('jupiter', 69911, 317.8, { look: { type: 'gas' } }); assert.ok(blocked('chingolo', venus) && !blocked('benteveo', venus) && blocked('benteveo', jup) && !blocked('carancho', jup) && !blocked('chingolo', MARS));
});

test('Taller: sin tubo ni caño no hay nada; con todo, la energía se reparte y las reglas mandan', () => {
  const c = new Craft('colibri'), f = new Fleet(), D = c.deck, m = (k) => D.items.find((x) => x.kind === k), e = m('electro'), h = m('horno'); c.cargo = { hielo: 0.03, regolito: 0.2 }; c.o2 = 8;
  e.mode = h.mode = 'on'; let r = rates(c); assert.equal(r.k[e.id], 0); assert.match(r.why[e.id], /^Falta un tubo/); assert.ok(D.links(e)[0].ok, 'la energía ya viene puesta');
  assert.deepEqual(D.wire(e), []); assert.deepEqual(D.wire(h, true), []); r = rates(c); assert.equal(r.k[e.id], 1); assert.ok(r.k[h.id] < 0.7 && r.why[h.id] === 'Falta energía' && r.load <= r.supply + 1e-9);
  D.first(h.id); r = rates(c); assert.equal(r.k[h.id], 1); assert.ok(r.k[e.id] < 1);
  D.first(e.id); e.mode = 'auto'; e.level = 90; run(6, c, f); assert.ok(c.o2 >= 10.8 && c.o2 <= 12.001 && c.cargo.metal > 0.02, `${c.o2} ${c.cargo.metal}`);
  run(4, c, f); assert.ok(pay(c, MACH.generador.cost)); let g = null; for (const [x, z] of [[-2, 8], [2, 8], [0, 12], [-2, 12], [2, 13], [0, 7], [-1, 7]]) { g = D.place('generador', x, z, 0); if (g) break; } assert.ok(g); D.wire(h); assert.equal(rates(c).supply, 100); assert.equal(rates(c).nets.length, 1);
  for (const v of Object.values(c.cargo)) assert.ok(v >= 0);
  f.list[0].charge = 0; run(2.01, c, f); assert.equal(f.list[0].charge, 1);
  c.up.tanque = true; const d = new Craft('colibri'); d.restore(JSON.parse(JSON.stringify(c.save()))); assert.deepEqual(d.spec, c.spec); assert.deepEqual(d.deck.save(), D.save());
  const old = new Craft(); old.restore({ hull: 'colibri', fuel: 5, o2: 6, cargo: { metal: 7 }, up: { generador: true, bodega: true } }); assert.equal(old.spec.hold, 12); assert.equal(rates(old).supply, 100); assert.ok(machines(old.deck).every((x) => old.deck.ready(x)));
});

test('Plano de la nave: ampliar, no tapar el paso y no mezclar gases', () => {
  const D = new Deck(); assert.ok(D.canPlace('generador', 0, 8, 0)); assert.equal(D.canPlace('generador', 2, 8, 0), ''); assert.ok(D.canPlace('cargador', 2, 8, 0)); assert.ok(D.canRoom('sala', 0, 4)); assert.equal(D.canRoom('motor', 1, 3), ''); assert.ok(D.canRoom('sala', 1, 0));
  const c = new Craft(); c.deck = D; const g = c.spec.g, hold = c.spec.hold; assert.ok(D.addRoom('bodega', 1, 2)); assert.equal(c.spec.bay, 12); assert.ok(D.place('silo', 3, 13, 2)); assert.equal(c.spec.hold, hold + 6); assert.ok(D.addRoom('motor', 1, 3)); assert.ok(c.spec.g > g); assert.equal(D.canDropRoom(D.room(1, 3)), ''); assert.ok(D.canDropRoom(D.room(0, 2)));
  const e = D.items.find((m) => m.kind === 'electro'); D.wire(e, true); assert.ok(D.ready(e)); const n = D.links(e).filter((l) => l.line === 'cano'); assert.ok(n[0].ok);
  const a = [n[0].x, n[0].z], h = n[1]; D.lay('cano', D.path([h.x, h.z], a)); assert.ok(D.links(e).some((l) => /mezcla/.test(l.why)));
  const len = D.lines.cable.size, roll = D.spool.cable, [x, z] = [...D.lines.cable.keys()][0].split(',').map(Number); D.cut('cable', x, z); assert.equal(D.lines.cable.size, len - 1); assert.equal(D.spool.cable, roll + 1);
  for (const id of ['colibri', 'hornero', 'condor']) { const q = new Deck(id); assert.equal(q.items.filter((m) => MACH[m.kind].use).flatMap((m) => q.wire(m)).length, 0, id); assert.deepEqual(new Deck(JSON.parse(JSON.stringify(q.save()))).save(), q.save()); }
});

test('Sondas: cancelar, volver antes, tirar y cambiar de recurso', () => {
  const start = () => { const f = scanned(), c = new Craft('colibri'); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); return { f, c, d: f.list[0] }; };
  { const { f, c, d } = start(); f.run(0.2, 'mars', c); assert.ok(f.recall(d)); assert.equal(d.phase, 'cita'); f.run(1, 'mars', c); assert.equal(d.phase, 'nave'); assert.equal(c.wait, 0); }
  { const { f, c, d } = start(); while (d.phase !== 'entrada') f.run(0.01, 'mars', c); assert.ok(f.recall(d)); while (d.phase === 'entrada') f.run(0.01, 'mars', c); assert.equal(d.phase, 'subida'); }
  { const { f, c, d } = start(); while (d.phase !== 'trabajo') f.run(0.01, 'mars', c); f.run(0.5, 'mars', c); const got = d.got; assert.ok(got > 0); assert.ok(f.dig(d, 'regolito', MARS)); f.run(0.4, 'mars', c); assert.ok(Math.abs(f.bag(d).hielo - got) < 1e-9 && f.bag(d).regolito > 0);
    assert.ok(f.drop(d, 'hielo', MARS) > 0); assert.ok(!f.bag(d).hielo); f.recall(d); f.run(6, 'mars', c); assert.equal(d.phase, 'nave'); assert.ok(c.bay.regolito > 0 && !c.bay.hielo); }
});

test('Órbita a mano: siguiendo la marca se logra, sin hacer nada no te estrellás', () => {
  const G = gmOf(MARS); { const r = new THREE.Vector3(4000, 0, 0), v = new THREE.Vector3(0, 0, Math.sqrt(G / 4000)), a = apsides(G, r, v); assert.ok(Math.abs(a.low - 4000) < 0.1 && Math.abs(a.high - 4000) < 0.1); v.multiplyScalar(1.5); assert.equal(apsides(G, r, v).high, Infinity); }
  for (const [vin, lateral] of [[9, 0], [6, 0.4], [1, 0], [3, 0.9]]) {
    const s = new Ship('colibri'), I = new Insertion(); s.place(MARS, new THREE.Vector3(orbitRadius(MARS) * ZONE * 0.99, 0, 0), new THREE.Vector3(-1, 0.2, 0.1)); s.vel.set(-vin * (1 - lateral), 0, vin * lateral);
    let t = 0, ok = false; for (; t < 240 && !ok; t += DT) {
      const g = I.guide(s, MARS), k = {}; if (g.step === 0) k.KeyS = true; else if (g.step === 2) k.KeyW = true;
      if (g.step) turnTo(s.quat, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), I.aim, new THREE.Vector3(0, 1, 0))), DT, s.hull, s.speed);
      ok = I.update(DT, s, k, MARS); assert.ok(s.rel.length() > MARS.radius + 100);
    }
    assert.ok(ok, `entrando a ${vin}: ${JSON.stringify(I.info)}`); assert.ok(t > 2 && t < 120, `${vin}: ${t} s`); console.log('órbita a mano', vin, lateral, t.toFixed(0), 's', s.craft.fuel.toFixed(2));
  }
  const s = new Ship('colibri'), I = new Insertion(); s.place(MARS, new THREE.Vector3(orbitRadius(MARS) * 1.8, 0, 0), NOSE); s.vel.set(-8, 0, 0); for (let i = 0; i < 60 * 60; i++) { assert.ok(!I.update(DT, s, {}, MARS)); assert.ok(s.rel.length() > MARS.radius + 100); }
});

test('Freno de seguridad: la nave para sola, espera, y la órbita sale a mano en mundos muy distintos', () => {
  const worlds = [['Fobos', planet('fobos', 11.3, 1.8e-9)], ['Ceres', planet('ceres', 473, 1.57e-4)], ['Europa', planet('europa', 1560, 0.008)], ['Tierra', planet('earth', 6371, 1)], ['Neptuno', planet('neptune', 24622, 17.15)], ['Júpiter', planet('jupiter', 69911, 317.8)]];
  for (const explore of [false, true]) { rules.explore = explore; for (const [name, b] of worlds) {
    const s = new Ship('colibri'), I = new Insertion(); s.place(b, new THREE.Vector3(orbitRadius(b) * ZONE * 0.99, 0, 0), new THREE.Vector3(-1, 0.2, 0.1)); s.vel.set(-scaleOf(s, b).u * 4, 0, 0); assert.ok(canInsert(s, b), name);
    I.reset('freno'); let t = 0; while (I.stop(DT, s, {}, b) === 'freno' && t < 20) t += DT; assert.ok(t < 8, `${name}: frena en ${t}`); const r = s.rel.length(); assert.ok(r > limitRadius(b) && r > b.radius * 1.02, name);
    for (let i = 0; i < 600; i++) I.stop(DT, s, {}, b); assert.equal(s.rel.length(), r); assert.equal(I.stop(DT, s, { KeyW: true }, b), 'mano');
    let ok = false; for (t = 0; t < 240 && !ok; t += DT) {
      const g = I.guide(s, b), k = { ShiftLeft: name === 'Júpiter' }; if (g.step === 0) k.KeyS = true; else if (g.step === 2) k.KeyW = true;
      if (g.step) turnTo(s.quat, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), I.aim, new THREE.Vector3(0, 1, 0))), DT, s.hull, s.speed);
      ok = I.update(DT, s, k, b); assert.ok(s.rel.length() >= Math.max(limitRadius(b), b.radius) * 0.9999, name);
    }
    assert.ok(ok, `${name}: ${JSON.stringify(I.info)}`); assert.ok(t > 2 && t < 120, `${name}: ${t} s`); console.log('órbita', explore ? 'libre' : 'historia', name, t.toFixed(0), 's');
  } } rules.explore = false;
});

test('Piloto automático: con Shift empuja el doble, llega antes y no se pasa', () => {
  const run = (keys) => { const s = new Ship('colibri'), A = new Autopilot(), b = planet('mars', 3389.5, 0.107); b.upos = UPos.fromKm(7.8e7, 0, 0); s.placeAt(new UPos(), new THREE.Quaternion()); A.start(b, s.pos); let t = 0; for (; t < 3000; t += 1 / 30) { const d = b.upos.sub(s.pos, new THREE.Vector3()).length(), o = A.update(s, [], d - orbitRadius(b)); if (!o) break; s.move(1 / 30, keys, d - orbitRadius(b), null, o, {}); assert.ok(d > orbitRadius(b) * 0.98); } return t; };
  const slow = run({}), fast = run({ ShiftLeft: true }); console.log('viaje', slow.toFixed(0), 'con Shift', fast.toFixed(0)); assert.ok(fast < slow * 0.95 && slow < 2999); assert.equal(run({ KeyW: true, KeyS: true }).toFixed(1), slow.toFixed(1));
});

test('A mano, W deja combustible para frenar', () => {
  const s = new Ship('colibri'); s.place(planet('moon', 1737.4, 0.0123), new THREE.Vector3(0, 0, 3000), NOSE); for (let i = 0; i < 40000; i++) s.move(DT * 4, { KeyW: true }, 1e9, null, null, {});
  assert.ok(s.speed > 3000 && s.craft.dv > s.speed, `${s.speed} ${s.craft.dv}`);
});

test('a pie: recorre toda la nave, choca con paredes y máquinas, y mira lo que tiene enfrente', async () => {
  const { Walker } = await import('./walker.js'), { Deck } = await import('./deck.js'), D = new Deck('colibri'), w = new Walker();
  const go = (k, s) => { for (let t = 0; t < s; t += 1 / 60) w.move(1 / 60, D, { [k]: 1 }); };
  w.stand(0, 2.6, Math.PI); go('KeyW', 9); assert.ok(w.z > 15 && w.z < 19, 'llega hasta el reactor y no lo atraviesa');
  w.yaw = 0; go('KeyW', 9); assert.ok(w.z > 1.9 && w.z < 3, 'vuelve hasta la butaca');
  w.yaw = Math.PI / 2; go('KeyW', 3); assert.ok(w.x > -2.4 && D.roomAt(Math.round(w.x), Math.round(w.z)), 'la pared lo frena');
  w.stand(0, 6, Math.PI / 2); w.pitch = -0.3; assert.equal(w.target(D).item.kind, 'horno');
  w.tool = 'cable'; w.pitch = -1.2; assert.deepEqual(w.plan(D, w.target(D)).tiles[0], [0, 6]);
});

test('controles: reasignar intercambia si la tecla ya estaba en uso', async () => {
  const k = await import('./keys.js'); k.resetKeys(); assert.equal(k.translate('KeyF'), 'KeyF');
  assert.equal(k.bind('KeyF', 'KeyP'), ''); assert.equal(k.translate('KeyP'), 'KeyF'); assert.equal(k.translate('KeyF'), ''); assert.equal(k.keyText('[F]'), 'P');
  assert.ok(k.bind('KeyF', 'KeyM')); assert.equal(k.translate('KeyM'), 'KeyF'); assert.equal(k.translate('KeyP'), 'KeyM'); assert.ok(k.bind('KeyF', 'Escape')); assert.equal(k.translate('Escape'), 'Escape'); k.resetKeys();
});

test('Cadena del metano: hielo → hidrógeno → Sabatier, aunque el oxígeno sobre', () => {
  const c = new Craft('colibri'), D = c.deck, e = D.items.find((x) => x.kind === 'electro'); c.cargo = { hielo: 1, co2: 1, metal: 1 }; c.o2 = c.spec.o2; e.mode = 'on';
  assert.deepEqual(D.wire(e, true), []); assert.deepEqual(D.wire(D.items.find((x) => x.kind === 'horno'), true), []); assert.equal(rates(c).k[e.id], 1);
  const s = D.place('sabatier', 1, 12, 1); assert.ok(s); assert.deepEqual(D.wire(s, true, c), []); s.mode = 'on'; run(48, c, null); assert.ok(c.cargo.metano > 0.05, `${c.cargo.metano}`); assert.equal(c.o2, c.spec.o2);
});

test('Cables solos: todo equipo queda con energía, en cualquier nave, y se rehacen al mover, sumar o sacar', () => {
  const live = (D, at) => { for (const m of D.items) if (MACH[m.kind].use) assert.ok(D.links(m)[0].ok, `${at}: ${m.kind} ${D.links(m)[0].why}`); for (const [k, v] of D.lines.cable) { const [x, z, h = 0] = k.split(',').map(Number); assert.ok(D.open(x, z, h), `${at}: ${k}`); assert.ok(!(v & 16) || D.free(x, z), `${at}: baja en ${k}`); } };
  for (const id of ['colibri', 'hornero', 'condor']) { const t0 = performance.now(), D = new Deck(id), ms = performance.now() - t0; live(D, id); assert.ok(ms < 400, `${id}: ${ms} ms`); assert.ok([...D.lines.cable.keys()].filter((k) => k.split(',').length > 2).length > D.lines.cable.size * 0.6, `${id}: casi nada por el piso`); }
  const D = new Deck('colibri'), g = D.place('generador', 2, 8, 0); assert.ok(g && D.joined(g, 'cable').length); live(D, 'generador'); assert.equal(D.canPlace('taller', 1, 12, 2), ''); assert.ok(D.place('taller', 1, 12, 2)); live(D, 'taller'); assert.ok(D.move(g, 2, 7, 0) || D.move(g, -2, 7, 0)); live(D, 'mudar'); assert.ok(D.remove(g)); live(D, 'sacar');
  const E = new Deck(); E.pushRoom('sala', 1, 1); let ok = null; for (const [x, z, r] of [3, 4, 5, 6, 7].flatMap((x) => [5, 6, 7, 8, 9].flatMap((z) => [0, 1, 2, 3].map((r) => [x, z, r])))) if (!ok && !E.canStair(1, x, z, r).why) ok = E.stair(1, x, z, r); assert.ok(ok); let up = null; for (let x = 163; x < 168 && !up; x++) for (let z = 5; z < 10 && !up; z++) up = E.place('bateria', x, z, 0); assert.ok(up); assert.ok(E.joined(up, 'cable').some((n) => E.grid('cable')[n].supply >= 60), 'la energía sube al otro piso');
});
test('Módulo de sonda: lo que traen las sondas espera ahí hasta que un tubo lo lleva al depósito', () => {
  const c = new Craft('colibri'), D = c.deck, b = D.items.find((m) => m.kind === 'boca'), e = D.items.find((m) => m.kind === 'electro'); assert.equal(c.spec.hold, 6); assert.equal(c.drop('hielo', 0.03), 0.03); assert.equal(c.drop('regolito', 9), 5.97); assert.ok(Math.abs(c.mass - c.spec.dry - c.fuel - 6) < 1e-9);
  run(1, c, null); assert.equal(c.load, 0); assert.equal(D.links(b)[0].why, 'Falta un tubo hasta el depósito'); assert.deepEqual(D.wire(e), []); e.mode = 'on'; c.o2 = 1; if (!D.links(b)[0].ok) assert.match(rates(c).why[e.id], /módulo de sonda/); assert.deepEqual(D.wire(b), []); assert.ok(D.links(b)[0].ok && rates(c).haul > 0);
  run(1, c, null); assert.ok(c.load > 1.1 && c.o2 > 1, `${c.load} ${c.o2}`); run(9, c, null); assert.ok(c.wait < 1e-6 && c.load <= 6 + 1e-9); assert.equal(D.canRemove(D.items.find((m) => m.kind === 'silo')), 'Es tu único depósito');
  const d = new Craft(); d.drop('hielo', 1); const f = new Craft(); f.restore(JSON.parse(JSON.stringify(d.save()))); assert.equal(f.wait, 1); assert.ok(!f.fits(5.5) && f.fits(4) && !f.fits(12));
});
test('Partida de antes del depósito: suma uno, tiende los cables y lo que andaba sigue andando', () => {
  const c = new Craft('colibri'), o = JSON.parse(JSON.stringify(c.save())); delete o.deck.auto; delete o.bay; o.deck.items = o.deck.items.filter((m) => m.kind !== 'silo'); o.deck.lines.cable = [[0, 8, 0]]; o.cargo = { hielo: 1 }; const n = new Craft(); n.restore(o); assert.equal(n.spec.hold, 6); assert.equal(n.load, 1); assert.ok(!n.deck.links(n.deck.items.find((m) => m.kind === 'boca'))[0].ok);
  const e = c.deck.items.find((m) => m.kind === 'electro'), K = c.deck, p = K.shape(e).ports, b = K.items.find((m) => m.kind === 'boca'); assert.deepEqual(K.wire(e), []); K.lines.tubo.clear(); assert.ok(K.lay('tubo', K.path([p[0].x, p[0].z], K.around(b).filter((t) => K.free(...t))))); const old = K.save().lines; o.deck.lines.tubo = old.tubo; o.deck.lines.cano = old.cano; const q = new Craft(); q.restore(o); assert.ok(q.deck.ready(q.deck.items.find((m) => m.kind === 'electro')) && q.deck.links(q.deck.items.find((m) => m.kind === 'boca'))[0].ok);
});
test('Cables, salas de fábrica y peso', () => {
  const c = new Craft('colibri'), D = c.deck; for (const i of [1, -1]) assert.ok(D.addRoom('sala', i, 1)); assert.ok(D.rooms.filter((r) => r.base).length === 4 && !D.room(1, 1).base); assert.deepEqual(new Deck(D.save()).save(), D.save());
  const n = D.nets('cable').values().next().value; D.items.push({ id: 90, kind: 'generador', x: 0, z: 0, r: 0 }, { id: 91, kind: 'generador', x: 0, z: 0, r: 0 }); D.touch(); D.joined = ((f) => (m, k) => (m.id >= 90 && k === 'cable' ? [n] : f.call(D, m, k)))(D.joined);
  assert.equal(rates(c).nets[n].supply, 140, 'el cable no tiene tope');
  const d = new Craft('colibri'), kn = d.thrust, a = d.accel; d.store('metal', 6); assert.equal(d.thrust, kn); assert.ok(d.accel < a); d.fuel = 1; assert.ok(d.accel > a);
});

test('Escáner: las vetas aparecen de a poco, son siempre las mismas y se agotan', () => {
  const f = new Fleet(), c = new Craft('colibri'), all = sitesOf(MARS), S = f.survey, o = { site: 0, res: 'hielo', part: 0.5 }; assert.ok(!f.launch(f.list[0], MARS, o), 'sin escanear no se puede'); S.on = 'mars';
  let n = 0; for (let i = 0; i < 400 && S.done(MARS) < 1; i++) { S.run(0.01, MARS, 2); assert.ok(S.found(MARS).length >= n); n = S.found(MARS).length; } assert.equal(n, all.length); assert.equal(S.on, ''); assert.ok(f.launch(f.list[0], MARS, o));
  for (const id of Object.keys(MASS)) { const b = planet(id, 1000, 0.01, { look: { type: ['jupiter', 'saturn', 'uranus', 'neptune'].includes(id) ? 'gas' : 'rock' } }), L = sitesOf(b); assert.ok(L.length >= 3 && L.length <= 9, `${id} ${L.length}`); for (const s of L) { assert.ok(Math.abs(Math.hypot(...s.dir) - 1) < 1e-9 && GOODS[s.main] && (s.ground[s.main] || s.air[s.main]), `${id} ${s.name}`); } const have = resourcesOf(b).ground; for (const g in have) assert.ok(L.some((s) => s.ground[g]), `${id}: ${g} no está en ninguna veta`); }
  f.run(20, 'mars', c); assert.ok(Math.abs(S.left(MARS, 0, 'hielo') - (400 - c.bay.hielo)) < 1e-6); S.take('mars', 0, { hielo: 1e3 }); f.list[0].charge = 1; assert.ok(!f.launch(f.list[0], MARS, o), 'agotada');
  assert.deepEqual(new Fleet(JSON.parse(JSON.stringify(f.save()))).save(), JSON.parse(JSON.stringify(f.save())));
});

test('Módulos: mejoran la sonda, se sacan y no se pagan dos veces; la broca se gasta y se repone', () => {
  const f = scanned(), d = f.list[0], c = new Craft('colibri'), venus = planet('venus', 6051.8, 0.815, { temp: 737 }); assert.ok(f.fit(d, 'escudo', c)); c.cargo = { placas: 1, silicio: 1, titanio: 1, bobinas: 1 };
  assert.ok(blocked(d, venus)); assert.equal(f.fit(d, 'escudo', c), ''); assert.equal(blocked(d, venus), ''); assert.ok(f.fit(d, 'tanque', c)); assert.equal(f.fit(d, 'escudo', c), ''); const p = c.cargo.placas; assert.equal(f.fit(d, 'tanque', c), ''); assert.equal(statsOf(d).cap, 0.75); f.fit(d, 'tanque', c); f.fit(d, 'escudo', c); assert.ok(Math.abs(p - c.cargo.placas - 0.06) < 1e-9);
  d.bit = 0.9; c.cargo.brocas = 0.003; assert.ok(f.launch(d, MARS, { site: 0, res: 'hielo', part: 0.25 }, {}, c)); assert.equal(d.bit, 0); assert.ok(Math.abs(c.cargo.brocas - 0.001) < 1e-9);
});

test('Fábrica: cada mineral se refina distinto, el taller hace piezas y nada sale de la nada', () => {
  const c = new Craft('hornero'), D = c.deck, h = D.items.find((m) => m.kind === 'horno'); assert.deepEqual(D.wire(h, true), []); h.mode = 'on';
  for (const m of Object.values(MACH)) for (const R of m.recipes ? Object.values(m.recipes) : []) assert.ok(sum(R.out) <= sum(R.in) + 1e-9, R.name);
  c.cargo = { silice: 0.1, hematita: 0.2 }; h.recipe = 'silice'; run(1, c, null); assert.ok(c.cargo.silicio > 0.015 && !c.cargo.metal); h.recipe = ''; run(1, c, null); assert.ok(c.cargo.metal > 0.03);
  let t = null; for (let r = 0; r < 4 && !t; r++) for (let x = -7; x < 8 && !t; x++) for (let z = 4; z < 15 && !t; z++) { const q = D.place('taller', x, z, r); if (q) { if (!D.wire(q, true, { cargo: { metal: 9 } }).length) t = q; else D.remove(q); } } assert.ok(t);
  h.mode = 'off'; c.cargo = { metal: 1, silicio: 0.2 }; t.mode = 'on'; t.recipe = 'circuitos'; run(2, c, null); assert.ok(c.cargo.circuitos > 0.011 && !c.cargo.placas); t.recipe = 'placas'; run(1, c, null); assert.ok(c.cargo.placas > 0.05);
  t.mode = 'auto'; t.recipe = ''; t.level = 20; run(30, c, null); for (const [p, k] of [['placas', 1], ['circuitos', 0.2], ['bobinas', 0.2]]) assert.ok(c.cargo[p] >= 0.0199 * k, p); assert.ok(flows(c)); assert.equal(bottleneck(c, rates(c)), null);
});

test('Llaves y baterías: cortan la línea, guardan lo que sobra y lo entregan', () => {
  const c = new Craft('colibri'), D = c.deck, e = D.items.find((m) => m.kind === 'electro'), h = D.items.find((m) => m.kind === 'horno'); D.wire(e, true); D.wire(h, true); e.mode = 'on'; c.cargo = { hielo: 1, regolito: 3 }; c.o2 = 1; assert.equal(rates(c).k[e.id], 1);
  const l = D.links(e).find((x) => x.line === 'cano' && x.ok); assert.equal(D.valve('cano', l.x, l.z), true); assert.equal(rates(c).k[e.id], 1); assert.equal(D.valve('cano', l.x, l.z), false); assert.equal(rates(c).why[e.id], 'Llave cerrada'); assert.equal(JSON.stringify(new Deck(JSON.parse(JSON.stringify(D.save()))).save()), JSON.stringify(D.save())); D.valve('cano', l.x, l.z);
  let b = null; for (let x = -2; x < 3 && !b; x++) for (let z = 4; z < 15 && !b; z++) { const q = D.place('bateria', x, z, 0); if (q) { if (D.joined(q, 'cable').length) b = q; else D.remove(q); } } assert.ok(b);
  e.mode = 'off'; run(1, c, null); assert.ok(b.kwh > 55 && b.kwh <= 60.01, `${b.kwh}`); e.mode = h.mode = 'on'; let r = rates(c); assert.equal(r.k[h.id], 1); assert.ok(r.bat[b.id] < 0); run(30, c, null); assert.ok(b.kwh >= 0 && b.kwh < 1); assert.ok(rates(c).k[h.id] < 1);
});

test('Combustible propio: el hielo llena el tanque, y con helio-3 rinde más', () => {
  const c = new Craft('colibri'), D = c.deck; c.fuel = 0; c.cargo = { deuterio: 0.75, helio3: 0.25 }; assert.ok(Math.abs(c.refuel() - 1.4) < 1e-9 && !c.cargo.deuterio && !c.cargo.helio3); c.cargo = { deuterio: 1 }; assert.ok(Math.abs(c.refuel() - 1) < 1e-9); c.fuel = c.spec.fuel; c.cargo = { deuterio: 1 }; assert.equal(c.refuel(), 0); assert.equal(c.cargo.deuterio, 1);
  c.fuel = 1; c.cargo = { hielo: 2 }; let ok = false; for (let r = 0; r < 4 && !ok; r++) for (let x = -2; x < 3 && !ok; x++) for (let z = 5; z < 15 && !ok; z++) { const q = D.place('separador', x, z, r); if (!q) continue; if (!D.wire(q, true, { cargo: { metal: 9 } }).length) { q.mode = 'on'; ok = true; } else D.remove(q); } assert.ok(ok); run(10, c, null); assert.ok(c.fuel > 1.4 || c.cargo.deuterio > 0.5, `${c.fuel} ${c.cargo.deuterio}`);
});

test('Calor: sin radiadores las máquinas aflojan, con radiadores no', () => {
  const c = new Craft('colibri'); for (let i = 0; i < 400; i++) c.warm(0.05, 70); assert.ok(c.temp < 40 && c.cool === 1, `${c.temp}`); for (let i = 0; i < 400; i++) c.warm(0.05, 260); assert.ok(c.temp > 45 && c.cool < 1, `${c.temp}`);
  for (const r of c.deck.rooms) r.rad = 1; for (let i = 0; i < 400; i++) c.warm(0.05, 260); assert.ok(c.temp < 45, `${c.temp}`); const o = c.spec.dry; c.deck.touch(); assert.ok(c.spec.dry > o - 1e-9);
});

test('Centro de masa: simétrica no pierde nada, torcida empuja menos y gira', () => {
  for (const h of ['colibri', 'condor']) { const b = new Craft(h).balance; assert.ok(b.f > 0.97 && Math.abs(b.skew) < 1e-6, h); } assert.ok(new Craft('hornero').balance.f > 0.9);
  const D = new Deck('colibri'); D.addRoom('bodega', 1, 2); D.addRoom('tanque', 2, 2); const b = balance(D, { fuel: 30, load: 12 }); assert.ok(b.com[0] > 2 && b.skew > 0.05); D.addRoom('bodega', -1, 2); D.addRoom('tanque', -2, 2); const e = balance(D, { fuel: 30, load: 12 }); assert.ok(Math.abs(e.com[0]) < 1e-9 && e.skew === 0 && e.f === 1);
});

test('Averías: frenan lo suyo, no se amontonan y el arreglo la devuelve a la normalidad', () => {
  const c = new Craft('colibri'), D = c.deck, e = D.items.find((m) => m.kind === 'electro'); assert.equal(start(D, 'fuga'), null); D.wire(e, true); e.mode = 'on'; c.cargo = { hielo: 1, sellos: 0.001 }; c.o2 = 1;
  for (const kind of ['fuga', 'corte', 'atasco']) { const f = start(D, kind); assert.ok(f, kind); assert.ok(D.lines[f.line].has(`${f.x},${f.z}${f.h ? `,${f.h}` : ''}`)); for (let i = 0; i < 20 && D.faults.length < 2; i++) assert.equal(wear(c, 1e5), null); assert.equal(repair(c, f), kind !== 'corte'); assert.equal(rates(c).k[e.id], 1); }
  e.wear = 50; const f = start(D, 'filtro'); assert.equal(f.item, e.id); assert.ok(rates(c).k[e.id] < 0.5); repair(c, f); assert.equal(e.wear, 0); assert.equal(rates(c).k[e.id], 1); let n = 0; for (let i = 0; i < 3600; i++) if (wear(c, 1)) { n++; repair(c, D.faults[0]); } assert.ok(n >= 3 && n <= 24, `${n} por hora`);
});
test('plano: cada vista se dibuja en cualquier nave y marca en rojo la línea que no sirve', async () => {
  const { plano, VISTAS } = await import('./plano.js'), { rates } = await import('./works.js');
  for (const h of ['colibri', 'hornero', 'condor']) { const c = new Craft(h), D = c.deck; for (const m of D.items) if (m.mode) D.wire(m, true, { cargo: { metal: 9 } }); for (const vista in VISTAS) { const s = plano({ craft: c, r: rates(c), bal: c.balance, vista, pick: null, problem: /^Falta/ }); assert.ok(!/NaN|undefined/.test(s), `${h} ${vista}`); assert.equal(/class="spot/.test(s), vista === 'ampliar'); } }
  const c = new Craft('colibri'), D = c.deck; D.lines.cano.clear(); D.lay('cano', [[0, 11], [0, 12]], { cargo: { metal: 9 } }); const see = (vista) => plano({ craft: c, r: rates(c), bal: c.balance, vista, pick: null, problem: /^Falta/ });
  assert.match(see('canos'), /class="run"[^>]*#ff7a5c/); assert.doesNotMatch(see('peso'), /class="run"/);
});
test('despegue: desde ninguna base se atraviesa una montaña, ni sube a los saltos', async () => {
  const b = { kind: 'body', id: 'moon', radius: 1737.4, mass: MASS.moon, look: { type: 'rock' } }, R = new Relief({ ...reliefSpec(b), dem: await load('moon'), flats: MOON_SITES });
  const bare = { hits: 0 }; let worst = Infinity, most = 0;
  for (const s of MOON_SITES) for (const a of [0, 1.2, 2.5, 3.8, 5.1]) {
    const up = new THREE.Vector3(...s.dir), legs = 0.005, ground = (d) => b.radius + R.ground(d.x, d.y, d.z) + legs, r0 = ground(up), mars = new THREE.Vector3(Math.cos(a) * 1.3e8, 4e6, Math.sin(a) * 1.3e8), f = clearing(up, r0, mars, ground); let v = 0, hit = false;
    assert.ok(f(IGNITION) === 0 && f(DURATION) < 1e-6);
    for (let t = IGNITION; t < 44; t += 0.1) {
      const p = pose(t, up, r0, mars, f).rel, h = p.length() - ground(p.clone().normalize()), old = pose(t, up, r0, mars).rel; worst = Math.min(worst, h); if (old.length() < ground(old.normalize()) - 0.001) hit = true;
      const w = (f(t + 0.1) - f(t)) / 0.1; if (t > IGNITION + 0.2) most = Math.max(most, Math.abs(w - v) / 0.1); v = w;
    }
    if (hit) bare.hits++;
  }
  console.log('despegue: rutas que antes chocaban', bare.hits, 'de 60 · margen mínimo', worst.toFixed(3), 'km · cambio de ritmo', most.toFixed(2)); assert.ok(worst > -1e-6, `${worst} km`); assert.ok(most < 3);
});
test('mouse: un salto falso no gira la cámara y un giro rápido de verdad pasa entero', () => {
  const s = new Steady(), go = (l, t0 = 1000) => l.reduce((a, [x, y], i) => { const m = s.filter(x, y, t0 + i * 16); return m ? [a[0] + m[0], a[1] + m[1]] : a; }, [0, 0]);
  s.reset(); assert.deepEqual(go([[5, 0], [6, 0], [-740, 12], [5, 1], [6, 0]]), [22, 1]); // un salto suelto al caminar
  s.reset(); assert.deepEqual(go([[0, 0], [860, 0], [-860, 0], [3, 0]]), [3, 0]); // ida y vuelta
  s.reset(); assert.deepEqual(go([[4, 0], [150, 0], [240, 0], [260, 0], [90, 0]]), [744, 0]); // giro rápido real
  s.reset(1000); assert.equal(s.filter(300, 0, 1020), null); // recién capturado
});
test('órbita: la proa arranca y termina el giro sin tirones', () => {
  const b = planet('mars', 3389.5, 0.1074), { s } = flight(b, 3389.5 * 1.3), o = new Orbiter(), R = orbitRadius(b), DT = 1 / 60;
  s.place(b, new THREE.Vector3(R * 1.3, 0, 0)); s.vel.set(-1, 0.5, 2.4); o.start(s, b); let last = s.quat.clone(), w = 0, jerk = 0, top = 0;
  for (let i = 0; i < 60 * 40; i++) { o.update(DT, s, b.radius + 50); s.settle(DT); const n = last.angleTo(s.quat) / DT; if (i) jerk = Math.max(jerk, Math.abs(n - w) / DT); w = n; top = Math.max(top, n); last = s.quat.clone(); }
  console.log('órbita: giro máximo', top.toFixed(2), 'rad/s · aceleración máxima', jerk.toFixed(2), 'rad/s²'); assert.ok(!o.look || o.settled || top > 0); assert.ok(jerk < turnRate(s.hull, 0) * 1.2, `${jerk}`);
});
test('auditoría: el taller reparte el metal, el separador busca el tanque y las vetas no dan de más', () => {
  const c = new Craft('hornero'), D = c.deck; let t = null, s = null;
  const put = (kind) => { for (let r = 0; r < 4; r++) for (let x = -7; x < 8; x++) for (let z = 4; z < 15; z++) { const q = D.place(kind, x, z, r); if (q) { if (!D.wire(q, true, { cargo: { metal: 9 } }).length) return q; D.remove(q); } } return null; };
  t = put('taller'); s = put('separador'); assert.ok(t && s); const out = D.links(s).find((l) => l.res === 'deuterio'); assert.ok(D.grid('cano')[out.net].fuel, 'el deuterio va al tanque');
  c.cargo = { metal: 0.6, silicio: 0.1 }; t.mode = 'on'; t.recipe = ''; run(8, c, null); assert.ok(c.cargo.placas > 0.1 && c.cargo.circuitos > 0.01 && c.cargo.bobinas > 0.02, JSON.stringify(c.cargo));
  for (const n of [0, 1]) { const f = new Fleet(), b = { ...planet('mars', 3389.5, 0.1074) }; f.survey.seen[b.id] = 1; f.add('chingolo'); for (const d of f.list) d.charge = 1; const site = sitesOf(b)[0], res = site.main, big = new Craft('condor'); f.survey.take(b.id, 0, { [res]: f.survey.left(b, 0, res) - 0.2 });
    assert.ok(f.launch(f.list[0], b, { site: 0, res, part: 1 })); assert.ok(!f.launch(f.list[1], b, { site: 0, res, part: 1 }), 'la segunda no tiene qué sacar'); let got = 0; for (let h = 0; h < 60; h += 0.05) { f.run(0.05, b.id, big); if (f.call) f.answer(!!n); const now = f.list[0].got; if (f.list[0].phase === 'trabajo') { assert.ok(now >= got - 1e-9, 'la carga retrocede'); got = now; } }
    assert.ok(sum(f.log[0].bag) <= 0.2 + 1e-9, `${sum(f.log[0].bag)}`); }
});
test('auditoría: un cable cortado o una llave cerrada se dicen por su nombre', () => {
  const c = new Craft('colibri'), D = c.deck, e = D.items.find((m) => m.kind === 'electro'); D.wire(e, true); const why = () => D.links(e)[0].why; assert.equal(why(), '');
  const n = D.links(e)[0].net, tile = [...D.nets('cable')].filter(([, k]) => k === n).map(([k]) => k.split(',').map(Number)); let seen = 0;
  for (const [x, z, h] of tile) { D.valve('cable', x, z, h); D.valve('cable', x, z, h); if (why()) { assert.equal(why(), 'Llave cerrada en el cable'); seen++; } D.valves.clear(); D.touch(); } assert.ok(seen);
});
test('Cola de viajes: dos de hematita y después sílice, contando las vueltas', () => {
  const f = scanned(), c = new Craft('hornero'), all = sitesOf(MARS), h = all.findIndex((s) => s.main === 'hematita'), q = all.findIndex((s) => s.main === 'silice'), d = f.list[0], of = () => MARS;
  f.enqueue(d, MARS, { site: h, res: 'hematita', part: 0.5 }); f.enqueue(d, MARS, { site: h, res: 'hematita', part: 0.5 }); f.enqueue(d, MARS, { site: q, res: 'silice', part: 0.5 }); assert.deepEqual(d.queue.map((x) => [x.res, x.n]), [['hematita', 2], ['silice', 1]]);
  f.run(1, 'moon', c, {}, of); assert.equal(d.phase, 'nave', 'en otro mundo espera');
  for (let i = 0; i < 4000 && (d.queue.length || d.phase !== 'nave'); i++) { f.run(0.05, 'mars', c, {}, of); f.charge(5); }
  assert.ok(Math.abs(c.bay.hematita - 0.5) < 1e-6 && Math.abs(c.bay.silice - 0.25) < 1e-6, JSON.stringify(c.bay));
  f.enqueue(d, MARS, { site: h, res: 'hematita', part: 0.5 }); d.repeat = true; d.charge = 1; f.run(0.01, 'mars', c, {}, of); assert.deepEqual(d.queue.map((x) => x.n), [1], 'al repetir vuelve al final'); f.recall(d); assert.ok(d.paused && d.queue.length);
  f.requeue(d, 0, -1); assert.equal(d.queue.length, 0);
});
test('Materiales: todo lo que se construye sale de algún mundo, y se sabe con qué', () => {
  const bodies = ['mars', 'moon', 'titan', 'jupiter', 'io', 'pluto'].map((id) => planet(id, { jupiter: 69911 }[id] || 2000, id === 'jupiter' ? 317 : 0.05, id === 'jupiter' ? { look: { type: 'gas' } } : {}));
  for (const [t, [, list]] of Object.entries(BUILDS)) for (const id in list) for (const r of Object.keys(rawOf(list[id].cost))) assert.ok(worldsOf(r, bodies).length, `${t} ${id}: ${r}`);
  for (const r in GOODS) assert.ok(makersOf(r).length || worldsOf(r, bodies).length, r); assert.equal(worldsOf('helio3', [bodies[3]])[0].drone, 'carancho'); assert.ok(usesOf('titanio').build.some((x) => x.id === 'benteveo')); assert.equal(buildOf({ t: 'drone', id: 'benteveo' }).name, 'Benteveo'); assert.equal(buildOf(null), null);
});
test('Vista previa de una línea: dice qué une y qué falta, sin tocar el plano', () => {
  const D = new Deck('colibri'), e = D.items.find((m) => m.kind === 'electro'), was = JSON.stringify(D.save()), r = D.items.find((m) => m.kind === 'reactor'), a = D.around(r).find((t) => D.free(...t)), b = D.around(e).find((t) => D.free(...t) && D.path(a, t).length);
  const one = D.preview('cable', [b]), all = D.preview('cable', D.path(a, b)); assert.ok(one.joins.includes('Electrolizador') && one.miss, JSON.stringify(one)); assert.ok(all.joins.includes('Electrolizador') && !all.miss, JSON.stringify(all)); assert.equal(all.after.m.kind, 'electro'); assert.equal(JSON.stringify(D.save()), was);
});
test('Motor estelar: llega a la primera estrella en minutos, y sin él no se puede', () => {
  const c = new Craft('colibri'), left = 4.24 * LY; rules.star = false; const no = tripPlan(c, left, rules.drive); assert.ok(no.minutes > 1440 * 100); c.star = 4; rules.star = true;
  try { const p = tripPlan(c, left, rules.drive); assert.ok(p.minutes > 2 && p.minutes < 9, JSON.stringify(p)); assert.ok(range(c, [left], rules.drive).ok);
    const star = { kind: 'star', name: 'x', radius: 1e5, upos: new UPos().add(left, 0, 0) }, s = new Ship('colibri'); s.craft.star = 4; s.craft.fuel = s.craft.spec.fuel; s.placeAt(new UPos(), new THREE.Quaternion()); const a = new Autopilot(); a.start(star, s.pos); assert.ok(a.far); let t = 0, eta0 = 0;
    for (; t < 60 * 15; t += 1 / 30) { const d = star.upos.sub(s.pos, new THREE.Vector3()).length(), clear = Math.min(d - 1e5, s.pos.sub(a.from, new THREE.Vector3()).length() + 1e4), o = a.update(s, [], clear); if (!o) break; if (t > 3 && !eta0) eta0 = a.eta; s.move(1 / 30, {}, clear, null, o); }
    const d = star.upos.sub(s.pos, new THREE.Vector3()).length(); console.log('estrella:', (t / 60).toFixed(1), 'min, estimado', (eta0 / 60).toFixed(1), '· queda', s.craft.fuel.toFixed(2), 't'); assert.ok(t < 60 * 12 && Math.abs(d - stopDistance(star)) < stopDistance(star) * 0.1, `${d}`); assert.ok(s.craft.fuel > 0);
  } finally { rules.star = false; }
});
test('Averías: esperan al taller, y el arreglo provisorio dura al menos cinco minutos', () => {
  const D = new Deck('colibri'); assert.ok(!broken(D, false) && broken(D, true)); const c = new Craft('colibri'), e = c.deck.items.find((m) => m.kind === 'electro'); c.deck.wire(e, true); e.mode = 'on'; const f = start(c.deck, 'corte'); assert.ok(!repair(c, f) && c.break >= 300);
});
test('Cámara baja: al acercarse levanta la vista sola, y al irse vuelve a girar alrededor sin saltos', () => {
  const b = { kind: 'body', radius: 3389.5, upos: new UPos(), quat: new THREE.Quaternion() }; b.look = { type: 'rock' }; const f = new FreeCam(); f.focus = b; f.dist = f.goal = b.radius * 3; const cam = new UPos(), C = { quaternion: new THREE.Quaternion() }; let lastQ = null, jump = 0; const step = () => { f.update(1 / 60, {}); f.cameraFrom(cam, C); if (lastQ) jump = Math.max(jump, lastQ.angleTo(C.quaternion)); lastQ = C.quaternion.clone(); };
  step(); lastQ = null; for (let i = 0; i < 60; i++) { f.zoom(-2); for (let j = 0; j < 6; j++) step(); } for (let i = 0; i < 120; i++) step(); assert.ok(f.low && f.low.alt < 1, `${f.low?.alt}`);
  const up = cam.sub(b.upos, new THREE.Vector3()).normalize(), look = new THREE.Vector3(0, 0, -1).applyQuaternion(C.quaternion); assert.ok(Math.abs(Math.asin(look.dot(up))) < 0.25, 'mira al horizonte'); f.rotate(0, 0.6); lastQ = null; step(); assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(C.quaternion).dot(up) > 0); lastQ = null; const e0 = f.low.e; for (let i = 0; i < 60; i++) step(); assert.equal(f.low.e, e0, 'respeta lo que eligió el jugador');
  for (let i = 0; i < 80 && f.low; i++) { f.zoom(3); for (let j = 0; j < 6; j++) step(); } for (let i = 0; i < 120; i++) step(); assert.ok(!f.low); assert.ok(jump < 0.12, `${jump}`);
});

test('Alturas: una línea por el techo une dos máquinas sin tocar las que cruza por el piso', () => {
  const D = new Deck(), base = JSON.stringify(D.save()); D.pushRoom('sala', 1, 1); D.pushRoom('sala', 1, 2);
  const r = D.rooms.find((q) => q.i === 1 && q.j === 2), X = 5, Z = 10; assert.ok(r);
  D.spool.cable = D.spool.cano = 99; assert.ok(D.lay('cable', [[X - 2, Z + 2], [X - 1, Z + 2], [X, Z + 2], [X + 1, Z + 2]]));
  for (const h of [-1, 2]) assert.ok(D.lay('cable', [[X, Z], [X, Z + 1], [X, Z + 2], [X, Z + 3], [X, Z + 4]], null, h), `altura ${h}`);
  const N = D.nets('cable'); assert.notEqual(N.get(`${X},${Z + 2}`), N.get(`${X},${Z + 2},2`)); assert.equal(N.get(`${X},${Z},2`), N.get(`${X},${Z},-1`)); // se cruzan sin unirse; las puntas bajan a la misma baldosa
  assert.equal(D.lay('cable', [[X, Z + 2]], null, 1), false); assert.ok(D.lay('cable', D.path([X - 2, Z + 1], [X + 2, Z + 3], undefined, 1), null, 1)); // la pared: solo pegado a ella
  const E = new Deck(JSON.parse(JSON.stringify(D.save()))); assert.equal(JSON.stringify(E.save()), JSON.stringify(D.save())); assert.deepEqual([...E.nets('cable')], [...D.nets('cable')]);
  const n = D.spool.cable; D.cut('cable', X, Z + 2, 2); assert.equal(D.spool.cable, n + 1); assert.equal(D.grounded('cable', X, Z + 1).length, 1); assert.equal(JSON.stringify(new Deck(JSON.parse(base)).save()), base);
});
test('Pisos: la escalera trae la sala, se camina hasta ella y las líneas pasan', () => {
  for (const dir of [1, -1]) {
    const D = new Deck(); D.pushRoom('sala', 1, 1); let ok = null; for (const [x, z, r] of [3, 4, 5, 6, 7].flatMap((x) => [5, 6, 7, 8, 9].flatMap((z) => [0, 1, 2, 3].map((r) => [x, z, r])))) if (!ok && !D.canStair(dir, x, z, r).why) ok = [x, z, r];
    assert.ok(ok, 'hay lugar'); const n = D.rooms.length; assert.ok(D.stair(dir, ...ok)); assert.equal(D.rooms.length, n + 1); const m = D.items.find((q) => q.kind === 'escalera'), top = D.pair(m); assert.ok(top); assert.equal(D.pair(top), m);
    const there = D.rooms.at(-1), seen = D.walk(); assert.equal(there.i, 1 + 32 * dir); assert.ok(seen.has(`${5 * there.i + 2},${5 * there.j + 4}`)); assert.equal(Math.abs(D.center[0] - 2.5) < 1e-9, true);
    assert.equal(D.canDropRoom(there), ''); D.pushRoom('sala', there.i, there.j + 1); assert.ok(D.canDropRoom(there)); assert.ok(D.canRemove(m)); D.spool.cable = 99;
    const t = D.around(m).find(([x, z]) => D.free(x, z) && D.free(x + 160, z)); D.lay('cable', [t]); D.lay('cable', [[t[0] + 160, t[1]]]); const N = D.nets('cable'); assert.equal(N.get(`${t}`), N.get(`${t[0] + 160},${t[1]}`));
    // subir y bajar caminando
    const { Walker: W } = walkerMod, w = new W(), [lx, lz] = D.landing(m), [ux, uz] = D.landing(top); w.stand(lx, lz, Math.atan2(-(ux - 160 - lx), -(uz - lz))); for (let i = 0; i < 400 && Math.hypot(w.x - ux, w.z - uz) > 0.3; i++) w.move(0.03, D, { KeyW: true }); assert.ok(Math.hypot(w.x - ux, w.z - uz) < 0.35, `llegó a ${w.x},${w.z},${w.y}`); assert.ok(Math.abs(w.y) < 0.01);
    w.yaw += Math.PI; for (let i = 0; i < 400 && Math.hypot(w.x - lx, w.z - lz) > 0.3; i++) w.move(0.03, D, { KeyW: true }); assert.ok(Math.hypot(w.x - lx, w.z - lz) < 0.35, `bajó a ${w.x},${w.z},${w.y}`);
  }
});
test('Mover: la máquina conserva lo suyo y no puede tapar el paso', () => {
  const D = new Deck(); D.pushRoom('sala', 1, 1); const m = D.push('bateria', 6, 8, 0); m.kwh = 50; assert.ok(D.move(m, 7, 8, 1)); assert.deepEqual([m.x, m.z, m.r, m.kwh], [7, 8, 1, 50]); assert.equal(D.itemAt(6, 8), null); assert.equal(D.move(D.items.find((x) => x.kind === 'puesto'), 6, 8, 0), false); assert.equal(D.move(m, 99, 99, 0), false);
});
test('Lector de mano: mide aire, máquinas y líneas con los datos reales de la nave', async () => {
  const { measure, turnPage, radioKey, PAGES } = await import('./monitor.js'), { rates: R } = await import('./works.js'), { Craft: C } = await import('./craft.js'), c = new C(), D = c.deck, air = measure(c, R(c, 0), null);
  assert.equal(air.rows.length, 3); assert.ok(Math.abs(air.rows[0][2] - c.o2 / c.spec.o2) < 1e-9);
  for (const m of D.items) { const x = measure(c, R(c, 0), { item: m }); assert.ok(x.rows || (x.name && x.big && Number.isFinite(x.k)), m.kind); }
  for (const l of ['cable', 'cano', 'tubo']) for (const t of D.lines[l].keys()) { const [x, z, h] = t.split(',').map(Number); if (!h) assert.ok(measure(c, R(c, 0), { tile: [x, z] }).big); }
  let p = 'mapa'; for (const _ of Object.keys(PAGES)) p = turnPage(p, 1); assert.equal(p, 'mapa'); assert.equal(turnPage('mapa', -1), 'avisos'); assert.deepEqual([radioKey(0.1, 0.9), radioKey(0.5, 0.9), radioKey(0.9, 0.9), radioKey(0.5, 0.2)], ['atras', 'prender', 'tema', 'emisora']);
});
test('Pasos: la cadencia depende de la velocidad y la vista baja justo cuando suena el pie', async () => {
  const W = walkerMod, w = new W.Walker(), deck = new Deck('colibri'); w.stand(0, 6, Math.PI); const y = []; let falls = 0, last = 0, t = 0; for (let i = 0; i < 100; i++) { w.move(1 / 60, deck, { KeyW: true }); t += 1 / 60; const n = Math.floor(w.step / W.STRIDE); if (n > last) { falls++; last = n; y.push(w.eye(false)[1]); } }
  assert.ok(falls >= 2 && falls / t < 3.2, `${falls} pasos en ${t} s`); w.step = W.STRIDE * 3; w.pace = 1; const low = w.eye(false)[1]; w.step = W.STRIDE * 3.5; assert.ok(w.eye(false)[1] > low + 0.02);
});
test('Rocas: el piloto automático las esquiva todas, a mano chocan si no hacés nada y la indicación alcanza para pasar', async () => {
  const { Rocks } = await import('./rocks.js'); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, go = (k, d, e, sec = 105) => { let hit = 0; for (let i = 0; i < sec * 30; i++) { k.update(1 / 30, { on: true, dir: d, size: k.size, ...e }); for (const x of k.events.splice(0)) if (x[0] === 'choque') { hit++; assert.ok(x[1] > 0 && x[1] <= 1); } } return hit; };
  let threats = 0; for (let s = 0; s < 150; s++) for (const mode of ['auto', 'nada', 'aviso']) {
    const k = new Rocks(rnd), d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); k.size = [14, 25, 40][s % 3]; k.spawn(d); k.wait = k.loose = 999; const near = () => k.list.some((r) => k.hits(r)); if (!near()) { assert.equal(go(k, d, mode === 'nada' ? {} : { auto: true }), 0); continue; } threats++;
    if (mode === 'nada') assert.ok(go(k, d, {}) >= 1); else if (mode === 'auto') assert.equal(go(k, d, { auto: true }), 0); else { const x = new THREE.Vector3(0.3, 1, 0.2).cross(d).normalize(), y = x.clone().cross(d), dirs = [x, x.clone().negate(), y, y.clone().negate()]; let best = null, hit = 0; for (let i = 0; i < 105 * 30; i++) { if (k.threat) best ||= k.way(dirs); const go_ = best && k.time(k.threat || k.list[0] || { p: d, a: d }) < 13.5 && k.list.some((r) => k.time(r) > 0); k.update(1 / 30, { on: true, dir: d, size: k.size, side: go_ ? best : null }); hit += k.events.splice(0).filter((e) => e[0] === 'choque').length; } assert.equal(hit, 0); }
  }
  assert.ok(threats > 250); const k = new Rocks(rnd), d = new THREE.Vector3(1, 0, 0); k.size = 14; k.add(d, 0, 0, 30, 14); assert.ok(k.threat); k.wait = k.loose = 999; for (let i = 0; i < 90; i++) k.update(1 / 30, { on: true, dir: d, size: 14 }); k.update(0.1, { on: false }); assert.equal(k.threat, null, 'sin viaje no hay choque'); assert.equal(k.list.length, 1, 'no desaparece de golpe'); assert.equal(go(k, d, { on: false }, 60), 0); assert.equal(k.list.length, 0);
  const f = new Rocks(rnd); f.size = 14; let most = 0, last = new Map(); for (let i = 0; i < 400 * 30; i++) { f.update(1 / 30, { on: true, dir: d, size: 14, auto: true }); f.events.length = 0; most = Math.max(most, f.list.filter((r) => f.time(r) > 0).length); const now = new Map(f.list.map((r) => [r.id, r.show])); for (const [id, v] of now) assert.ok(Math.abs(v - (last.get(id) ?? 0)) < 0.01, 'aparecen de a poco'); for (const [id, v] of last) if (!now.has(id)) assert.ok(v < 0.05, `se van de a poco: ${v}`); last = now; } assert.ok(most >= 3 && f.list.length <= 20, `${most} a la vista`);
});
test('Golpes: lastiman el casco, abren agujeros que se tapan a pie y todo se guarda', async () => {
  const { strike, patchCost } = await import('./faults.js'), c = new Craft('hornero'); let f = strike(c, 0.1); assert.equal(f.length, 0); assert.ok(c.hurt > 0 && c.hurt < 0.1); f = strike(c, 0.5); assert.equal(f[0].kind, 'brecha'); assert.ok(c.deck.walk().has(`${f[0].x},${f[0].z}`)); strike(c, 0.5); strike(c, 0.5); assert.equal(c.deck.faults.filter((x) => x.kind === 'brecha').length, 2); assert.ok(patchCost(c) > 0);
  const d = new Craft(); d.restore(JSON.parse(JSON.stringify(c.save()))); assert.equal(d.hurt, c.hurt); assert.equal(d.deck.faults.length, c.deck.faults.length); c.cargo.placas = 0.1; assert.equal(repair(c, c.deck.faults[0]), true); assert.ok(Math.abs(c.cargo.placas - 0.096) < 1e-9);
  for (let i = 0; i < 12; i++) strike(c, 1); assert.equal(c.hurt, 1); c.fill(); assert.equal(c.hurt, 0); assert.equal(c.deck.faults.some((x) => x.kind === 'brecha'), false);
});
test('YouTube: lee enlaces de listas y videos, y descarta lo demás', async () => {
  globalThis.localStorage ||= { getItem: () => null, setItem: () => {} }; const { readLink, quadCss } = await import('./tube.js'), L = 'PLabcdefghijkl_-123', V = 'abcdefghi_1';
  for (const t of [`https://music.youtube.com/playlist?list=${L}&si=x`, `https://www.youtube.com/playlist?list=${L}`, `youtube.com/playlist?list=${L}`, `https://music.youtube.com/browse/VL${L}`, L]) assert.deepEqual(readLink(t), { list: L, video: '' }, t);
  assert.deepEqual(readLink(`https://youtu.be/${V}?t=3`), { list: '', video: V }); assert.deepEqual(readLink(`https://music.youtube.com/watch?v=${V}&list=${L}`), { list: L, video: V }); for (const t of ['', 'hola', 'https://example.com/?list=' + L, 'https://youtube.com.example.com/playlist?list=' + L]) assert.equal(readLink(t), null, t);
  const q = [[10, 20], [300, 40], [280, 200], [30, 220]], m = quadCss(640, 360, q); [[0, 0], [640, 0], [640, 360], [0, 360]].forEach(([x, y], i) => { const w = m[3] * x + m[7] * y + 1; assert.ok(Math.abs((m[0] * x + m[4] * y + m[12]) / w - q[i][0]) < 1e-6 && Math.abs((m[1] * x + m[5] * y + m[13]) / w - q[i][1]) < 1e-6); });
});
const starCat = async () => { const fs = await import('node:fs'), { extendCatalog } = await import('./companions.js'), D = 'public/data/', b = fs.readFileSync(`${D}stars.bin`), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = f.length / 5, pos = new Float32Array(n * 3), mag = new Float32Array(n), temp = new Float32Array(n); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = f[i * 5 + k]; mag[i] = f[i * 5 + 3]; temp[i] = f[i * 5 + 4]; } const L = fs.readFileSync(`${D}stars.txt`, 'utf8').split('\n').map((l) => l.split('\t')), names = L.map((l) => l[0]), spect = L.map((l) => (l[1] || '').trim()); return extendCatalog({ n, pos, mag, temp, names, spect, lower: names.map((s) => s.toLowerCase()), exo: JSON.parse(fs.readFileSync(`${D}exoplanets.json`)), solar: [] }); };
test('Estrellas dobles: masas y órbitas coherentes, giran alrededor del centro de masa y no chocan entre ellas ni con sus planetas', async () => {
  const { PAIRS, PULSARS, HOLES, GIANTS, axisOf } =  await import('./companions.js'), { System } = await import('./systems.js'), cat = await starCat();
  for (const [name, p] of Object.entries(PAIRS)) assert.ok(Math.abs(axisOf(p.P, p.m1 + p.m2) / p.a - 1) < 0.1, `${name}: ${axisOf(p.P, p.m1 + p.m2)} contra ${p.a}`);
  assert.equal(cat.pairs.size, Object.keys(PAIRS).length + PULSARS.filter((p) => p[8]).length + HOLES.length + 2 + 5 + 3 + GIANTS.filter((g) => g[7]).length); assert.equal(cat.twin.size, 8); for (const h of HOLES) for (const p of [h[8], ...(h[9] || [])]) if (p.a) assert.ok(Math.abs(axisOf(p.P, p.m1 + p.m2) / p.a - 1) < 0.05, p.name);
  { const h = new System(cat, cat.names.indexOf('Sagitario A*')); h.update(2461406); assert.equal(h.bodies.filter((b) => b.kind === 'star').length, 4); assert.ok(h.star.rel.length() < 1e7); const x = new System(cat, cat.names.indexOf('Cygnus X-1')); assert.equal(x.star2.name, 'HD 226868'); assert.ok(Math.abs(x.star.radius - 62.6) < 1); }
  const i = cat.names.indexOf('Rigil Kentaurus'), s = new System(cat, i), jd = 2451545 + 27 * 365.25; assert.equal(s.star2.name, 'Toliman'); s.update(jd);
  const m = s.star.rel.clone().multiplyScalar(1.08).add(s.star2.rel.clone().multiplyScalar(0.91)); assert.ok(m.length() < 1); // el centro de masa no se mueve
  const L = new THREE.Vector3().fromArray(cat.pos, i * 3), d = s.star2.rel.clone().sub(s.star.rel), across = d.clone().addScaledVector(L.clone().normalize(), -d.dot(L.clone().normalize())).length(), sep = across / AU / (L.length() / 3.2616); assert.ok(sep > 8 && sep < 11, `separación en el cielo en 2027: ${sep}″`);
  let doubles = 0, near = 0, total = 0; for (let k = 1; k < 12000; k += 5) { const y = new System(cat, k), a = y.star, b = y.star2; if (!cat.exo[k]) total++; if (!b) continue; doubles++; if (b.near) near++; const o = b.orbit, gap = o.a * (1 - o.e), far = o.a * (1 + o.e); assert.ok(gap > (a.radius + b.radius) * 1.3, cat.names[k]); for (const p of y.planets) if (!cat.exo[k]) assert.ok(p.orbit.a > far * 2 || p.orbit.a < gap / 2.8, `${cat.names[k]}: ${p.orbit.a / AU} con ${gap / AU}-${far / AU}`); assert.ok(orbitRadius(a) > (b.near ? far * 1.5 : 0)); }
  assert.ok(doubles / total > 0.25 && doubles / total < 0.65, `${doubles / total}`); assert.ok(near > 20);
  const c = new System(cat, cat.names.indexOf('PSR B1257+12')); assert.equal(c.star.radius, 12); assert.equal(c.planets.length, 3); assert.equal(new System(cat, cat.names.indexOf('Geminga')).planets.length, 0);
});
test('Supernovas: siempre las mismas, crecen, se apagan y avisan una sola vez', async () => {
  const { Novas, novaAt, magOf, EVERY, LIFE } = await import('./supernova.js'), jd = 2461406; assert.deepEqual(novaAt(120).p.toArray(), novaAt(120).p.toArray());
  for (const type of [0, 1]) { assert.equal(magOf(-18, type, -1), 40); assert.ok(magOf(-18, type, 2) > magOf(-18, type, 18)); assert.equal(magOf(-18, type, 18), -18); let last = -18; for (let t = 19; t < LIFE; t++) { const m = magOf(-18, type, t); assert.ok(m >= last); last = m; } }
  const n = new Novas(); let news = 0; assert.equal(n.update(jd), null); const seen = new Set(); for (let t = 0; t < 1500; t += 0.5) { const f = n.update(jd + t); if (f) { news++; assert.ok(!seen.has(f.id)); seen.add(f.id); assert.match(f.name, /^SN 20\d\d[A-J]$/); } assert.ok(n.list.length <= 6); }
  assert.ok(Math.abs(news - 1500 / EVERY) <= 2); for (let k = 0; k < 200; k++) { const x = novaAt(k); assert.ok(x.ly > 700 && x.ly < 9000, String(x.ly)); }
});
test('Peligros: avisa al acercarse a un agujero negro, un púlsar, una estrella azul o una supernova, y aparta la nave sin tocar el Sol ni los planetas', async () => {
  const { Guard, hazardOf } = await import('./hazard.js'), { System } = await import('./systems.js'), cat = await starCat(), V = THREE.Vector3; assert.equal(hazardOf({ kind: 'star', radius: 695700, temp: 5772 }), null); assert.equal(hazardOf({ kind: 'body', radius: 6371 }), null);
  const list = ['Gaia BH1', 'Sagitario A*', 'Geminga', 'Rigel', 'Eta Carinae'].map((n) => { const s = new System(cat, cat.names.indexOf(n)); s.update(2461406); return s.star; }); list.push({ kind: 'nova', id: 'sn', name: 'SN', radius: 1e11, upos: new UPos() });
  const was = rules.explore; rules.explore = true;
  for (const t of list) { const h = hazardOf(t), g = new Guard(), ship = { pos: t.upos.clone().addVec(new V(h.safe * 3.5, h.safe * 0.3, 0)), vel: new V(-h.safe * 0.2, 0, 0), ref: t, craft: { accel: 0.06 } }; let low = Infinity; const seen = [];
    for (let i = 0; i < 2000; i++) { const e = g.update(ship, [t], true); if (e) seen.push(e); if (e === 'libre') break; if (g.flee) { const o = g.order(ship, h.safe, rules.drive); ship.vel.lerp(o.dir.multiplyScalar(o.speed), 0.1); } ship.pos.addVec(ship.vel, 1 / 30); low = Math.min(low, ship.pos.sub(t.upos, new V()).length() / h.safe); }
    assert.deepEqual(seen, ['aviso', 'desvio', 'libre'], t.name); assert.ok(low > 0.9, `${t.name}: ${low}`); }
  rules.explore = was;
});
test('Clases de estrellas: cada tipo se reconoce, todos los ejemplos están y ninguna queda sin clase', async () => {
  const { classify, KINDS, KNOWN, EXTRA } = await import('./stellar.js'), cat = await starCat(), { System } = await import('./systems.js'), of = (n) => { const s = new System(cat, cat.names.indexOf(n)).star; return classify(s.temp, s.radius / 695700, s.spect, s.note?.kind)[0]; };
  for (const [n, k] of [['Luhman 16', 'Enana marrón'], ['Rigel', 'Supergigante azul'], ['Cih', 'Estrella Be'], ['Eta Carinae', 'Variable azul luminosa'], ['WR 104', 'Estrella Wolf-Rayet'], ['Delta Cephei', 'Cefeida'], ['Betelgeuse', 'Supergigante roja'], ['Estrella de Van Maanen', 'Enana blanca'], ['Arcturus', 'Gigante naranja'], ['Wolf 359', 'Enana roja fulgurante'], ['Naos', 'Estrella de tipo O'], ['Deneb', 'Hipergigante azul']]) assert.equal(of(n), k, n);
  for (const [n, x] of Object.entries(KNOWN)) assert.ok(cat.names.includes(x.name || n), n); for (const x of [...Object.values(KNOWN), ...EXTRA.map((e) => e[6])]) if (x.kind) assert.ok(KINDS[x.kind], x.kind);
  const seen = {}; for (let i = 1; i < cat.n; i += 7) { if (cat.compact.has(i)) continue; const s = new System(cat, i).star, c = classify(s.temp, s.radius / 695700, s.spect, s.note?.kind); assert.ok(c?.[0] && c[1]); seen[c[0]] = (seen[c[0]] || 0) + 1; } assert.ok(Object.keys(seen).length > 14, JSON.stringify(seen)); console.log(seen);
});
test('Estrellas dobles: la órbita de llegada de cada una nunca cae en la zona vedada de la otra', async () => {
  const { orbitRadius, limitRadius } = await import('./rules.js'), { System } = await import('./systems.js'), cat = await starCat();
  for (const i of cat.pairs.keys()) { const s = new System(cat, i), { star: a, star2: b } = s; if (!b) continue; const { a: A, e } = b.orbit, targets = b.near ? [[a, b]] : [[a, b], [b, a]];
    for (const [t, o] of targets) { const r = orbitRadius(t); assert.ok(r > t.radius * 1.2, t.name); if (b.near) assert.ok(r - A * (1 + e) > limitRadius(o) * 0.98, `${t.name}: ${r} ${A} ${limitRadius(o)}`); else assert.ok(A * (1 - e) - r > 0 || r <= t.radius * 1.31, t.name); } }
});
test('Música: un tema en dos formatos cuenta una vez', async () => {
  const { sortTracks } = await import('./music.js'), r = sortTracks({ './musica/fondo/A.m4a': 'a', './musica/fondo/A.wav': 'b', './musica/fondo/B.wav': 'c', './musica/radio/X/A.mp3': 'd' }); assert.deepEqual(r.back.map((t) => t.url), ['a', 'c']); assert.deepEqual(r.radio, [['X', [{ name: 'A', url: 'd' }]]]);
});
test('YouTube: favoritas sin repetir y con su enlace', async () => {
  const { addFav, favLink, readLink } = await import('./tube.js'), a = addFav([], { list: 'PL1234567890123', video: '' }, 'Rock');
  const b = addFav(addFav(a, { list: '', video: 'abcdefghijk' }, ''), { list: 'PL1234567890123', video: '' }, 'Rock viejo');
  assert.deepEqual(b.map((f) => f.titulo), ['Mi lista 2', 'Rock viejo']); assert.equal(addFav(b, { list: '', video: '' }, 'x'), b);
  for (const f of b) assert.equal(readLink(favLink(f))[f.tipo === 'lista' ? 'list' : 'video'], f.id);
});
test('aviso de versión nueva: solo si el sitio sirve otro programa dos veces seguidas', async () => {
  const { bundleOf, watchVersion } = await import('./update.js'), page = (n) => `<script src="/assets/index-${n}.js"></script>`;
  assert.equal(bundleOf(page('a_-1')), '/assets/index-a_-1.js'); assert.equal(bundleOf('<p>'), '');
  let html = page('v1'), calls = 0; const check = watchVersion('/assets/index-v1.js', () => calls++, { get: async () => ({ ok: true, text: async () => html }) });
  await check(); await check(); html = page('v2'); await check(); html = page('v1'); await check(); html = page('v2'); await check(); assert.equal(calls, 0);
  await check(); await check(); await check(); assert.equal(calls, 1);
});
test('Ampliar: el panel de cada lugar libre se arma, con costo y sin costo', async () => {
  const { Computer } = await import('./computer.js');
  for (const hull of ['colibri', 'hornero', 'condor']) for (const free of [false, true]) { const craft = new Craft(hull), pc = { w: { craft, free }, tilt: Computer.prototype.tilt, pinBtn: () => '' }; for (const s of craft.deck.spots()) assert.match(Computer.prototype.grow.call(pc, s.i, s.j), /Ampliar por acá/); }
});
