import * as THREE from 'three';
import { UPos, LY, AU } from './upos.js';
import { loadCatalog } from './catalog.js';
import { makeStarField, makeGalaxyGrains, makeSmallBodies } from './stars.js';
import { LEVELS, pickLevel } from './scales.js';
import { Galaxy, makeLocalGroup, makeRegions } from './galaxy.js';
import { System } from './systems.js';
import { Ship } from './ship.js';
import { FreeCam } from './freecam.js';
import { Labels, renderInfo, setupSearch, HELP } from './hud.js';
import { DeepSky } from './deepsky.js';
import { Quality } from './quality.js';
import { clamp, smooth, galToLy, starPhysics } from './util.js';
import { dist, speed } from './format.js';
import { toSlider, fromSlider, stepRate, rateName } from './timescale.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const NEAR_SYSTEM = 1; // años luz

async function start() {
  const cat = await loadCatalog();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);
  const camera = new THREE.PerspectiveCamera(60, 1, 1e-3, 1e22);
  const scene = new THREE.Scene(), sky = new THREE.Scene();

  const galaxy = new Galaxy(), stars = makeStarField(cat), grains = makeGalaxyGrains(), local = makeLocalGroup();
  const deep = new DeepSky(cat.clusters, galaxy.uniforms.uNoise.value);
  sky.add(galaxy.composite, local.group, grains, stars, deep.group);
  const small = makeSmallBodies(cat.small);
  scene.add(small);
  const ship = new Ship(), free = new FreeCam();
  scene.add(ship.mesh);

  const milkyWay = { kind: 'galaxy', id: 'mw', name: 'Vía Láctea', radius: 52000 * LY, modeled: 'Modelo basado en mediciones de brazos y barra', upos: UPos.fromLy(...galToLy({ x: 0, y: 0, z: 0 }).toArray()) };

  const regions = makeRegions();
  const m31 = local.list[0].upos.toLy(new THREE.Vector3()).multiplyScalar(0.5);
  const localGroup = { kind: 'galaxy', id: 'lg', name: 'Grupo Local', radius: 1.6e6 * LY, modeled: 'Punto medio entre la Vía Láctea y Andrómeda', upos: UPos.fromLy(m31.x, m31.y, m31.z) };

  // ------------------------------------------------------------ sistemas
  const systems = new Map();
  const getSystem = (idx) => {
    if (!systems.has(idx)) {
      const s = new System(cat, idx);
      for (const b of s.bodies) b.system = s;
      s.update(jd);
      systems.set(idx, s);
    }
    return systems.get(idx);
  };
  let active = null;
  const setActive = (sys) => {
    if (sys === active) return;
    active?.deactivate(scene);
    active = sys;
    active?.activate(scene);
  };

  const starTarget = (idx) => {
    if (systems.has(idx)) return systems.get(idx).star;
    const p = starPhysics(cat.mag[idx], cat.temp[idx]);
    return { kind: 'star', starIdx: idx, id: `star${idx}`, name: cat.names[idx], radius: p.radius, lum: p.lum, temp: cat.temp[idx], spect: cat.spect[idx],
      upos: UPos.fromLy(cat.pos[idx * 3], cat.pos[idx * 3 + 1], cat.pos[idx * 3 + 2]) };
  };

  // -------------------------------------------------------------- estado
  let jd = Date.now() / 86400000 + 2440587.5;
  let rate = 1, paused = false, mode = 'ship', selected = null, aligning = false;
  const show = { orbits: true, labels: true, small: true, deep: true };
  const keys = {}, cam = new UPos(), camLy = new THREE.Vector3();

  const sol = getSystem(0);
  const body = (id) => sol.bodies.find((b) => b.id === id);
  {
    // Inicio: junto a la Luna, con su cara iluminada a un lado y la Tierra al fondo.
    const moon = body('moon'), earth = body('earth');
    const toEarth = earth.rel.clone().sub(moon.rel).normalize(), toSun = moon.rel.clone().negate().normalize();
    const side = toEarth.clone().cross(toSun).normalize();
    const lit = toSun.clone().addScaledVector(toEarth, -toSun.dot(toEarth)).normalize();
    const offset = toEarth.clone().multiplyScalar(-3400).addScaledVector(lit, 2900).addScaledVector(side, 500);
    const look = toEarth.clone().addScaledVector(lit, -0.42);
    ship.place(moon, offset, look, side);
    selected = moon;
  }

  // ---------------------------------------------------------- selección
  const select = (t) => { selected = t; refreshInfo(); };
  const goTo = (t, d) => {
    if (t.kind === 'star') t = getSystem(t.starIdx).star;
    if (mode !== 'free') setMode('free');
    trail.push(free.snapshot());
    if (trail.length > 50) trail.shift();
    free.focusOn(t, d);
    select(t);
    drawBack();
  };
  // Historial de vistas: cualquier salto se puede deshacer
  const trail = [];
  function drawBack() {
    $('back').hidden = mode !== 'free' || !trail.length;
    if (trail.length) $('back').textContent = `← Volver a ${trail.at(-1).focus.name}`;
  }
  function goBack() {
    if (mode !== 'free' || !trail.length) return;
    const v = trail.pop();
    free.focusOn(v.focus, v.dist, v.offset, { yaw: v.yaw, pitch: v.pitch });
    select(v.focus);
    drawBack();
  }
  function refreshInfo() {
    const t = selected;
    if (!t) return renderInfo(null, cat);
    const acts = [];
    if (mode === 'ship') acts.push(['Apuntar (G)', () => { aligning = true; }, 1], ['Inspeccionar', () => goTo(t)]);
    else {
      const here = free.focus === t || (t.kind === 'star' && free.focus?.starIdx === t.starIdx);
      if (!here) acts.push(['Viajar', () => visit(t), 1]);
      if (t.kind === 'star') acts.push(['Ver sistema', () => goTo(t, getSystem(t.starIdx).extent * 2.6)]);
      if (t.kind === 'body' && t.parent) acts.push([`Ir a ${t.parent.name}`, () => goTo(t.parent)]);
      if (t.kind !== 'galaxy' && t.kind !== 'region') acts.push(['Traer la nave acá', () => bringShip(t)]);
    }
    renderInfo(t, cat, acts);
  }
  function bringShip(t) {
    if (t.kind === 'nebula' || t.kind === 'cluster') { // punto libre, mirando hacia el objeto
      const at = t.upos.clone().addVec(new THREE.Vector3(0, 0, t.radius * 2).applyQuaternion(free.quat));
      ship.placeAt(at, free.quat);
      return setMode('ship');
    }
    if (t.kind === 'star') t = getSystem(t.starIdx).star;
    const back = new THREE.Vector3(0, 0, t.radius * (t.kind === 'star' ? 6 : 3) + 5).applyQuaternion(free.quat);
    ship.place(t, back, back.clone().negate(), new THREE.Vector3(0, 1, 0).applyQuaternion(free.quat));
    setMode('ship');
  }

  function setMode(m) {
    if (m === mode && free.focus) return;
    if (m === 'free') {
      document.exitPointerLock?.();
      if (!free.focus || mode === 'ship') { // arranca exactamente desde la vista de la nave
        const f = ship.ref || milkyWay;
        free.focus = f; free.fly = null;
        const e = new THREE.Euler().setFromQuaternion(ship.quat, 'YXZ');
        free.yaw = e.y; free.pitch = clamp(e.x, -1.5, 1.5);
        const d = Math.max(ship.pos.sub(f.upos, free.offset).length(), free.min(f));
        free.dist = free.goal = d;
        free.offset.sub(new THREE.Vector3(0, 0, d).applyEuler(new THREE.Euler(free.pitch, free.yaw, 0, 'YXZ')));
        free.focusOn(f, d);
        if (selected?.kind !== 'galaxy') selected = f;
      }
    }
    mode = m;
    hint(m === 'ship' ? 'Clic para tomar el control · W A S D para volar · mouse para girar' : 'Arrastrá para girar · rueda para alejarte hasta ver la galaxia · clic para ver un astro · doble clic para viajar');
    document.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); });
    $('scales').hidden = m !== 'free';
    $('cross').hidden = m !== 'ship';
    drawBack();
    refreshInfo();
  }
  let hintTimer;
  function hint(text, ms = 7000) {
    $('hint').textContent = text; $('hint').style.opacity = 1;
    clearTimeout(hintTimer); hintTimer = setTimeout(() => { $('hint').style.opacity = 0; }, ms);
  }

  // ------------------------------------------------------------- escalas
  let level = 0, world = null, lastSystem = sol, lastWorld = body('earth'), membersKey = '';
  const worldView = (w) => goTo(w, Math.max(w.moons.length ? w.reach * 2.4 : 0, w.radius * 5));
  /** Desde lejos, elegir una estrella lleva a ver su sistema completo */
  const visit = (t) => {
    if (t.kind === 'star' && level >= 3) { const s = getSystem(t.starIdx); goTo(s.star, s.range * 3.2); }
    else goTo(t);
  };
  const LEVEL_GO = {
    1: () => worldView(lastWorld.system === lastSystem ? lastWorld : lastSystem.planets[0]),
    2: () => goTo(lastSystem.star, lastSystem.range * 3.2),
    3: () => goTo(lastSystem.star, 28 * LY),
    4: () => goTo(lastSystem.star, 2600 * LY),
    5: () => { goTo(milkyWay, 105000 * LY); free.fly.turn = { yaw: free.yaw, pitch: -0.95 }; },
    6: () => goTo(localGroup, 3.6e6 * LY),
  };
  for (const l of LEVELS) {
    const b = document.createElement('button');
    b.textContent = l.name; b.dataset.level = l.id;
    b.onclick = () => { LEVEL_GO[l.id](); b.blur(); };
    $('scales').append(b);
  }
  const members = document.createElement('div');
  members.id = 'members';

  const focusLy = new THREE.Vector3();
  const hosts = Object.keys(cat.exo).map(Number);
  let nearHosts = [], nearNebulae = [], nearClusters = [], hostsT = 0;
  function updateLevel(now) {
    if (mode !== 'free') { level = 0; world = null; return; }
    let worldRatio = 0, near = null;
    if (active) for (const p of active.planets) if (p.reach / p.dist > worldRatio) { worldRatio = p.reach / p.dist; near = p; }
    const nearest = cat.nearest(camLy).dist * LY;
    const span = Math.max(free.dist, nearest);
    const next = pickLevel({ worldRatio, systemRatio: active ? active.range / active.star.dist : 0, span, toGalaxy: milkyWay.upos.sub(cam, tmp).length(),
      deep: (free.focus.kind === 'nebula' || free.focus.kind === 'cluster') && free.dist < Math.max(free.focus.radius * 40, 300 * LY) }, level);
    world = next === 1 ? near : null;
    if (active) lastSystem = active;
    if (world) lastWorld = world;
    if (next !== level) {
      level = next;
      document.querySelectorAll('[data-level]').forEach((b) => {
        const on = +b.dataset.level === level;
        b.classList.toggle('on', on); b.setAttribute('aria-current', on);
        if (on) b.after(members);
      });
      hostsT = 0;
    }
    if (now - hostsT > 400) {
      hostsT = now;
      free.focus.upos.clone().addVec(free.offset).toLy(focusLy);
      if (level === 4) {
        const byDist = (a, b) => a.p.distanceTo(focusLy) - b.p.distanceTo(focusLy);
        nearNebulae = [...deep.nebulae].sort(byDist);
        nearClusters = deep.clusters.filter((c) => c.p.distanceTo(focusLy) < Math.max(free.dist / LY, 1500)).sort(byDist);
      }
      if (level === 3) {
        const reach = Math.max(span / LY, 12);
        nearHosts = [];
        for (const i of hosts) {
          const d = Math.hypot(cat.pos[i * 3] - focusLy.x, cat.pos[i * 3 + 1] - focusLy.y, cat.pos[i * 3 + 2] - focusLy.z);
          if (d < reach) nearHosts.push({ i, d, n: cat.exo[i].planets.length });
        }
        nearHosts.sort((a, b) => a.d - b.d);
      }
      drawMembers();
    }
  }
  function drawMembers() {
    let list = [];
    if (level === 1 && world) list = [[world, 'planeta'], ...world.moons.map((m) => [m, 'luna', 1])];
    if (level === 2 && active) list = [[active.star, 'estrella'], ...active.planets.map((p) => [p, p.moons.length ? `${p.moons.length} luna${p.moons.length > 1 ? 's' : ''}` : p.label === 'Planeta enano' ? 'enano' : '', 1])];
    if (level === 3) {
      const own = lastSystem.star.starIdx;
      list = [...(own === 0 ? [[sol.star, '8 planetas']] : []), ...nearHosts.slice(0, 25).map((h) => [starTarget(h.i), `${h.n} planeta${h.n > 1 ? 's' : ''}`])];
    }
    if (level === 4) list = [...nearNebulae.map((x) => [x, 'nebulosa']), ...nearClusters.filter((c) => c.famous).slice(0, 12).map((c) => [c, 'cúmulo']), ...nearClusters.filter((c) => !c.famous).slice(0, 15).map((c) => [c, 'cúmulo'])];
    if (level === 5) list = [[milkyWay, 'centro'], ...regions.map((r) => [r, '', 1]), [sol.star, 'estás acá', 1]];
    if (level === 6) list = [[milkyWay, 'espiral'], ...local.list.map((g) => [g, ['espiral', 'irregular', 'elíptica'][g.type]])];
    const key = level + list.map(([t]) => t.id || t.name).join('|');
    if (key === membersKey) return;
    membersKey = key;
    members.replaceChildren(...list.map(([t, note, sub]) => {
      const b = document.createElement('button'), s = document.createElement('small');
      b.append(t.name); s.textContent = note; b.append(s);
      if (sub) b.className = 'sub';
      b.onclick = () => { b.blur(); if (t.moons && level === 2) worldView(t); else visit(t); };
      return b;
    }));
  }
  document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { setMode(b.dataset.mode); b.blur(); }; });

  // ----------------------------------------------------------- buscador
  const proper = cat.meta.proper;
  setupSearch((q) => {
    const out = [], score = (n) => (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 9);
    const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const pq = plain(q);
    for (const b of [...sol.bodies, milkyWay, ...local.list]) {
      const s = Math.min(score(b.name.toLowerCase()), plain(b.name).startsWith(pq) ? 1 : plain(b.name).includes(pq) ? 2 : 9);
      if (s < 9) out.push({ s: s - 0.6, name: b.name, note: b.kind === 'galaxy' ? 'galaxia' : b.isMoon ? `luna de ${b.parent.name}` : b.kind === 'star' ? 'estrella' : 'Sistema Solar', get: () => b });
    }
    for (const t of deep.list) {
      const s = Math.min(score(plain(t.name).replace(q, pq)), score(t.alt.toLowerCase()), plain(t.name).includes(pq) ? 2 : 9);
      if (s < 9) out.push({ s: s - (t.kind === 'nebula' || t.famous ? 0.5 : -0.1), name: t.name, note: t.kind === 'nebula' ? 'nebulosa' : 'cúmulo', get: () => t });
    }
    for (let i = 1; i < cat.n; i++) {
      const s = score(cat.lower[i]);
      if (s < 9) out.push({ s: s + (cat.exo[i] ? -0.1 : 0) + cat.names[i].length / 100, name: cat.names[i], note: cat.exo[i] ? `${cat.exo[i].planets.length} planeta${cat.exo[i].planets.length > 1 ? 's' : ''}` : 'estrella', get: () => starTarget(i) });
    }
    for (const [i, s] of Object.entries(cat.exo)) for (const p of s.planets) {
      const k = score(p.n.toLowerCase());
      if (k < 9) out.push({ s: k + 0.05 + p.n.length / 100, name: p.n, note: 'exoplaneta', get: () => getSystem(+i).bodies.find((b) => b.id === p.n) });
    }
    return out.sort((a, b) => a.s - b.s).slice(0, 12);
  }, (r) => {
    const t = r.get();
    if (mode === 'free') goTo(t); else { select(t); aligning = true; }
  });

  // ------------------------------------------------------------ entrada
  const typing = () => document.activeElement === $('q') || $('help').open;
  function drawTime() {
    $('speed').value = toSlider(rate);
    $('rate').textContent = paused ? 'En pausa' : rateName(rate);
    $('speed').setAttribute('aria-valuetext', $('rate').textContent);
    $('pause').textContent = paused ? 'Reanudar' : 'Pausar';
  }
  const setRate = (r) => { rate = r; paused = false; drawTime(); };
  const togglePause = () => { paused = !paused; drawTime(); };
  addEventListener('keydown', (e) => {
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    keys[e.code] = true; released.delete(e.code);
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (e.key === '/') { e.preventDefault(); document.exitPointerLock?.(); $('q').focus(); return; }
    if (e.key === ',') setRate(stepRate(rate, -1));
    if (e.key === '.') setRate(stepRate(rate, 1));
    if (e.code === 'KeyP') togglePause();
    if (e.key === '?') openHelp();
    if (e.code === 'KeyF') setMode(mode === 'ship' ? 'free' : 'ship');
    if (e.code === 'KeyG' && selected) aligning = true;
    if (e.code === 'KeyT' && mode === 'ship') { const t = pick(innerWidth / 2, innerHeight / 2, 60); if (t) select(t); }
    const toggle = { KeyO: 'orbits', KeyL: 'labels', KeyB: 'small', KeyN: 'deep' }[e.code];
    if (toggle) { show[toggle] = !show[toggle]; drawShow(); }
    if (e.key === 'Backspace') { e.preventDefault(); goBack(); }
  });
  // La tecla se suelta al final del cuadro: un toque muy breve también cuenta
  const released = new Set();
  addEventListener('keyup', (e) => released.add(e.code));
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  $('speed').addEventListener('input', (e) => setRate(fromSlider(+e.target.value)));
  $('speed').addEventListener('pointerup', (e) => e.target.blur());
  $('pause').onclick = (e) => { togglePause(); e.currentTarget.blur(); };
  $('now').onclick = (e) => { jd = Date.now() / 86400000 + 2440587.5; setRate(1); e.currentTarget.blur(); };
  drawTime();
  $('help').innerHTML = HELP;
  const openHelp = () => { document.exitPointerLock?.(); $('help').showModal(); };
  $('helpBtn').onclick = (e) => { openHelp(); e.currentTarget.blur(); };

  const drawShow = () => document.querySelectorAll('[data-show]').forEach((c) => { c.checked = show[c.dataset.show]; });
  document.querySelectorAll('[data-show]').forEach((c) => { c.onchange = () => { show[c.dataset.show] = c.checked; c.blur(); }; });
  drawShow();
  $('back').onclick = (e) => { goBack(); e.currentTarget.blur(); };
  $('setBtn').onclick = (e) => { const s = $('settings'); s.hidden = !s.hidden; e.currentTarget.setAttribute('aria-expanded', !s.hidden); e.currentTarget.blur(); };

  /** Un clic solo selecciona; hace falta un segundo clic sobre lo mismo para viajar */
  let lastTap = { id: null, t: 0 };
  function tap(t) {
    const id = t.id || t.name, now = performance.now(), twice = lastTap.id === id && now - lastTap.t < 450;
    lastTap = { id: twice ? null : id, t: now };
    if (twice) return visit(t);
    select(t);
    hint(`Seleccionaste ${t.name} · doble clic o “Viajar” para ir`, 3000);
  }

  let drag = null;
  const locked = () => document.pointerLockElement === canvas;
  const turn = (dx, dy) => {
    if (mode === 'ship') { ship.look(dx * 0.0022, dy * 0.0022); if (Math.hypot(dx, dy) > 2) aligning = false; }
    else free.rotate(dx * 0.005, dy * 0.005);
  };
  canvas.addEventListener('pointerdown', (e) => {
    document.activeElement?.blur();
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    if (mode === 'ship' && e.pointerType === 'mouse') {
      // Si el navegador no permite capturar el puntero, arrastrar funciona igual.
      try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* arrastre */ }
    } else canvas.setPointerCapture(e.pointerId);
  });
  addEventListener('pointermove', (e) => {
    if (locked()) return turn(e.movementX, e.movementY);
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    turn(dx, dy);
  });
  addEventListener('pointerup', (e) => {
    if (drag && drag.moved < 5 && mode === 'free' && e.target === canvas) { const t = pick(e.clientX, e.clientY, 9); if (t) tap(t); }
    drag = null;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = clamp(e.deltaY / 100, -4, 4);
    if (mode === 'free') free.zoom(s);
    else ship.throttle = clamp(ship.throttle * Math.exp(-s * 0.18), 0.02, 3);
  }, { passive: false });

  /** Objeto bajo un punto de la pantalla (tolerancia en píxeles) */
  function pick(x, y, tol) {
    const th = Math.tan(camera.fov * Math.PI / 360), h = innerHeight;
    const ray = new THREE.Vector3((x / innerWidth * 2 - 1) * th * camera.aspect, (1 - y / h * 2) * th, -1).normalize().applyQuaternion(camera.quaternion);
    let best = null, bestD = Infinity;
    if (active) for (const b of active.bodies) {
      const ang = ray.angleTo(b.view) / pixAngle;
      if (ang < Math.max(b.px, 0) + tol && ang < bestD + (b.px > 5 ? 1e9 : 0)) {
        if (b.px > 5 && ang < b.px && best?.px > 5 && best.dist < b.dist) continue;
        best = b; bestD = ang;
      }
    }
    if (best) return best;
    // Nebulosas, cúmulos y galaxias: solo si están marcados o tienen tamaño visible
    let far = null, farD = tol;
    const consider = (t, view, r) => { const d = ray.angleTo(view) / pixAngle - Math.min(r, 120) * 0.6; if (d < farD) { farD = d; far = t; } };
    if (level >= 5) {
      if (level === 5) for (const r of regions) consider(r, r.upos.sub(cam, new THREE.Vector3()), 0);
      if (level === 6) consider(milkyWay, milkyWay.upos.sub(cam, new THREE.Vector3()), 0);
    }
    for (const g of local.list) { const v = g.upos.sub(cam, new THREE.Vector3()), r = g.radius / v.length() / pixAngle; if (level === 6 || r > 4) consider(g, v, r); }
    if (show.deep && level !== 6) for (const t of deep.list) if (t.px > 5 && t.dist > t.radiusLy) consider(t, t.upos.sub(cam, new THREE.Vector3()), t.px);
    if (far && level >= 4) return far;
    if (level >= 5) return null; // a esta escala una estrella suelta es ruido de fondo
    let score = Infinity, idx = -1;
    const cosTol = Math.cos(tol * pixAngle);
    for (let i = 0, j = 0; i < cat.n; i++, j += 3) {
      const dx = cat.pos[j] - camLy.x, dy = cat.pos[j + 1] - camLy.y, dz = cat.pos[j + 2] - camLy.z, d = Math.hypot(dx, dy, dz);
      const c = (dx * ray.x + dy * ray.y + dz * ray.z) / d;
      if (c < cosTol) continue;
      const m = cat.mag[i] + 5 * Math.log10(d / 32.6156);
      if (m > stars.material.uniforms.uLimit.value - 0.5) continue; // solo estrellas que se ven bien
      const s = m + Math.acos(Math.min(1, c)) / pixAngle * 0.35;
      if (s < score) { score = s; idx = i; }
    }
    return idx >= 0 ? starTarget(idx) : far;
  }

  // ----------------------------------------------------------- etiquetas
  const labels = new Labels((t) => { if (mode === 'free' && t !== ship) tap(t); else if (t !== ship) select(t); });
  const tmp = new THREE.Vector3();
  const properTargets = proper.map((i) => ({ i, t: null }));
  function collectLabels() {
    const items = [];
    if (!show.labels) return items;
    if (active) for (const b of active.bodies) {
      if (b.isMoon) {
        const sep = b.orbit.a / b.dist / pixAngle;
        if (b.parent !== world && (level > 1 || sep < 28 || (b.radius < 100 && sep < 160))) continue;
        if (sep < 12) continue;
      }
      if (level >= 3 && b.kind !== 'star') continue;
      if (level >= 4) continue;
      if (b !== selected && b.dist > 3 * LY && b.kind !== 'star') continue;
      items.push({ target: b, name: b.name, cls: b.kind === 'star' ? 'star' : b.isMoon ? 'moon' : '', px: b.px, view: b.view,
        level: b.kind === 'star' ? (level === 3 ? 3 : 2) : b === world || b.parent === world ? 1 : b.isMoon ? 0 : 2,
        pri: b.kind === 'star' ? 900 : (b.isMoon ? 300 : 600) + Math.log10(b.radius) * 10 + Math.min(b.px, 50) });
    }
    const D = camLy.length();
    if (level === 3) { // de lejos se priorizan los sistemas con más planetas conocidos
      const reach = Math.max(free.dist / LY, 12), shown = nearHosts.length > 70
        ? [...nearHosts].sort((a, b) => (b.n - 3 * b.d / reach) - (a.n - 3 * a.d / reach)).slice(0, 70) : nearHosts;
      for (const h of shown) {
        if (h.i === active?.idx) continue;
        const j = h.i * 3;
        items.push({ target: starTarget(h.i), name: cat.names[h.i], cls: 'star', level: 3, pri: 300 + h.n * 10 - 20 * h.d / reach,
          view: new THREE.Vector3(cat.pos[j] - camLy.x, cat.pos[j + 1] - camLy.y, cat.pos[j + 2] - camLy.z).multiplyScalar(LY) });
      }
    }
    if (D < 4000 && level < 4) for (const p of properTargets) {
      const j = p.i * 3;
      tmp.set(cat.pos[j] - camLy.x, cat.pos[j + 1] - camLy.y, cat.pos[j + 2] - camLy.z);
      const d = tmp.length(), m = cat.mag[p.i] + 5 * Math.log10(d / 32.6156);
      if (p.i === active?.idx || (level === 3 && cat.exo[p.i]) || (m > 2.2 && (d > 14 || (D < 0.5 && m > 6)) && !(D > 100 && cat.mag[p.i] < -4))) continue;
      p.t ||= starTarget(p.i);
      items.push({ target: p.t, name: cat.names[p.i], cls: m > 1 ? 'star far' : 'star', view: tmp.clone().multiplyScalar(LY), pri: 200 - m * 5 });
    }
    if (show.deep && level < 5) {
      for (const t of deep.nebulae) {
        if (level !== 4 && t.px < 12) continue;
        items.push({ target: t, name: t.name, cls: 'nebula', level: 4, px: t.px, view: t.upos.sub(cam, new THREE.Vector3()), pri: 500 + Math.min(t.px, 100) });
      }
      if (level === 4) for (const t of [...nearClusters].sort((a, b) => (b.famous - a.famous) || b.px - a.px).slice(0, 45))
        items.push({ target: t, name: t.name, cls: 'cluster', level: 4, px: t.px, view: t.upos.sub(cam, new THREE.Vector3()), pri: 300 + (t.famous ? 100 : 0) + Math.min(t.px, 90) });
    }
    if (level === 5) for (const r of regions) items.push({ target: r, name: r.name, cls: 'galaxy', level: 5, view: r.upos.sub(cam, new THREE.Vector3()), pri: 650 });
    for (const g of [milkyWay, ...local.list]) {
      const v = g.upos.sub(cam, new THREE.Vector3());
      const inside = v.length() < g.radius * 0.9;
      if (g === milkyWay && D < 2500) continue;
      if (level !== 6 && !inside && g.radius / v.length() / pixAngle < (g.type === 2 || g.diam < 10 ? 2.5 : 4)) continue;
      items.push({ target: g, name: g === milkyWay && (inside || level === 5) ? 'Centro galáctico' : g.name, cls: 'galaxy', level: g === milkyWay && level === 5 ? 5 : 6, view: v, pri: g === milkyWay ? 700 : 120 + Math.log10(g.radius) });
    }
    if (D < 4e5 && (level === 4 || level === 5 || (D > 2500 && active?.idx !== 0))) items.push({ target: sol.star, name: 'Sol', cls: 'star', level, view: sol.star.upos.sub(cam, new THREE.Vector3()), pri: 950 });
    if (level) for (const it of items) { // resaltar la escala actual, atenuar el resto
      it.hl = it.level === level;
      it.cls += it.hl ? ' hl' : ' dim';
      if (it.hl) it.pri += 1000;
    }
    if (mode === 'free' && level < 5) items.push({ target: ship, name: 'Tu nave', cls: 'ship', view: ship.mesh.position.clone(), pri: 250 });
    if (selected && selected !== ship) {
      const it = items.find((i) => i.target === selected || (selected.starIdx != null && i.target.starIdx === selected.starIdx));
      if (it) { it.pri = 2000; it.cls += ' sel'; }
      else items.push({ target: selected, name: selected.name, cls: 'sel', view: selected.upos.sub(cam, new THREE.Vector3()), pri: 2000 });
    }
    return items;
  }

  // --------------------------------------------------------------- bucle
  let pixAngle = 0.001, W = 0, H = 0;
  const quality = new Quality(() => resize());
  $('quality').value = quality.choice;
  $('quality').onchange = (e) => { quality.set(e.target.value); e.target.blur(); };
  function resize() {
    W = innerWidth; H = innerHeight;
    if (!W || !H) return;
    const q = quality.preset;
    renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    galaxy.setQuality(q, renderer.domElement.width, renderer.domElement.height);
    deep.setQuality(q, renderer.domElement.width, renderer.domElement.height);
    grains.geometry.setDrawRange(0, Math.round(grains.geometry.attributes.position.count * q.grains));
    small.geometry.setDrawRange(0, Math.round(small.geometry.attributes.position.count * q.small));
    pixAngle = 2 * Math.tan(camera.fov * Math.PI / 360) / H;
  }
  addEventListener('resize', resize);
  resize();

  const fr = Math.fround;
  let clearance = 1000, last = performance.now(), hudT = 0;

  function step(dt, time, clock = dt) {
    if (!paused) jd += clock * rate / 86400;
    // Un sistema con foco o con la nave sigue moviéndose aunque no esté a la vista
    const updated = new Set([active, ship.ref?.system, free.focus?.system, selected?.system]);
    for (const s of updated) s?.update(jd);
    ship.sync();

    if (mode === 'ship') {
      if (keys.KeyQ || keys.KeyE) ship.look(0, 0, ((keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0)) * dt * 1.2);
      if (aligning && selected) {
        const to = selected.upos.sub(ship.pos, tmp).normalize(), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quat);
        const ang = fwd.angleTo(to);
        if (ang < 0.0005) aligning = false;
        const axis = fwd.clone().cross(to);
        if (axis.lengthSq() < 1e-14) axis.set(0, 1, 0).applyQuaternion(ship.quat);
        ship.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(axis.normalize(), ang * (1 - Math.exp(-dt * 4)))).normalize();
      }
      ship.pos.toLy(camLy);
      const near = cat.nearest(camLy);
      if (near.dist < NEAR_SYSTEM) setActive(getSystem(near.idx));
      else if (active && active.origin.sub(ship.pos, tmp).length() > NEAR_SYSTEM * 1.3 * LY) setActive(null);
      if (active) active.update(jd);
      ship.chooseRef(active);
      clearance = near.dist * LY;
      if (active) {
        if (active.idx === near.idx) clearance = Infinity;
        for (const b of active.bodies) clearance = Math.min(clearance, b.upos.sub(ship.pos, tmp).length() - b.radius);
      }
      clearance = Math.max(clearance, 0);
      ship.move(dt, typing() ? {} : keys, clearance, active);
      ship.cameraFrom(cam, camera);
    } else {
      free.update(dt, typing() ? {} : keys);
      free.cameraFrom(cam, camera);
      const f = free.focus;
      if (f.system && free.dist + free.offset.length() < 2e5 * LY) setActive(f.system);
      else {
        cam.toLy(camLy);
        const near = cat.nearest(camLy);
        setActive(near.dist < NEAR_SYSTEM ? getSystem(near.idx) : null);
      }
    }

    // Vista: todo se expresa respecto de la cámara, que siempre está en el origen
    cam.toLy(camLy);
    camera.updateMatrixWorld();
    const D = camLy.length(), px = renderer.getPixelRatio();
    const su = stars.material.uniforms;
    su.uHi.value.set(fr(camLy.x), fr(camLy.y), fr(camLy.z));
    su.uLo.value.set(camLy.x - su.uHi.value.x, camLy.y - su.uHi.value.y, camLy.z - su.uHi.value.z);
    su.uPx.value = px;
    su.uLimit.value = 6.9 - 0.9 * smooth(1.5, 2.6, Math.log10(D + 1)) + 3.6 * smooth(3, 4.1, Math.log10(D + 1));
    const gu = grains.material.uniforms;
    gu.uCam.value.copy(camLy); gu.uPx.value = px;
    gu.uFade.value = smooth(1500, 9000, D);
    grains.visible = gu.uFade.value > 0;
    galaxy.composite.material.uniforms.uGain.value = 0.42 + 1.5 * smooth(3, 4.6, Math.log10(D + 1));
    for (const g of local.list) g.update(cam);
    deep.group.visible = show.deep;
    if (show.deep) deep.update(cam, camLy, camera, pixAngle, px, su.uLimit.value, level === 4 ? 1 : 0);
    active?.updateView(cam, camera, pixAngle, time, show.orbits ? (mode === 'ship' ? 0.55 : 1) : 0, px, level, world);
    ship.updateView(cam, camera, active);

    const solDist = sol.star.upos.sub(cam, tmp).length() / AU;
    small.visible = show.small && active === sol && solDist < 3000;
    if (small.visible) {
      const u = small.material.uniforms;
      u.uSun.value.copy(tmp).divideScalar(AU); u.uT.value = jd - cat.meta.epoch; u.uPx.value = px;
      u.uAlpha.value = clamp(solDist / 6, 0.12, 1) * smooth(3000, 900, solDist);
    }
  }

  function render() {
    galaxy.render(renderer, camera, camLy);
    if (show.deep) deep.render(renderer, camera, cam);
    renderer.clear();
    renderer.render(sky, camera);
    renderer.render(scene, camera);
  }

  function hud(now) {
    updateLevel(now);
    labels.update(collectLabels(), camera, W, H, active ? active.bodies.filter((b) => b.px > 4) : [], selected);
    if (now - hudT < 100) return;
    hudT = now;
    if (!$('settings').hidden) $('perf').textContent = `${quality.fps ? `${Math.round(quality.fps)} cuadros por segundo` : 'Midiendo…'} · nivel ${quality.level}`;
    const d = new Date((jd - 2440587.5) * 86400000);
    $('date').textContent = isNaN(d) ? '' : d.toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
    if ($('tdist') && selected) $('tdist').textContent = dist(Math.max(0, selected.upos.sub(mode === 'ship' ? ship.pos : cam, tmp).length() - (!['body', 'star'].includes(selected.kind) ? 0 : selected.radius)));
    if (mode === 'ship') {
      const ref = ship.ref;
      $('nav').innerHTML = `<div class="big">${speed(ship.speed || 0)}</div><div>Potencia ${Math.round(ship.throttle * 100)} % · máx. ${speed(ship.vmax || 0)}</div><div>${ref ? `${dist(Math.max(0, ref.upos.sub(ship.pos, tmp).length() - ref.radius))} de ` : 'Espacio interestelar'}<span></span></div>`;
      if (ref) $('nav').querySelector('span').textContent = ref.name;
    } else {
      $('nav').innerHTML = `<div class="big">${dist(free.dist)}</div><div>del foco: <span></span></div><div>Ancho visible: ${dist(2 * free.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect)}</div>`;
      $('nav').querySelector('span').textContent = free.focus.name;
    }
  }

  function frame(now) {
    // El reloj usa el tiempo transcurrido completo: así no se atrasa con pocos cuadros o en segundo plano.
    // Acelerado se limita a 1 s, para no saltar siglos al volver a la pestaña.
    quality.tick((now - last) / 1000);
    const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(elapsed, 0.1);
    last = now;
    step(dt, now / 1000, rate <= 1 ? elapsed : Math.min(elapsed, 1));
    for (const k of released) keys[k] = false;
    released.clear();
    render();
    hud(now);
  }
  setMode('ship');
  if (import.meta.env.DEV) window.deriva = { cat, ship, free, goTo, goBack, tap, trail, deep, quality, galaxy, setMode, keys, select, starTarget, getSystem, body, frame, renderer, camera, cam, local, milkyWay, pick,
    get active() { return active; }, get selected() { return selected; }, get jd() { return jd; }, get level() { return level; }, get world() { return world; }, set rate(r) { setRate(r); },
    /** Avanza la simulación sin depender del refresco de pantalla (pruebas) */
    advance(sec) { for (let t = 0; t < sec; t += 1 / 30) step(1 / 30, performance.now() / 1000); render(); hudT = 0; hud(performance.now()); } };
  renderer.setAnimationLoop(frame);
  $('loading').remove();
}

start().catch((err) => { console.error(err); $('loading').textContent = `No se pudo iniciar: ${err.message}`; });
