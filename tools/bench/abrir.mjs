// npm run bench                       abre el banco (y levanta Vite si no estaba)
// npm run bench -- ver                solo muestra la dirección
// npm run bench -- recibir            espera a que se toque «Guardar como base» en la página y escribe baseline.json
// npm run bench -- base archivo.json  lo mismo, desde un informe exportado
// Las dos rechazan una corrida con la placa de video ocupada, salvo que se agregue «igual» al final
import { exec } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer as servidor } from 'node:http';
import { ocupada } from './estadistica.js';

const ORIGEN = 'http://localhost:5173', URL_BANCO = `${ORIGEN}/tools/bench/`, [orden, archivo] = process.argv.slice(2), igual = process.argv.includes('igual');
function guardar(texto) {
  const r = JSON.parse(texto), e = Object.values(r.escenarios || {});
  if (!e.length) throw new Error('No es un informe del banco');
  if (e.some((x) => x.fallo)) throw new Error('El informe tiene escenarios que fallaron');
  if (ocupada(r.escenarios) && !igual) throw new Error('La placa de video estaba ocupada durante la corrida. Repetila, o agregá «igual» al comando para guardarla de todos modos');
  writeFileSync(new URL('baseline.json', import.meta.url), `${JSON.stringify(r, null, 1)}\n`);
  return `Base guardada con ${e.length} escenarios.`;
}
if (orden === 'base') console.log(guardar(readFileSync(archivo, 'utf8')));
else if (orden === 'recibir') {
  const s = servidor((q, r) => {
    if (q.method !== 'POST' || q.headers.origin !== ORIGEN) { r.writeHead(403).end(); return; }
    let t = ''; q.setEncoding('utf8').on('data', (d) => { t += d; }).on('end', () => {
      let m, ok = true; try { m = guardar(t); } catch (e) { m = e.message; ok = false; }
      r.writeHead(ok ? 200 : 400, { 'Access-Control-Allow-Origin': ORIGEN, 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' }).end(m);
      console.log(m); if (ok) s.close();
    });
  }).listen(5199, '127.0.0.1', () => console.log('Esperando el informe: tocá «Guardar como base» en la página (Ctrl+C para cancelar).'));
} else {
  const activo = await fetch(URL_BANCO).then(async (r) => (await r.text()).includes('Banco de pruebas de DERIVA')).catch(() => false);
  if (!activo && orden !== 'ver') { const { createServer } = await import('vite'), s = await createServer({ server: { port: 5173, strictPort: true } }); await s.listen(); }
  console.log(`Banco de pruebas: ${URL_BANCO}\nCorrida completa: ${URL_BANCO}?escenario=todo${activo ? '' : orden === 'ver' ? '\nEl servidor no está activo: npm run dev' : '\nCtrl+C para terminar'}`);
  if (orden !== 'ver') exec(process.platform === 'win32' ? `start "" "${URL_BANCO}"` : `${process.platform === 'darwin' ? 'open' : 'xdg-open'} "${URL_BANCO}"`);
}
