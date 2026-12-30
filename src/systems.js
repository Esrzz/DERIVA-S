// Sistemas planetarios: el Sistema Solar (JPL), sistemas con exoplanetas reales (NASA) y,
// donde no hay datos, planetas generados de forma determinista a partir de la estrella.
import * as THREE from 'three';
import { Orbit } from './orbits.js';
import { UPos, AU } from './upos.js';
import { rng, clamp, starPhysics, tempColor, raDecToWorld } from './util.js';
import { SPHERE_HI, SPHERE_LO, planetMaterial, atmosphereMaterial, starMaterial, makeGlow, makeRing } from './bodies.js';

const RAD = Math.PI / 180, R_EARTH = 6371;

// Polo norte (AR, Dec) y rotación W = W0 + W1·d desde J2000, según el informe IAU/WGCCRE
const SPIN = {
  sun: [286.13, 63.87, 84.176, 14.1844], mercury: [281.0103, 61.4155, 329.5988, 6.1385108],
  venus: [272.76, 67.16, 160.2, -1.4813688], earth: [0, 90, 190.147, 360.9856235],
  mars: [317.269, 54.432, 176.049863, 350.891982443], jupiter: [268.056595, 64.495303, 284.95, 870.536],
  saturn: [40.589, 83.537, 38.9, 810.7939024], uranus: [257.311, -15.175, 203.81, -501.1600928],
  neptune: [299.36, 43.46, 249.978, 541.1397757], pluto: [132.993, -6.163, 302.695, 56.3625225],
};

const gray = (map, tint, gain = 1.6) => ({ type: 'rock', map, tint, gray: true, gain });
const LOOKS = {
  mercury: gray('mercury.jpg', '#c9bcae', 1.5),
  venus: { type: 'gas', smooth: true, tint: '#e9d9b0', colors: ['#d9bf88', '#efe2bf', '#f7efd8'], atmo: { color: '#f3e2b4', strength: 0.55, height: 0.02 } },
  earth: { type: 'ocean', map: 'earth.jpg', gain: 1.25, atmo: { color: '#5b9dff', strength: 0.75, height: 0.022 } },
  moon: { type: 'rock', map: 'moon.jpg', height: 'moon_height.jpg', gain: 1.15 },
  mars: { type: 'rock', map: 'mars.jpg', gain: 1.5, atmo: { color: '#d9a27c', strength: 0.18, height: 0.018 } },
  jupiter: { type: 'gas', map: 'jupiter.jpg', atmo: { color: '#d9c3a0', strength: 0.22, height: 0.012 } },
  saturn: { type: 'gas', tint: '#e3cf9f', smooth: true, colors: ['#c9ac74', '#e8d6a8', '#f3e7c6'], atmo: { color: '#ead9ae', strength: 0.25, height: 0.014 } },
  uranus: { type: 'gas', tint: '#a7dde2', smooth: true, colors: ['#93cfd8', '#aee3e8', '#c2edf0'], atmo: { color: '#b9f0f5', strength: 0.35, height: 0.018 } },
  neptune: { type: 'gas', tint: '#6f9be0', smooth: true, colors: ['#5c8bd6', '#7fb0ea', '#a4cbf2'], atmo: { color: '#8dbcff', strength: 0.35, height: 0.018 } },
  io: { type: 'rock', map: 'io.jpg', gain: 1.4 },
  europa: gray('europa.jpg', '#e8dcc4', 1.9), ganymede: gray('ganymede.jpg', '#cbbfae', 2.6),
  callisto: gray('callisto.jpg', '#b5a48f', 2.6), titan: { type: 'gas', smooth: true, tint: '#dfa44c', colors: ['#d1943c', '#e0a850', '#eab766'], atmo: { color: '#e8a95a', strength: 0.7, height: 0.06 } },
  mimas: gray('mimas.jpg', '#d6d6d6'), enceladus: gray('enceladus.jpg', '#f4fafc', 2.4), tethys: gray('tethys.jpg', '#e6e6e2'),
  dione: gray('dione.jpg', '#dcdcd8'), rhea: gray('rhea.jpg', '#d8d5ce'), iapetus: gray('iapetus.jpg', '#cbbb9f'),
  triton: gray('triton.jpg', '#e8d3c8', 1.5), pluto: gray('pluto.jpg', '#e6d0b6', 1.6), charon: gray('charon.jpg', '#c0b6ae', 1.6),
};
const RINGS = {
  saturn: { inner: 1.28, outer: 2.349, kind: 0, color: '#e2d2ae' },
  uranus: { inner: 1.79, outer: 2.01, kind: 1, color: '#8a8f94' },
};

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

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
    return { label, look: { type: 'gas', colors, smooth: r < 6 && rand() < 0.6, seed, atmo: { color: colors[2], strength: 0.3, height: 0.018 } } };
  }
  if (T > 1100) return { label: 'Mundo de lava', look: { type: 'rock', lava: true, seed, colors: ['#1d1715', '#35251f', '#4a2c20'] } };
  if (T > 180 && T < 330 && r > 0.6 && rand() < 0.75)
    return { label: 'Templado con océanos', look: { type: 'ocean', seed, colors: ['#123a63', pick(['#5c6b3a', '#7a5a35', '#4a6a58']), '#a08a5f'], atmo: { color: pick(['#6aa8ff', '#8fc0ff', '#9fd0c8']), strength: 0.65, height: 0.022 } } };
  if (T < 170) return { label: 'Mundo helado', look: { type: 'rock', seed, colors: pick([['#8fa3b0', '#cfdbe2', '#f3f8fa'], ['#a68f80', '#d9cabd', '#f2ebe4']]) } };
  const base = pick(['#8c5a3c', '#8a7f74', '#a88a5e', '#6e6258']);
  return { label: T > 450 ? 'Rocoso abrasado' : 'Rocoso desértico', look: { type: 'rock', seed, colors: [shade(base, 0.55), base, shade(base, 1.5)], atmo: rand() < 0.4 ? { color: '#d8b48c', strength: 0.25, height: 0.015 } : undefined } };
}

const _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Body {
  constructor(o) {
    Object.assign(this, o); // id, name, parent, radius, orbit, look, ring, spin, info
    this.kind = o.kind || 'body';
    this.rel = new THREE.Vector3(); // respecto de la estrella, km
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
  get influence() { return this.kind === 'star' ? Infinity : this.radius * 100; }

  updatePosition(jd, origin) {
    if (this.orbit) {
      this.orbit.positionAt(jd, this.rel);
      if (this.parent) this.rel.add(this.parent.rel);
    }
    this.upos.copy(origin).addVec(this.rel);
  }
  updateSpin(jd) {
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
      this.mesh = new THREE.Mesh(SPHERE_LO, starMaterial(this.color));
      this.glow = makeGlow(this.color);
      group.add(this.glow);
    } else {
      this.mesh = new THREE.Mesh(SPHERE_LO, planetMaterial(this.look, this.ring));
      this.mesh.material.uniforms.uSunColor.value.setRGB(...starColor.map((c) => 0.45 + 0.55 * c));
      if (this.look.atmo) {
        this.atmo = new THREE.Mesh(SPHERE_HI, atmosphereMaterial(this.look.atmo));
        this.atmo.scale.setScalar(1 + this.look.atmo.height);
        this.mesh.add(this.atmo);
      }
      if (this.ring) this.mesh.add(this.ringMesh = makeRing(this.ring));
    }
    this.mesh.frustumCulled = false;
    if (this.atmo) this.atmo.frustumCulled = false;
    group.add(this.mesh);
  }
  dispose() {
    for (const m of [this.mesh, this.glow, this.atmo, this.ringMesh]) m?.material.dispose();
    this.ringMesh?.geometry.dispose();
    this.mesh = this.glow = this.atmo = this.ringMesh = null;
  }

  /** pixAngle: radianes por píxel */
  updateView(cam, pixAngle, time, camera) {
    this.upos.sub(cam, this.view);
    this.dist = this.view.length();
    this.px = this.dist > this.radius ? Math.asin(this.radius / this.dist) / pixAngle : 1e5; // radio en píxeles
    const outer = this.ring ? this.ring.outer : 1;
    this.mesh.visible = this.px * outer > 0.6;
    this.mesh.position.copy(this.view);
    this.mesh.quaternion.copy(this.quat);
    this.mesh.scale.setScalar(this.radius);
    this.mesh.geometry = this.px > 60 ? SPHERE_HI : SPHERE_LO;
    const inv = this.quat.clone().invert();
    const camL = _v.copy(this.view).negate().divideScalar(this.radius).applyQuaternion(inv);
    if (this.kind === 'star') {
      const u = this.mesh.material.uniforms;
      u.uCamL.value.copy(camL);
      u.uTime.value = time;
      const size = Math.max(this.px * 5, clamp(150 - 14 * Math.log2(1 + this.dist / this.radius / 215), 0, 150) * Math.sqrt(clamp(this.radius / 695700, 0.15, 4)));
      this.glow.visible = size > 4 && this.dist > this.radius * 1.02;
      this.glow.position.copy(this.view);
      this.glow.quaternion.copy(camera.quaternion);
      this.glow.scale.setScalar(size * pixAngle * this.dist);
      this.glow.material.uniforms.uDisk.value = clamp(this.px / size, 0, 0.9);
      this.glow.material.uniforms.uK.value = clamp(size / 60, 0.2, 1);
      return;
    }
    const sunL = _x.copy(this.rel).negate().normalize().applyQuaternion(inv);
    for (const m of [this.mesh, this.atmo, this.ringMesh]) if (m) {
      m.material.uniforms.uSunL.value.copy(sunL);
      m.material.uniforms.uCamL.value.copy(camL);
    }
    this.mesh.material.uniforms.uPixel.value = pixAngle;
  }
}

// Pasos angulares exponenciales: ~200 km junto al cuerpo, ~5° en el lado opuesto
const ORBIT_STEPS = Array.from({ length: 801 }, (_, i) => {
  const s = i / 400 - 1;
  return Math.PI * Math.sign(s) * (Math.exp(11 * Math.abs(s)) - 1) / (Math.exp(11) - 1);
});

export class System {
  constructor(cat, idx) {
    this.idx = idx;
    const phys = starPhysics(cat.mag[idx], cat.temp[idx]);
    const exo = cat.exo[idx];
    this.real = idx === 0 || !!exo;
    this.color = tempColor(cat.temp[idx]);
    this.absmag = cat.mag[idx];
    this.origin = UPos.fromLy(cat.pos[idx * 3], cat.pos[idx * 3 + 1], cat.pos[idx * 3 + 2]);
    const star = this.star = new Body({
      id: `star${idx}`, kind: 'star', name: idx === 0 ? 'Sol' : cat.names[idx], starIdx: idx, color: this.color,
      radius: idx === 0 ? 695700 : exo?.rad ? exo.rad * 695700 : phys.radius, spin: idx === 0 ? SPIN.sun : null, day: 25,
      lum: idx === 0 ? 1 : phys.lum, temp: exo?.teff || cat.temp[idx], spect: cat.spect[idx],
    });
    this.bodies = [star];
    if (idx === 0) this.buildSolar(cat); else this.buildExo(cat, exo, phys.lum, exo?.mass || phys.lum ** 0.27 || 1);
    this.planets = this.bodies.filter((b) => b !== star && b.parent === star);
    const major = this.planets.filter((b) => idx !== 0 || b.radius > 2000);
    this.range = Math.max(star.radius * 20, ...major.map((b) => b.orbit.a * (1 + b.orbit.e))); // hasta el último planeta
    for (const p of this.planets) {
      p.moons = this.bodies.filter((b) => b.parent === p);
      p.reach = Math.max(p.radius * 7, ...p.moons.map((m) => m.orbit.a));
    }
    this.extent = Math.max(star.radius * 50, ...this.planets.map((b) => b.orbit.a));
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

  update(jd) { for (const b of this.bodies) { b.updatePosition(jd, this.origin); b.updateSpin(jd); } }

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
        uniforms: { uColor: { value: new THREE.Color(body.color).lerp(new THREE.Color('#7f93a8'), 0.45) }, uAlpha: { value: 1 } },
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
    const c = new THREE.Vector3(), p = { x: 0, y: 0, z: 0 };
    for (const { body, line } of this.lines) {
      body.parent.upos.sub(cam, c);
      const px = body.orbit.a / Math.max(c.length(), 1) / pixAngle; // tamaño en pantalla
      // Resalta las órbitas de la escala actual y atenúa las demás
      const focus = !level ? 1 : level === 1 ? (body.parent === world ? 2.2 : 0.35) : level === 2 && !body.isMoon ? 1.5 : 0.7;
      const alpha = show * focus * clamp((px - 8) / 30, 0, 1) * (body.isMoon ? 0.4 * clamp((9000 - px) / 6000, 0, 1) : 0.55);
      line.visible = alpha > 0.01;
      if (!line.visible) continue;
      line.material.uniforms.uAlpha.value = alpha;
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
    this.bodies.forEach((b, i) => (b.kind === 'star' ? new THREE.Color(0, 0, 0) : new THREE.Color(b.color).lerp(new THREE.Color('#fff'), 0.35)).toArray(col, i * 3));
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
      if (b.kind === 'star' || b.px > 1.5) { m.setX(i, 40); return; }
      const ds = b.rel.length(), cosA = b.rel.dot(b.view) / (ds * b.dist || 1); // ángulo de fase
      const atPlanet = this.absmag + 5 * Math.log10(ds / 3.0857e14);
      m.setX(i, atPlanet - 2.5 * Math.log10(0.35 * (b.radius / b.dist) ** 2 * ((1 + cosA) / 2) ** 1.5 + 1e-40));
    });
    p.needsUpdate = m.needsUpdate = true;
  }

  updateView(cam, camera, pixAngle, time, showOrbits, px, level, world) {
    for (const b of this.bodies) b.updateView(cam, pixAngle, time, camera);
    this.updateOrbits(cam, pixAngle, showOrbits, level, world);
    this.updateDots(px);
  }
}
