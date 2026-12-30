import { Matrix3, Vector3 } from 'three';

const RAD = Math.PI / 180;
const OBL = 23.4392911 * RAD;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Dirección ecuatorial J2000 (grados) → ejes del juego (eclíptica, +Y norte) */
export function raDecToWorld(ra, dec) {
  const x = Math.cos(dec * RAD) * Math.cos(ra * RAD);
  const y = Math.cos(dec * RAD) * Math.sin(ra * RAD);
  const z = Math.sin(dec * RAD);
  const c = Math.cos(OBL), s = Math.sin(OBL);
  return new Vector3(x, -y * s + z * c, -(y * c + z * s));
}

// Ejes galácticos: X al centro, Y hacia la rotación (l=90°), Z al polo norte.
export const GAL_X = raDecToWorld(266.40499, -28.93617);
export const GAL_Z = raDecToWorld(192.85948, 27.12825);
export const GAL_Y = GAL_Z.clone().cross(GAL_X).normalize();
export const WORLD_TO_GAL = new Matrix3().set(
  GAL_X.x, GAL_X.y, GAL_X.z, GAL_Y.x, GAL_Y.y, GAL_Y.z, GAL_Z.x, GAL_Z.y, GAL_Z.z);
export const LY_PER_KPC = 3261.563777;
export const SUN_R = 8.178; // kpc al centro galáctico (GRAVITY 2019)
export const SUN_Z = 0.0208; // kpc sobre el plano

/** Años luz heliocéntricos → kpc galactocéntricos */
export function lyToGal(p, out = new Vector3()) {
  out.set(p.x, p.y, p.z).applyMatrix3(WORLD_TO_GAL).divideScalar(LY_PER_KPC);
  out.x -= SUN_R; out.z += SUN_Z;
  return out;
}
export function galToLy(g, out = new Vector3()) {
  const x = (g.x + SUN_R) * LY_PER_KPC, y = g.y * LY_PER_KPC, z = (g.z - SUN_Z) * LY_PER_KPC;
  return out.set(0, 0, 0).addScaledVector(GAL_X, x).addScaledVector(GAL_Y, y).addScaledVector(GAL_Z, z);
}

/** Generador determinista: misma semilla, mismo universo */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Color aproximado de cuerpo negro, 0..1 sRGB */
export function tempColor(T) {
  const t = clamp(T, 1000, 40000) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return [r, g, b].map((v) => clamp(v / 255, 0, 1));
}

/** Luminosidad (soles) y radio (km) a partir de magnitud absoluta y temperatura */
export function starPhysics(absmag, T) {
  const x = Math.log10(T) - 4;
  const bc = -8.499 * x ** 4 + 13.421 * x ** 3 - 8.131 * x ** 2 - 3.901 * x - 0.438; // Reed 1998
  const lum = 10 ** (-0.4 * (absmag + bc - 4.67));
  const radius = clamp(Math.sqrt(lum) * (5772 / T) ** 2, 0.008, 1500) * 695700;
  return { lum, radius };
}
