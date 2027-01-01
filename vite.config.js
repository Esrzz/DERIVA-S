// En desarrollo, Vite atiende también a Nova (server/nova.js). Las claves se leen de un archivo fuera del proyecto y nunca llegan al navegador.
import { readFile } from 'node:fs/promises'; import { homedir } from 'node:os'; import { join } from 'node:path';
import { handle, readKeys } from './server/nova.js';

const FILE = process.env.DERIVA_CLAVES || join(homedir(), '.deriva', 'claves.txt');
async function serve(req, res, next) {
  if (!req.url.startsWith('/api/')) return next();
  try {
    let size = 0; const parts = []; for await (const c of req) { if ((size += c.length) > 200000) { res.statusCode = 413; return res.end('{}'); } parts.push(c); }
    const r = await handle(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: { origin: req.headers.origin || '', 'content-type': req.headers['content-type'] || '' }, ...(req.method === 'POST' ? { body: Buffer.concat(parts) } : {}) }), readKeys(await readFile(FILE, 'utf8').catch(() => '')));
    if (!r) return next(); res.statusCode = r.status; res.setHeader('Content-Type', 'application/json'); res.end(await r.text());
  } catch { res.statusCode = 500; res.end('{"error":"falla"}'); }
}
// Los .wav de src/musica que tienen copia .m4a no se publican: pesan más de lo que acepta Cloudflare y el juego usa la copia.
const noWav = { name: 'sin-wav', apply: 'build', generateBundle(_, out) { const base = (f) => f.replace(/-[\w-]{8}\.\w+$/, ''), files = Object.keys(out); for (const f of files) if (f.endsWith('.wav') && files.some((m) => m.endsWith('.m4a') && base(m) === base(f))) delete out[f]; } };
export default { plugins: [noWav, { name: 'nova', configureServer: (s) => { s.middlewares.use(serve); }, configurePreviewServer: (s) => { s.middlewares.use(serve); } }] };
