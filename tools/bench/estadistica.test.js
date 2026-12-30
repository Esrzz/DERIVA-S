import test from 'node:test';
import assert from 'node:assert/strict';
import { resumir, comparar, percentil, diferencia } from './estadistica.js';

const corrida = (ms, pico) => ({ ...resumir(Array.from({ length: 100 }, (_, i) => ({ t: i / 60, total: i === 50 ? pico : ms, cpu: ms / 2, gpu: ms / 2, dibujos: 100, triangulos: 1e6 }))), programas: 10, geometrias: 50, texturas: 8 });

test('banco: percentiles y meta', () => {
  assert.equal(percentil([1, 2, 3], 0.5), 2);
  assert.equal(corrida(4, 10).aprobado, true);
  assert.equal(corrida(6, 10).aprobado, false);
  const lento = corrida(4, 30);
  assert.equal(lento.aprobado, false); assert.equal(lento.sobre16, 1); assert.equal(lento.picos[0].total, 30);
});
test('banco: detecta una regresión y no confunde el ruido', () => {
  assert.equal(comparar(corrida(4.2, 10), corrida(4, 10)).peor.length, 0);
  assert.deepEqual(comparar(corrida(6, 10), corrida(4, 10)).peor.map((x) => x.que), ['mediana', 'p95', 'CPU', 'GPU']);
  assert.ok(comparar(corrida(4, 10), corrida(6, 10)).mejor.length);
});
test('banco: la diferencia por pares descuenta la deriva', () => {
  const con = [10, 11, 12, 13, 14, 15], d = diferencia(con, con.map((x) => x - 2));
  assert.deepEqual(d, { ms: 2, error: 0 });
  assert.equal(diferencia([], []), null);
});
