import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Talk, LINES, FACTS, readTime, signal, turnDish, hideProbe, mouthAt, speechTime, Settled, Critic, Voice, MUSIC, QUIPS } from './talk.js';
import * as crash from './crash.js';

test('Un estado se confirma recién cuando dura', () => {
  const s = new Settled('musica'); for (let i = 0; i < 8; i++) assert.equal(s.set('calma', 0.1, 0.9), 'musica'); // pasar de canción
  assert.equal(s.set('musica', 0.1, 0.9), 'musica'); assert.equal(s.set('calma', 0.1, 0.9), 'musica', 'la cuenta arranca de nuevo');
  for (let i = 0; i < 10; i++) s.set('calma', 0.1, 0.9); assert.equal(s.v, 'calma'); assert.equal(s.set('alerta', 0.01, 0), 'alerta', 'sin espera, al instante');
});

test('Nova comenta la música de a ratos, contesta a las opciones y no pisa las órdenes', () => {
  let k = 3; const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647, c = new Critic(rnd), said = []; for (let i = 0; i < 3600 * 4; i++) { const x = c.update(1, `tema ${Math.floor(i / 210)}`); if (x) said.push([i, x]); }
  assert.ok(said.length > 40 && said.length < 120, `${said.length} en 4 h`); said.forEach(([t, x], i) => { if (i) { assert.ok(t - said[i - 1][0] >= 100); assert.notEqual(x, said[i - 1][1]); } }); assert.equal(new Set(said.slice(0, MUSIC.length).map((x) => x[1])).size, MUSIC.length); for (let i = 0; i < 500; i++) assert.equal(c.update(1, ''), null);
  const v = new Voice(rnd); for (const q in QUIPS) { let last = ''; for (let i = 0; i < 12; i++) { const x = v.pick(q, 'Chingolo'); assert.ok(x.length < 90 && !/[{}]|\bche\b/i.test(x), x); assert.notEqual(x, last); last = x; } } assert.equal(v.pick('modo', '', true), null); v.update(30); assert.ok(v.pick('modo', '', true));
  const t = new Talk(); t.say('escanear'); assert.ok(!t.remark('hola')); assert.ok(t.remark('hola', 'dato', true)); t.say('lanzar'); assert.equal(t.now.text, 'hola', 'termina la frase'); t.next(); assert.equal(t.now.id, 'lanzar'); t.say('mando', 'orden'); assert.ok(!t.remark('hola', 'dato', true));
});
test('Nova dice cada cosa una vez, y lo viejo cede ante lo nuevo', () => {
  const t = new Talk(); assert.ok(t.say('motor')); assert.ok(!t.say('motor')); assert.equal(t.now.text, LINES.motor[0]);
  t.say('tanque'); assert.equal(t.now.id, 'tanque'); assert.equal(t.queue.length, 0); // cambió el paso
  t.say('mando', 'orden'); t.say('apuntar'); assert.equal(t.now.id, 'mando'); for (const x of LINES.mando) { assert.equal(t.now.text, x); t.update(readTime(x) + 0.1); } assert.equal(t.now.id, 'apuntar'); // las órdenes se leen enteras
  t.next(); t.say('dato-moon', 'dato', FACTS.moon); t.update(99, true); assert.ok(t.on); t.say('viaje'); assert.equal(t.now.id, 'viaje');
  const b = new Talk(t.save()); assert.ok(!b.say('mando', 'orden')); assert.ok(!b.say('no existe'));
  for (const x of [...Object.values(LINES).flat(), ...Object.values(FACTS)]) assert.ok(x.length < 175, x);
});
test('La boca de Nova sigue las letras y se cierra al terminar', () => {
  const at = (t, i) => ({ ...mouthAt(t, (i + 0.5) * speechTime(t) / t.length) }); assert.ok(at('mama', 1).open > 0.9 && at('mama', 0).open === 0); assert.ok(at('Oí', 0).wide < 0.3 && at('Oí', 1).wide > 0.9); assert.equal(at('a. b', 1).open, 0);
  for (const x of Object.values(LINES).flat()) { assert.equal(mouthAt(x, speechTime(x) + 0.01).open, 0); assert.ok(speechTime(x) < readTime(x)); for (let i = 0; i < x.length; i++) { const m = at(x, i); assert.ok(m.open >= 0 && m.open <= 1 && m.wide >= 0 && m.wide <= 1); } } assert.equal(mouthAt('a', -1).open, 0);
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
