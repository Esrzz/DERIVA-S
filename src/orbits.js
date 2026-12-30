// Mecánica kepleriana. Elementos en eclíptica J2000; salida en ejes del juego (+Y = norte).
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

export function solveKepler(M, e) {
  M = ((M % TAU) + TAU) % TAU;
  let E = e < 0.8 ? M + e * Math.sin(M) : Math.PI;
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return E;
}

/** el: {a [km], e, i, node, peri, m0 [grados], epoch [JD], period [días]} */
export class Orbit {
  constructor(el) {
    Object.assign(this, el);
    this.b = el.a * Math.sqrt(1 - el.e * el.e);
    const cO = Math.cos(el.node * RAD), sO = Math.sin(el.node * RAD);
    const cw = Math.cos(el.peri * RAD), sw = Math.sin(el.peri * RAD);
    const ci = Math.cos(el.i * RAD), si = Math.sin(el.i * RAD);
    // P apunta al periastro; Q es perpendicular en el sentido del movimiento.
    const world = (x, y, z) => ({ x, y: z, z: -y });
    this.P = world(cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si);
    this.Q = world(-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si);
    this.normal = world(sO * si, -cO * si, ci);
    this.E = 0;
  }
  anomalyAt(jd) {
    return solveKepler(this.m0 * RAD + (TAU * (jd - this.epoch)) / this.period, this.e);
  }
  pointAtE(E, out) {
    const p = this.a * (Math.cos(E) - this.e), q = this.b * Math.sin(E);
    out.x = p * this.P.x + q * this.Q.x;
    out.y = p * this.P.y + q * this.Q.y;
    out.z = p * this.P.z + q * this.Q.z;
    return out;
  }
  positionAt(jd, out) {
    this.E = this.anomalyAt(jd);
    return this.pointAtE(this.E, out);
  }
}
