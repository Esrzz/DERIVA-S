// Sistemas planetarios: el Sistema Solar (JPL), sistemas con exoplanetas reales (NASA) y,
// donde no hay datos, planetas generados de forma determinista a partir de la estrella.
import * as THREE from 'three';
import { Orbit } from './orbits.js';
import { UPos, AU } from './upos.js';
import { influenceOf } from './gravity.js';
import { rng, clamp, tempColor, raDecToWorld } from './util.js';
import { SPHERE_HI, SPHERE_LO, planetMaterial, atmosphereMaterial, starMaterial, makeGlow, makeRing, makeBeams } from './bodies.js';

import { Hole, makeDisc } from './holeView.js';
import { physicsOf, inventPair, skyOrbit, axisOf, NEUTRON } from './companions.js';

const RAD = Math.PI / 180, R_EARTH = 6371;

// Polo norte (AR, Dec) y rotación W = W0 + W1·d desde J2000, según el informe IAU/WGCCRE
const SPIN = {
  sun: [286.13, 63.87, 84.176, 14.1844], mercury: [281.0103, 61.4155, 329.5988, 6.1385108],
  venus: [272.76, 67.16, 160.2, -1.4813688], earth: [0, 90, 190.147, 360.9856235],
  mars: [317.269, 54.432, 176.049863, 350.891982443], jupiter: [268.056595, 64.495303, 284.95, 870.536],
  saturn: [40.589, 83.537, 38.9, 810.7939024], uranus: [257.311, -15.175, 203.81, -501.1600928],
  neptune: [299.36, 43.46, 249.978, 541.1397757], pluto: [132.993, -6.163, 302.695, 56.3625225],
};

// fill: brillo típico del mapa, para las zonas que nadie fotografió · blank: vienen en blanco y no en negro
const gray = (map, tint, gain = 1.6, fill, blank) => ({ type: 'rock', map, tint, gray: true, gain, fill, blank });
const LOOKS = {
  mercury: gray('mercury.jpg', '#c9bcae', 1.5),
  venus: { ground: { type: 'rock', seed: 3.1, colors: ['#4a3020', '#7d5433', '#a8794a'] }, clouds: { alt: 58, color: '#c98a42', view: 14 }, type: 'gas', smooth: true, tint: '#e9d9b0', colors: ['#d9bf88', '#efe2bf', '#f7efd8'], atmo: { color: '#f3e2b4', strength: 0.55, height: 0.02 } },
  earth: { type: 'ocean', map: 'earth.jpg', gain: 1.25, atmo: { color: '#5b9dff', strength: 0.75, height: 0.022 } },
  moon: { type: 'rock', map: 'moon.jpg', height: 'moon_height.jpg', gain: 1.15 },
  mars: { type: 'rock', map: 'mars.jpg', gain: 1.5, atmo: { color: '#d9a27c', strength: 0.18, height: 0.018 } },
  jupiter: { type: 'gas', map: 'jupiter.jpg', atmo: { color: '#d9c3a0', strength: 0.22, height: 0.012 } },
  saturn: { type: 'gas', tint: '#e3cf9f', smooth: true, colors: ['#c9ac74', '#e8d6a8', '#f3e7c6'], atmo: { color: '#ead9ae', strength: 0.25, height: 0.014 } },
  uranus: { type: 'gas', tint: '#a7dde2', smooth: true, colors: ['#93cfd8', '#aee3e8', '#c2edf0'], atmo: { color: '#b9f0f5', strength: 0.35, height: 0.018 } },
  neptune: { type: 'gas', tint: '#6f9be0', smooth: true, colors: ['#5c8bd6', '#7fb0ea', '#a4cbf2'], atmo: { color: '#8dbcff', strength: 0.35, height: 0.018 } },
  io: { type: 'rock', map: 'io.jpg', gain: 1.4 },
  europa: gray('europa.jpg', '#e8dcc4', 1.9, 0.32), ganymede: gray('ganymede.jpg', '#cbbfae', 2.6, 0.075),
  callisto: gray('callisto.jpg', '#b5a48f', 2.6, 0.045), titan: { ground: { type: 'rock', seed: 8.4, colors: ['#33241a', '#6b4a2c', '#96693c'] }, clouds: { alt: 90, color: '#b87428', view: 11 }, type: 'gas', smooth: true, tint: '#dfa44c', colors: ['#d1943c', '#e0a850', '#eab766'], atmo: { color: '#e8a95a', strength: 0.7, height: 0.06 } },
  mimas: gray('mimas.jpg', '#d6d6d6'), enceladus: gray('enceladus.jpg', '#f4fafc', 2.4), tethys: gray('tethys.jpg', '#e6e6e2'),
  dione: gray('dione.jpg', '#dcdcd8'), rhea: gray('rhea.jpg', '#d8d5ce'), iapetus: gray('iapetus.jpg', '#cbbb9f'),
  triton: gray('triton.jpg', '#e8d3c8', 1.5, 0.3, true), pluto: gray('pluto.jpg', '#e6d0b6', 1.6, 0.27, true), charon: gray('charon.jpg', '#c0b6ae', 1.6, 0.3, true),
  // Sin mapa: tres colores (oscuro, medio, claro) según lo observado
  phobos: { type: 'rock', colors: ['#4a3f38', '#6e6158', '#8f8073'] }, deimos: { type: 'rock', colors: ['#6f6253', '#94836f', '#b5a48d'] },
  ceres: { type: 'rock', colors: ['#44413e', '#67635f', '#d8dcdc'] }, miranda: { type: 'rock', colors: ['#6d6f72', '#a3a4a5', '#dcdedf'] }, ariel: { type: 'rock', colors: ['#7d7670', '#b9b1a8', '#ece8e2'] },
  umbriel: { type: 'rock', colors: ['#38373a', '#5a5859', '#c9c9c9'] }, titania: { type: 'rock', colors: ['#6a5a50', '#a39285', '#d9cfc4'] }, oberon: { type: 'rock', colors: ['#2f2320', '#82705f', '#cabfb3'] },
  proteus: { type: 'rock', colors: ['#38342f', '#59534c', '#7a7269'] }, haumea: { type: 'rock', colors: ['#8a4b3c', '#cfd2d4', '#f4f7f9'] }, makemake: { type: 'rock', colors: ['#7a3f28', '#c08d6b', '#ecd9c6'] },
  eris: { type: 'rock', colors: ['#a8a196', '#dedcd6', '#fbfbfa'] }, sedna: { type: 'rock', colors: ['#54190f', '#a04a31', '#cf8b6d'] },
};
const RINGS = {
  saturn: { inner: 1.28, outer: 2.349, kind: 0, color: '#e2d2ae' },
  uranus: { inner: 1.79, outer: 2.01, kind: 1, color: '#8a8f94' },
};

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

const hsl = (h, s, l) => '#' + new THREE.Color().setHSL(h - Math.floor(h), clamp(s, 0, 1), clamp(l, 0, 1)).getHexString();
/** Tres colores propios de cada mundo: el tipo y la temperatura fijan el rango, y la semilla el punto exacto. */
function palette(kind, seed, T, base) {
  const r = rng(Math.floor(seed * 1e5) + 3), v = (a, b) => a + (b - a) * r();
  if (kind === 'gas') { const k = v(-0.035, 0.035), sat = v(0.7, 1.25), lum = v(-0.05, 0.05); return base.map((c, i) => { const o = new THREE.Color(c).getHSL({}); return hsl(o.h + k + (i - 1) * v(-0.02, 0.02), o.s * sat, Math.min(o.l + lum, 0.97)); }); }
  if (kind === 'lava') { const h = v(-0.02, 0.09), l = v(0.055, 0.11); return [hsl(h, v(0.05, 0.3), l), hsl(h + 0.02, v(0.05, 0.3), l * v(1.6, 2.3)), hsl(h + 0.03, 0.3, l * 3)]; }
  if (kind === 'vivo') { // la vegetación no tiene por qué ser verde
    const u = r(), h = u < 0.62 ? v(0.17, 0.36) : u < 0.8 ? v(0.05, 0.13) : u < 0.9 ? v(0.42, 0.52) : v(0.88, 1);
    return [hsl(v(0.53, 0.62), v(0.55, 0.8), v(0.15, 0.23)), hsl(h, v(0.28, 0.5), v(0.19, 0.29)), hsl(v(0.05, 0.13), v(0.25, 0.5), v(0.5, 0.66))];
  }
  if (kind === 'hielo') { // cuanto más frío, más compuestos orgánicos rojizos
    const red = clamp((130 - T) / 90, 0, 1) * r(), h = r() < 0.55 + red * 0.3 ? v(0.03, 0.1) : v(0.5, 0.62), l = v(0.5, 0.72) - red * 0.12;
    return [hsl(r() < 0.6 ? v(0.01, 0.08) : v(0.5, 0.6), v(0.12, 0.42), l * v(0.38, 0.6)), hsl(h, v(0.05, 0.2) + red * 0.25, l), hsl(h + v(-0.03, 0.03), v(0.05, 0.25), v(0.8, 0.9))];
  }
  const u = r(), h = u < 0.72 ? v(0.015, 0.115) : u < 0.86 ? v(0.12, 0.22) : v(-0.1, 0.01), q = v(0.06, 0.42) + (u < 0.5 ? 0.1 : 0), l = v(0.3, 0.5) - clamp((T - 500) / 3000, 0, 0.12);
  return [hsl(h + v(-0.04, 0.03), q * v(0.6, 1.1), l * v(0.35, 0.55)), hsl(h, q, l), hsl(h + v(-0.02, 0.05), q * v(0.5, 1), Math.min(l * v(1.4, 1.75), 0.78))];
}

/** Aspecto plausible según radio (Tierras) y temperatura de equilibrio */
function inferLook(rand, r, T) {
  const seed = rand() * 100, pick = (a) => a[Math.floor(rand() * a.length)];
  if (r > 1.9) {
    const colors = T > 1300 ? pick([['#3a1d1a', '#8a3b22', '#d9743a'], ['#26202e', '#5c3350', '#b5554a']])
      : T > 600 ? pick([['#2c4a78', '#4f7bb0', '#8fb3d3'], ['#4a5566', '#8794a3', '#c3c8cc']])
        : T > 220 ? pick([['#b9c4cc', '#e6e8e4', '#ffffff'], ['#a8906c', '#d9c8a5', '#f1e8d2']])
          : T > 90 ? pick([['#a06a42', '#dcc09a', '#f2e6cf'], ['#8f7a4d', '#d8c48a', '#efe3bd']])
            : pick([['#5c8bd6', '#7fb0ea', '#a4cbf2'], ['#7cc3c9', '#a9e0e2', '#c8f0ee']]);
    const label = r > 6 ? (T > 1000 ? 'Júpiter caliente' : 'Gigante gaseoso') : r > 3 ? (T > 700 ? 'Neptuno caliente' : 'Gigante helado') : 'Minineptuno';
    const own = palette('gas', seed, T, colors);
    return { label, look: { type: 'gas', colors: own, smooth: r < 6 && rand() < 0.6, seed, atmo: { color: own[2], strength: 0.3, height: 0.018 } } };
  }
  if (T > 1100) return { label: 'Mundo de lava', look: { type: 'rock', lava: true, seed, colors: palette('lava', seed, T) } };
  if (T > 180 && T < 330 && r > 0.6 && rand() < 0.75)
    { rand(); return { label: 'Templado con océanos', look: { type: 'ocean', seed, colors: palette('vivo', seed, T), atmo: { color: pick(['#6aa8ff', '#8fc0ff', '#9fd0c8']), strength: 0.5, height: 0.022 } } }; }
  if (T < 170) { rand(); return { label: 'Mundo helado', look: { type: 'rock', seed, colors: palette('hielo', seed, T) } }; }
  const colors = palette('roca', seed, T); rand(); // un azar por mundo, como siempre: así no cambian las órbitas de los demás
  return { label: T > 450 ? 'Rocoso abrasado' : 'Rocoso desértico', look: { type: 'rock', seed, colors, atmo: rand() < 0.4 ? { color: colors[2], strength: 0.25, height: 0.015 } : undefined } };
}

const _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();

const _far = new THREE.Vector3();
export class Body {
  constructor(o) {
    Object.assign(this, o); // id, name, parent, radius, orbit, look, ring, spin, info
    this.kind = o.kind || 'body';
    this.rel = new THREE.Vector3(); // respecto de la estrella, km
    this.vel = new THREE.Vector3(); // ídem, km/s
    this.upos = new UPos();
    this.quat = new THREE.Quaternion();
    this.view = new THREE.Vector3(); // respecto de la cámara, km
    if (this.spin) {
      const [ra, dec] = this.spin;
      this.pole = raDecToWorld(ra, dec);
      this.node = raDecToWorld(ra + 90, 0);
      this.cross = this.pole.clone().cross(this.node);
    }
  }
  /** Radio de la zona donde la nave acompaña al cuerpo */
  get influence() { return this.kind === 'star' && !this.parent ? Infinity : (this.zone ??= influenceOf(this)); }

  updatePosition(jd, origin) {
    if (this.orbit) {
      const sec = (jd - this.jd) * 86400; if (sec) this.vel.copy(this.rel); // sec es NaN la primera vez
      this.orbit.positionAt(jd, this.rel);
      if (this.parent) this.rel.add(this.parent.rel);
      if (sec > 0 || sec < 0) this.vel.sub(this.rel).divideScalar(-sec); else if (sec !== 0) this.vel.set(0, 0, 0);
      this.jd = jd;
    }
    this.upos.copy(origin).addVec(this.rel);
  }
  updateSpin(jd) {
    this.now = jd;
    if (this.spin) {
      const w = ((this.spin[2] + this.spin[3] * (jd - 2451545)) % 360) * RAD;
      _x.copy(this.node).multiplyScalar(Math.cos(w)).addScaledVector(this.cross, Math.sin(w));
      _y.copy(this.pole);
    } else if (this.locked && this.orbit) { // rotación sincrónica: siempre la misma cara al padre
      _y.copy(this.orbit.normal);
      _x.copy(this.rel).negate();
      if (this.parent) _x.add(this.parent.rel);
      _x.addScaledVector(_y, -_x.dot(_y)).normalize();
    } else {
      const w = ((jd / (this.day || 0.4)) % 1) * Math.PI * 2;
      _y.copy(this.tilt || _v.set(0, 1, 0));
      _z.set(1, 0, 0).cross(_y).normalize();
      _x.copy(_y).cross(_z);
      _x.multiplyScalar(Math.cos(w)).addScaledVector(_z, -Math.sin(w));
    }
    _z.copy(_x).cross(_y);
    this.quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }

  build(group, starColor) {
    if (this.kind === 'star') {
      this.mesh = new THREE.Mesh(SPHERE_LO, starMaterial(this.color, {
        cool: this.temp < 2400 && this.radius < 2e5 ? clamp((this.temp - 100) / 1300, 0.15, 1) : 0, seed: [...String(this.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 7) / 7,
        spots: clamp((8500 - this.temp) / 3500, 0, 1) * (this.temp < 4000 && this.radius < 7e5 ? 1 : 0.6), grain: clamp(26 - 9 * Math.log10(Math.max(1, this.radius / 6e6)), 5, 26), // las azules no tienen manchas; las gigantes, burbujas enormes
      }));
      this.glow = makeGlow(this.temp < 4300 && this.kind === 'star' ? this.color.map((c) => c ** 2.2) : this.color); this.glow.renderOrder = 4; // también se ve a través del cielo
      group.add(this.glow);
      const c = this.compact, axis = this.pair && (this.orbit || this.other?.orbit)?.normal, n = (this.axis = axis ? new THREE.Vector3(axis.x, axis.y, axis.z) : new THREE.Vector3(0.3, 0.9, 0.3).normalize());
      if (c?.spin || c?.jets) { this.beams = makeBeams(); group.add(this.beams); }
      if (c?.hole) { this.hole = new Hole(this.radius, n, c.disk); group.add(this.hole.mesh); const a = this.near ? this.other.orbit.a : 0; if (c.disk && a) this.disc = makeDisc('#ff9a55', a * 0.03, a * 0.24); }
      else if (c?.disk) this.disc = makeDisc('#a9c8ff', this.other.orbit.a * 0.004, this.other.orbit.a * 0.28);
      else if (this.parent && this.pair.disc) this.disc = makeDisc(this.pair.disc, this.radius * 1.5, Math.min(this.orbit.a * 0.25, 2e7));
      else if (this.note?.disc) this.disc = makeDisc(this.note.disc[2], this.note.disc[0] * AU, this.note.disc[1] * AU);
      else if (/^[OB][^ ]*e/.test(this.spect || '')) this.disc = makeDisc('#ff7f6a', this.radius * 1.25, this.radius * 5); // estrella Be: el anillo de gas que suelta por girar tan rápido
      if (this.disc) { this.disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); group.add(this.disc); }
      if (/^W[NCO\d]|LBV/.test(this.spect || '')) { this.wind = makeGlow(/LBV/.test(this.spect) ? [1, 0.55, 0.35] : /^WC/.test(this.spect) ? [1, 0.75, 0.5] : [0.55, 0.65, 1]); this.wind.renderOrder = 3; group.add(this.wind); }
    } else {
      this.mesh = new THREE.Mesh(SPHERE_LO, planetMaterial(this.look, this.ring));
      this.mesh.material.uniforms.uSunColor.value.setRGB(...starColor.map((c) => 0.45 + 0.55 * c));
      if (this.look.atmo) {
        this.atmo = new THREE.Mesh(SPHERE_HI, atmosphereMaterial(this.look.atmo));
        this.atmo.scale.setScalar(1 + this.look.atmo.height); this.atmo.material.uniforms.uSunColor.value.copy(this.mesh.material.uniforms.uSunColor.value);
        this.mesh.add(this.atmo);
      }
      if (this.ring) this.mesh.add(this.ringMesh = makeRing(this.ring));
    }
    this.mesh.frustumCulled = false;
    if (this.atmo) this.atmo.frustumCulled = false;
    group.add(this.mesh);
  }
  dispose() {
    for (const m of [this.mesh, this.glow, this.atmo, this.ringMesh, this.beams, this.disc, this.wind]) m?.material.dispose();
    this.hole?.dispose(); this.disc?.geometry.dispose(); this.hole = this.disc = this.wind = null;
    this.beams?.geometry.dispose(); this.beams = null;
    this.ringMesh?.geometry.dispose();
    this.geo?.a.dispose(); this.geo?.b.dispose(); // la imagen se vuelve a subir sola si el mundo reaparece
    this.mesh = this.glow = this.atmo = this.ringMesh = null;
  }

  /** pixAngle: radianes por píxel */
  updateView(cam, pixAngle, time, camera) {
    this.upos.sub(cam, this.view);
    this.dist = this.view.length();
    this.px = this.dist > this.radius ? Math.asin(this.radius / this.dist) / pixAngle : 1e5; // radio en píxeles
    const outer = this.ring ? this.ring.outer : 1;
    this.mesh.visible = this.px * outer > 0.6 && !this.hole;
    this.mesh.position.copy(this.view);
    this.mesh.quaternion.copy(this.quat);
    const R = this.radius + (this.look?.clouds?.alt || 0); // con nubes, la esfera es el techo de nubes
    this.mesh.scale.setScalar(R);
    if (this.kind !== 'star') this.mesh.material.visible = !this.covered || !!this.look.clouds;
    this.mesh.geometry = this.px > 60 ? SPHERE_HI : SPHERE_LO;
    const inv = this.quat.clone().invert();
    const camL = _v.copy(this.view).negate().divideScalar(R).applyQuaternion(inv);
    if (this.kind === 'star') {
      const u = this.mesh.material.uniforms;
      u.uCamL.value.copy(camL);
      u.uTime.value = time; if (this.flat) this.mesh.scale.y *= this.flat; const beat = this.note?.pulse; if (beat) this.mesh.scale.multiplyScalar(this.swell = 1 + beat[1] * Math.sin(this.now * 2 * Math.PI / beat[0]));
      if (this.disc) { this.disc.position.copy(this.view); this.disc.material.uniforms.uTime.value = time; this.disc.visible = this.disc.size / this.dist / pixAngle > 1.5; }
      if (this.wind) { this.wind.position.copy(this.view); this.wind.quaternion.copy(camera.quaternion); this.wind.scale.setScalar(this.radius * 16); this.wind.material.uniforms.uDisk.value = 0.06; this.wind.material.uniforms.uK.value = 0.55; this.wind.visible = this.dist < this.radius * 4000; }
      if (this.hole) {
        this.hole.update(this.view, this.dist, camera, pixAngle, time); if (this.beams) { this.beams.visible = true; this.beams.position.copy(this.view); this.beams.scale.setScalar(this.radius * 9000 * this.compact.jets); this.beams.quaternion.setFromUnitVectors(_y.set(0, 1, 0), this.axis); }
        const K = 90 * this.compact.disk * clamp(1 - Math.log2(1 + this.dist / (this.radius > 1e5 ? 1e11 : 3e7)) / 9, 0, 1) * clamp((40 - this.hole.px) / 30, 0, 1); this.glow.visible = K > 4; this.glow.position.copy(this.view); this.glow.quaternion.copy(camera.quaternion); this.glow.scale.setScalar(K * pixAngle * this.dist); this.glow.material.uniforms.uDisk.value = 0.02; return;
      }
      const dim = this.mesh.material.uniforms.uCool.value ? 0.45 : 1, G = this.compact ? 12000 : this.radius, size = dim * Math.max(this.px * 5, clamp(150 - 14 * Math.log2(1 + this.dist / G / 215), 0, 150) * Math.sqrt(clamp(G / 695700, 0.15, 4)));
      if (this.beams) { // gira más lento que el real, que no se podría ver
        this.beams.visible = this.dist < 4e8; this.beams.position.copy(this.view); this.beams.scale.setScalar(2.5e6);
        this.beams.quaternion.setFromAxisAngle(_v.set(0.25, 0.94, 0.22).normalize(), time * Math.PI * 2 * Math.min(1 / this.compact.spin, 0.22)).multiply(_tip);
      }
      this.glow.visible = size > 4 && this.dist > this.radius * 1.02;
      this.glow.position.copy(this.view);
      this.glow.quaternion.copy(camera.quaternion);
      this.glow.scale.setScalar(size * pixAngle * this.dist);
      this.glow.material.uniforms.uDisk.value = clamp(this.px / size * (this.flat || 1) * (this.swell || 1), 0, 0.9);
      let burst = 0; if (this.note?.flare || this.pair?.kind === 'llama') { const T = time / 23 + this.radius % 7, n = Math.floor(T), q = (T - n) * 23 - (Math.sin(n * 91.7) * 0.5 + 0.5) * 12; burst = q > 0 ? Math.min(1, q / 0.8) * Math.exp(-q / 3) : 0; this.glow.scale.multiplyScalar(1 + burst * 0.9); this.glow.material.uniforms.uDisk.value /= 1 + burst * 0.9; }
      this.glow.material.uniforms.uK.value = clamp(size / 60, 0.2, 1) * dim;
      return;
    }
    const sunL = _x.copy(this.system.star.rel).sub(this.rel).normalize().applyQuaternion(inv);
    for (const m of [this.mesh, this.atmo, this.ringMesh]) if (m) {
      m.material.uniforms.uSunL.value.copy(sunL);
      m.material.uniforms.uCamL.value.copy(camL);
    }
    this.mesh.material.uniforms.uPixel.value = pixAngle;
    if (this.atmo) {
      const u = this.atmo.material.uniforms, under = this.look.clouds && camL.length() < 1 ? 1 : 0;
      u.uInside.value = camL.length() < 1 + u.uAirTop.value ? 1 : 0; u.uDomeK.value = under;
      if (under) u.uDome.value.set(this.look.clouds.color);
    }
  }
}

const _tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.75);

// Pasos angulares exponenciales: ~200 km junto al cuerpo, ~5° en el lado opuesto
const ORBIT_STEPS = Array.from({ length: 801 }, (_, i) => {
  const s = i / 400 - 1;
  return Math.PI * Math.sign(s) * (Math.exp(11 * Math.abs(s)) - 1) / (Math.exp(11) - 1);
});

export class System {
  constructor(cat, idx) {
    this.idx = idx;
    const phys = physicsOf(cat, idx), dead = cat.compact?.get(idx), note = cat.notes?.get(idx), known = cat.pairs?.get(idx);
    const exo = cat.exo[idx];
    this.real = idx === 0 || !!exo;
    this.color = tempColor(cat.notes?.get(idx)?.t || cat.temp[idx]);
    this.absmag = cat.mag[idx];
    this.origin = UPos.fromLy(cat.pos[idx * 3], cat.pos[idx * 3 + 1], cat.pos[idx * 3 + 2]);
    const star = this.star = new Body({
      id: `star${idx}`, kind: 'star', name: idx === 0 ? 'Sol' : cat.names[idx], starIdx: idx, color: this.color,
      radius: idx === 0 ? 695700 : exo?.rad ? exo.rad * 695700 : phys.radius, spin: idx === 0 ? SPIN.sun : null, day: 25,
      lum: idx === 0 ? 1 : phys.lum, temp: note?.t || exo?.teff || cat.temp[idx], note, flat: note?.flat, spect: cat.spect[idx], compact: dead, suns: dead?.mass ?? note?.m ?? known?.m1,
    });
    this.bodies = [star];
    if (idx === 0) this.buildSolar(cat); else if (!dead || exo) this.buildExo(cat, exo, phys.lum, exo?.mass || phys.lum ** 0.27 || 1);
    if (idx && !exo) this.bodies = this.bodies.filter((b) => b === star || b.orbit.a * (1 - b.orbit.e) > star.radius * 1.6); // ninguno adentro de la estrella
    this.pairUp(cat, exo, known);
    this.planets = this.bodies.filter((b) => b.kind !== 'star' && b.parent === star);
    const major = this.planets.filter((b) => idx !== 0 || b.radius > 2000);
    this.range = Math.max(dead ? Math.max(6e6, star.radius * 30) : star.radius * 20, (this.star2?.orbit.a || 0) * 1.3, ...major.map((b) => b.orbit.a * (1 + b.orbit.e))); // hasta el último planeta
    for (const p of this.planets) {
      p.moons = this.bodies.filter((b) => b.parent === p);
      p.reach = Math.max(p.radius * 7, ...p.moons.map((m) => m.orbit.a));
    }
    this.extent = Math.max(dead ? 6e6 : star.radius * 50, (this.star2?.orbit.a || 0) * 1.3, ...this.planets.map((b) => b.orbit.a));
  }

  /** Suma la estrella compañera, si la tiene. Las medidas son reales donde se conocen */
  pairUp(cat, exo, known) {
    if (this.idx === 0 || !cat.pairs || (exo && !known)) return;
    const star = this.star, first = this.bodies[1], last = this.bodies.at(-1), p = known || (cat.compact.has(this.idx) || cat.notes.has(this.idx) ? null : inventPair(this.idx, { spect: cat.spect[this.idx], temp: star.temp, radius: star.radius, lum: star.lum, inner: first ? first.orbit.a / AU : 1, outer: last?.orbit ? last.orbit.a / AU : 1 })); if (!p) return;
    const a = p.a ?? axisOf(p.P, p.m1 + p.m2), orbit = skyOrbit({ ...p, a }, new THREE.Vector3().fromArray(cat.pos, this.idx * 3)), radius = p.neutron ? NEUTRON : p.r * 695700, near = orbit.a * (1 + p.e) < 1.2 * AU && orbit.a * (1 + p.e);
    if (known && !exo) this.bodies = this.bodies.filter((b) => b === star || (near ? b.orbit.a > near * 3.5 : b.orbit.a < orbit.a * (1 - p.e) / 3.5)); // los planetas inventados que la compañera habría expulsado
    let twin = -1; for (const [j, i] of cat.twin) if (i === this.idx) twin = j;
    const starIdx = twin >= 0 ? twin : `${this.idx}b`, lum = (radius / 695700) ** 2 * (p.t / 5772) ** 4;
    this.star2 = new Body({ id: `star${starIdx}`, kind: 'star', name: twin >= 0 ? cat.names[twin] : p.name || `${star.name} B`, starIdx, parent: star, orbit, radius, color: tempColor(Math.min(p.t, 40000)), temp: p.t, lum, day: 25, suns: p.m2, spect: p.spect || (twin >= 0 ? cat.spect[twin] : ''), near, pair: p, absmag: 4.8 - 2.5 * Math.log10(lum) });
    Object.assign(star, { near, pair: p, other: this.star2, suns: star.suns ?? p.m1 }); this.star2.other = star; if (!near) star.room = this.star2.room = orbit.a * (1 - p.e) / 2; this.share = p.m2 / (p.m1 + p.m2); this.bodies.splice(1, 0, this.star2);
    for (const q of cat.more.get(this.idx) || []) this.bodies.push(new Body({ id: `star${this.idx}${q.name}`, kind: 'star', name: q.name, starIdx: `${this.idx}${q.name}`, parent: star, orbit: skyOrbit(q, new THREE.Vector3().fromArray(cat.pos, this.idx * 3)), radius: q.r * 695700, color: tempColor(q.t), temp: q.t, lum: q.r ** 2 * (q.t / 5772) ** 4, day: 25, suns: q.m2, spect: '', pair: q, other: star, absmag: 4.8 - 2.5 * Math.log10(q.r ** 2 * (q.t / 5772) ** 4) }));
  }

  buildSolar(cat) {
    const by = { sun: this.star };
    for (const el of cat.solar) {
      const isMoon = el.parent !== 'sun';
      by[el.id] = new Body({
        id: el.id, name: el.name, radius: el.radius, parent: by[el.parent], orbit: new Orbit(el), isMoon,
        look: { seed: el.id.length * 7.3 + el.radius % 13, type: 'rock', tint: el.color, colors: [shade(el.color, 0.6), el.color, shade(el.color, 1.25)], ...LOOKS[el.id] },
        ring: RINGS[el.id], spin: SPIN[el.id], locked: isMoon, color: el.color, real: true, label: isMoon ? 'Luna' : el.radius < 2000 ? 'Planeta enano' : LOOKS[el.id].type === 'gas' && el.id !== 'venus' ? 'Gigante' : 'Planeta rocoso',
      });
      this.bodies.push(by[el.id]);
    }
  }

  buildExo(cat, exo, lum, mass) {
    const rand = rng(this.idx * 7919 + 13);
    const real = exo?.planets, list = real || [];
    if (!real) { // Sin planetas catalogados: se generan siempre iguales para esta estrella
      const n = 1 + Math.floor(rand() * 8);
      let a = (0.06 + rand() * 0.35) * Math.sqrt(clamp(lum, 0.002, 1e4));
      for (let k = 0; k < n; k++) {
        const cold = a > 2.7 * Math.sqrt(lum), u = rand();
        list.push({ n: `${this.star.name} ${'bcdefghij'[k]}`, a, e: rand() * 0.12, r: cold ? (u < 0.75 ? 3 + rand() * 9 : 0.4 + rand()) : u < 0.65 ? 0.35 + rand() * 1.4 : 1.9 + rand() * 2.2 });
        a *= 1.45 + rand() * 0.9;
      }
    }
    // Las medidas no fijan el plano 3D: se usa uno común por sistema.
    const node = rand() * 360, incl = Math.acos(rand() * 2 - 1) / RAD * 0.35;
    for (const p of list) {
      const T = p.t || 278 * lum ** 0.25 / Math.sqrt(p.a);
      const r = p.r || (p.m ? (p.m < 2 ? p.m ** 0.28 : Math.min(p.m ** 0.55, 12)) : 1);
      const { label, look } = inferLook(rand, r, T);
      const orbit = new Orbit({ a: p.a * AU, e: p.e || 0, i: incl + (rand() - 0.5) * 2.5, node, peri: rand() * 360, m0: rand() * 360, epoch: 2451545, period: p.p || 365.25 * Math.sqrt(p.a ** 3 / mass) });
      const ring = r > 5 && T < 400 && rand() < 0.4 ? { inner: 1.3 + rand() * 0.3, outer: 1.9 + rand() * 0.7, kind: 2 + rand() * 40, color: look.colors[2] } : null;
      this.bodies.push(new Body({
        id: p.n, name: p.n, radius: r * R_EARTH, parent: this.star, orbit, look, ring, locked: orbit.period < 25, day: 0.4 + rand(),
        tilt: orbit.normal && new THREE.Vector3().copy(orbit.normal).add(_v.set(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.7)).normalize(),
        color: look.colors[1], temp: T, label, mass: p.m, real: !!real, year: p.y, method: p.d, est: { radius: !p.r || p.c?.includes('r'), period: !p.p, mass: p.c?.includes('m'), minMass: p.c?.includes('i') },
      }));
    }
  }

  /** Las dos estrellas giran alrededor del centro de masa, que es el punto quieto del sistema */
  sway(jd) {
    const s = this.star, o = this.star2.orbit, sec = (jd - this.jd) * 86400; _far.copy(s.rel); o.positionAt(jd, s.rel); s.rel.multiplyScalar(-this.share);
    if (sec) s.vel.copy(s.rel).sub(_far).divideScalar(sec); else if (sec !== 0) s.vel.set(0, 0, 0); this.jd = jd;
  }
  update(jd) { if (this.star2) this.sway(jd); for (const b of this.bodies) { b.updatePosition(jd, this.origin); b.updateSpin(jd); } }

  activate(scene) {
    this.group = new THREE.Group();
    for (const b of this.bodies) b.build(this.group, this.color);
    this.buildOrbits();
    this.buildDots();
    scene.add(this.group);
  }
  deactivate(scene) {
    scene.remove(this.group);
    for (const b of this.bodies) b.dispose();
    for (const l of this.lines) { l.line.geometry.dispose(); l.line.material.dispose(); }
    this.dots.geometry.dispose(); this.dots.material.dispose();
    this.group = null;
  }

  // Órbitas: vértices recalculados en doble precisión y concentrados alrededor del cuerpo,
  // para que la línea pase exactamente por él aunque la órbita mida miles de millones de km.
  buildOrbits() {
    this.lines = this.bodies.filter((b) => b.orbit).map((body) => {
      const n = ORBIT_STEPS.length, g = new THREE.BufferGeometry(), s = ORBIT_STEPS.map((x) => x / Math.PI);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('s', new THREE.BufferAttribute(new Float32Array(s), 1));
      const line = new THREE.Line(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: (body.kind === 'star' ? new THREE.Color().setRGB(...body.color) : new THREE.Color(body.color)).lerp(new THREE.Color('#7f93a8'), 0.45) }, uAlpha: { value: 1 } },
        vertexShader: `#include <common>
          #include <logdepthbuf_pars_vertex>
          attribute float s; varying float vS;
          void main() { vS = s; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
          }`,
        fragmentShader: `#include <common>
          #include <logdepthbuf_pars_fragment>
          uniform vec3 uColor; uniform float uAlpha; varying float vS;
          void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(uColor, uAlpha * (vS < 0.0 ? 1.0 : mix(0.22, 0.6, vS))); }`,
      }));
      line.frustumCulled = false;
      this.group.add(line);
      return { body, line };
    });
  }
  updateOrbits(cam, pixAngle, show, level, world) {
    this.turn = (this.turn || 0) + 1; let k = 0;
    const c = new THREE.Vector3(), p = { x: 0, y: 0, z: 0 };
    for (const l of this.lines) {
      const { body, line } = l; body.parent.upos.sub(cam, c); k++;
      const px = body.orbit.a / Math.max(c.length(), 1) / pixAngle; // tamaño en pantalla
      // Resalta las órbitas de la escala actual y atenúa las demás
      const focus = !level ? 1 : level === 1 ? (body.parent === world ? 2.2 : 0.35) : level === 2 && !body.isMoon ? 1.5 : 0.7;
      const alpha = show * focus * clamp((px - 8) / 30, 0, 1) * (body.isMoon ? 0.4 * clamp((9000 - px) / 6000, 0, 1) : 0.55);
      line.visible = alpha > 0.01;
      if (!line.visible) { l.c = null; continue; }
      line.material.uniforms.uAlpha.value = alpha;
      // Los vértices se rehacen por turnos, o apenas el astro se corrió medio píxel; mientras tanto la línea solo se traslada
      if (l.c && (this.turn + k) % 8 && Math.abs(body.orbit.E - l.E) * body.orbit.a < 0.4 * pixAngle * body.upos.sub(cam, _far).length()) { line.position.copy(c).sub(l.c); continue; }
      l.c = (l.c || new THREE.Vector3()).copy(c); l.E = body.orbit.E; line.position.set(0, 0, 0);
      const a = line.geometry.attributes.position.array, n = a.length / 3;
      for (let i = 0; i < n; i++) {
        body.orbit.pointAtE(body.orbit.E + ORBIT_STEPS[i], p);
        a[i * 3] = p.x + c.x; a[i * 3 + 1] = p.y + c.y; a[i * 3 + 2] = p.z + c.z;
      }
      line.geometry.attributes.position.needsUpdate = true;
    }
  }

  // Planetas lejanos como puntos, con la magnitud aparente que les corresponde.
  buildDots() {
    const n = this.bodies.length, g = new THREE.BufferGeometry(), col = new Float32Array(n * 3);
    this.bodies.forEach((b, i) => (b.kind === 'star' ? (this.star2 ? new THREE.Color().setRGB(...b.color) : new THREE.Color(0, 0, 0)) : new THREE.Color(b.color).lerp(new THREE.Color('#fff'), 0.35)).toArray(col, i * 3));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('mag', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float mag; attribute vec3 color; uniform float uPx; varying vec4 vC;
        void main() {
          float b = pow(10.0, -0.4 * (mag - 6.5));
          vC = vec4(color, clamp(b, 0.0, 1.0));
          gl_PointSize = clamp(2.6 + 0.9 * log2(1.0 + b), 2.6, 11.0) * uPx;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec4 vC;
        void main() {
          #include <logdepthbuf_fragment>
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vC.rgb, vC.a * max(exp(-r * r * 4.0) - 0.018, 0.0));
        }`,
    }));
    this.dots.frustumCulled = false;
    this.group.add(this.dots);
  }
  updateDots(px) {
    const g = this.dots.geometry, p = g.attributes.position, m = g.attributes.mag;
    this.dots.material.uniforms.uPx.value = px;
    this.bodies.forEach((b, i) => {
      p.setXYZ(i, b.view.x, b.view.y, b.view.z);
      if (b.kind === 'star') { m.setX(i, this.star2 && b.px < 1.5 ? (b.absmag ?? this.absmag) + 5 * Math.log10(b.dist / 3.0857e14) : 40); return; }
      if (b.px > 1.5) { m.setX(i, 40); return; }
      const rel = _x.copy(b.rel).sub(this.star.rel), ds = rel.length(), cosA = rel.dot(b.view) / (ds * b.dist || 1); // ángulo de fase
      const atPlanet = this.absmag + 5 * Math.log10(ds / 3.0857e14);
      m.setX(i, atPlanet - 2.5 * Math.log10(0.35 * (b.radius / b.dist) ** 2 * ((1 + cosA) / 2) ** 1.5 + 1e-40));
    });
    p.needsUpdate = m.needsUpdate = true;
  }

  updateView(cam, camera, pixAngle, time, showOrbits, px, level, world, day = 0) {
    for (const b of this.bodies) b.updateView(cam, pixAngle, time, camera);
    this.updateOrbits(cam, pixAngle, showOrbits, level, world);
    this.dots.visible = day < 0.6;
    this.updateDots(px);
  }
}
