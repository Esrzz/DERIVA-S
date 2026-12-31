// Servicio de Nova: guarda las claves y habla con la IA y con YouTube. Usa solo Request, Response y fetch, así que sirve igual en Vite (vite.config.js) y en un Worker de Cloudflare.
// Antes de publicarlo hace falta un tope de mensajes por jugador.
import { PERSONA, TOOLS } from '../src/chat.js';

export const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const BIG = 60000, reply = (o, status = 200) => Response.json(o, { status, headers: { 'Cache-Control': 'no-store' } }), no = (error, status) => reply({ error }, status);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
/** Solo pasan los campos conocidos, con largo acotado: el navegador no puede cambiar las instrucciones ni el modelo */
export function tidy(list) {
  if (!Array.isArray(list) || !list.length || list.length > 60) return null; const out = [];
  for (const m of list) {
    if (m?.role === 'user') out.push({ role: 'user', content: str(m.content, 1000) });
    else if (m?.role === 'tool') out.push({ role: 'tool', tool_call_id: str(m.tool_call_id, 100), content: str(m.content, 4000) });
    else if (m?.role === 'assistant') { const calls = Array.isArray(m.tool_calls) ? m.tool_calls.slice(0, 8).map((c) => ({ id: str(c?.id, 100), type: 'function', function: { name: str(c?.function?.name, 50), arguments: str(c?.function?.arguments, 1000) } })) : []; out.push({ role: 'assistant', content: str(m.content, 1000), ...(calls.length ? { tool_calls: calls } : {}) }); } else return null;
  }
  return out;
}
async function think(body, env, fetch) {
  const messages = tidy(body.messages); if (!messages) return no('falla', 400); if (!env.CLOUDFLARE_CLAVE || !(env.CLOUDFLARE_CUENTA || env.IA_URL)) return no('claves', 503);
  const model = env.IA_MODELO || MODEL, url = env.IA_URL || `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_CUENTA)}/ai/v1/chat/completions`;
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${env.CLOUDFLARE_CLAVE}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(50000),
    body: JSON.stringify({ model, messages: [{ role: 'system', content: `${PERSONA}\n\nFicha del momento (datos del juego):\n${str(body.card, 4000)}` }, ...messages], ...(body.last ? {} : { tools: TOOLS, ...(body.must ? { tool_choice: 'required' } : {}) }), max_completion_tokens: 2000, temperature: 0.4, ...(/gemma/.test(model) ? { chat_template_kwargs: { enable_thinking: true } } : {}) }) });
  if (!r.ok) { const t = await r.text().catch(() => ''); return r.status === 429 ? no(/3036|daily free allocation/i.test(t) ? 'cupo' : 'lleno', 429) : r.status === 401 || r.status === 403 ? no('clave', 502) : no('falla', 502); }
  const m = (await r.json())?.choices?.[0]?.message; return m ? reply({ content: m.content || '', tool_calls: m.tool_calls || [] }) : no('falla', 502);
}
const cache = new Map(), CODES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }, text = (t) => str(t, 120).replace(/&(amp|lt|gt|quot|#39);/g, (_, c) => CODES[c]);
/** Hasta 5 resultados reales de YouTube. Las búsquedas repetidas no gastan cupo */
async function search(body, env, fetch) {
  const q = str(body.q, 100).trim(), kind = body.tipo === 'tema' ? 'video' : 'playlist'; if (!q) return no('falla', 400); if (!env.YOUTUBE_CLAVE) return no('claves', 503);
  const key = `${kind}|${q.toLowerCase()}`; if (cache.has(key)) return reply({ list: cache.get(key) });
  const u = new URL('https://www.googleapis.com/youtube/v3/search'); u.search = new URLSearchParams({ part: 'snippet', type: kind, maxResults: '5', q, relevanceLanguage: 'es', safeSearch: 'moderate', ...(kind === 'video' ? { videoEmbeddable: 'true' } : {}) });
  const r = await fetch(u, { headers: { 'X-Goog-Api-Key': env.YOUTUBE_CLAVE }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) { const t = await r.text().catch(() => ''); return no(/quota|rateLimit/i.test(t) || r.status === 429 ? 'cupo' : r.status === 400 || r.status === 403 ? 'clave' : 'falla', 502); }
  const list = ((await r.json()).items || []).map((x) => ({ id: x.id?.playlistId || x.id?.videoId, tipo: kind === 'video' ? 'tema' : 'lista', titulo: text(x.snippet?.title), canal: text(x.snippet?.channelTitle) })).filter((x) => /^[\w-]{11,64}$/.test(x.id || ''));
  if (cache.size > 300) cache.delete(cache.keys().next().value); cache.set(key, list); return reply({ list });
}
/** Atiende /api/nova y /api/musica. Devuelve null si el pedido no es para acá */
export async function handle(request, env, fetch = globalThis.fetch) {
  const url = new URL(request.url), run = { '/api/nova': think, '/api/musica': search }[url.pathname]; if (!run) return null; if (request.method !== 'POST') return no('falla', 405);
  let from = ''; try { from = new URL(request.headers.get('origin')).host; } catch { /* sin origen no pasa */ } if (from !== url.host || !/^application\/json/.test(request.headers.get('content-type') || '')) return no('falla', 403); // otra página no puede gastar el cupo
  const raw = await request.text(); if (raw.length > BIG) return no('falla', 413); let body; try { body = JSON.parse(raw); } catch { return no('falla', 400); } if (!body || typeof body !== 'object') return no('falla', 400);
  try { return await run(body, env, fetch); } catch { return no('red', 502); }
}
/** Líneas NOMBRE=valor → objeto. Ignora comentarios y vacíos */
export function readKeys(file) { const o = {}; for (const l of String(file).split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); const v = m?.[2].replace(/(^|\s+)#.*$/, '').replace(/^["']|["']$/g, ''); if (v) o[m[1]] = v; } return o; }
