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
import { FAULTS, start, wear, repair } from './faults.js';
import { Deck, MACH, ROOMS, RADIATOR } from './deck.js';
import { Insertion, apsides, ZONE } from './insertion.js';
import { rules, canLand, orbitRadius, limitRadius, captureRadius } from './rules.js';
import { Outpost, KIT, MACHINES } from './outpost.js';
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
  c.store('hielo', 99); assert.equal(c.load, 6); c.iceToO2(); assert.ok(Math.abs(c.o2 - 12) < 1e-9 && c.load < 6);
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
    const turned = (orbitSpeed(b, orbitRadius(b)) * 60 * 60 / orbitRadius(b)) % (2 * Math.PI), seen = was.angleTo(s.rel);
    assert.ok(Math.abs(Math.min(turned, 2 * Math.PI - turned) - seen) < 0.05, `${b.id}: giró ${seen}, esperado ${turned}`);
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

test('Puesto automático: produce lo mismo de a pasos que de un salto, sin pasar límites ni quedar en negativo', () => {
  const make = () => { const p = new Outpost(); for (const id in KIT) assert.ok(p.build(id)); return p; };
  const a = make(), b = make(); a.run(240); for (let i = 0; i < 24000; i++) b.run(0.01);
  for (const r in a.stock) { assert.ok(Math.abs(a.stock[r] - b.stock[r]) < 0.002, `${r}: ${a.stock[r]} y ${b.stock[r]}`); assert.ok(a.stock[r] >= 0 && a.stock[r] <= a.limit + 1e-9); }
  assert.ok(a.stock.metal > 0.06);
  const p = make(); p.run(1); assert.ok(Math.abs(p.stock.hielo - 0.4) < 1e-6 && Math.abs(p.stock.metal - 0.03) < 1e-6 && Math.abs(p.stock.regolito - 0.15) < 1e-6);
  assert.ok(!p.can('electrolizador')); let h = 0; while (!p.can('electrolizador')) { p.run(0.1); h += 0.1; } assert.ok(h < 2); // alcanza el metal en unos minutos de juego
  assert.ok(p.build('electrolizador') && p.stock.metal < 0.005);
  const r = p.rates(); assert.ok(r.load <= p.supply + 1e-6 && Object.values(r.why).includes('Falta energía')); // ahora hace falta otro reactor
  const q = new Outpost(); q.build('extractor'); q.run(10); assert.equal(q.stock.hielo, 0); // sin energía no hay nada
  const s = new Outpost(JSON.parse(JSON.stringify(p.save()))); assert.deepEqual(s.save(), p.save());
  a.count.reactor = 5; a.count.electrolizador = 20; a.count.extractor = 1; a.run(1000); const f = a.rates(); assert.ok(f.k.electrolizador < 1 && a.stock.oxigeno > a.limit - 1e-6);
  assert.ok(Object.values(MACHINES).every((m) => m.cost > 0));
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
  assert.ok(Math.abs(one.fuel - solo.fuel) < 1e-9 && Math.abs(one.days - solo.days) < 1e-9);
  assert.ok(both.ok && both.fuel > one.fuel * 1.5 && both.fuel < one.fuel * 2, 'la vuelta gasta menos: la nave pesa menos');
  assert.equal(range(c, [far, 6e9], drive).lack, 'oxígeno');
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
  assert.ok(Math.abs(s.entrada * 60 - 7) < 1e-9 && s.caida > 0.8 && s.caida < 1.2 && s.trabajo === 2.5 && s.subida * 60 > 5 && s.subida * 60 < 10 && total(s) > 5 && total(s) < 7);
  const go = (dt) => { const f = scanned(), c = new Craft('colibri'); assert.ok(f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); assert.ok(!f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); for (let h = 0; h < 12; h += dt) f.run(dt, 'mars', c); return [f, c]; };
  const [f, c] = go(12), [g, d] = go(0.01); assert.equal(f.list[0].phase, 'nave'); assert.equal(g.list[0].phase, 'nave');
  assert.ok(Math.abs(c.cargo.hielo - 0.25) < 1e-6 && Math.abs(d.cargo.hielo - 0.25) < 1e-6, `${c.cargo.hielo} ${d.cargo.hielo}`);
  assert.ok(Math.abs(f.log[0].h - g.log[0].h) < 1e-6 && f.log[0].h > total(s)); assert.ok(f.list[0].charge < 1 && f.events.some(([e]) => e === 'consulta'));
  { const f = scanned(), c = new Craft('colibri'); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); while (!f.call) f.run(0.05, 'mars', c); f.answer(true); f.run(12, '', c); assert.equal(f.list[0].phase, 'espera'); assert.ok(!c.cargo.hielo); f.run(0.01, 'mars', c); assert.ok(c.cargo.hielo > 0.35, 'quedarse rinde'); }
  { const f = scanned(), c = new Craft('colibri'); c.store('metal', 5.9); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); f.run(12, 'mars', c); assert.ok(Math.abs(c.load - 6) < 1e-9 && Math.abs(sum(f.list[0].cargo) - 0.15) < 1e-6, 'lo que no entra queda en la sonda'); assert.ok(!f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 })); }
  const h = new Fleet(JSON.parse(JSON.stringify(f.save()))); assert.deepEqual(h.save(), f.save());
  const venus = planet('venus', 6051.8, 0.815, { temp: 737 }), jup = planet('jupiter', 69911, 317.8, { look: { type: 'gas' } }); assert.ok(blocked('chingolo', venus) && !blocked('benteveo', venus) && blocked('benteveo', jup) && !blocked('carancho', jup) && !blocked('chingolo', MARS));
});

test('Taller: sin cable, tubo y caño no hay nada; con todo, la energía se reparte y las reglas mandan', () => {
  const c = new Craft('colibri'), f = new Fleet(), D = c.deck, m = (k) => D.items.find((x) => x.kind === k), e = m('electro'), h = m('horno'); c.cargo = { hielo: 0.03, regolito: 0.2 }; c.o2 = 8;
  e.mode = h.mode = 'on'; let r = rates(c); assert.equal(r.k[e.id], 0); assert.equal(r.why[e.id], 'Falta un cable');
  assert.deepEqual(D.wire(e), []); assert.deepEqual(D.wire(h, true), []); r = rates(c); assert.equal(r.k[e.id], 1); assert.ok(r.k[h.id] < 0.7 && r.why[h.id] === 'Falta energía' && r.load <= r.supply + 1e-9);
  D.first(h.id); r = rates(c); assert.equal(r.k[h.id], 1); assert.ok(r.k[e.id] < 1);
  D.first(e.id); e.mode = 'auto'; e.level = 90; run(6, c, f); assert.ok(c.o2 >= 10.8 && c.o2 <= 12.001 && c.cargo.metal > 0.02, `${c.o2} ${c.cargo.metal}`);
  run(4, c, f); assert.ok(pay(c, MACH.generador.cost)); let g = null; for (const [x, z] of [[-2, 8], [2, 8], [0, 12], [-2, 12], [2, 13], [0, 7], [-1, 7]]) { g = D.place('generador', x, z, 0); if (g && D.joined(g, 'cable').length) { D.remove(g); g = null; } if (g) break; } assert.ok(g); assert.equal(rates(c).supply, 60); D.wire(h); D.lay('cable', D.path(D.around(g).find((t) => D.free(...t)), [...D.lines.cable.keys()].map((k) => k.split(',').map(Number)))); assert.equal(rates(c).supply, 100);
  for (const v of Object.values(c.cargo)) assert.ok(v >= 0);
  f.list[0].charge = 0; run(2.01, c, f); assert.equal(f.list[0].charge, 1);
  c.up.tanque = true; const d = new Craft('colibri'); d.restore(JSON.parse(JSON.stringify(c.save()))); assert.deepEqual(d.spec, c.spec); assert.deepEqual(d.deck.save(), D.save());
  const old = new Craft(); old.restore({ hull: 'colibri', fuel: 5, o2: 6, cargo: { metal: 7 }, up: { generador: true, bodega: true } }); assert.equal(old.spec.hold, 12); assert.equal(rates(old).supply, 100); assert.ok(machines(old.deck).every((x) => old.deck.ready(x)));
});

test('Plano de la nave: ampliar, no tapar el paso y no mezclar gases', () => {
  const D = new Deck(); assert.ok(D.canPlace('generador', 0, 8, 0)); assert.equal(D.canPlace('generador', 2, 8, 0), ''); assert.ok(D.canPlace('cargador', 2, 8, 0)); assert.ok(D.canRoom('sala', 0, 4)); assert.equal(D.canRoom('motor', 1, 3), ''); assert.ok(D.canRoom('sala', 1, 0));
  const c = new Craft(); c.deck = D; const g = c.spec.g, hold = c.spec.hold; assert.ok(D.addRoom('bodega', 1, 2)); assert.equal(c.spec.hold, hold + 6); assert.ok(D.addRoom('motor', 1, 3)); assert.ok(c.spec.g > g); assert.equal(D.canDropRoom(D.room(1, 3)), ''); assert.ok(D.canDropRoom(D.room(0, 2)));
  const e = D.items.find((m) => m.kind === 'electro'); D.wire(e, true); assert.ok(D.ready(e)); const n = D.links(e).filter((l) => l.line === 'cano'); assert.ok(n[0].ok);
  const a = [n[0].x, n[0].z], h = n[1]; D.lay('cano', D.path([h.x, h.z], a)); assert.ok(D.links(e).some((l) => /mezcla/.test(l.why)));
  const len = D.lines.cable.size, roll = D.spool.cable, [x, z] = [...D.lines.cable.keys()][0].split(',').map(Number); D.cut('cable', x, z); assert.equal(D.lines.cable.size, len - 1); assert.equal(D.spool.cable, roll + 1);
  for (const id of ['colibri', 'hornero', 'condor']) { const q = new Deck(id); assert.equal(q.items.filter((m) => MACH[m.kind].use).flatMap((m) => q.wire(m)).length, 0, id); assert.deepEqual(new Deck(JSON.parse(JSON.stringify(q.save()))).save(), q.save()); }
});

test('Sondas: cancelar, volver antes, tirar y cambiar de recurso', () => {
  const start = () => { const f = scanned(), c = new Craft('colibri'); f.launch(f.list[0], MARS, { site: 0, res: 'hielo', part: 0.5 }); return { f, c, d: f.list[0] }; };
  { const { f, c, d } = start(); f.run(0.2, 'mars', c); assert.ok(f.recall(d)); assert.equal(d.phase, 'cita'); f.run(1, 'mars', c); assert.equal(d.phase, 'nave'); assert.equal(c.load, 0); }
  { const { f, c, d } = start(); while (d.phase !== 'entrada') f.run(0.01, 'mars', c); assert.ok(f.recall(d)); while (d.phase === 'entrada') f.run(0.01, 'mars', c); assert.equal(d.phase, 'subida'); }
  { const { f, c, d } = start(); while (d.phase !== 'trabajo') f.run(0.01, 'mars', c); f.run(0.5, 'mars', c); const got = d.got; assert.ok(got > 0); assert.ok(f.dig(d, 'regolito', MARS)); f.run(0.4, 'mars', c); assert.ok(Math.abs(f.bag(d).hielo - got) < 1e-9 && f.bag(d).regolito > 0);
    assert.ok(f.drop(d, 'hielo', MARS) > 0); assert.ok(!f.bag(d).hielo); f.recall(d); f.run(6, 'mars', c); assert.equal(d.phase, 'nave'); assert.ok(c.cargo.regolito > 0 && !c.cargo.hielo); }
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
  assert.equal(k.bind('KeyF', 'KeyU'), ''); assert.equal(k.translate('KeyU'), 'KeyF'); assert.equal(k.translate('KeyF'), ''); assert.equal(k.keyText('[F]'), 'U');
  assert.ok(k.bind('KeyF', 'KeyM')); assert.equal(k.translate('KeyM'), 'KeyF'); assert.equal(k.translate('KeyU'), 'KeyM'); assert.ok(k.bind('KeyF', 'Escape')); assert.equal(k.translate('Escape'), 'Escape'); k.resetKeys();
});

test('Cadena del metano: hielo → hidrógeno → Sabatier, aunque el oxígeno sobre', () => {
  const c = new Craft('colibri'), D = c.deck, e = D.items.find((x) => x.kind === 'electro'); c.cargo = { hielo: 1, co2: 1, metal: 1 }; c.o2 = c.spec.o2; e.mode = 'on';
  assert.deepEqual(D.wire(e, true), []); assert.deepEqual(D.wire(D.items.find((x) => x.kind === 'horno'), true), []); assert.equal(rates(c).k[e.id], 1);
  const s = D.place('sabatier', -2, 12, 1); assert.ok(s); assert.deepEqual(D.wire(s, true, c), []); s.mode = 'on'; run(48, c, null); assert.ok(c.cargo.metano > 0.05, `${c.cargo.metano}`); assert.equal(c.o2, c.spec.o2);
});

test('Cables, salas de fábrica y peso', () => {
  const c = new Craft('colibri'), D = c.deck; for (const i of [1, -1]) assert.ok(D.addRoom('sala', i, 1)); assert.ok(D.rooms.filter((r) => r.base).length === 4 && !D.room(1, 1).base); assert.deepEqual(new Deck(D.save()).save(), D.save());
  const n = D.nets('cable').values().next().value; D.items.push({ id: 90, kind: 'generador', x: 0, z: 0, r: 0 }, { id: 91, kind: 'generador', x: 0, z: 0, r: 0 }); D.touch(); D.joined = ((f) => (m, k) => (m.id >= 90 && k === 'cable' ? [n] : f.call(D, m, k)))(D.joined);
  assert.equal(rates(c).nets[n].supply, 120, 'de más se pierde, pero nada se apaga');
  const d = new Craft('colibri'), kn = d.thrust, a = d.accel; d.store('metal', 6); assert.equal(d.thrust, kn); assert.ok(d.accel < a); d.fuel = 1; assert.ok(d.accel > a);
});

test('Escáner: las vetas aparecen de a poco, son siempre las mismas y se agotan', () => {
  const f = new Fleet(), c = new Craft('colibri'), all = sitesOf(MARS), S = f.survey, o = { site: 0, res: 'hielo', part: 0.5 }; assert.ok(!f.launch(f.list[0], MARS, o), 'sin escanear no se puede'); S.on = 'mars';
  let n = 0; for (let i = 0; i < 400 && S.done(MARS) < 1; i++) { S.run(0.01, MARS, 2); assert.ok(S.found(MARS).length >= n); n = S.found(MARS).length; } assert.equal(n, all.length); assert.equal(S.on, ''); assert.ok(f.launch(f.list[0], MARS, o));
  for (const id of Object.keys(MASS)) { const b = planet(id, 1000, 0.01, { look: { type: ['jupiter', 'saturn', 'uranus', 'neptune'].includes(id) ? 'gas' : 'rock' } }), L = sitesOf(b); assert.ok(L.length >= 3 && L.length <= 9, `${id} ${L.length}`); for (const s of L) { assert.ok(Math.abs(Math.hypot(...s.dir) - 1) < 1e-9 && GOODS[s.main] && (s.ground[s.main] || s.air[s.main]), `${id} ${s.name}`); } const have = resourcesOf(b).ground; for (const g in have) assert.ok(L.some((s) => s.ground[g]), `${id}: ${g} no está en ninguna veta`); }
  f.run(20, 'mars', c); assert.ok(Math.abs(S.left(MARS, 0, 'hielo') - (400 - c.cargo.hielo)) < 1e-6); S.take('mars', 0, { hielo: 1e3 }); f.list[0].charge = 1; assert.ok(!f.launch(f.list[0], MARS, o), 'agotada');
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
  const c = new Craft('colibri'), D = c.deck; c.fuel = 0; c.cargo = { deuterio: 0.75, helio3: 0.25 }; assert.ok(Math.abs(c.refuel() - 1) < 1e-9 && !c.cargo.deuterio && !c.cargo.helio3); c.cargo = { deuterio: 1 }; assert.ok(Math.abs(c.refuel() - 0.7) < 1e-9); c.fuel = c.spec.fuel; c.cargo = { deuterio: 1 }; assert.equal(c.refuel(), 0); assert.equal(c.cargo.deuterio, 1);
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
  for (const kind of ['fuga', 'corte', 'atasco']) { const f = start(D, kind); assert.ok(f, kind); assert.ok(D.lines[f.line].has(`${f.x},${f.z}`)); for (let i = 0; i < 20 && D.faults.length < 2; i++) assert.equal(wear(c, 1e5), null); assert.equal(repair(c, f), kind !== 'corte'); assert.equal(rates(c).k[e.id], 1); }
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
  for (const [x, z] of tile) { D.valve('cable', x, z); D.valve('cable', x, z); if (why()) { assert.equal(why(), 'Llave cerrada en el cable'); seen++; } D.valves.clear(); D.touch(); } assert.ok(seen);
});
