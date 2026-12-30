// El mouse capturado a veces informa un salto enorme que nadie hizo (un error conocido de los navegadores en Windows). Un salto suelto se descarta; un giro rápido de verdad sigue en el movimiento siguiente y pasa entero.
export class Steady {
  constructor() { this.reset(); }
  /** Al capturar el mouse, lo que llega en el primer instante no vale */
  reset(now = -1e9) { this.avg = 0; this.last = this.from = now; this.held = null; }
  /** Movimiento que hay que usar: [dx, dy], o null si parece falso. now: ms */
  filter(dx, dy, now) {
    if (now - this.from < 60) return null;
    const m = Math.hypot(dx, dy), h = this.held; if (now - this.last > 120) this.avg = 0; this.last = now;
    if (m > Math.max(110, this.avg * 6)) {
      const goes = h && now - h.now < 120 && (dx * h.dx + dy * h.dy) > 0.7 * m * h.m && m < h.m * 4; this.held = null;
      if (!goes) { this.held = { dx, dy, m, now }; return null; }
      dx += h.dx; dy += h.dy;
    } else if (h) { const goes = now - h.now < 60 && m > h.m * 0.4 && (dx * h.dx + dy * h.dy) > 0.7 * m * h.m; this.held = null; if (goes) { dx += h.dx; dy += h.dy; } }
    this.avg += (m - this.avg) * 0.35; return [dx, dy];
  }
}
/** Captura el mouse sin la aceleración del sistema, que es la que provoca los saltos. Si el navegador no puede, la captura normal */
export async function lock(el) { try { await el.requestPointerLock({ unadjustedMovement: true }); } catch (e) { if (e?.name !== 'NotSupportedError') throw e; await el.requestPointerLock(); } }
