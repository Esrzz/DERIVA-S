// «Quitar algo y volver a medir»: cada prueba cambia objetos en memoria y devuelve cómo deshacerlo.
const oculto = (...objetos) => { const v = objetos.filter(Boolean).flatMap((o) => { const l = []; o.traverse((x) => l.push([x, x.layers.mask])); return l; }); for (const [x] of v) x.layers.mask = 0; return () => { for (const [x, m] of v) x.layers.mask = m; }; };
const cielo = (D) => D.deep.group.parent.children; // [galaxia, Grupo Local, granos, estrellas, nebulosas]
const ajuste = (k) => ({ D }) => { const s = D.prefs.show, v = s[k]; s[k] = false; return () => { s[k] = v; }; };
const celdas = (D) => [...D.terrain.nodes.values()].filter((n) => n.mesh);

export const PRUEBAS = {
  'terreno (GPU)': ({ D }) => { const m = D.terrain.material; if (!m) return null; m.visible = false; return () => { m.visible = true; }; },
  piedras: ({ D }) => { const v = celdas(D).map((n) => n.stones).filter(Boolean); return v.length ? oculto(...v) : null; },
  'sombreado del terreno': ({ D }) => { // misma malla, color plano
    const m = D.terrain.material; if (!m) return null; const f = m.fragmentShader;
    const poner = (s) => { m.fragmentShader = s; m.needsUpdate = true; };
    poner('#include <common>\n#include <logdepthbuf_pars_fragment>\nvoid main() {\n#include <logdepthbuf_fragment>\ngl_FragColor = vec4(0.3, 0.3, 0.3, 1.0); }'); return () => poner(f);
  },
  'cielo (atmósferas)': ({ D }) => oculto(...(D.active?.bodies || []).map((b) => b.atmo)),
  'mallas de astros': ({ D }) => oculto(...(D.active?.bodies || []).map((b) => b.mesh)),
  estrellas: ({ D }) => oculto(cielo(D)[3]),
  'granos de la galaxia': ({ D }) => oculto(cielo(D)[2]),
  'cálculo de la galaxia': ({ D }) => { const f = D.galaxy.render; D.galaxy.render = () => {}; return () => { D.galaxy.render = f; }; },
  'Grupo Local (dibujo)': ({ D }) => oculto(cielo(D)[1]),
  'nebulosas y cúmulos': ajuste('deep'), asteroides: ajuste('small'), órbitas: ajuste('orbits'), etiquetas: ajuste('labels'),
  nave: ({ D }) => oculto(D.ship.mesh), base: ({ D }) => (D.base.visible ? oculto(D.base) : null),
  'estrella más cercana': ({ D }) => { const f = D.cat.nearest, r = D.cat.nearest(D.ship.pos.toLy({})); D.cat.nearest = () => r; return () => { D.cat.nearest = f; }; },
  'mitad de resolución': ({ D }) => { const r = D.renderer, p = r.getPixelRatio(); r.setPixelRatio(p / 2); return () => r.setPixelRatio(p); },
};
