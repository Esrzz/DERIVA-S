// Página del banco: elige escenarios, los corre, muestra la tabla y compara con baseline.json.
import { Juego, ceder } from './juego.js';
import { ESCENARIOS, fugas } from './escenarios.js';
import { PRUEBAS } from './pruebas.js';
import { MEJORAS } from './mejoras.js';
import { META, resumir, comparar, serie, diferencia, ocupada } from './estadistica.js';

const $ = (id) => document.getElementById(id), url = new URLSearchParams(location.search);
const num = (x, d = 1) => (x == null ? '—' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const juego = new Juego($('ventana'), { dpr: +url.get('dpr') || 1, calidad: url.get('calidad') || 'alta', real: url.has('real'), lastre: +url.get('lastre') || 0 });
const base = await fetch('./baseline.json', { cache: 'no-store' }).then((r) => (r.ok && /json/.test(r.headers.get('content-type')) ? r.json() : null)).catch(() => null);
let informe = null, abierto = false;

function equipo() {
  const { gl, D } = juego, e = gl.getExtension('WEBGL_debug_renderer_info');
  return { gpu: gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER), navegador: navigator.userAgent.match(/(Chrome|Firefox|Version)\/[\d.]+/)?.[0], lienzo: [D.renderer.domElement.width, D.renderer.domElement.height], calidad: juego.calidad, ritmo: juego.real ? 'pantalla' : 'libre', relojGPU: !!juego.timer };
}
const memoria = () => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10 : null);

async function medir(esc, n = esc.cuadros) {
  const cuadros = [], antes = { ...juego.partes }, heap = () => performance.memory?.usedJSHeapSize || 0; let basura = 0, h = heap(); juego.t = 0; let previo = performance.now();
  for (let i = 0; i < n && !(i && esc.hasta?.(juego)); i++) {
    esc.cada?.(juego, i, n);
    let dt = esc.dt || 1 / 60;
    if (dt === 'real') { const a = performance.now(); dt = Math.min(0.1, (a - previo) / 1000); previo = a; }
    cuadros.push(await juego.cuadro(dt, true));
    const h2 = heap(); basura += Math.max(0, h2 - h); h = h2;
  }
  await juego.terminarConsultas();
  const partes = Object.fromEntries(Object.entries(juego.partes).map(([k, v]) => [k, Math.round((v - antes[k]) / cuadros.length * 100) / 100]).filter(([, v]) => v >= 0.02));
  return { ...resumir(cuadros), basuraKB: Math.round(basura / 1024 / cuadros.length), partes };
}

async function correr(id) {
  const esc = ESCENARIOS[id], t = performance.now();
  if (esc.limpio || !abierto) { await juego.abrir(); abierto = true; }
  const espera = await vacio(20);
  await esc.preparar?.(juego);
  let primero = 0; // lo que cuesta la primera vez (compilar, subir texturas) se informa aparte
  if (!esc.limpio) { for (let i = 0; i < 25; i++) primero = Math.max(primero, (await juego.cuadro(esc.hasta ? 0 : 1 / 60, true)).total); await juego.terminarConsultas(); }
  const r = await medir(esc), { programas, geometrias, texturas } = juego.contadores();
  return { nombre: esc.nombre, segundos: Math.round((performance.now() - t) / 100) / 10, ...r, espera, primerUso: Math.round(primero * 10) / 10, programas, geometrias, texturas, memoriaMB: memoria(), carga: esc.limpio ? Math.round(juego.carga) : undefined, errores: juego.w.errores.splice(0) };
}

/** Costo fijo de esperar a la GPU con un cuadro vacío: está incluido en «cuadro completo» */
async function vacio(n = 60) {
  const { gl } = juego, p = new Uint8Array(4), v = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); v.push(performance.now() - t); await ceder(); }
  return serie(v).mediana;
}

const claves = () => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('deriva.')).sort());

async function todo(ids, conFugas) {
  const antes = claves(), t = performance.now(), escenarios = {};
  informe = { fecha: new Date().toISOString(), escenarios }; ocupado(true);
  try {
    for (const [i, id] of ids.entries()) {
      $('estado').textContent = `${i + 1} de ${ids.length}: ${ESCENARIOS[id].nombre}…`;
      try { escenarios[id] = await correr(id); } catch (e) { console.error(e); escenarios[id] = { nombre: ESCENARIOS[id].nombre, fallo: e.message }; abierto = false; }
      if (!informe.equipo && juego.gl) informe.equipo = equipo();
      dibujar();
    }
    if (conFugas) { $('estado').textContent = 'Buscando fugas…'; try { informe.fugas = await fugas(juego); } catch (e) { informe.fugas = { fallo: e.message }; } }
    if (juego.gl) informe.esperaVacia = await vacio();
  } finally {
    juego.cerrar(); abierto = false;
    informe.segundos = Math.round((performance.now() - t) / 1000); informe.partidaIntacta = claves() === antes;
    dibujar(); ocupado(false);
    $('estado').textContent = `Listo en ${informe.segundos} s.`; document.title = 'Listo · Banco de pruebas';
  }
  return informe;
}

/** Quita elementos de a uno. Alterna tandas cortas con y sin el elemento, mirando al mismo lado, y compara cada par: así el ruido de otros programas pesa poco. */
async function probar(id, cuales = Object.keys(url.has('mejoras') ? MEJORAS : PRUEBAS), pares = 10) {
  const esc = ESCENARIOS[id], filas = [], previa = 2, largo = 6; ocupado(true);
  try {
    await juego.abrir(); abierto = true; await esc.preparar?.(juego); for (let i = 0; i < 40; i++) await juego.cuadro();
    const tanda = async (n) => { for (let i = 0; i < previa; i++) await juego.cuadro(1 / 60); return medir({ cada: (j) => esc.cada?.(j, 0, n) }, largo); };
    const ref = await medir({ cada: esc.cada }, 120);
    for (const nombre of cuales) {
      $('estado').textContent = `Sin ${nombre}…`;
      const prueba = PRUEBAS[nombre] || MEJORAS[nombre], una = await prueba(juego); if (!una) continue;
      for (let i = 0; i < 6; i++) await juego.cuadro(); una(); await juego.terminarConsultas(); // compilar, si hace falta, antes de medir
      const con = [], sin = [];
      for (let k = 0; k < pares; k++) for (const quitar of k % 2 ? [true, false] : [false, true]) { // en espejo, para que girar no favorezca a ninguno
        const volver = quitar && await prueba(juego); (quitar ? sin : con).push(await tanda(pares * 2 * largo)); if (volver) volver();
      }
      const v = (c, k) => c[k]?.mediana ?? c[k], dif = (k) => diferencia(con.map((c) => v(c, k)), sin.map((c) => v(c, k)));
      filas.push({ nombre, total: dif('total'), cpu: dif('cpu'), gpu: dif('gpu'), dibujos: Math.round(dif('dibujos').ms), triangulos: Math.round(dif('triangulos').ms) });
    }
    informe = { escenario: id, equipo: equipo(), referencia: ref, pruebas: filas.sort((x, y) => (y.total?.ms || 0) - (x.total?.ms || 0)) };
    const ms = (d) => (d ? `${num(d.ms, 2)} ± ${num(d.error, 2)}` : '—');
    tabla(['Al quitar…', 'Ahorra (ms)', 'CPU', 'GPU', 'Dibujos', 'Triángulos'], filas.map((f) => [f.nombre, { texto: ms(f.total), clase: f.total && f.total.ms > 2 * f.total.error ? 'bien' : '' }, ms(f.cpu), ms(f.gpu), f.dibujos, num(f.triangulos, 0)]), [['En verde, lo que supera el doble del error. El resto es ruido o no se nota.']]);
    $('estado').textContent = `${esc.nombre}: ${num(ref.total.mediana, 2)} ms completos.`;
  } finally { juego.cerrar(); abierto = false; ocupado(false); }
  return informe;
}

// -------------------------------------------------------------- pantalla
function ocupado(si) { $('correr').disabled = $('probar').disabled = si; $('exportar').disabled = si || !informe; $('guardar').disabled = si || !informe?.escenarios; }
const celda = (x) => { const td = document.createElement('td'); if (x instanceof Node) td.append(x); else { td.textContent = x?.texto ?? x; if (x?.clase) td.className = x.clase; } return td; };
function tabla(titulos, filas, extra = []) {
  const t = document.createElement('table'), h = t.createTHead().insertRow();
  for (const x of titulos) { const th = document.createElement('th'); th.textContent = x; h.append(th); }
  const b = t.createTBody(); for (const f of filas) b.insertRow().append(...f.map(celda));
  $('salida').replaceChildren(t, ...extra.filter(Boolean).map(([texto, clase]) => { const p = document.createElement('p'); p.textContent = texto; p.className = clase || ''; return p; }));
}
function dibujar() {
  const filas = Object.entries(informe.escenarios).map(([id, r]) => {
    if (r.fallo) return [r.nombre, { texto: `Falló: ${r.fallo}`, clase: 'mal izq' }];
    const c = comparar(r, base?.escenarios?.[id]), txt = (l) => l.map((x) => `${x.que} ${num(x.antes)} → ${num(x.ahora)}`).join('; ');
    return [r.nombre, { texto: r.aprobado ? 'Aprobado' : 'No aprobado', clase: r.aprobado ? 'bien' : 'mal' }, num(r.total.mediana), num(r.total.p95), num(r.total.p99), num(r.total.max), num(r.cpu.mediana), num(r.gpu?.mediana), `${r.sobre5} / ${r.sobre16}`, r.cuadros, r.dibujos, num(r.triangulos / 1e6, 2), `${r.programas} / ${r.geometrias} / ${r.texturas}`, r.memoriaMB ?? '—', num(r.primerUso),
      { texto: r.picos.slice(0, 2).map((p) => `${num(p.total)} ms a los ${num(p.t)} s${p.nuevos ? ` (${p.nuevos})` : ''}`).join('; ') + (r.errores.length ? ` · Errores: ${r.errores.join(', ')}` : ''), clase: 'izq' },
      !base?.escenarios?.[id] ? 'Sin base' : c.peor.length ? { texto: `Regresión: ${txt(c.peor)}`, clase: 'mal izq' } : c.mejor.length ? { texto: `Mejor: ${txt(c.mejor)}`, clase: 'bien izq' } : 'Igual'];
  });
  const e = informe.equipo, b = base?.equipo, f = informe.fugas, otro = ocupada(informe.escenarios), distinto = e && b && ['gpu', 'lienzo', 'calidad', 'ritmo'].some((k) => String(e[k]) !== String(b[k]));
  tabla(['Escenario', `Meta (${META.mediana} ms, máx. ${num(META.maximo)})`, 'Mediana', 'p95', 'p99', 'Máximo', 'CPU', 'GPU', 'Sobre 5 / 16,7 ms', 'Cuadros', 'Dibujos', 'Mill. triáng.', 'Progr. / geom. / text.', 'Memoria MB', 'Primer uso', 'Peores cuadros', 'Contra la base'], filas, [
    e && [`${e.gpu} · ${e.navegador} · lienzo ${e.lienzo.join('×')} · calidad ${e.calidad}${e.relojGPU ? '' : ' · sin reloj de GPU: la columna GPU es la espera de readPixels'}`],
    informe.esperaVacia != null && [`Cada cuadro completo incluye ${num(informe.esperaVacia, 2)} ms de espera fija para sincronizar con la GPU.`],
    otro && ['La GPU estaba ocupada por otro programa durante la corrida: los tiempos no valen.', 'mal'],
    distinto && ['La base se midió en otro equipo o con otra configuración: la comparación no vale.', 'mal'],
    f && [f.fallo ? `Fugas: falló, ${f.fallo}` : f.crece.length ? `Posible fuga: ${f.crece.join(', ')} crece al repetir` : 'Sin fugas al repetir el recorrido', f.fallo || f.crece.length ? 'mal' : 'bien'], f?.vueltas && [f.vueltas.map((v, i) => `Vuelta ${i + 1}: ${v.programas} programas, ${v.geometrias} geometrías, ${v.texturas} texturas, ${v.memoriaMB} MB`).join(' · ')],
    informe.partidaIntacta === false && ['La partida guardada cambió durante la corrida: hay otra pestaña del juego abierta.'],
  ]);
}

$('cual').append(new Option('Todos los escenarios', 'todo'), ...Object.entries(ESCENARIOS).map(([id, e]) => new Option(e.nombre, id)), new Option('Solo buscar fugas', 'fugas'));
const lanzar = (v) => (v === 'todo' ? todo(Object.keys(ESCENARIOS), true) : v === 'fugas' ? juego.abrir().then(() => { abierto = true; return todo([], true); }) : todo(v.split(',').filter((x) => ESCENARIOS[x]), false));
$('correr').onclick = () => lanzar($('cual').value);
$('probar').onclick = () => probar(ESCENARIOS[$('cual').value] ? $('cual').value : 'tierra');
$('exportar').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(informe, null, 1)], { type: 'application/json' })); a.download = 'bench.json'; a.click(); URL.revokeObjectURL(a.href); };
$('guardar').onclick = async () => { $('estado').textContent = await fetch('http://127.0.0.1:5199', { method: 'POST', body: JSON.stringify(informe) }).then((r) => r.text()).catch(() => 'Primero ejecutá «npm run bench -- recibir» en la carpeta del juego.'); };
window.banco = { juego, lanzar, probar, medir, correr, PRUEBAS, MEJORAS, ESCENARIOS, get informe() { return informe; } };
if (url.get('probar')) { $('cual').value = url.get('probar'); probar(url.get('probar')); } else if (url.get('escenario')) { $('cual').value = url.get('escenario').split(',')[0]; lanzar(url.get('escenario')); }
