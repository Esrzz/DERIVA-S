// Posición universal: celda entera + resto local, en km.
// Un double solo pierde precisión a escala galáctica (~60 km a 50.000 años luz).
// Con celdas la resta entre dos posiciones cercanas es exacta en cualquier lugar.
export const LY = 9.4607304725808e12; // km
export const AU = 149597870.7; // km
export const PC = LY * 3.261563777;
export const CELL = 2 ** 33; // km

export class UPos {
  constructor() {
    this.cx = 0; this.cy = 0; this.cz = 0;
    this.x = 0; this.y = 0; this.z = 0;
  }
  static fromKm(x, y, z) { return new UPos().add(x, y, z); }
  static fromLy(x, y, z) { return new UPos().add(x * LY, y * LY, z * LY); }
  copy(p) {
    this.cx = p.cx; this.cy = p.cy; this.cz = p.cz;
    this.x = p.x; this.y = p.y; this.z = p.z;
    return this;
  }
  clone() { return new UPos().copy(this); }
  add(dx, dy, dz) {
    this.x += dx; this.y += dy; this.z += dz;
    let k = Math.round(this.x / CELL); this.cx += k; this.x -= k * CELL;
    k = Math.round(this.y / CELL); this.cy += k; this.y -= k * CELL;
    k = Math.round(this.z / CELL); this.cz += k; this.z -= k * CELL;
    return this;
  }
  addVec(v, s = 1) { return this.add(v.x * s, v.y * s, v.z * s); }
  /** out = this - origin, en km */
  sub(origin, out) {
    out.x = (this.cx - origin.cx) * CELL + (this.x - origin.x);
    out.y = (this.cy - origin.cy) * CELL + (this.y - origin.y);
    out.z = (this.cz - origin.cz) * CELL + (this.z - origin.z);
    return out;
  }
  /** Coordenadas absolutas en años luz (heliocéntricas) */
  toLy(out) {
    out.x = (this.cx * CELL + this.x) / LY;
    out.y = (this.cy * CELL + this.y) / LY;
    out.z = (this.cz * CELL + this.z) / LY;
    return out;
  }
}
