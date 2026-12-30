// Cuentas del banco de pruebas: resumen de una corrida y comparación contra la base. Sin navegador: también corre en `npm test`.
export const META = { mediana: 5, maximo: 16.7 }; // ms por cuadro
export const ocupada = (escenarios) => Object.values(escenarios).some((r) => r.espera > 1.5); // un cuadro vacío tarda unos 0,3 ms: si tarda más, otro programa usa la placa

const red = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
export function percentil(lista, p) {
  if (!lista.length) return null;
  const v = [...lista].sort((a, b) => a - b), i = (v.length - 1) * p, a = Math.floor(i);
  return v[a] + (v[Math.min(a + 1, v.length - 1)] - v[a]) * (i - a);
}
export const serie = (lista) => ({ mediana: red(percentil(lista, 0.5)), p95: red(percentil(lista, 0.95)), p99: red(percentil(lista, 0.99)), max: red(percentil(lista, 1)) });

/** Cuánto baja de `con` a `sin`, medidos en pares seguidos: mediana de las diferencias y su error */
export function diferencia(con, sin) {
  const d = con.map((x, i) => x - sin[i]).filter(Number.isFinite); if (!d.length) return null;
  const ms = percentil(d, 0.5);
  return { ms: red(ms), error: red(1.86 * percentil(d.map((x) => Math.abs(x - ms)), 0.5) / Math.sqrt(d.length)) }; // 1,86 = 1,4826 · 1,2533
}

/** cuadros: [{ t, total, cpu, gpu, dibujos, triangulos, nuevos }] */
export function resumir(cuadros) {
  const de = (k) => cuadros.map((c) => c[k]).filter((x) => x != null), total = de('total');
  const r = {
    cuadros: cuadros.length, total: serie(total), cpu: serie(de('cpu')), gpu: de('gpu').length ? serie(de('gpu')) : null,
    sobre5: total.filter((x) => x > META.mediana).length, sobre16: total.filter((x) => x > META.maximo).length,
    dibujos: Math.round(percentil(de('dibujos'), 0.5) || 0), triangulos: Math.round(percentil(de('triangulos'), 0.5) || 0),
    // Los cinco peores, con lo que apareció por primera vez en ese cuadro
    picos: [...cuadros].sort((a, b) => b.total - a.total).slice(0, 5).map((c) => ({ t: red(c.t), total: red(c.total), cpu: red(c.cpu), gpu: red(c.gpu), nuevos: c.nuevos || '' })),
  };
  r.aprobado = r.total.mediana <= META.mediana && r.sobre16 === 0;
  return r;
}

// Un aumento cuenta solo si supera las dos cosas: la proporción y el mínimo absoluto (el ruido normal entre corridas)
const REGLAS = [
  ['mediana', (r) => r.total?.mediana, 1.15, 0.4], ['p95', (r) => r.total?.p95, 1.3, 1.5], ['CPU', (r) => r.cpu?.mediana, 1.2, 0.4], ['GPU', (r) => r.gpu?.mediana, 1.2, 0.4],
  ['cuadros sobre 16,7 ms', (r) => r.sobre16, 1.5, 2], ['dibujos', (r) => r.dibujos, 1.1, 5], ['triángulos', (r) => r.triangulos, 1.1, 20000],
  ['programas', (r) => r.programas, 1, 0], ['geometrías', (r) => r.geometrias, 1.15, 15], ['texturas', (r) => r.texturas, 1, 1],
];
export function comparar(actual, base) {
  const peor = [], mejor = [];
  if (base) for (const [que, leer, factor, minimo] of REGLAS) {
    const a = leer(actual), b = leer(base);
    if (a == null || b == null) continue;
    if (a > b * factor && a - b > minimo) peor.push({ que, antes: b, ahora: a });
    if (b > a * factor && b - a > minimo) mejor.push({ que, antes: b, ahora: a });
  }
  return { peor, mejor };
}
