// Entrada para Cloudflare: atiende /api/* y deja el resto a los archivos de dist (ver wrangler.jsonc).
// Las claves van como secretos del Worker, con los mismos nombres que en claves.txt.
import { handle } from './nova.js';

export default {
  async fetch(request, env) {
    if (env.TOPE && request.method === 'POST') { // pedidos por minuto y por conexión: un mensaje a Nova usa entre 1 y 8
      const { success } = await env.TOPE.limit({ key: request.headers.get('cf-connecting-ip') || 'x' }); if (!success) return Response.json({ error: 'lleno' }, { status: 429 });
    }
    return (await handle(request, env)) || Response.json({ error: 'falla' }, { status: 404 });
  },
};
