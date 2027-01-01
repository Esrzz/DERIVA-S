// Aviso de versión nueva: mira cada tanto si el sitio ya sirve otro programa que el que está abierto. Solo en la versión publicada.

/** Programa principal que nombra una página publicada; '' si no hay ninguno */
export const bundleOf = (html) => String(html || '').match(/\/assets\/index-[\w-]+\.js/)?.[0] || '';
/** own: ruta del programa abierto · found(): se llama una sola vez, cuando hay otro · get: para pedir la página */
export function watchVersion(own, found, { every = 3 * 60000, get = (u, o) => fetch(u, o) } = {}) {
  let done = false, seen = '';
  const check = async () => {
    if (done) return;
    try {
      const r = await get(`/?v=${Date.now()}`, { cache: 'no-store' }), now = r.ok ? bundleOf(await r.text()) : '';
      if (done || !now || now === own) { seen = ''; return; }
      if (now !== seen) { seen = now; return; } // recién publicado, el sitio puede alternar: tiene que repetirse
      done = true; clearInterval(timer); found();
    } catch { /* sin internet: se vuelve a probar */ }
  };
  const timer = setInterval(check, every); timer.unref?.(); return check;
}
