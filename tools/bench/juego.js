// Abre el juego en un iframe, le quita el reloj y lo hace avanzar cuadro por cuadro, midiendo.
export const FECHA = Date.UTC(2026, 5, 21, 10); // siempre el mismo cielo
export const JD = FECHA / 86400000 + 2440587.5;
const ahora = () => performance.now();

// setTimeout y requestAnimationFrame se frenan en pestañas ocultas; un mensaje, no. Ceder deja que entreguen los workers.
const canal = new MessageChannel(), cola = [];
canal.port1.onmessage = () => cola.shift()();
export const ceder = () => new Promise((ok) => { cola.push(ok); canal.port2.postMessage(0); });

/** Corre dentro del iframe, antes que el juego. No puede usar nada de afuera. */
function preparar({ almacen, fecha, dpr }) {
  // Almacenamiento propio, en memoria: la partida y los ajustes reales no se leen ni se escriben nunca
  const m = new Map(Object.entries(almacen));
  Object.defineProperty(window, 'localStorage', { value: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } } });
  const Reloj = Date;
  window.Date = class extends Reloj { constructor(...a) { super(...(a.length ? a : [fecha])); } static now() { return fecha; } };
  Object.defineProperty(window, 'devicePixelRatio', { value: dpr });
  window.requestAnimationFrame = () => 0; // los cuadros los pide el banco
  window.errores = [];
  addEventListener('error', (e) => window.errores.push(e.message));
  addEventListener('unhandledrejection', (e) => window.errores.push(String(e.reason?.message || e.reason)));
}

export class Juego {
  constructor(caja, { ancho = 1440, alto = 810, dpr = 1, calidad = 'alta', real = false, lastre = 0 } = {}) { Object.assign(this, { caja, ancho, alto, dpr, calidad, real, lastre }); }

  async abrir() {
    this.cerrar();
    const html = await (await fetch('/index.html')).text(), f = this.marco = document.createElement('iframe');
    f.width = this.ancho; f.height = this.alto; f.title = 'DERIVA';
    const opciones = { almacen: { 'deriva.calidad': this.calidad }, fecha: FECHA, dpr: this.dpr };
    f.srcdoc = html.replace('<head>', `<head><base href="/"><script>(${preparar})(${JSON.stringify(opciones)})</script>`);
    const t = ahora(); this.caja.replaceChildren(f);
    while (!(this.w = f.contentWindow)?.deriva) {
      if (ahora() - t > 40000) throw new Error(`El juego no arrancó: ${this.w?.document.getElementById('loading')?.textContent || 'sin respuesta'}`);
      await ceder();
    }
    this.carga = ahora() - t;
    const D = this.D = this.w.deriva;
    this.gl = D.renderer.getContext(); this.reloj = this.w.performance.now(); this.t = 0; this.pendientes = []; this.libres = [];
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    D.renderer.info.autoReset = false; // sumar todos los pases del cuadro
    D.ship.calm = false;
    this.cronometrar();
  }
  cerrar() { this.marco?.remove(); this.marco = this.D = this.gl = null; }
  $(id) { return this.w.document.getElementById(id); }

  /** Mide por dentro: envuelve en memoria las funciones que se llaman en cada cuadro (cada una incluye a las que llama) */
  cronometrar() {
    const D = this.D, p = (o) => Object.getPrototypeOf(o), partes = this.partes = { 'cuadro del juego': 0, 'estilos y maquetado': 0 }; this.celdas = 0;
    for (const [nombre, o, k] of [['dibujar (three)', D.renderer, 'render'], ['terreno', D.terrain, 'update'], ['montar celdas', D.terrain, 'add'], ['cambiar de mundo', D.terrain, 'setBody'], ['galaxia', D.galaxy, 'render'], ['nebulosas y cúmulos', D.deep, 'update'], ['volumen de nebulosa', D.deep, 'render'],
      ['astros y órbitas', p(D.getSystem(0)), 'updateView'], ['solo órbitas', p(D.getSystem(0)), 'updateOrbits'], ['posición de astros', p(D.getSystem(0)), 'update'], ['estrella más cercana', D.cat, 'nearest'], ['cabina', D.cockpit, 'render']]) {
      const f = o[k], celda = k === 'add', yo = this; partes[nombre] = 0;
      o[k] = function (...a) { const t = ahora(); try { return f.apply(this, a); } finally { partes[nombre] += ahora() - t; if (celda) yo.celdas++; } };
    }
  }

  contadores() { const i = this.D.renderer.info; return { programas: i.programs.length, geometrias: i.memory.geometries, texturas: i.memory.textures, celdas: this.celdas }; }

  /** Un cuadro completo del juego. dt en segundos; 0 dibuja sin que pase el tiempo. */
  async cuadro(dt = 1 / 60, medir = false) {
    const { D, gl } = this, antes = medir && this.contadores(); let q = null;
    if (this.real) await new Promise(requestAnimationFrame);
    this.reloj += dt * 1000; this.t += dt; D.renderer.info.reset();
    if (medir && this.timer) { q = this.libres.pop() || gl.createQuery(); gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); }
    const t0 = ahora();
    D.frame(this.reloj);
    if (this.lastre) for (const fin = ahora() + this.lastre; ahora() < fin;); // regresión simulada, para probar el banco
    const tm = ahora();
    void this.w.document.body.offsetHeight; // estilos y maquetado de las etiquetas, que si no se pagan después
    const t1 = ahora(); this.partes['cuadro del juego'] += tm - t0; this.partes['estilos y maquetado'] += t1 - tm;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // resuelve el suavizado y espera a que la GPU termine
    const t2 = ahora(); let c = null;
    if (q) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    if (medir) {
      const i = D.renderer.info, k = this.contadores();
      c = { t: this.t, cpu: t1 - t0, total: t2 - t0, gpu: this.timer ? null : t2 - t1, dibujos: i.render.calls, triangulos: i.render.triangles, nuevos: Object.keys(k).filter((n) => k[n] > antes[n]).map((n) => `${n} +${k[n] - antes[n]}`).join(', ') };
      if (q) this.pendientes.push([q, c]);
    }
    await ceder();
    this.cobrar();
    return c;
  }
  cobrar() {
    const { gl } = this;
    while (this.pendientes.length && gl.getQueryParameter(this.pendientes[0][0], gl.QUERY_RESULT_AVAILABLE)) {
      const [q, c] = this.pendientes.shift();
      if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) c.gpu = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      this.libres.push(q);
    }
  }
  async terminarConsultas() { for (let t = ahora(); this.pendientes.length && ahora() - t < 1000;) { await ceder(); this.cobrar(); } }

  /** Dibuja hasta que se cumpla la condición. Con dt 0 el mundo espera quieto. */
  async hasta(listo, segundos, dt = 0) {
    for (const t = ahora(); !listo();) { if (ahora() - t > segundos * 1000) throw new Error('Se agotó la espera al preparar el escenario'); await this.cuadro(dt); }
  }

  // ------------------------------------------------ puntos de partida
  /** Deja el juego pilotando, sin nada en marcha, siempre en la misma fecha */
  reiniciar() {
    const { D } = this;
    if (D.mode === 'cine') D.endIntro(true);
    for (const k in D.keys) D.keys[k] = false;
    D.menu.close(); D.setMode('ship'); D.auto.stop(); D.surface.reset(); D.surface.assist = true; D.setView('chase');
    Object.assign(D.ship, { throttle: 1, power: 0, shake: 0, shot: null, speed: 0, calm: false });
    D.orbit?.stop(); D.setManage?.(false); if (D.rules) D.rules.explore = true; // sin combustible ni límites: se mide el dibujo
    D.rate = 1; D.jd = JD; D.getSystem(0).update(JD);
  }
  vec(x, y, z) { return new this.D.ship.rel.constructor(x, y, z); }
  /** Dirección (ejes del cuerpo) donde el Sol está a `altura` grados sobre el horizonte */
  dia(b, altura = 35) {
    const sol = b.rel.clone().negate().normalize().applyQuaternion(b.quat.clone().invert());
    return sol.clone().applyAxisAngle(this.vec(0, 1, 0).cross(sol).normalize(), (90 - altura) * Math.PI / 180);
  }
  /** Nave a `alt` km del suelo de un mundo (0: apoyada), mirando al horizonte, con el terreno ya completo */
  async sobre(id, alt = 0, dir) {
    this.reiniciar();
    const { D } = this, b = D.body(id), d = dir ? this.vec(...dir) : this.dia(b), poner = () => {
      const arriba = d.clone().applyQuaternion(b.quat), frente = this.vec(0, 1, 0).cross(arriba).normalize();
      D.surface.reset();
      D.ship.place(b, arriba.clone().multiplyScalar(b.radius + b.relief.ground(d.x, d.y, d.z) + D.surface.legs + alt), frente, arriba);
      if (!alt) { D.surface.touchDown(d.clone()); D.surface.landed.from = null; D.surface.gear = 1; D.surface.carry(); D.ship.sync(); D.surface.events.length = 0; }
    };
    D.select(b); await D.terrain.load(b); D.getSystem(0).update(JD); poner();
    await this.hasta(() => D.terrain.body === b && D.terrain.settled, 25);
    return b;
  }
  /** Modo observación en una de las seis escalas, con el vuelo de la cámara terminado */
  async escala(n) {
    this.reiniciar();
    const { D } = this, t = D.body('earth');
    D.ship.place(t, this.vec(0, 0, t.radius * 3), this.vec(0, 0, -1)); D.select(t);
    await this.cuadro(1 / 60); D.setMode('free'); this.w.document.querySelector(`[data-level="${n}"]`).click();
    await this.hasta(() => !D.free.fly, 30, 1 / 20);
  }
}
const pixel = new Uint8Array(4);
