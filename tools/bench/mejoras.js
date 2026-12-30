// Mejoras propuestas, aplicadas en memoria para medir cuánto ahorran antes de tocar src/ (?probar=tierra&mejoras).
// Dependen del código actual: borrar cada una cuando se implemente.
import * as THREE from 'three';

const todas = (l) => () => l.forEach((f) => f());
const montadas = (D) => [...D.terrain.nodes.values()].filter((n) => n.mesh);
const cambiar = (o, k, v) => { const previo = o[k]; o[k] = v; return () => { o[k] = previo; }; };
const sombreado = (m, f) => { const v = m.vertexShader, g = m.fragmentShader; f(m); m.needsUpdate = true; return () => { m.vertexShader = v; m.fragmentShader = g; m.needsUpdate = true; }; };
const atmosferas = (D) => D.active.bodies.filter((b) => b.atmo).map((b) => b.atmo);

// Sin escribir la profundidad en cada píxel, la placa descarta lo tapado antes de sombrearlo
const VZ = '#include <logdepthbuf_vertex>\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n gl_Position.z = (log2(max(1e-6, 1.0 + gl_Position.w)) * logDepthBufFC - 1.0) * gl_Position.w;\n#endif';
const porVertice = (m) => sombreado(m, () => {
  m.vertexShader = m.vertexShader.replace('#include <logdepthbuf_vertex>', VZ).replace('#include <logdepthbuf_pars_vertex>', '#include <logdepthbuf_pars_vertex>\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n uniform float logDepthBufFC;\n#endif');
  m.fragmentShader = m.fragmentShader.replace('#include <logdepthbuf_fragment>', '');
});

const CARAS = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
function cuboGalaxia(D, lado = 1024) { // la vista desde un sistema no cambia: se calcula una vez en las seis direcciones
  const g = D.galaxy, u = g.uniforms;
  if (!g.cubo) {
    const rt = new THREE.WebGLCubeRenderTarget(lado, { type: THREE.HalfFloatType, depthBuffer: false });
    CARAS.forEach(([f, r, a], i) => { u.uFwd.value.set(...f); u.uRight.value.set(...r); u.uUp.value.set(...a); D.renderer.setRenderTarget(rt, i); D.renderer.clear(); D.renderer.render(g.pass, g.passCam); });
    D.renderer.setRenderTarget(null);
    const viejo = g.composite.material, m = g.cubo = viejo.clone(); m.uniforms = { uGain: viejo.uniforms.uGain, uCubo: { value: rt.texture }, uFwd: u.uFwd, uRight: u.uRight, uUp: u.uUp };
    m.fragmentShader = viejo.fragmentShader.replace('uniform sampler2D uTex;', 'uniform samplerCube uCubo; uniform vec3 uFwd, uRight, uUp;').replace(/texture2D\(uTex, vUv\)/g, 'textureCube(uCubo, uFwd + uRight * (vUv.x * 2.0 - 1.0) + uUp * (vUv.y * 2.0 - 1.0))');
    if (m.fragmentShader.includes('uTex')) throw new Error('El sombreado de la galaxia cambió: revisar mejoras.js');
  }
  const render = g.render, material = g.composite.material;
  g.render = function (r, camara, donde) { const p = r.render, s = r.setRenderTarget, c = r.clear; r.render = r.setRenderTarget = r.clear = () => {}; try { render.call(this, r, camara, donde); } finally { r.render = p; r.setRenderTarget = s; r.clear = c; } }; // solo actualiza hacia dónde se mira
  g.composite.material = g.cubo; g.key = '';
  return () => { g.render = render; g.composite.material = material; g.key = ''; };
}

function celdasBaratas(D, directo) { // piedras con material propio; y, si `directo`, solo los valores que cambian en cada celda
  const m = D.terrain.material; if (!m) return null;
  const c = m.piedras ||= Object.assign(m.clone(), { uniforms: m.uniforms }), gl = D.renderer.getContext(), v = [], props = D.renderer.properties, visto = new Map();
  for (const n of montadas(D)) for (const [o, mat] of [[n.mesh, m], [n.stones, c]]) {
    if (!o) continue;
    const f = o.onBeforeRender, previo = o.material; o.material = mat;
    o.onBeforeRender = (...a) => {
      f(...a); m.uniformsNeedUpdate = false;
      const cuadro = D.terrain.tick, prog = props.get(mat).currentProgram;
      if (!directo || visto.get(mat) !== cuadro || !prog) { visto.set(mat, cuadro); mat.uniformsNeedUpdate = true; return; }
      const p = prog.getUniforms(), u = m.uniforms; D.renderer.state.useProgram(prog.program);
      for (const k of ['uCenter', 'uU', 'uV', 'uCamC', 'uOffA', 'uOffB']) p.setValue(gl, k, u[k].value);
    };
    v.push(() => { o.material = previo; o.onBeforeRender = f; });
  }
  return todas(v);
}

const cielo = (D) => D.deep.group.parent;
export const MEJORAS = {
  'galaxia en cubo': ({ D }) => cuboGalaxia(D),
  'galaxia con 36 pasos': ({ D }) => { const v = cambiar(D.galaxy.uniforms.uSteps, 'value', 36); D.galaxy.key = ''; return () => { v(); D.galaxy.key = ''; }; },
  'profundidad por vértice en el terreno': ({ D }) => (D.terrain.material ? porVertice(D.terrain.material) : null),
  'profundidad por vértice en el cielo': ({ D }) => todas(atmosferas(D).map((a) => porVertice(a.material))),
  'cielo con esfera de 64×32': ({ D }) => { const lo = D.active.bodies.find((b) => b.mesh.geometry.parameters?.widthSegments === 64)?.mesh.geometry; return lo ? todas(atmosferas(D).map((a) => cambiar(a, 'geometry', lo))) : null; },
  'piedras con material propio': ({ D }) => celdasBaratas(D, false),
  'piedras aparte y solo los datos que cambian': ({ D }) => celdasBaratas(D, true),
  'órbitas: recalcular 1 de cada 8 cuadros': ({ D }) => { const s = D.active, f = s.updateOrbits; let k = 0; s.updateOrbits = function (...a) { if (k++ % 8 === 0) f.apply(this, a); }; return () => { delete s.updateOrbits; }; },
  'terreno 620': ({ D }) => cambiar(D.quality.preset, 'terrain', 620),
  'bruma con 4 pasos': ({ D }) => (D.terrain.material ? sombreado(D.terrain.material, (m) => { m.fragmentShader = m.fragmentShader.replace('uSunL, 7)', 'uSunL, 4)'); }) : null),
  'todo el cielo profundo fuera': ({ D }) => { const f = D.galaxy.render, d = D.prefs.show.deep, h = []; D.galaxy.render = () => {}; D.prefs.show.deep = false; cielo(D).traverse((o) => { h.push([o, o.layers.mask]); o.layers.mask = 0; }); return () => { D.galaxy.render = f; D.prefs.show.deep = d; for (const [o, m] of h) o.layers.mask = m; }; },
};
MEJORAS['las que no se notan, juntas'] = (j) => { const l = ['galaxia en cubo', 'profundidad por vértice en el terreno', 'profundidad por vértice en el cielo', 'piedras aparte y solo los datos que cambian', 'órbitas: recalcular 1 de cada 8 cuadros'].map((k) => MEJORAS[k](j)).filter(Boolean).reverse(); return todas(l); };
