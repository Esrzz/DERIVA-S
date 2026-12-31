import test from 'node:test'; import assert from 'node:assert/strict';
import { Chat, clean, doubt, failText, TOOLS, unproven } from './chat.js'; import { makeTools, placeOf, plain } from './novaTools.js'; import { handle, readKeys, tidy } from '../server/nova.js';
const use = (name, args, id = 'c1') => ({ content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }), say = (content) => ({ content });
/** Nova con respuestas escritas de antemano */
const nova = (script, run = () => ({})) => { const seen = [], c = new Chat({ ask: async (b) => { seen.push(structuredClone(b)); const m = script.shift(); if (m instanceof Error) throw m; return m; }, run, card: () => 'ficha' }); c.seen = seen; return c; };

test('Nova encadena consultas y contesta con lo que dijo el juego', async () => {
  const c = nova([use('distancia', { lugar: 'Alpha Centauri' }), use('nave', {}, 'c2'), say('Estás a **4,3 años luz**.')], (n) => ({ n, d: '4,32 años luz' })); assert.equal(await c.send('¿a cuánto estoy?'), 'Estás a 4,3 años luz.');
  assert.deepEqual(c.seen[2].messages.map((m) => m.role), ['user', 'assistant', 'tool', 'assistant', 'tool']); assert.equal(c.seen[2].messages[2].content, '{"n":"distancia","d":"4,32 años luz"}'); assert.equal(c.busy, false); assert.equal(c.log.length, 2);
  const loop = nova(Array.from({ length: 9 }, () => use('nave', {}))); assert.equal(await loop.send('hola'), failText('falla')); assert.equal(loop.seen.length, 6); assert.equal(loop.seen[5].last, true);
});
test('lo importante espera el sí, y el enlace sale de una búsqueda real', async () => {
  const played = [], g = { search: async () => [{ id: 'PL1234567890123', tipo: 'lista', titulo: 'Rock <nacional>', canal: 'x' }], saved: () => [{ id: 'PLmia4567890123', tipo: 'lista', titulo: 'Mañana' }], play: (l) => played.push(l) };
  const c = nova([use('proponer_musica', { que: 'PLinventada00000' }), use('buscar_musica', { busqueda: 'rock' }), use('proponer_musica', { que: 'PL1234567890123' }), say('Esta va bien: https://youtu.be/falso ¿La pongo?')]); c.run = makeTools(g, (o) => c.propose(o));
  assert.equal(await c.send('poné rock'), 'Esta va bien: ¿La pongo?'); assert.match(c.seen[1].messages[2].content, /error/); assert.equal(c.link, 'https://www.youtube.com/playlist?list=PL1234567890123'); assert.equal(played.length, 0);
  assert.equal(await c.send('dale'), 'Ahí va «Rock <nacional>».'); assert.deepEqual(played, ['https://www.youtube.com/playlist?list=PL1234567890123']); assert.equal(c.accept(), null); assert.equal(c.seen.length, 4);
  await c.run('proponer_musica', { que: 'manana' }); assert.match(c.offer.link, /PLmia/); assert.match(await c.send('no, gracias'), /lo dejamos/); assert.equal(c.offer, null); assert.equal(played.length, 1);
  c.propose({ text: 'x', go: () => 'mal' }); c.ask = async () => say('ok'); assert.equal(await c.send('y dónde queda Marte?'), 'ok'); assert.equal(c.offer, null); // seguir hablando no es aceptar
});
test('viajar y maniobrar respetan lo que el juego deja, también al aceptar', async () => {
  let no = 'Se hace a mano', did = 0, offer = null; const run = makeTools({ find: (q) => (q.includes('marte') ? [{ get: () => ({ name: 'Marte' }) }] : []), cannot: () => no, go: () => { did++; return 'Rumbo a Marte'; }, distance: () => ({}) }, (o) => { offer = o; });
  assert.deepEqual(run('viajar', { lugar: 'Marte' }), { error: 'Se hace a mano' }); assert.equal(offer, null); no = ''; run('viajar', { lugar: 'marte' }); assert.equal(did, 0); no = 'Ya están ahí'; assert.equal(offer.go(), 'Ya están ahí'); assert.equal(did, 0); no = ''; assert.equal(offer.go(), 'Rumbo a Marte');
  assert.match(run('distancia', { lugar: 'zzz' }).error, /No encuentro/); assert.match(run('constructor', {}).error, /No existe/); const names = TOOLS.map((t) => t.function.name); for (const n of names) assert.ok(!/No existe/.test(await Promise.resolve().then(() => run(n, {})).then((r) => r?.error || '', () => ''))); assert.ok(!names.some((n) => /tubo|constru|sala|llamar|repar|escan|mandar/.test(n)));
  const seen = []; placeOf((q) => (seen.push(q), []), 'Alpha Centauri'); assert.equal(seen[0], 'rigil kentaurus'); assert.equal(plain('Próxima'), 'proxima');
});
test('no deja pasar números inventados ni propuestas sin botón', async () => {
  assert.deepEqual(unproven('Son 4,3 años luz y 12 días', '{"d":"4,32 años luz"}'), ['12']); assert.deepEqual(unproven('Tenés 2 opciones', ''), []);
  const c = nova([say('Júpiter está a 34,5 millones de kilómetros.'), use('distancia', { lugar: 'Júpiter' }), say('Está a 4,1 UA.')], () => ({ distancia: '4,1 UA' })); assert.equal(await c.send('¿y Júpiter?'), 'Está a 4,1 UA.'); assert.equal(c.seen[1].must, true); assert.equal(c.seen[2].must, false); assert.equal(c.log.length, 2);
  assert.ok(doubt('Te propongo ir. ¿Querés que arranquemos?', { asked: 'llevame a la Luna' })); assert.equal(doubt('¿Querés que arranquemos?', { asked: 'llevame a la Luna', offer: {} }), ''); assert.equal(doubt('Todo bien por acá.', { asked: 'hola' }), '');
});
test('fallas, partida nueva y textos', async () => {
  const c = nova([Object.assign(new Error(), { code: 'claves' })]); assert.match(await c.send('hola'), /claves/); assert.equal(c.busy, false);
  let free; const d = new Chat({ ask: () => new Promise((r) => { free = r; }), run: null, card: () => '' }), w = d.send('hola'); assert.equal(await d.send('otra'), null); d.load(); free(say('tarde')); assert.equal(await w, null); assert.equal(d.log.length, 0);
  d.load([{ who: 'vos', text: 'a' }, null, { who: 'x' }]); assert.equal(d.log.length, 1); assert.equal(clean('<think>a</think># Hola [acá](https://x.y) (**)'), 'Hola acá (**)'); assert.ok(clean('palabra '.repeat(200)).length <= 700);
});
test('el servicio guarda las claves, ignora instrucciones ajenas y traduce errores', async () => {
  const req = (path, body, origin = 'http://localhost:5173', method = 'POST') => new Request(`http://localhost:5173${path}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), env = { CLOUDFLARE_CUENTA: 'cta', CLOUDFLARE_CLAVE: 'secreta', YOUTUBE_CLAVE: 'yt' }, msg = { messages: [{ role: 'user', content: 'hola' }], card: 'F' };
  let sent; const ok = (o, status = 200) => async (u, i) => { sent = { u: String(u), i }; return Response.json(o, { status }); }, code = async (r) => [r.status, (await r.json()).error];
  assert.equal(await handle(req('/otra', {}), env), null); assert.equal((await handle(req('/api/nova', msg, 'http://malo.com'), env)).status, 403); assert.equal((await handle(req('/api/nova', msg, 'http://localhost:5173', 'GET'), env)).status, 405); assert.deepEqual(await code(await handle(req('/api/nova', msg), {})), [503, 'claves']);
  const r = await handle(req('/api/nova', { ...msg, model: 'caro' }), env, ok({ choices: [{ message: { content: 'Hola' } }] })), t = await r.text(); assert.deepEqual(JSON.parse(t), { content: 'Hola', tool_calls: [] }); const b = JSON.parse(sent.i.body); assert.match(sent.u, /accounts\/cta\/ai\/v1\/chat\/completions$/); assert.match(b.model, /gemma/); assert.equal(b.messages[0].role, 'system'); assert.equal(b.tools.length, TOOLS.length);
  assert.equal(tidy([{ role: 'system', content: 'x' }]), null); assert.deepEqual(await code(await handle(req('/api/nova', msg), env, ok({ errors: [{ code: 3036 }] }, 429))), [429, 'cupo']); assert.deepEqual(await code(await handle(req('/api/nova', msg), env, ok({ errors: [{ code: 3040 }] }, 429))), [429, 'lleno']); assert.deepEqual(await code(await handle(req('/api/nova', msg), env, ok({}, 401))), [502, 'clave']);
  const s = ok({ items: [{ id: { playlistId: 'PL1234567890123' }, snippet: { title: 'Soda &amp; más', channelTitle: 'c' } }, { id: {}, snippet: {} }] }), m = await (await handle(req('/api/musica', { q: 'soda', tipo: 'lista' }), env, s)).json(); assert.deepEqual(m.list, [{ id: 'PL1234567890123', tipo: 'lista', titulo: 'Soda & más', canal: 'c' }]); assert.ok(!sent.u.includes('yt&') && !sent.u.includes('=yt')); assert.equal(sent.i.headers['X-Goog-Api-Key'], 'yt');
  sent = null; await handle(req('/api/musica', { q: 'Soda', tipo: 'lista' }), env, s); assert.equal(sent, null); assert.deepEqual(readKeys('# x\r\nCLOUDFLARE_CLAVE = "abc" \r\nYOUTUBE_CLAVE=   # de Google\r\n'), { CLOUDFLARE_CLAVE: 'abc' });
});
