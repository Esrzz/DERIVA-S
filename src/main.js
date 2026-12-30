import * as THREE from 'three';
import { UPos, LY, AU } from './upos.js';
import { loadCatalog } from './catalog.js';
import { makeStarField, makeGalaxyGrains, makeSmallBodies } from './stars.js';
import { LEVELS, pickLevel } from './scales.js';
import { Galaxy, makeLocalGroup, makeRegions } from './galaxy.js';
import { System } from './systems.js';
import { Ship, SEAT_LOOK } from './ship.js';
import { FreeCam } from './freecam.js';
import { Labels, renderInfo, setupSearch, HELP } from './hud.js';
import { DeepSky } from './deepsky.js';
import { Quality } from './quality.js';
import { Bloom } from './post.js';
import { clamp, smooth, galToLy, starPhysics } from './util.js';
import { dist, speed, con, fmt, hours } from './format.js';
import { Menu } from './menu.js';
import { Cockpit } from './cockpit.js';
import { tripPlan, range, avoid, Autopilot, stopDistance } from './autopilot.js';
import { turnTo, warpAt } from './flight.js';
import { Steady, lock } from './mouse.js';
import { Computer } from './computer.js';
import { Walker } from './walker.js';
import { Astro, STEPS, TOOLS, wiredGen, wiredElectro } from './astro.js';
import { Interior } from './interior.js';
import { Deck, MACH, ROOMS, RADIATOR } from './deck.js';
import { translate, keyText, nameOf, keyOf, ACTIONS, bind, resetKeys } from './keys.js';
import { Outpost } from './outpost.js';
import { Fleet, DRONES, MODS, PHASES, CALLS, telemetry, sum } from './fleet.js';
import { UPGRADES, pay, rates, run } from './works.js';
import { GOODS, goodName, sitesOf } from './resources.js';
import { FAULTS, wear, place as placeOf, what } from './faults.js';
import { setSeen } from './facts.js';
import { G0 } from './craft.js';
import { gmOf } from './gravity.js';
import { Insertion } from './insertion.js';
import { DroneView } from './droneView.js';
import { OutpostView } from './outpostView.js';
import * as intro from './intro.js';
import { prefs, savePrefs, loadGame, saveGame } from './prefs.js';
import { Terrain } from './terrain.js';
import { isSolid } from './solid.js';
import { Surface } from './surface.js';
import { SITES, MOON_SITES, bestSite } from './sites.js';
import { rules, canLand, orbitRadius, limitRadius, captureRadius } from './rules.js';
import { Orbiter } from './orbit.js';
import { buildBase } from './base.js';
import { toSlider, fromSlider, stepRate, rateName } from './timescale.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const NEAR_SYSTEM = 1; // años luz
const dev = new URLSearchParams(location.search).has('dev'); // modo de prueba: agrega el control de tiempo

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
  const saved = loadGame();
  const ship = new Ship(saved?.hull || 'colibri'), free = new FreeCam(), cockpit = new Cockpit(), interior = new Interior(cockpit), walk = new Walker(), auto = new Autopilot(), orbit = new Orbiter();
  rules.explore = saved ? saved.explore ?? saved.ref?.[0] !== 0 : false; // las partidas viejas que quedaron fuera del Sistema Solar siguen libres
  ship.view = prefs.view; ship.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scene.add(ship.mesh, ship.sun, ship.fill);
  const terrain = new Terrain(renderer, scene, camera), surface = new Surface(ship, terrain), base = buildBase();
  base.visible = false; scene.add(base);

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
  let rate = 1, paused = false, mode = 'menu', selected = null, aligning = false;
  let tutorial = false, done = {}, post = new Outpost(), fleet = new Fleet(), watch = 0; // historia: armado inicial, misiones cumplidas, puesto en Marte, sondas y la que se sigue con la cámara
  setSeen((t) => fleet.survey.done(t) >= 1);
  const pilotOn = () => rules.explore || !!done.orbit; // el piloto automático se gana con la primera órbita a mano
  const manual = new Insertion(); let cruised = false, pinned = false, tapW = 0, rest = false; // pinned: motor fijo, sin sostener W
  const show = prefs.show;
  const keys = {}, cam = new UPos(), camLy = new THREE.Vector3();

  const sol = getSystem(0);
  const body = (id) => sol.bodies.find((b) => b.id === id);
  const bodyOf = (id) => body(id) || active?.bodies.find((b) => b.id === id) || findBody(fleet.list.find((d) => d.body === id && d.at)?.at); // también en otros sistemas, aunque ya te hayas ido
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
    if (mode !== 'free') acts.push(...(t === ship.ref && (orbit.body || surface.landed) ? [] : [pilotOn() ? [auto.target === t ? 'Cancelar viaje ([G])' : 'Viajar ([G])', engage, 1] : ['Apuntar ([R])', () => { aligning = true; }, 1]]), ...(canLand(t) && t === ship.ref && (pilotOn() || surface.landed) ? [[surface.landed ? 'Despegar ([X])' : surface.lander ? 'Cancelar descenso ([X])' : 'Aterrizar ([X])', landing]] : []), ['Ver en el mapa', () => goTo(t)]);
    else {
      const here = free.focus === t || (t.kind === 'star' && free.focus?.starIdx === t.starIdx);
      if (!here) acts.push(['Acercar', () => visit(t), 1]);
      if (t !== ship.ref && t !== ship) acts.push(['Volver a tu nave', () => { select(ship.ref || t); goTo(ship.ref || milkyWay); }]);
      if (rules.explore || (t.system === ship.ref?.system && ['body', 'star'].includes(t.kind))) acts.push(['Fijar destino', () => {
        if (offMission(t)) return setTarget(t);
        const was = auto.target; setMode('ship'); setTarget(t);
        hint(auto.target ? `Seguís en viaje ${con('a', t.name)}` : `${was ? `Dejaste el viaje ${con('a', was.name)}. ` : ''}Destino: ${t.name}. [G] para ir`, 5000);
      }, here]);
      if (t.kind === 'star') acts.push(['Ver sistema', () => goTo(t, getSystem(t.starIdx).extent * 2.6)]);
      if (t.kind === 'body' && t.parent) acts.push([`Ver ${con('a', t.parent.name)}`, () => goTo(t.parent)]);
      if (rules.explore && t.kind !== 'galaxy' && t.kind !== 'region') acts.push(['Traer la nave acá', () => bringShip(t)]);
    }
    acts.push(['Más datos ([I])', toggleCard]);
    renderInfo(t, cat, acts.map(([a, ...r]) => [keyText(a), ...r]));
    if (rules.explore || !['body', 'star'].includes(t.kind) || t === ship.ref) return;
    const plan = tripPlan(ship.craft, ship.pos.sub(t.upos, tmp).length() - orbitRadius(t), rules.drive), el = document.createElement('div'); // qué puede hacer la nave ahí
    el.className = 'trip';
    el.textContent = !plan ? 'Tu nave no tiene combustible' : t.system !== ship.ref?.system || plan.days > 3650 ? `Fuera de alcance: con este motor tardarías ${plan.days < 36500 ? fmt(plan.days / 365.25, 0) : `unos ${fmt(Math.round(plan.days / 3652.5) * 10, 0)}`} años`
      : `${canLand(t) ? 'Podés aterrizar' : 'Solo se puede orbitar'} · ${plan.minutes < 1 ? 'menos de 1 min' : `unos ${fmt(plan.minutes, 0)} min`} de vuelo (${fmt(plan.days, 1)} días a bordo) · ${fmt(plan.fuel, 1)} t de combustible de ${fmt(ship.craft.fuel, 1)}`;
    if (plan && plan.days > ship.craft.days) { el.classList.add('bad'); el.textContent += `. No llegás: tenés oxígeno para ${fmt(ship.craft.days, 0)} días`; }
    $('info').querySelector('.acts')?.after(el);
  }
  function bringShip(t) {
    surface.reset(); orbit.stop(); auto.stop(); rising = false;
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

  /** Computadora de a bordo: la nave sigue su viaje mientras la usás */
  function setPc(on, tab) {
    if (on && mode !== 'ship') setMode('ship');
    if (on) { document.exitPointerLock?.(); watch = 0; astro.cancel(); walk.drop(); $('hint').style.opacity = 0; }
    pc.show(null); pc.set(on, tab); refreshInfo();
  }
  /** Panel chico frente a una máquina o una pared */
  function showBox(box) { if (box) document.exitPointerLock?.(); pc.show(box); }
  const menus = () => pc.open || !!pc.box;
  const place = () => { const out = !rules.explore && !tutorial; return { tutorial, steps: astro.step, moon: atHome(), mars: surface.landed && surface.body === dest, base: out && (post.built > 0 || (surface.landed && surface.body === dest)), away: out && !atHome(), goal: pc.open && !tutorial && !rules.explore ? goal() : null }; };
  const goal = () => { const o = objective(), s = o?.steps.find(([, ok]) => !ok); return s ? [o.title, s[0]] : null; };
  /** Del asiento a la cubierta y de vuelta */
  function standUp() { if (walk.on) return; walk.stand(0, 2.45, Math.PI); document.body.dataset.walk = 'on'; aligning = pinned && !pilotOn(); /* a mano, la computadora sostiene el rumbo */ refreshInfo(); }
  function sit() {
    if (tutorial) { if (astro.step < 3) return hint(`Todavía no: falta ${STEPS[astro.step].text.toLowerCase()}`, 3500); tutorial = false; starter(); seat(); return startIntro(true, true); }
    seat(); hint(`${surface.landed ? '[X] para despegar · ' : ''}[V] para verla desde afuera · [F] para levantarte`, 5000); refreshInfo();
  }
  function seat() { walk.on = false; rest = true; walk.drop(); document.body.dataset.walk = ''; ship.view = 'cockpit'; document.body.dataset.view = 'cockpit'; }
  function follow(id) { watch = id; if (id) { pc.set(false); pc.yaw = 0.6; pc.pitch = -0.25; hint('Arrastrá para girar · rueda para acercar · Esc para volver', 5000); } }
  function setMode(m, keep = false) {
    if (m === mode && free.focus) return;
    if (m === 'free') { pc.show(null); pc.set(false); watch = 0; walk.drop(); if (tutorial) keep = false; }
    aligning = false; ship.shot = null;
    if (m === 'free') {
      trip = auto.target; // el viaje sigue mientras mirás el mapa
      document.exitPointerLock?.();
      if (!free.focus || !keep) { // arranca exactamente desde la vista de la nave
        const f = ship.ref || milkyWay;
        free.focus = f; free.fly = null;
        const e = new THREE.Euler().setFromQuaternion(ship.quat, 'YXZ');
        free.yaw = e.y; free.pitch = clamp(e.x, -1.5, 1.5);
        const d = Math.max(ship.pos.sub(f.upos, free.offset).length(), free.min(f));
        free.dist = free.goal = d;
        free.offset.sub(new THREE.Vector3(0, 0, d).applyEuler(new THREE.Euler(free.pitch, free.yaw, 0, 'YXZ')));
        if (isSolid(f) && surface.low) { // desde el suelo: la cámara sube en vertical hasta ver el mundo entero
          const u = ship.rel.clone().normalize();
          free.yaw = Math.atan2(u.x, u.z); free.pitch = clamp(-Math.asin(u.y), -1.5, 1.5); free.offset.set(0, 0, 0);
          free.focusOn(f, f.radius * 3);
        } else free.focusOn(f, d);
        if (selected?.kind !== 'galaxy') selected = f;
      }
    }
    if (m === 'ship') { selected = auto.target || trip || selected; trip = null; if (offMission(selected)) selected = dest; }
    mode = m;
    document.body.dataset.screen = m;
    if (auto.target) hint(m === 'ship' ? `Seguís en viaje ${con('a', auto.target.name)}` : `Tu nave sigue viajando ${con('a', auto.target.name)} mientras mirás el mapa`, 5000);
    else if (m === 'free') hint('Arrastrá para girar · rueda para alejarte hasta ver la galaxia · clic para ver un astro · doble clic para acercarte');
    $('scales').hidden = m !== 'free';
    $('cross').hidden = m !== 'ship'; $('search').hidden = m !== 'free'; $('toShip').hidden = m !== 'free'; $('toShip').textContent = keyText(walk.on ? 'Volver a la nave ([F2])' : 'Volver a pilotar ([F2])');
    drawBack();
    refreshInfo();
  }
  let hintTimer, trip = null;
  function hint(text, ms = 7000) {
    $('hint').textContent = keyText(text); $('hint').style.opacity = 1;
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
  $('toShip').onclick = (e) => { e.currentTarget.blur(); setMode('ship'); };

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
    if (mode === 'free') goTo(t); else if (setTarget(t)) aligning = true;
  });

  // ------------------------------------------------------------ entrada
  const typing = () => document.activeElement === $('q') || $('help').open || $('binds').open || (mode !== 'ship' && mode !== 'free');
  function drawTime() {
    $('speed').value = toSlider(rate);
    $('rate').textContent = paused ? 'En pausa' : clockName();
    $('speed').setAttribute('aria-valuetext', $('rate').textContent);
    $('pause').textContent = paused ? 'Reanudar' : 'Pausar';
  }
  const clockName = () => { const p = pace(); return p > 1.5 && p !== rate ? `${grounded() ? 'En tierra' : 'En vuelo'}: ${paceName(p)}` : rateName(rate); };
  for (const id of ['speed', 'now']) $(id).hidden = !dev;
  const setRate = (r) => { rate = r; paused = false; drawTime(); };
  const togglePause = () => { paused = !paused; drawTime(); };
  addEventListener('keydown', (e) => {
    if (mode === 'cine' && ['Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); if (prepared === true) endIntro(true); return; }
    if (typing() || e.metaKey) return;
    const code = translate(e.code), busy = mode === 'ship' && menus(); if (!code || (e.ctrlKey && !e.code.startsWith('Control')) || (e.altKey && !e.code.startsWith('Alt'))) return;
    if (/^(F\d+|Tab|Space|Alt)/.test(e.code)) { if (!(busy && ['Tab', 'Space'].includes(e.code))) e.preventDefault(); }
    if (code === 'Escape') { e.preventDefault(); if (e.repeat) return; return escape(); }
    if (code === 'F2') { if (!e.repeat) setMode(mode === 'ship' ? 'free' : 'ship'); return; }
    if (code === 'KeyM' && !e.repeat) return mode === 'free' ? setPc(true, 'resumen') : setPc(!pc.open);
    if (busy) { if (code === 'KeyF' && !e.repeat) { showBox(null); setPc(false); } return; } // con una pantalla abierta, el teclado recorre los botones
    if (code === 'Tab' && mode === 'ship') { if (!e.repeat && !walk.on) nextTarget(e.shiftKey ? -1 : 1); return; }
    if (e.code.startsWith('Arrow') && document.activeElement?.matches('input, select')) return;
    keys[code] = true; released.delete(code);
    if (e.repeat) return;
    if (e.key === '/' && mode === 'free') { e.preventDefault(); $('q').focus(); return; }
    if (dev && e.key === ',') setRate(stepRate(rate, -1));
    if (dev && e.key === '.') setRate(stepRate(rate, 1));
    if (code === 'KeyP') togglePause();
    if (fleet.call && !$('call').hidden && !(walk.on && walk.tool) && ['Digit1', 'Digit2'].includes(code)) { fleet.answer(code === 'Digit1'); return save(); }
    if (e.key === '?') openHelp();
    if (mode === 'ship' && walk.on && !watch) {
      if (code === 'KeyF') astro.use();
      if (code === 'KeyB') { if (tutorial) hint('Primero terminá el armado', 2500); else { astro.choose(walk.tool || TOOLS[0]); done.built = true; } }
      if (code.startsWith('Digit') && walk.tool && +code.slice(5) >= 1 && walk.tool !== TOOLS[+code.slice(5) - 1]) astro.choose(TOOLS[+code.slice(5) - 1]);
      if (code === 'KeyR') astro.turn();
      return;
    }
    if (code === 'KeyI') toggleCard();
    if (mode === 'ship' && !watch) {
      if (code === 'KeyF') return standUp();
      if (code === 'KeyW') { const now = performance.now(); if (pinned) { pinned = false; hint('Motor suelto', 2000); } else if (now - tapW < 380 && !auto.target && !surface.low && !training()) { pinned = true; hint('Motor fijo: seguís acelerando sin sostener [W]. Tocá [W] o [S] para soltarlo', 5000); } tapW = now; }
      if (code === 'KeyS') pinned = false;
      if (code === 'KeyG') engage();
      if (code === 'KeyX') landing();
      if (code === 'KeyH' && !canLand(ship.ref)) hint('La asistencia solo se apaga cerca de un mundo donde podés aterrizar', 4000);
      else if (code === 'KeyH') { surface.assist = !surface.assist; hint(surface.assist ? 'Asistencia encendida: la nave se sostiene sola' : 'Asistencia apagada: la gravedad te lleva. [H] para volver a encenderla', 5000); }
      if (code === 'KeyR' && selected) { auto.stop(); aligning = true; }
      if (code === 'KeyV') setView(ship.view === 'chase' ? 'cockpit' : 'chase');
    }
    if (code === 'KeyT' && mode === 'ship') { const t = pick(innerWidth / 2, innerHeight / 2 - sight(), 60); if (t) setTarget(t); }
    const toggle = { KeyO: 'orbits', KeyL: 'labels', KeyJ: 'small', KeyN: 'deep' }[code];
    if (toggle) { show[toggle] = !show[toggle]; drawShow(); savePrefs(); }
    if (e.key === 'Backspace') { e.preventDefault(); goBack(); }
  });
  // La tecla se suelta al final del cuadro: un toque muy breve también cuenta
  const released = new Set();
  addEventListener('keyup', (e) => released.add(translate(e.code)));
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  $('speed').addEventListener('input', (e) => setRate(fromSlider(+e.target.value)));
  $('speed').addEventListener('pointerup', (e) => e.target.blur());
  $('pause').onclick = (e) => { togglePause(); e.currentTarget.blur(); };
  $('now').onclick = (e) => { const today = Date.now() / 86400000 + 2440587.5; jd = rules.explore ? today : Math.max(jd, today); setRate(1); /* la historia no retrocede */ e.currentTarget.blur(); };
  const drawHelp = () => { $('help').innerHTML = HELP.replace(/\[(Espacio|Tab|Shift|F2|[A-Z])\]/g, (m) => `<kbd>${keyText(m)}</kbd>`); };
  const openHelp = () => { drawHelp(); document.exitPointerLock?.(); $('help').showModal(); $('help').focus(); $('help').scrollTop = 0; };
  $('helpBtn').onclick = (e) => { openHelp(); e.currentTarget.blur(); };

  const drawShow = () => document.querySelectorAll('[data-show]').forEach((c) => { c.checked = show[c.dataset.show]; });
  document.querySelectorAll('[data-show]').forEach((c) => { c.onchange = () => { show[c.dataset.show] = c.checked; c.blur(); savePrefs(); }; });
  drawShow();
  $('mouse').value = prefs.mouse; $('mouse').oninput = (e) => { prefs.mouse = +e.target.value; savePrefs(); };
  $('mouse').addEventListener('pointerup', (e) => e.target.blur());
  $('gaze').value = String(prefs.gaze); $('gaze').onchange = (e) => { prefs.gaze = +e.target.value; e.target.blur(); savePrefs(); };
  $('invert').checked = prefs.invert; $('invert').onchange = (e) => { prefs.invert = e.target.checked; e.target.blur(); savePrefs(); };
  /** Escape cierra lo que esté más arriba; si no hay nada, abre el menú */
  function escape() {
    if (!$('settings').hidden) { $('settings').hidden = true; return $('setBtn').setAttribute('aria-expanded', false); }
    if (watch) { follow(0); return setPc(true, 'planeta'); }
    if (pc.box) return showBox(null); if (pc.open) return setPc(false); if (mode === 'ship' && astro.cancel()) return; openMenu();
  }
  // Controles: clic en una acción y después la tecla nueva
  let waiting = null, bindNote = '';
  function drawBinds() {
    $('binds').innerHTML = `<h2>Controles</h2><p>${waiting ? 'Apretá la tecla nueva, o Esc para dejarla como está.' : bindNote || 'Elegí una acción y apretá la tecla nueva.'}</p><div class="binds">${ACTIONS.map(([g, l]) => `<section><h3>${g}</h3>${l.map(([c, t]) => `<button data-key="${c}" class="${waiting === c ? 'on' : ''}"><span>${t}</span><kbd>${waiting === c ? '…' : nameOf(keyOf(c))}</kbd></button>`).join('')}</section>`).join('')}</div><p class="dim">Fijas: mouse, flechas, números, Esc, Retroceso y /.</p><div class="mActs"><button data-reset>Volver a las originales</button><button data-ok class="on">Listo</button></div>`;
  }
  const openBinds = () => { document.exitPointerLock?.(); waiting = null; bindNote = ''; drawBinds(); $('binds').showModal(); };
  $('binds').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('ok' in b.dataset) return $('binds').close(); if ('reset' in b.dataset) { resetKeys(); waiting = null; bindNote = 'Quedaron las originales.'; } else waiting = b.dataset.key; drawBinds(); };
  addEventListener('keydown', (e) => { if (!waiting || !$('binds').open) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape') bindNote = bind(waiting, e.code); const was = waiting; waiting = null; drawBinds(); $('binds').querySelector(`[data-key="${was}"]`)?.focus(); }, true);
  $('binds').addEventListener('cancel', (e) => { if (waiting) e.preventDefault(); });
  $('binds').addEventListener('close', () => { refreshInfo(); barKey = ''; tagKeys(); });
  const tagKeys = () => document.querySelectorAll('[data-k]').forEach((x) => { x.textContent = nameOf(keyOf(x.dataset.k)); }); tagKeys();
  $('keysBtn').onclick = openBinds; $('mKeys').onclick = openBinds;

  const setView = (v) => { ship.view = prefs.view = v; $('first').checked = v === 'cockpit'; document.body.dataset.view = v; savePrefs(); };
  document.body.dataset.view = prefs.view;
  $('first').checked = prefs.view === 'cockpit'; $('first').onchange = (e) => { setView(e.target.checked ? 'cockpit' : 'chase'); e.target.blur(); };

  // ----------------------------------------------- destino y piloto automático
  function toggleCard() { const on = $('info').classList.toggle('open'), b = [...document.querySelectorAll('#info .acts button')].at(-1); if (b) b.textContent = keyText(on ? 'Menos datos ([I])' : 'Más datos ([I])'); }
  /** Hasta pisar Marte, la misión fija el destino: un toque de más no te manda a Júpiter */
  const offMission = (t) => !rules.explore && !done.mars && !done.probe && t !== dest;
  function setTarget(t) {
    if (t.kind === 'star') t = getSystem(t.starIdx).star;
    if (offMission(t)) { hint('Tu destino es Marte. Vas a poder elegir otro cuando completes «Tu nave, a trabajar»', 4500); return false; }
    if (auto.target !== t) auto.stop();
    select(t); return true;
  }
  function nextTarget(dir) {
    if (!active) return hint('No hay planetas cerca', 2500);
    const near = ship.ref && ship.ref.kind !== 'star' ? (ship.ref.isMoon ? ship.ref.parent : ship.ref) : null;
    const list = [...(near ? [near, ...near.moons] : []), ...active.planets.filter((p) => p !== near), active.star];
    setTarget(list[(list.indexOf(selected) + dir + list.length) % list.length]);
  }
  const THRUST = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'Space'];
  let idle = 0, freed = null, dangerT = 0; // freed: el mundo de cuya órbita saliste a mano; no te vuelve a capturar hasta que te alejes
  function leaveOrbit() { freed = orbit.stop(); refreshInfo(); }
  function engage() {
    if (auto.target) { auto.stop(); hint('Piloto automático apagado: seguís por inercia. [S] frena', 4000); return refreshInfo(); }
    if (!selected || selected === ship) return hint('Elegí un destino: [T] marca lo que tenés en la mira', 4000);
    if (!setTarget(selected)) return;
    if (!pilotOn()) return hint('El piloto automático se desbloquea con tu primera órbita a mano. Apuntá con [R] y acelerá con [W]', 5500);
    if (orbit.body === selected) return hint(`Ya estás en órbita ${con('de', selected.name)}`, 3000);
    if (!rules.explore && (selected.system !== active || !['body', 'star'].includes(selected.kind))) return hint(selected.kind === 'star' ? `Con este motor tardarías ${fmt(selected.upos.sub(ship.pos, tmp).length() / rules.drive.cap / 3.156e7, 0)} años en llegar ${con('a', selected.name)}. Hace falta uno mejor` : 'Con este motor no se puede salir del sistema', 6000);
    if (!rules.explore && !ship.craft.fuel) return hint('No queda combustible. Pedí rescate desde la computadora ([M])', 5000);
    const plan = rules.explore ? null : tripPlan(ship.craft, selected.upos.sub(ship.pos, tmp).length() - orbitRadius(selected), rules.drive);
    if (plan && plan.days > ship.craft.days) return hint(`${con('', selected.name)}: ${fmt(plan.days, 0)} días de viaje y tenés oxígeno para ${fmt(ship.craft.days, 0)}. No llegás`, 6000);
    if (!['body', 'star'].includes(selected.kind) && selected.upos.sub(ship.pos, tmp).length() < stopDistance(selected) * 1.05) return hint(`Ya estás en ${con('', selected.name)}`, 3000);
    if (orbit.body) leaveOrbit();
    aligning = false; surface.lander = null; if (surface.landed) launch(); if (surface.landed) return; auto.start(selected, ship.pos);
    hint(`Rumbo ${con('a', selected.name)}`, 3000);
    refreshInfo();
  }

  let rising = false; // en la historia, despegar sigue solo hasta la órbita
  /** X: aterriza en el mundo cercano o despega */
  function launch() { if (tutorial) return hint('Terminá de armar la nave', 3000); if (!rules.explore && !done.launch && atHome()) return startIntro(true, true); if (!rules.explore && !ship.craft.accel) return hint('No podés despegar sin combustible', 4000); surface.takeOff(); rising = !rules.explore; }
  function landing() {
    if (walk.on) return hint('Sentate en el puesto de pilotaje para volar', 3500);
    const b = surface.body;
    if (surface.landed) { launch(); return refreshInfo(); }
    if (surface.lander) { surface.lander = null; hint('Descenso cancelado', 2500); return refreshInfo(); }
    if (ship.ref && ship.ref.kind !== 'star' && !canLand(ship.ref)) return hint(b ? `Tu nave no está preparada para bajar ${con('a', b.name)}: perderías el control y te estrellarías` : `${ship.ref.name} es gaseoso: no tiene suelo donde aterrizar`, 6000);
    if (!b) return hint('No hay ningún mundo cerca. Elegí uno y viajá con [G]', 4500);
    if (surface.alt > b.radius * 5) return hint(`Estás lejos ${con('de', b.name)}: acercate con [G]`, 4000);
    if (!pilotOn()) return hint('El descenso automático se desbloquea con tu primera órbita a mano en Marte', 5000);
    auto.stop(); aligning = false;
    if (orbit.body) leaveOrbit();
    if (!surface.land()) { hint('Leyendo el relieve…', 2500); terrain.load(b).then(() => { if (mode === 'ship' && ship.ref === b && surface.land()) refreshInfo(); }).catch(() => hint('No se pudo cargar el relieve', 4000)); return; }
    hint(`Descenso automático ${con('a', b.name)}`, 3500); refreshInfo();
  }

  // ------------------------------------------------------- partida y menú
  /** Dónde está la nave, de lo más grande a lo más chico */
  function where() {
    const p = ship.pos.toLy(new THREE.Vector3()), out = [], home = milkyWay.upos.sub(ship.pos, tmp).length() < milkyWay.radius * 1.15;
    if (home) { out.push(['Galaxia', 'Vía Láctea']); if (p.length() < 3500) out.push(['Región', 'Brazo de Orión']); }
    else {
      const g = local.list.find((x) => x.upos.sub(ship.pos, tmp).length() < x.radius * 1.15);
      out.push(['Grupo Local', g ? g.name : 'Espacio intergaláctico']);
    }
    const near = cat.nearest(p);
    if (near.dist < NEAR_SYSTEM) out.push(['Sistema', near.idx === 0 ? 'Sistema Solar' : cat.names[near.idx]]);
    else if (home) out.push(['Posición', `A ${dist(near.dist * LY)} ${con('de', near.idx === 0 ? 'Sol' : cat.names[near.idx])}`]);
    const r = ship.ref;
    if (r && r.kind !== 'star') {
      if (r.isMoon) out.push(['Planeta', r.parent.name]);
      out.push([r.isMoon ? 'Luna' : 'Planeta', r.name]);
    }
    return out;
  }
  const altitude = () => (surface.body ? Math.max(0, surface.landed ? 0 : surface.alt) : ship.ref ? Math.max(0, ship.ref.upos.sub(ship.pos, tmp).length() - ship.ref.radius) : 0);
  let plans = {}; // exploración: plano de cada casco que ampliaste
  let played = !!saved, resume = 'ship', introT = 0, sceneT = 0;
  const save = () => {
    if (!played || mode === 'cine') return;
    const r = ship.ref;
    saveGame({ hull: ship.hull.id, jd, trip: !!auto.target, rising, quat: ship.quat.toArray(), ref: r ? [r.system.idx, r.id] : null, rel: ship.rel.toArray(), vel: ship.vel.toArray(), explore: rules.explore, craft: ship.craft.save(), tutorial, done, plans, post: post.save(), fleet: fleet.save(), walk: walk.save(), orbit: orbit.body ? orbit.n.toArray() : null, surface: surface.save(),
      pos: [ship.pos.cx, ship.pos.cy, ship.pos.cz, ship.pos.x, ship.pos.y, ship.pos.z], target: ((t) => (t?.kind === 'body' || t?.kind === 'star' ? [t.system?.idx ?? t.starIdx, t.id] : null))(auto.target || selected) });
  };
  setInterval(() => { if (mode === 'ship' || mode === 'free') save(); }, 5000);
  addEventListener('pagehide', save);
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  const findBody = (ref) => (ref && ref[0] < cat.n ? getSystem(ref[0]).bodies.find((b) => b.id === ref[1]) : null);

  /** Pone la nave en un instante del despegue de la Luna */
  let site = null, prepared = 0, path = null; // path: cuánto subir de más para esquivar montañas
  const home = body('moon'), dest = body('mars'), inBody = (b, v) => v.applyQuaternion(b.quat.clone().invert());
  const toDest = () => dest.upos.sub(home.upos, new THREE.Vector3());
  const pickSite = () => bestSite(inBody(home, sol.star.upos.sub(home.upos, new THREE.Vector3()).normalize()), inBody(home, toDest().normalize()));
  function placeIntro(t) {
    const up = new THREE.Vector3(...site.dir).applyQuaternion(home.quat), r0 = home.radius + (home.relief ? home.relief.ground(...site.dir) : 0) + surface.legs;
    const clear = !home.relief ? undefined : path?.site === site && path.relief === home.relief ? path.f : (path = { site, relief: home.relief, f: intro.clearing(up, r0, toDest(), (d) => { const v = inBody(home, d.clone()); return home.radius + home.relief.ground(v.x, v.y, v.z) + surface.legs; }) }).f;
    const p = intro.pose(t, up, r0, toDest(), clear);
    surface.reset(); orbit.stop(); freed = null; surface.alt = intro.climb(t) + (clear?.(t) || 0); surface.gear = 1 - smooth(0.4, 4, surface.alt);
    ship.place(home, p.rel); ship.quat.copy(p.quat); ship.body.copy(p.body); ship.level = null; ship.roll = 0;
    ship.power = p.power; ship.shake = ship.calm ? 0 : p.shake * 0.0026;
    return p;
  }
  /** Lo que la nave trae de la Luna para practicar en el taller */
  function starter() { const c = ship.craft; c.store('regolito', 0.2); c.store('hielo', 0.03); }
  if (saved) {
    // La historia sigue en la fecha en que quedó; la exploración libre, en la de hoy si no estaba adelantada
    if (!rules.explore || saved.jd - jd > 1) { jd = saved.jd; sol.update(jd); }
    const r = findBody(saved.ref);
    if (r) { ship.place(r, new THREE.Vector3(...saved.rel)); if (isSolid(r)) terrain.load(r).catch(() => {}); } else [ship.pos.cx, ship.pos.cy, ship.pos.cz, ship.pos.x, ship.pos.y, ship.pos.z] = saved.pos;
    ship.quat.fromArray(saved.quat).normalize(); ship.body.copy(ship.quat);
    if (saved.vel) ship.vel.fromArray(saved.vel);
    ship.craft.restore(saved.craft || { hull: ship.hull.id, fuel: Infinity }); ship.refit(); ship.craft.fuel = Math.min(ship.craft.fuel, ship.craft.spec.fuel); if (!saved.craft) ship.craft.fill();
    ship.showParts(); tutorial = !!saved.tutorial; done = saved.done || {}; if (saved.post) post.restore(saved.post);
    if (saved.fleet) { fleet = new Fleet(saved.fleet); walk.restore(saved.walk); document.body.dataset.walk = walk.on ? 'on' : ''; }
    else if (!rules.explore && !tutorial) { done.launch = true; if (done.mars) done.probe = true; if (done.mars || r !== home) done.orbit = true; starter(); } // partida anterior a las sondas: no se pierde el piloto automático
    if (done.mars) done.orbit = true;
    surface.restore(saved.surface);
    if (r && saved.orbit) { orbit.start(ship, r); orbit.n.fromArray(saved.orbit).normalize(); orbit.look = false; }
    const t = findBody(saved.target); selected = t || selected; if (offMission(selected)) selected = dest;
    rising = !!saved.rising && !surface.landed; if (saved.trip && t && !surface.landed && !orbit.body) auto.start(t, ship.pos);
  } else { site = pickSite(); selected = dest; terrain.load(home).catch(() => {}); placeIntro(34); }

  let stash = null; // nave propia mientras se miran otras
  plans = saved?.plans || {};
  /** Primera vez a bordo, en la Luna: parado en la sala de máquinas */
  function enter() { if (!walk.on) { walk.stand(0, 7, Math.PI); document.body.dataset.walk = 'on'; hint('Clic para mirar con el mouse · [W] [A] [S] [D] para caminar · [F] para usar lo que tenés enfrente', 9000); } }
  const menu = new Menu({
    play: () => { menu.close(); if (!terrain.built && surface.landed) hint('Preparando el terreno: la primera vez tarda unos segundos', 12000); setMode(resume, resume === 'free'); if (tutorial && !surface.landed) { orbit.stop(); site ||= pickSite(); parkOnPad(); } if (tutorial) enter(); },
    observe: () => { menu.close(); setMode('free'); if (!played) goTo(home); },
    length: () => fmt(ship.hull.length, 0),
    // mientras se eligen naves, la tuya queda guardada tal como estaba
    hull: (id, keep) => { stash ||= JSON.parse(JSON.stringify(ship.craft.save())); if (id === stash.hull) { ship.craft.restore(stash); ship.refit(); } else ship.setHull(id, plans[id] && new Deck(plans[id])); if (keep) { plans[stash.hull] = stash.deck; stash = null; save(); } },
    help: () => openHelp(),
    launch: (id, film, explore) => {
      rules.explore = explore; stash = null; ship.craft.up = {}; ship.craft.swap(id); ship.refit(); seat(); ship.throttle = 1; menu.close(); played = true;
      jd = Date.now() / 86400000 + 2440587.5; setRate(1); sol.update(jd);
      setActive(sol); select(dest);
      site = pickSite();
      done = {}; plans = {}; cruised = false; post = new Outpost(); fleet = new Fleet(); watch = 0; manual.reset(); pinned = false; tutorial = !explore; if (tutorial) ship.craft.strip(); else ship.craft.fill(); ship.showParts();
      startIntro(film && explore);
    },
  });
  function openMenu() {
    save();
    resume = mode === 'free' ? 'free' : 'ship';
    aligning = false; ship.shake = 0; mode = 'menu'; stash = null; watch = 0; pc.show(null); pc.set(false); walk.drop(); // el viaje queda en pausa y sigue al volver
    document.exitPointerLock?.();
    document.body.dataset.screen = 'menu';
    $('settings').hidden = true;
    menu.open({ hasGame: played, inGame: started, hull: ship.hull.id, introSeen: prefs.introSeen, explore: rules.explore });
  }
  let started = false, lines = [], line = '';
  $('menuBtn').onclick = (e) => { e.currentTarget.blur(); openMenu(); };
  $('skip').onclick = () => { if (prepared === true) endIntro(true); };
  const fade = (k) => { $('fade').style.opacity = k; };

  let film = true;
  const outposts = new OutpostView(scene);
  const atHome = () => surface.landed && surface.body === home;
  const astro = new Astro(walk, {
    sit, computer: (tab) => setPc(true, tab), panel: showBox, hint: (t, ms) => hint(t, ms), refit: () => ship.refit(), save: () => save(),
    built: (m) => { if (m) hint(`${MACH[m.kind].name}: listo para conectar${m.kind === 'generador' ? ' con un cable' : ' con cables, tubos y caños'}`, 4500); wired(); },
  }, { get craft() { return ship.craft; }, get tutorial() { return tutorial; }, get free() { return rules.explore; } });
  /** Se fija si una conexión nueva cumple un objetivo */
  function wired() { const D = ship.craft.deck; if (!done.wired && wiredElectro(D)) { done.wired = true; hint('Electrolizador conectado. Usalo ([F]) y ponelo en Automática', 7000); }
    if (D.items.some((m) => m.kind === 'electro' && m.mode === 'auto' && D.ready(m))) done.rule = true; save(); }
  const drone = (id) => fleet.get(String(id).split('-')[0]);
  const pc = new Computer({
    close: () => { if (pc.box) showBox(null); else setPc(false); }, map: () => setMode('free'),
    skip: () => { const c = ship.craft, cargo = c.cargo; c.fill(); c.cargo = cargo; astro.job = null; ship.refit(); setPc(false); hint('Todo armado. Sentate en el puesto de pilotaje, adelante de todo', 6000); save(); },
    refill: () => { const c = ship.craft; c.fuel = c.spec.fuel; c.o2 = c.spec.o2; save(); }, 
    build: ({ id }) => build(id), load: ({ res }) => loadCargo(res), auto: () => { post.auto = !post.auto; save(); }, keep: () => {},
    order: (o) => sendProbe(o), repeat: ({ id }) => { const d = drone(id); d.repeat = !d.repeat; save(); },
    recall: ({ id }) => { const t = fleet.recall(drone(id)); if (t) hint(t, 5000); save(); }, watch: ({ id }) => follow(+id),
    toss: ({ id }) => { const d = drone(id), r = id.slice(id.indexOf('-') + 1), t = fleet.drop(d, r, d.body ? bodyOf(d.body) : null, ship.craft.up); if (t) hint(`${d.name} soltó ${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`, 4000); save(); },
    dig: ({ id, v }) => { const d = drone(id); if (fleet.dig(d, v, bodyOf(d.body), ship.craft.up)) hint(`${d.name} ahora junta ${GOODS[v].name.toLowerCase()}`, 4000); save(); },
    mode: ({ id, v }) => { const m = ship.craft.deck.get(id); m.mode = v; m.run = false; wired(); }, level: ({ id, v }) => { ship.craft.deck.get(id).level = +v; save(); }, first: ({ id }) => { ship.craft.deck.first(+id); save(); },
    wire: ({ id }) => { const D = ship.craft.deck, m = D.get(id), left = D.wire(m, D.links(m).every((l) => l.ok || l.opt), rules.explore ? { cargo: { metal: 1 } } : ship.craft); if (left.length) hint(`No pude unir: ${left.map((l) => (l.line === 'cable' ? 'energía' : goodName(l.res).toLowerCase())).join(', ')}. Despejá el piso o hacelo a mano`, 6000); wired(); },
    take: ({ id }) => { astro.take(ship.craft.deck.get(id)); if (pc.box) showBox(null); pc.pick = null; save(); },
    room: ({ type, i, j }) => { const c = ship.craft, D = c.deck; if (D.canRoom(type, +i, +j) || (!rules.explore && !pay(c, ROOMS[type].cost))) return; D.addRoom(type, +i, +j); ship.refit(); done.grown = true; pc.pick = null; if (pc.box) showBox(null); hint(`${ROOMS[type].name}, lista: ${ROOMS[type].text}`, 5000); save(); },
    dropRoom: ({ i, j }) => {
      const c = ship.craft, D = c.deck, r = D.room(+i, +j); if (!r || D.canDropRoom(r)) return; if (r.type === 'bodega' && c.load > c.spec.hold - 6) return hint('Primero hacé lugar: la carga no entra en lo que queda', 4000); if (r.type === 'hangar' && fleet.list.length > c.spec.slots - 2) return hint('Hay sondas en ese hangar', 4000);
      D.dropRoom(r); let lost = 0; if (!rules.explore) for (const [k, t] of Object.entries(RADIATOR.cost)) lost += t * (r.rad || 0) - c.store(k, t * (r.rad || 0)); if (!rules.explore && !r.base) for (const [k, t] of Object.entries(ROOMS[r.type].cost)) lost += t - c.store(k, t); if (lost > 1e-6) hint(`La bodega está llena: se perdieron ${fmt(lost * 1000, 0)} kg de materiales`, 6000); c.fuel = Math.min(c.fuel, c.spec.fuel); c.o2 = Math.min(c.o2, c.spec.o2); ship.refit(); pc.pick = null; save();
    },
    upgrade: ({ id }) => { const c = ship.craft; if (c.up[id] || (!rules.explore && !pay(c, UPGRADES[id].cost))) return; c.up[id] = true; done.upgrade = true; hint(`${UPGRADES[id].name}: ${UPGRADES[id].text}`, 5000); save(); },
    drone: ({ id }) => { const c = ship.craft; if (fleet.list.length >= c.spec.slots || (!rules.explore && !pay(c, DRONES[id].cost))) return; fleet.add(id); hint(`${fleet.list.at(-1).name} listo en el hangar`, 4000); save(); },
    recipe: ({ id, v }) => { ship.craft.deck.get(id).recipe = v; save(); },
    valve: ({ line, x, z }) => { ship.craft.deck.valve(line, +x, +z); save(); },
    refuel: () => { const n = ship.craft.refuel(); hint(n > 1e-4 ? `El tanque subió ${fmt(n, n < 1 ? 2 : 1)} t` : 'El tanque está lleno', 4000); save(); },
    rad: ({ i, j, v }) => {
      const c = ship.craft, r = c.deck.room(+i, +j), n = +v - (r?.rad || 0); if (!r || !n || +v > RADIATOR.max) return; const cost = Object.fromEntries(Object.entries(RADIATOR.cost).map(([k, t]) => [k, t * Math.abs(n)]));
      if (!rules.explore) { if (n > 0) { if (!pay(c, cost)) return hint('Faltan materiales para el radiador', 3000); } else for (const k in cost) c.store(k, cost[k]); } r.rad = +v; c.deck.touch(); ship.refit(); save();
    },
    mod: ({ id, v }) => { const no = fleet.fit(fleet.get(id), v, ship.craft, rules.explore); if (no) hint(no, 3000); save(); },
    scan: () => { const b = orbit.body; if (!b || !orbit.settled) return hint('El escáner funciona con la nave en órbita', 4000); fleet.survey.on = b.id; save(); },
    dump: ({ id }) => { delete ship.craft.cargo[id]; save(); },
    rescue: () => { setPc(false); rescue('Te remolcaron hasta la Luna. Pasaron 3 días y perdiste la carga'); },
  }, { get craft() { return ship.craft; }, get fleet() { return fleet; }, get post() { return post; }, body: () => (orbit.body && orbit.settled ? orbit.body : null), bodyOf, get free() { return rules.explore; }, get wired() { return !!done.wired || !!done.probe; }, get target() { return selected?.kind === 'body' ? selected : null; } });
  const probes = new DroneView(scene);
  const docked = () => (orbit.body && orbit.settled ? orbit.body.id : '');
  function sendProbe(o) {
    const d = fleet.get(o.drone), b = orbit.body; if (!b || !orbit.settled) return hint('Las sondas salen con la nave en órbita', 4000);
    if (!fleet.launch(d, b, o, ship.craft.up, ship.craft)) return; d.at = [b.system.idx, b.id]; done.sent = true; save();
  }
  /** Sondas y taller: siguen el reloj del juego, estés donde estés */
  const lapOf = (b) => 2 * Math.PI * Math.sqrt(orbitRadius(b) ** 3 / gmOf(b)) / 3600;
  function industry(h) {
    const star = active?.star; ship.craft.au = star ? star.upos.sub(ship.pos, tmp).length() / AU / Math.sqrt(star.lum || 1) : 1e3;
    if (docked() && fleet.survey.on) { const b = orbit.body, all = fleet.survey.run(h, b, lapOf(b)); if (all.length) { done.scan = true; hint(fleet.survey.done(b) >= 1 ? `${b.name}: escaneo completo, ${sitesOf(b).length} lugares para tus sondas` : `Escáner: ${all[0].name}`, 5000); if (fleet.survey.done(b) >= 1) refreshInfo(); save(); } }
    run(h, ship.craft, fleet); fleet.run(h, docked(), ship.craft, ship.craft.up, bodyOf);
    for (const [e, d] of fleet.events.splice(0)) {
      if (e === 'sale') hint(`${d.name} en camino ${con('a', d.world)}: ${d.site}`, 5000);
      if (e === 'entrada') { if (!done[`baja-${d.body}`] && orbit.body?.id === d.body) { done[`baja-${d.body}`] = true; slow = d.id; } hint(d.body === 'mars' ? 'Siete minutos de terror: la sonda baja sola y no la podés ayudar' : `${d.name} empieza el descenso`, 6000); }
      if (e === 'trabajo') hint(`${d.name} se posó en ${d.site}. Empieza a juntar ${GOODS[d.res].name.toLowerCase()}`, 6000);
      if (e === 'agotada') hint(`${d.name} no salió: ya no queda ${GOODS[d.order.res].name.toLowerCase()} en ${d.site}. Elegile otra veta`, 8000);
      if (e === 'espera') hint(`${d.name} te espera en órbita ${con('de', d.world)}`, 6000);
      if (e === 'vuelve') { const l = fleet.log[0], got = Object.entries(l.bag); if (got.length) done.back = true; hint(got.length ? `${l.name} volvió con ${got.map(([r, t]) => `${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`).join(' y ')}${d.cargo ? '. La bodega está llena: parte quedó en la sonda' : ''}` : `${l.name} volvió vacía`, 8000); if (watch === d.id) setTimeout(() => { if (watch === d.id && d.phase === 'nave') follow(0); }, 3500); }
      save();
    }
    const s = fleet.get(slow); if (slow && s?.phase !== 'entrada') slow = 0;
    orbit.pace = slow && orbit.body?.id === s.body ? 10 : 60;
    if (!done.probe && done.back && done.rule && wiredGen(ship.craft.deck)) { done.probe = true; hint('Tu nave ya trabaja sola. Desde ahora podés elegir cualquier destino', 9000); refreshInfo(); save(); }
  }
  let called = false, slow = 0; // sonda cuyo primer descenso se mira con el reloj más lento
  function build(id) {
    if (!post.build(id)) return;
    post.dir ||= ship.surfaceDir(); if (id === 'electrolizador') done.electro = true;
    if (post.built === 1) hint('Primera pieza del puesto. Las máquinas necesitan energía: empezá por el reactor', 6000);
    else { const { load, k } = post.rates(); if (load >= post.supply - 1 && Object.values(k).some((x) => x < 0.99)) hint('Falta energía en el puesto: todas trabajan más lento. Otro reactor lo resuelve', 6000); }
    save();
  }
  function loadCargo(r) { const n = ship.craft.store(r, post.stock[r]); post.stock[r] -= n; if (n > 0) (done.haul ||= {})[r] = (done.haul[r] || 0) + n; hint(n > 0.0005 ? `Cargaste ${fmt(n * 1000, 0)} kg` : 'La bodega está llena', 3000); save(); }
  /** Sin game over: te traen de vuelta a la base, con los tanques llenos y la bodega vacía */
  function rescue(text) {
    auto.stop(); orbit.stop(); rising = false; ship.craft.fill(); ship.showParts(); jd += 3; if (post.built) post.run(72); pinned = false; manual.reset(); fleet.run(72, '', ship.craft); follow(0);
    sol.update(jd); setActive(sol); site = pickSite(); parkOnPad(); terrain.load(home).then(() => { if (atHome() && mode === 'ship') { parkOnPad(); hint(text, 8000); } }).catch(() => {});
    setMode('ship'); hint(text, 8000);
  }
  /** Qué hacer ahora: título, pasos [texto, hecho] y un botón que lleva al lugar. null: nada que mostrar */
  function objective() {
    if (rules.explore) return null;
    if (tutorial) { const i = astro.step; return { title: 'Armá tu nave', steps: [['Montá el motor: sala del fondo', i > 0], ['Cargá combustible: válvula de la misma sala', i > 1], ['Conectá el oxígeno: tanque de la cabina', i > 2], ['Sentate a pilotar', false]], note: ['Estás en la Luna, dentro de tu nave. Seguí la marca y usá el reactor.', 'Deuterio y helio-3. Acelerar gasta, y frenar gasta lo mismo.', 'Respirás 0,84 kg por día. El tanque alcanza para unas dos semanas.', 'El despegue te deja en órbita de la Luna. Desde ahí volás a mano hasta Marte.'][i] }; }
    const m = dest, c = ship.craft, landed = surface.landed, there = landed && surface.body === m, kit = Object.values(post.kit).some((n) => n > 0), inPost = pc.open && pc.tab === 'marte';
    const travel = (b) => (auto.target === b || surface.lander || surface.lift > 0 || rising ? null : ship.ref === b && !landed && surface.alt < b.radius * 5 ? orbit.body && !orbit.settled ? null : [`Aterrizar en ${con('', b.name)} ([X])`, () => { take(); landing(); }] : [`Viajar ${con('a', b.name)}${selected === b ? ' ([G])' : ''}`, () => { take(); if (setTarget(b)) engage(); }]);
    const open = inPost ? null : ['Abrir el puesto', () => setPc(true, 'marte')];
    const tab = (name, text) => (pc.open && pc.tab === name ? null : [text, () => setPc(true, name)]), take = () => { setPc(false); if (walk.on) sit(); };
    if (!done.orbit) {
      if (training()) { const g = manual.info, i = g?.step ?? 0; if (walk.on) return { title: 'Ponete en órbita a mano', steps: [['Sentate a pilotar', false]], go: ['Sentarte', () => { take(); }], note: 'Llegaste a Marte. La computadora sostiene la nave hasta que te sientes.' }; return { title: 'Ponete en órbita a mano', steps: [['Frená: [S]', i > 0], ['Llevá la proa a la marca: mouse o [R]', i > 1], [`Acelerá con [W] hasta ${speed(g?.need || 3)} de costado`, false]], note: ['Vas demasiado rápido para que Marte te atrape.', 'La marca apunta hacia donde tenés que empujar.', 'Estar en órbita es caer sin llegar nunca al suelo: vas tan rápido de costado que Marte se curva debajo tuyo.'][i] }; }
      const off = pointAngle(), near = ship.ref === m, fast = !landed && (cruised ||= ship.speed > 100), hid = hidden(m);
      return { title: 'Volá a Marte a mano', steps: [['Despegá de la Luna', !landed], ['Apuntá a Marte: [R]', !landed && (fast || off < 0.05)], ['Acelerá: [W] dos veces deja el motor fijo', fast || near], ['La computadora frena al acercarte', near]],
        go: atHome() ? ['Despegar ([X])', () => { take(); launch(); refreshInfo(); }] : off > 0.05 && !aligning ? ['Apuntar a Marte ([R])', () => { take(); aligning = true; }] : null, note: landed ? '' : hid ? `${con('', hid.name).replace(/^./, (x) => x.toUpperCase())} tapa a Marte. Rodeala o esperá a que asome` : fast && off > 0.05 ? 'Marte se mueve: volvé a apuntar cada tanto' : walk.on ? 'El motor sigue fijo y la computadora sostiene el rumbo. Tenés unos minutos para unir el electrolizador ([B]).' : pinned ? 'Mientras viajás podés levantarte ([F]) y adelantar trabajo en la nave.' : '' };
    }
    if (!done.probe && !done.electro) { // aterrizar antes de tiempo no saltea esta parte
      const d = fleet.out[0], kg = (c.cargo.metal || 0) * 1000, D = c.deck, gen = wiredGen(D), built = D.items.some((x) => x.kind === 'generador'), here = orbit.body === m, el = D.items.find((x) => x.kind === 'electro'), wire = !!done.wired || wiredElectro(D), miss = el ? D.links(el).filter((l) => !l.ok && !l.opt) : [], smelt = built || kg >= 25, horno = D.items.find((x) => x.kind === 'horno');
      const out = !!done.sent && (!!done.back || fleet.out.length > 0), seen = !!done.scan || out || fleet.survey.found(m).length > 0, steps = [['Escaneá Marte: computadora, Planeta', seen], ['Lanzá la Chingolo a una de las vetas', out], [wire || !miss.length ? 'Uní el electrolizador' : `Uní el electrolizador. Falta: ${miss.map((l) => ({ cable: 'cable', tubo: 'tubo de hielo', cano: 'caño de oxígeno' })[l.line]).join(', ').replace(/, ([^,]*)$/, ' y $1')}`, wire], ['Ponelo en Automática', !!done.rule], [`Conectá la fundidora: ${fmt(Math.min(25, smelt ? 25 : kg), 0)} de 25 kg de metal`, smelt], ['Construí un generador y unilo a un cable', gen], ['Recibí la carga de la sonda', !!done.back]], now = steps.findIndex(([, ok]) => !ok);
      const how = [fleet.survey.on ? `Barriendo la superficie: ${fmt(fleet.survey.done(m) * 100, 0)} %` : 'El escáner mira el suelo desde la órbita y marca dónde hay más de cada mineral.', done.sent && !out ? 'La sonda volvió vacía: mandala otra vez.' : '', { cable: '[B] y elegí Cable. Un clic en un cable ya tendido y otro al lado del electrolizador.', tubo: '[B] y elegí Tubo. Un clic en la entrada de hielo de la máquina y otro junto a la boca de carga.', cano: '[B] y elegí Caño. Un clic en la salida de oxígeno de la máquina y otro junto al tanque de la cabina.' }[miss[0]?.line] || '', 'Parate enfrente y usalo con [F].', horno && D.ready(horno) ? 'Prendela con [F]. El reactor da 60 kW: no alcanza para todo a la vez.' : 'Necesita cable y dos tubos: uno para el mineral que entra y otro para el metal que sale.', '[B] y elegí Generador. Después, cable.', ''][now] || '';
      return { title: 'Tu nave, a trabajar', steps, go: !here && !done.back ? (landed && there ? ['Volver a la órbita ([X])', () => { take(); launch(); refreshInfo(); }] : auto.target || orbit.body || landed || rising ? travel(m) : ['Volver a la órbita ([G])', () => { take(); if (setTarget(m)) engage(); }]) : now < 2 ? tab('planeta', now ? 'Preparar la sonda' : 'Abrir el escáner') : now < 6 && !walk.on ? ['Levantarte ([F])', () => { setPc(false); standUp(); }] : null,
        note: how || (d ? `${d.name}: ${PHASES[d.phase].toLowerCase()}${d.phase === 'espera' ? '' : `, ${fleet.left(d) < 1 / 60 ? 'llegando' : `vuelve en ${hours(fleet.left(d))}`}`}` : ''), at: [null, null, 'electro', 'electro', 'horno', null, null][now] };
    }
    if (!done.mars) return { title: 'Aterrizá en Marte', steps: [['Volvé a la órbita de Marte', ship.ref === m], ['Aterrizá', false]], go: travel(m) };
    if (!done.electro) {
      const metal = Math.min(60, post.stock.metal * 1000), ready = post.can('electrolizador');
      return { title: 'Armá el puesto en Marte', steps: [...(there ? [] : [['Volvé a Marte', false]]), ['Instalá el equipo inicial', !kit], [`Juntá metal: ${fmt(metal, 0)} de 60 kg`, !kit && ready], ['Construí un electrolizador', false]], go: there ? kit || ready ? open : null : travel(m), note: there && !kit && !ready ? 'Las máquinas trabajan solas: esperá a que junten el metal' : '' };
    }
    if (!done.home) {
      const full = Object.keys(done.haul || {}).some((r) => c.cargo[r] > 0.001);
      return { title: 'Primera entrega', steps: [...(there || full ? [] : [['Volvé a Marte', false]]), ['Cargá lo que produjo el puesto', full], ['Llevalo a la Luna', false]], go: full ? travel(home) : there ? open : travel(m), note: full ? 'La base paga la primera entrega con titanio, silicio y nitrógeno.' : '' };
    }
    const D = c.deck, shop = D.items.some((x) => x.kind === 'taller');
    return { title: 'Hacé crecer tu nave', steps: [['Construí un Taller de piezas ([B])', shop || !!done.shop], ['Fabricá placas con metal', !!done.plates], ['Sumá una sala: computadora, Nave, Ampliar', !!done.grown], ['Instalá una mejora: computadora, Bodega', !!done.upgrade]], note: done.grown && done.upgrade ? 'Cada mundo tiene recursos distintos. Elegí el próximo en el mapa ([F2]).' : shop ? '' : 'Cuesta 120 kg de metal y 5 de silicio, que sale de fundir sílice.' };
  }
  let missionKey = '', missionGo = null;
  /** Lista corta: lo hecho en un renglón, el paso actual y los dos que siguen */
  function stepList(steps, now) {
    const li = (c, t) => `<li class="${c}">${t}</li>`, done = steps.filter(([, ok]) => ok), rest = steps.filter(([, ok], i) => !ok && i !== now);
    return (done.length > 1 ? li('done', `${done.length} de ${steps.length} pasos listos`) : done.map(([t]) => li('done', t)).join('')) + (now >= 0 ? li('now', steps[now][0]) : '') + rest.slice(0, 2).map(([t]) => li('', t)).join('') + (rest.length > 2 ? li('more', `y ${rest.length - 2} más`) : '');
  }
  function drawMission() {
    const o = mode === 'ship' || (mode === 'free' && tutorial) ? objective() : null; missionGo = o?.go?.[1] || null;
    const now = o ? o.steps.findIndex(([, ok]) => !ok) : -1, busy = o && !o.go && (auto.target || rising || surface.lift > 0 || surface.lander || orbit.body) ? flightStatus() : '';
    const html = keyText(o ? `<strong>${o.title}</strong>${o.steps.length ? `<ol>${stepList(o.steps, now)}</ol>` : ''}${o.note || busy ? `<p>${o.note || busy}</p>` : ''}${o.go ? `<button>${o.go[0]}</button>` : ''}` : '');
    if (html === missionKey || missionHeld) return;
    const focused = $('mission').contains(document.activeElement);
    missionKey = html; $('mission').innerHTML = html; $('mission').hidden = !html; if (focused) $('mission').querySelector('button')?.focus({ preventScroll: true });
  }
  let missionHeld = false;
  $('mission').onpointerdown = () => { missionHeld = true; }; addEventListener('pointerup', () => setTimeout(() => { missionHeld = false; }, 0));
  $('mission').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (e.detail) b.blur(); missionGo?.(); };

  const etaText = () => (auto.eta > 5400 ? `${fmt(auto.eta / 3600, 1)} h` : auto.eta > 90 ? `${Math.round(auto.eta / 60)} min` : `${Math.max(1, Math.round(auto.eta || 1))} s`);
  /** Qué está haciendo la nave, en dos o tres palabras */
  function flightStatus() {
    if (mode === 'cine') return introT < intro.IGNITION ? 'Listos para despegar' : 'Despegue';
    if (paused) return 'En pausa';
    if (surface.landed) return surface.landed.water ? 'Sobre el agua' : 'En tierra';
    if (surface.lander) return 'Descenso automático';
    if (training()) return 'Órbita a mano';
    if (pinned && mode === 'ship') return 'Motor fijo';
    if (orbit.body) return orbit.settled ? 'En órbita' : 'Entrando en órbita';
    if (auto.target) return `Piloto automático, ${etaText()}`;
    if (surface.lift > 0 || rising) return 'Subiendo a la órbita';
    return mode !== 'ship' ? 'Detenida mientras mirás el mapa' : keys.KeyS ? 'Frenando' : keys.KeyW ? 'Acelerando' : ship.speed > 0.001 ? 'Por inercia' : 'Detenida';
  }
  /** ¿Alcanza para volver a la Luna? Si vas a otro lado, o estás en casa con un destino marcado, cuenta la ida y la vuelta */
  function backHome() {
    const h = ship.ref === home && !auto.target, via = auto.target || (h ? selected : null), to = via && via !== home && via.system === home.system ? via : null;
    if (h && !to) return null;
    const gap = (a, b, t) => Math.max(1, a.sub(b, tmp).length() - orbitRadius(t));
    const r = range(ship.craft, to ? [gap(ship.pos, to.upos, to), gap(to.upos, home.upos, home)] : [gap(ship.pos, home.upos, home)], rules.drive, surface.landed || orbit.body ? 0 : ship.speed || 0);
    return { ok: r.ok, name: to ? `Ir ${con('a', to.name)} y volver` : 'Volver a la Luna', text: r.ok ? `alcanza (${fmt(r.fuel, 1)} t, ${fmt(r.days, 1)} días)` : `no alcanza el ${r.lack}` };
  }
  function startIntro(watch = true, armed = false) {
    skipOutside = armed; auto.stop(); trip = null; rising = false;
    mode = 'cine'; introT = 0; line = ''; prepared = 0; film = watch;
    site ||= pickSite();
    terrain.load(home).catch(() => {});
    lines = intro.captions(ship.hull.name, new Date().toLocaleDateString('es-AR', { dateStyle: 'long' }), site.name);
    document.body.dataset.screen = 'cine';
    $('cine').hidden = false; $('skip').hidden = true; // no hay nada que saltar hasta que empiece la película
    placeIntro(0); fade(1);
  }
  function endIntro(skipped) {
    if (mode !== 'cine') return;
    if (skipped) placeIntro(intro.DURATION);
    $('caption').classList.remove('wait');
    $('cine').hidden = true; $('caption').style.opacity = 0; $('skip').blur(); fade(0);
    ship.shake = 0; ship.shot = null; ship.view = prefs.view; document.body.dataset.view = prefs.view;
    if (film) { orbit.start(ship, home); orbit.look = false; if (!rules.explore) done.launch = true; }
    prefs.introSeen = true; savePrefs();
    setMode('ship'); save(); if (film && !pilotOn()) hint('Estás en órbita de la Luna. [R] apunta a Marte y [W] acelera. Con dos toques de [W] el motor queda fijo', 10000);
  }
  let skipOutside = false;
  function stepIntro(dt) {
    if (prepared !== true) { // esperar a que esté lista la plataforma
      prepared += dt; placeIntro(0); ship.view = 'chase'; ship.shot = intro.pose(0, ship.rel.clone().normalize(), ship.rel.length(), toDest()).shot; fade(1);
      if (prepared > 0.6 && line !== 'wait') { line = 'wait'; $('caption').textContent = 'Preparando la plataforma…'; $('caption').style.opacity = 1; }
      if (!(terrain.body === home && terrain.settled && prepared > 0.4) && !home.noRelief && prepared < (terrain.built ? 25 : 60)) return;
      prepared = true; line = ''; $('caption').style.opacity = 0;
      if (!film) { endIntro(false); parkOnPad(); if (tutorial) enter(); return; }
      $('skip').hidden = false; $('skip').focus();
      if (skipOutside) introT = intro.INSIDE - 1.6; // ya la viste por fuera mientras la armabas
    }
    introT += dt;
    if (introT >= intro.DURATION) return endIntro(false);
    const before = ship.rel.clone();
    const p = placeIntro(introT);
    ship.warp = warpAt(rules.drive, intro.climb(introT)); ship.speed = introT < intro.IGNITION ? 0 : Math.min(before.distanceTo(ship.rel) / Math.max(dt, 1e-3), 1.5 * smooth(intro.IGNITION, intro.IGNITION + 32, introT)); // hasta la velocidad orbital
    const out = introT > intro.OUTSIDE || introT < intro.INSIDE;
    ship.shot = out ? p.shot : null;
    ship.view = out ? 'chase' : 'cockpit';
    fade(Math.max(1 - smooth(0.4, 3, introT), ...[intro.INSIDE, intro.OUTSIDE].map((c) => (introT > c ? 1 - smooth(0, 0.7, introT - c) : smooth(-0.35, 0, introT - c)))));
    const now = lines.find(([a, b]) => introT > a && introT < b);
    if ((now?.[2] || '') !== line) { line = now?.[2] || ''; if (line) $('caption').textContent = line; $('caption').style.opacity = line ? 1 : 0; }
  }
  /** Empezar sin película: la nave queda en la plataforma y el despegue es tuyo */
  function parkOnPad() {
    placeIntro(0); surface.touchDown(new THREE.Vector3(...site.dir)); surface.landed.from = null; surface.gear = 1; surface.carry(); ship.sync();
    surface.events.length = 0; ship.quat.copy(ship.body); save();
    if (!tutorial) hint(`${site.name}, en la Luna. [X] para despegar, [F] para caminar por la nave`, 9000); refreshInfo();
  }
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

  let drag = null, chase = 1; // chase: distancia de la cámara que sigue a una sonda
  let noLock = false; // el navegador no deja capturar el mouse: se mira arrastrando y el clic coloca igual
  const locked = () => document.pointerLockElement === canvas;
  // Mirar alrededor sin girar la nave: con un botón del mouse (Ajustes) o con la tecla
  const steady = new Steady(); let gazing = false; const stopGaze = () => { gazing = false; };
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); if (e.button === prefs.gaze) gazing = true; });
  addEventListener('mouseup', (e) => { if (e.button === prefs.gaze) stopGaze(); }); addEventListener('blur', stopGaze);
  document.addEventListener('pointerlockchange', () => { steady.reset(performance.now()); if (!locked()) stopGaze(); });
  const gaze = () => mode === 'ship' && !walk.on && !menus() && !watch && !pc.outside && (gazing || !!keys.KeyZ);
  const turn = (dx, dy) => {
    if (mode === 'menu' || mode === 'cine') return;
    dx *= prefs.mouse; dy *= prefs.mouse * (prefs.invert && mode === 'ship' ? -1 : 1);
    if (mode === 'ship') { if (watch || pc.outside) return pc.rotate(dx, dy); if (menus()) return; if (walk.on) return walk.look(dx, dy); if (gaze()) return ship.glance(dx * 0.003, dy * 0.003); if (auto.target) return; ship.steer(dx * 0.0022, dy * 0.0022); if (Math.hypot(dx, dy) > 2) aligning = false; }
    else free.rotate(dx * 0.005, dy * 0.005);
  };
  canvas.addEventListener('pointerdown', (e) => {
    document.activeElement?.blur();
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    if (mode === 'ship' && walk.on && !menus() && !watch) { if (e.button === 2) astro.cancel(); else if (e.button === 0 && walk.tool) astro.click(); }
    if (pc.box) return showBox(null);
    if (mode === 'ship' && !pc.open && !watch && e.pointerType === 'mouse') {
      // Si el navegador no permite capturar el puntero, arrastrar funciona igual.
      try { if (!locked()) lock(canvas).catch(() => { noLock = true; }); } catch { noLock = true; }
    } else canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => {
    if (locked()) { const m = steady.filter(e.movementX, e.movementY, performance.now()); return m && turn(...m); }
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
    else if (mode === 'ship' && watch) chase = clamp(chase * Math.exp(s * 0.15), 0.4, 6);
    else if (mode === 'ship' && walk.on) { if (Math.abs(e.deltaY) > 20) astro.cycle(Math.sign(s)); }
    else if (mode === 'ship' && !pc.open) ship.throttle = clamp(ship.throttle * Math.exp(-s * 0.18), 0.02, 1);
  }, { passive: false });

  /** Cuánto más arriba del centro queda la proa cuando se pilota sentado (px) */
  const sight = () => (mode === 'ship' && !walk.on && !watch && ship.view === 'cockpit' ? Math.tan(SEAT_LOOK) * innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360) : 0);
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
  const labels = new Labels((t) => { if (t.vein !== undefined) { if (orbit.body === t.body) pc.trip.site = t.vein; else if (mode === 'free') select(t.body); return setPc(true, 'planeta'); } if (mode === 'free' && t !== ship) tap(t); else if (t !== ship) setTarget(t); });
  const tmp = new THREE.Vector3();
  const properTargets = proper.map((i) => ({ i, t: null }));
  function collectLabels() {
    const items = [];
    if (!show.labels || mode === 'menu' || mode === 'cine') return items;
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
    if (day > 0.35) for (let i = items.length - 1; i >= 0; i--) if (!items[i].target.look && items[i].target !== ship && items[i].target !== active?.star) items.splice(i, 1); // de día no se ven estrellas
    if (level) for (const it of items) { // resaltar la escala actual, atenuar el resto
      it.hl = it.level === level;
      it.cls += it.hl ? ' hl' : ' dim';
      if (it.hl) it.pri += 1000;
    }
    if (mode === 'free' && level < 5) items.push({ target: ship, name: 'Tu nave', cls: 'ship', view: ship.mesh.position.clone(), pri: 250 });
    const v0 = mode === 'ship' ? orbit.body : world, veins = v0 && v0.kind === 'body' && !surface.landed && !watch ? fleet.survey.found(v0) : [];
    if (veins.length && v0.px > 60) veins.forEach((s, i) => { // vetas del escáner, sobre el mundo
      const main = s.main, view = new THREE.Vector3(...s.dir).applyQuaternion(v0.quat).multiplyScalar(v0.radius * 1.002).add(v0.view); if (view.dot(v0.view) > v0.view.lengthSq() - v0.radius * v0.radius * 1.004) return;
      items.push({ target: (s.pin ||= { vein: i, body: v0 }), name: `${GOODS[main].name}${s.pure ? ' pura' : ''}`, cls: 'vein', view, level, hl: true, pri: 700 });
    });
    if (selected && selected !== ship) {
      const it = items.find((i) => i.target === selected || (selected.starIdx != null && i.target.starIdx === selected.starIdx));
      if (it) { it.pri = 2000; it.cls += ' sel'; }
      else items.push({ target: selected, name: selected.name, cls: 'sel', view: selected.upos.sub(cam, new THREE.Vector3()), pri: 2000 });
    }
    return items;
  }

  // --------------------------------------------------------------- bucle
  let pixAngle = 0.001, W = 0, H = 0;
  const quality = new Quality(() => resize()), bloom = new Bloom(renderer);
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
  /** Consumo y avisos de a bordo. now: segundos de juego · dt: los que corren para la nave */
  let alarm = 0;
  function onboard(now, dt) {
    const c = ship.craft, out = !rules.explore && !tutorial;
    pc.update(now, place());
    if (rules.explore && dt) return industry(dt * Math.max(1, rate, surface.landed || (orbit.body && orbit.settled) ? 60 : 1) / 3600);
    if (!out || !dt) return;
    const sec = dt * (flight() ? ship.warp : pace());
    if (post.built) {
      if (post.auto && surface.landed && surface.body === dest) { const t = Math.min(post.stock.oxigeno, (c.spec.o2 - c.o2) / 1000); post.stock.oxigeno -= t; c.o2 += t * 1000; }
    }
    if (!atHome()) c.breathe(sec);
    industry(sec / 3600);
    if (mode === 'ship' && done.wired && flight() && !training() && !surface.lander && !(surface.lift > 0) && !rising) {
      const f = wear(c, dt); if (f) { const S = FAULTS[f.kind]; hint(`${what(c.deck, f)}. ${S.text}. ${walk.on ? 'Seguí la marca para arreglarlo' : 'Levantate ([F]) y seguí la marca'}`, 10000); save(); }
    }
    if (surface.landed && surface.body === dest) done.mars = true;
    if (!done.shop && c.deck.items.some((x) => x.kind === 'taller')) done.shop = true; if (!done.plates && c.cargo.placas > 0.01) done.plates = true;
    if (atHome() && done.electro && !done.home && done.haul) { // la base se queda con lo que trajiste del puesto y lo paga
      let t = 0; for (const r in done.haul) { const n = Math.min(done.haul[r], c.cargo[r] || 0); if (n > 0) { t += n; c.cargo[r] -= n; if (c.cargo[r] < 1e-6) delete c.cargo[r]; } }
      if (t > 0.001) { done.home = true; const ti = c.store('titanio', 0.2), si = c.store('silicio', 0.15), ni = c.store('nitrogeno', 0.05); done.nitro = true; hint(`Primera entrega: dejaste ${fmt(t * 1000, 0)} kg. La base te pagó con ${fmt(ti * 1000, 0)} kg de titanio, ${fmt(si * 1000, 0)} de silicio y ${fmt(ni * 1000, 0)} de nitrógeno: lo que pide una Benteveo`, 10000); save(); }
    }
    if (atHome() && done.home && !done.nitro) { done.nitro = true; if (c.store('nitrogeno', 0.05) > 0) { hint('La base te mandó 50 kg de nitrógeno: lo que pide una sonda Benteveo', 8000); save(); } } // entregas hechas antes de que se pagara
    if (!c.o2) return rescue('Te quedaste sin oxígeno. El equipo de rescate te llevó a la Luna: pasaron 3 días y perdiste la carga');
    if (sceneT > alarm && !surface.landed && !training() && (c.o2 < c.spec.o2 * 0.15 || !c.fuel)) { alarm = sceneT + 25; hint(!c.fuel ? 'Sin combustible: vas a la deriva. Podés pedir rescate desde la computadora ([M])' : `Queda oxígeno para ${fmt(c.days, 1)} días`, 7000); }
  }
  /** Al acercarse a un mundo, el piloto automático toma la nave y la pone en órbita. Si salís a mano hacia abajo, avisa */
  function approach() {
    const b = ship.ref; if (!b || orbit.body || surface.landed || surface.lander || surface.lift > 0) return;
    if (rising) {
      rising = false;
      if (!auto.target && canLand(b) && (pilotOn() || b !== dest) && !(mode === 'ship' && (keys.KeyW || keys.KeyS))) { orbit.start(ship, b); hint(`Subiendo a la órbita ${con('de', b.name)} · [W] para volar a mano`, 5000); return refreshInfo(); }
    }
    if (!pilotOn() && b === dest) return; // esta órbita es tuya
    const r = ship.rel.length(), low = limitRadius(b);
    if (freed && (freed !== b || r > orbitRadius(b) * 1.9)) freed = null;
    const mine = auto.target === b;
    if (r < captureRadius(b) && (mine || (!auto.target && ((freed !== b && ship.vel.dot(ship.rel) < 0) || (low && idle > 4))))) {
      if (mine) auto.stop();
      aligning = false; freed = null; orbit.start(ship, b); refreshInfo();
      return hint(`El piloto automático te pone en órbita ${con('de', b.name)}`, 5000);
    }
    if (low && !auto.target) { // cayendo hacia un mundo peligroso, o ya casi en el límite
      const near = (r - low) / (orbitRadius(b) - low);
      if (near < 0.25 || (near < 0.75 && ship.vel.dot(ship.rel) < -0.02 * r * ship.vel.length())) dangerT = sceneT + 1.2;
    }
  }
  /** Alerta roja: solo volando a mano */
  const danger = () => (sceneT < dangerT && mode === 'ship' && ship.ref && !auto.target && !orbit.body && !surface.landed ? ship.ref.name : '');

  let day = 0, clearance = 1000, last = performance.now(), hudT = 0;

  /** Segundos simulados por segundo: en viaje y en órbita el reloj corre con la nave */
  const cruising = () => !!(auto.target || orbit.body || rising); // la nave se maneja sola: sigue aunque mires el mapa
  const flight = () => !surface.landed && (mode === 'ship' || (mode === 'free' && cruising()));
  const grounded = () => (mode === 'ship' || mode === 'free') && !!surface.landed && !rules.explore && !tutorial; // en el suelo, un minuto es una hora de trabajo
  const pace = () => (!flight() ? (grounded() ? Math.max(rate, 60 * Math.min(rate, 1)) : rate) : rules.explore ? Math.max(rate, ship.warp) : ship.warp * Math.min(rate, 1));
  // En pleno viaje no se cargan los sistemas que solo se cruzan de paso
  const passing = (near) => auto.target && ship.speed > 0.03 * LY && auto.target.starIdx !== near.idx && auto.target.system?.idx !== near.idx;
  /** Qué mundo manda y cuánto espacio libre hay alrededor de la nave */
  function locate(sys, near) {
    if (!surface.landed && !orbit.body) ship.chooseRef(sys);
    surface.sense();
    clearance = near.dist * LY;
    if (sys) {
      if (sys.idx === near.idx) clearance = Infinity;
      for (const b of sys.bodies) clearance = Math.min(clearance, b === surface.body && canLand(b) ? surface.alt : b.upos.sub(ship.pos, tmp).length() - (limitRadius(b) || b.radius));
    }
    clearance = Math.max(clearance, 0);
  }
  /** Un paso de vuelo: piloto automático, órbita, descenso o a mano según input */
  function pilot(dt, input, sys) {
    if (rest && !walk.on) { if (THRUST.some((k) => keys[k])) input = {}; else rest = false; } // recién sentado o en órbita: hay que soltar W antes de volver a usarla
    if (surface.landed && ['KeyW', 'Space'].some((k) => input[k])) launch();
    if (mode === 'cine') return;
    if (pinned && (auto.target || (orbit.body && orbit.settled) || surface.landed || training())) pinned = false;
    if (manual.info && !training()) manual.reset();
    if (pinned) input = { ...input, KeyW: true };
    if (orbit.body && ['KeyW', 'KeyA', 'KeyD', 'KeyC', 'Space'].some((k) => input[k])) { hint(`Saliste de la órbita ${con('de', orbit.body.name)}: volás a mano`, 3500); leaveOrbit(); }
    ship.helm.turn(dt, ship.quat, ship.hull, orbit.body ? 0 : ship.speed);
    if (input.KeyW && !walk.on && !auto.target && !orbit.body && !surface.landed && !rules.explore) { const k = ship.craft.balance.skew; if (k) ship.quat.multiply(_look.setFromEuler(_turn.set(0, -k * 0.5 * dt, 0))); } // peso a un costado: la proa se va sola
    approach();
    if (surface.lander && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => input[k])) { surface.lander = null; hint('Tomaste el control', 2000); refreshInfo(); }
    const order = surface.lift > 0 ? surface.climb(dt) : auto.target ? auto.update(ship, sys ? sys.bodies : [], clearance) : null;
    if (order && !order.hold && surface.body && surface.alt < surface.body.radius * 0.06) order.dir.lerp(surface.up, 0.9 * smooth(0.06, 0.004, surface.alt / surface.body.radius)).normalize(); // salir hacia arriba
    if (auto.target && !order) { const t = auto.target; auto.stop(); if (!rules.explore || !['body', 'star'].includes(t.kind)) ship.vel.set(0, 0, 0); hint(`Llegaste ${con('a', t.name)}`, 5000); refreshInfo(); }
    if (!dt) { /* en pausa */ } else if (orbit.body) {
      if (orbit.update(dt, ship, canLand(orbit.body) ? surface.floor(orbit.body) : limitRadius(orbit.body))) { const b = orbit.body; hint(mode === 'free' ? `Tu nave quedó en órbita ${con('de', b.name)}. [F2] para volver a ella` : `En órbita ${con('de', b.name)}, a ${dist(ship.rel.length() - b.radius)}${walk.on ? '' : ` · [W] para salir${canLand(b) && pilotOn() ? ' · [X] para aterrizar' : ''}`}`, 7000); save(); }
    } else if (training() && walk.on) { if (!called) { called = true; hint('Llegaste a Marte: sentate a pilotar', 9000); }
    } else if (training()) { called = false;
      if (manual.update(dt, ship, input, dest)) { done.orbit = rest = true; aligning = false; manual.reset(); orbit.start(ship, dest); hint('¡Estás en órbita! Piloto automático desbloqueado: [G] viaja solo y [X] aterriza solo', 10000); refreshInfo(); save(); }
    } else if (surface.lander) surface.descend(dt);
    else if (!surface.landed) ship.move(dt, input, clearance, sys, order, surface.env());
    surface.settle(dt, input, !order && !orbit.body);
    for (const [what, a, b] of surface.events.splice(0)) {
      if (what === 'posada') { hint(`${b ? 'Te posaste sobre el agua en' : 'Aterrizaste en'} ${con('', a.name)} · gravedad ${fmt(surface.g * 1000, 2)} m/s² · [X] para despegar · ${a === home && !rules.explore ? 'la base te alcanza el combustible: Llenar tanques, en la computadora ([M])' : '[F] para caminar por la nave'}`, 8000); refreshInfo(); save(); }
      if (what === 'despegue') { freed = a; hint(`Despegue. [W] para subir${selected && selected !== a ? ` · [G] para ir ${con('a', selected.name)}` : ' · [G] para entrar en órbita'}`, 5000); refreshInfo(); }
      if (what === 'golpe') hint(`Golpe contra el suelo a ${fmt(a * 3600, 0)} km/h`, 3000);
    }
  }
  /** Cerca de Marte, antes de tener piloto automático: gravedad real y maniobra a mano */
  const training = () => !pilotOn() && !tutorial && ship.ref === dest && !surface.landed && surface.lift <= 0 && !orbit.body && (surface.alt > 25 || manual.info) && manual.inside(ship, dest);
  /** Hacia dónde conviene apuntar: la marca de la maniobra o el destino */
  const pointer = (out) => (training() && manual.aim && manual.info ? out.copy(manual.aim).multiplyScalar(1e5) : selected.upos.sub(ship.pos, out));
  const pointAngle = () => (selected ? new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quat).angleTo(pointer(new THREE.Vector3())) : 0);
  /** Mundo que tapa el camino, si hay */
  const hidden = (t) => { const v = t.upos.sub(ship.pos, new THREE.Vector3()), d = v.length(); v.divideScalar(d); return active?.bodies.find((b) => b !== t && b.kind === 'body' && b.radius > 500 && avoid(v.clone(), b.upos.sub(ship.pos, new THREE.Vector3()), b.radius, d * 0.98)) || null; };
  function step(dt, time, clock = dt) {
    if (!paused) { jd += clock * pace() / 86400; if (post.built && mode !== 'cine' && mode !== 'menu') post.run(clock * pace() / 3600); } // el puesto trabaja estés donde estés
    // Un sistema con foco o con la nave sigue moviéndose aunque no esté a la vista
    const updated = new Set([active, ship.ref?.system, free.focus?.system, selected?.system]);
    for (const s of updated) s?.update(jd);
    surface.carry();
    ship.sync();

    sceneT += dt;
    const now = dt; const own = paused ? 0 : rules.explore ? dt : dt * Math.min(rate, 1); // en pausa la nave también se detiene
    if (mode === 'ship') dt = own;
    if (mode === 'ship' || mode === 'free') onboard(now, own);
    if (mode !== 'free') {
      if (mode === 'cine') stepIntro(dt);
      const flying = mode === 'ship' && !typing() && !menus() && !walk.on && !watch, afoot = mode === 'ship' && walk.on && !typing() && !menus() && !watch;
      if (mode === 'ship' && walk.on) { walk.move(now, ship.craft.deck, afoot && !astro.job ? keys : {}); astro.update(now, afoot); }
      if (flying && (keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown)) { auto.stop(); aligning = false; ship.helm.hold((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0), 0); }
      idle = flying && THRUST.some((k) => keys[k]) ? 0 : idle + dt;
      if (flying && auto.target && !idle) { auto.stop(); hint('Tomaste el control', 2000); refreshInfo(); }
      if (flying && (keys.KeyQ || keys.KeyE)) ship.helm.hold(0, 0, (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0));
      if (mode === 'ship' && aligning && selected) {
        const up = training() ? ship.rel.clone().normalize() : new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quat), to = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), pointer(tmp).normalize(), up));
        if (turnTo(ship.quat, to, dt, ship.hull, ship.speed) < 0.002 && pilotOn()) aligning = false; // volando a mano, sigue apuntando hasta que muevas el timón
      }
      ship.pos.toLy(camLy);
      const near = cat.nearest(camLy);
      if (near.dist < NEAR_SYSTEM) { if (!passing(near)) setActive(getSystem(near.idx)); }
      else if (active && active.origin.sub(ship.pos, tmp).length() > NEAR_SYSTEM * 1.3 * LY) setActive(null);
      if (active) active.update(jd);
      locate(active, near);
      if (mode === 'ship') {
        const input = flying ? keys : {};
        pilot(dt, input, active);
      } else if (mode === 'menu') { ship.power += (0.12 - ship.power) * Math.min(1, dt * 2); ship.speed = 0; ship.bank.set(0, 0, 0); }
      ship.parked = !!surface.landed; ship.legs = surface.gear;
      if (mode === 'menu' && surface.landed) surface.settle(dt, {}, false);
      ship.gaze.on = gaze(); ship.relax(now); ship.settle(dt);
      probes.tick({ ship, fleet, bodyOf, time: sceneT, jd });
      if (mode === 'ship' && watch && fleet.get(watch)?.phase !== 'nave' && probes.cameraFrom(cam, camera, fleet.get(watch), pc.yaw, pc.pitch, chase)) { /* sigue a la sonda */ }
      else if (mode === 'ship' && (pc.outside || watch)) ship.cameraManage(cam, camera, pc.yaw, pc.pitch, camera.aspect > 0.9 ? 0.15 : 0, 1.5);
      else if (mode === 'menu') {
        ship.cameraAround(cam, camera, sceneT, camera.aspect);
      } else if (mode === 'ship' && walk.on) ship.cameraWalk(cam, camera, walk.eye(ship.calm), walk.yaw, walk.pitch);
      else { const T = mode === 'ship' && training() ? 0.52 : 0; ship.tiltV = (ship.tiltV || 0) + ((T - (ship.tilt || 0)) * 1.4 - (ship.tiltV || 0) * 2.4) * Math.min(dt, 0.1); ship.tilt = Math.max(0, (ship.tilt || 0) + ship.tiltV * Math.min(dt, 0.1)); /* entra y sale suave */ ship.cameraFrom(cam, camera); }
    } else {
      if (own && flight()) {
        ship.pos.toLy(camLy); const near = cat.nearest(camLy), sys = near.dist < NEAR_SYSTEM && !passing(near) ? getSystem(near.idx) : null;
        sys?.update(jd); idle += own; locate(sys, near); pilot(own, {}, sys); ship.settle(own);
      }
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

    aboveGround();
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
    active?.updateView(cam, camera, pixAngle, time, show.orbits ? (mode === 'ship' ? 0.55 : mode === 'free' ? 1 : 0) * (1 - day) * (surface.landed ? 0.4 : 1) : 0, px, level, world, day);
    let near = null;
    if (active) for (const b of active.bodies) if (isSolid(b) && (!near || b.dist / b.radius < near.dist / near.radius)) near = b;
    // Luz del cielo en la cámara: ilumina la nave y tapa las estrellas
    day = 0; let dusk = 0;
    if (near?.look.atmo) {
      const h = (near.dist / near.radius - 1) / (near.look.atmo.height / 6), mu = near.view.dot(near.rel) / near.dist / near.rel.length(); // altura del Sol
      day = Math.min(1, near.look.atmo.strength * 1.4) * Math.exp(-Math.max(h, 0)) * smooth(-0.14, 0.15, mu); dusk = day * smooth(0.35, 0, mu);
    }
    ship.updateView(cam, camera, active, sceneT, indoors(), (pc.outside || watch ? 0.7 : 0) + (mode === 'menu' ? 0.9 : mode === 'cine' && introT < intro.INSIDE ? 0.7 : 0) + day * 1.1);
    ship.sun.color.setRGB(1, 1 - 0.35 * dusk, 1 - 0.6 * dusk);
    const low = surface.body ? surface.alt : Infinity, sunUp = surface.body ? surface.up.dot(ship.sunDir) : 1;
    terrain.update(near, cam, camera, pixAngle, probes.ground({ bodies: active?.bodies, ship, inside: indoors(), detail: quality.preset.terrain, time: sceneT,
      dust: low < 0.12 && !surface.landed ? smooth(ship.length * 4, ship.length * 0.6, low) * clamp(ship.power * 1.6, 0, 1) : 0,
      lamp: low < 1.5 ? 0.85 * smooth(0.08, -0.02, sunUp) * smooth(1.5, 0.6, low) : 0 }, cam));
    drawBase(); probes.update({ ship, fleet, bodyOf, camera, time: sceneT, jd, system: active, on: (mode === 'ship' || mode === 'free') && !tutorial, sunDir: ship.sunDir, inside: indoors() }); outposts.update(dest, post, terrain.body === dest && dest.dist < dest.radius * 1.1);

    const solDist = sol.star.upos.sub(cam, tmp).length() / AU;
    small.visible = show.small && active === sol && solDist < 3000;
    if (small.visible) {
      const u = small.material.uniforms;
      u.uSun.value.copy(tmp).divideScalar(AU); u.uT.value = jd - cat.meta.epoch; u.uPx.value = px;
      u.uAlpha.value = clamp(solDist / 6, 0.12, 1) * smooth(3000, 900, solDist) * (1 - smooth(0.05, 0.5, day));
    }
  }

  /** La cámara nunca queda bajo tierra */
  function aboveGround() {
    const b = terrain.body; if (!b?.relief) return;
    const v = cam.sub(b.upos, tmp), r = v.length(), min = b.radius + terrain.ground(b, v) + (mode === 'free' ? 0.02 : 0.0016);
    if (r < min) cam.addVec(v, min / r - 1);
  }
  let baseSite = null;
  function drawBase() {
    const e = terrain.body; base.visible = false;
    if (!e?.relief || (e.id !== 'earth' && e !== home) || e.dist > e.radius * 1.12) { baseSite = null; return; }
    const d = inBody(e, e.view.clone().negate()).normalize();
    baseSite = (e === home ? MOON_SITES : SITES).find((s) => d.x * s.dir[0] + d.y * s.dir[1] + d.z * s.dir[2] > 0.99995) || null;
    if (!baseSite) return;
    const up = new THREE.Vector3(...baseSite.dir), north = new THREE.Vector3(0, 1, 0).addScaledVector(up, -up.y).normalize();
    base.position.copy(up).multiplyScalar(e.radius + e.relief.ground(...baseSite.dir)).applyQuaternion(e.quat).add(e.view);
    base.quaternion.copy(e.quat).multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(north.clone().cross(up), up, north.clone().negate())));
    base.visible = true;
    { // sombra de la nave sobre la plataforma
      const alt = surface.landed ? 0 : surface.alt, s = ship.sunDir, h = s.dot(surface.up), on = ship.ref === e && h > 0.05 && alt < 0.15 && !indoors(), sh = base.shadow;
      sh.visible = on;
      if (on) {
        const inv = base.quaternion.clone().invert(), sun = s.clone().applyQuaternion(inv), p = ship.mesh.position.clone().sub(base.position).applyQuaternion(inv).multiplyScalar(1000), f = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.mesh.quaternion).applyQuaternion(inv);
        p.addScaledVector(sun, -p.y / sun.y);
        sh.visible = Math.hypot(p.x, p.z) < 76;
        sh.position.set(p.x, 0.19, p.z); sh.rotation.y = Math.atan2(-f.x, -f.z); sh.scale.set(ship.hull.length * 0.8, 1, ship.hull.length * 1.05); sh.material.opacity = 0.75 * smooth(0.15, 0, alt) * smooth(0.05, 0.2, h);
      }
    }
    base.red.color.setScalar(sceneT % 1.5 < 0.7 ? 1 : 0.15); base.red.color.g *= 0.2; base.red.color.b *= 0.12;
  }

  /** ¿La cámara está adentro de la nave? A pie, o sentado en primera persona */
  const indoors = () => (mode === 'cine' && ship.view === 'cockpit') || (mode === 'ship' && !watch && !pc.outside && (walk.on || ship.view === 'cockpit'));
  let shownT = 0, shownBack = null; const _eye = new THREE.Vector3(), _look = new THREE.Quaternion(), _turn = new THREE.Euler();
  function render() {
    galaxy.render(renderer, camera, camLy);
    if (show.deep) deep.render(renderer, camera, cam);
    renderer.clear();
    renderer.render(sky, camera);
    renderer.render(scene, camera);
    if (!indoors()) return;
    const afoot = mode === 'ship' && walk.on, frame = afoot ? ship.frame() : camera.quaternion.clone().multiply(ship.head(_look).invert()), inv = frame.clone().invert(), drill = mode === 'ship' && training() && manual.info, t = mode === 'cine' ? dest : selected, at = t && t !== ship ? t.upos.sub(ship.pos, new THREE.Vector3()) : null;
    const v = (drill ? pointer(new THREE.Vector3()) : at)?.clone().applyQuaternion(inv), d = new Date((jd - 2440587.5) * 86400000);
    const c = ship.craft, state = { ...(rules.explore ? {} : { fuel: c.fuel / c.spec.fuel, o2: c.o2 / c.spec.o2, fuelText: `${fmt(c.fuel, 1)} t`, o2Text: `${fmt(c.days, 1)} días`, accel: ship.power > 0.02 ? c.accel / G0 * Math.min(1, ship.power) : 0, warp: ship.warp }), speed: ship.speed, power: ship.power, ref: ship.ref?.name, alt: altitude(), status: flightStatus(), alert: danger() && `Peligro: muy cerca ${con('de', danger())}. Soltá los mandos` || (c.deck.faults[0] ? `Avería: ${what(c.deck, c.deck.faults[0])}` : ''), back: rules.explore || mode === 'cine' ? null : shownBack, target: surface.landed && surface.body === t ? '' : t?.name, targetDist: at ? Math.max(0, at.length() - (t.kind === 'body' ? t.radius : 0)) : 0,
      aim: v && { x: v.x, y: v.y, ang: Math.atan2(Math.hypot(v.x, v.y), -v.z) }, date: isNaN(d) ? '' : d.toLocaleDateString('es-AR', { dateStyle: 'medium' }) };
    const D = c.deck, H = ship.helm.spin, dt = clamp(sceneT - shownT, 0, 0.1), w = rates(c, fleet.need()), k = afoot || mode === 'cine' ? {} : keys;
    interior.setDeck(D, c.fit);
    const flows = (kind) => { const on = D.grid(kind).map(() => false); for (const m of D.items) if (w.k[m.id] > 0) for (const l of D.links(m)) if (l.line === kind && l.ok) on[l.net] = true; return on; };
    interior.update(dt, { time: sceneT, seated: !afoot, walk: walk.pace, tool: afoot ? walk.tool : null, page: afoot && !pc.open ? () => pc.html() : null, warn: w.why, work: w.k, flow: { cable: flows('cable'), cano: flows('cano'), tubo: flows('tubo') }, screens: state,
      helm: { x: clamp(-H.y * 1.4 + (k.KeyD ? 0.6 : 0) - (k.KeyA ? 0.6 : 0), -1, 1), y: clamp(H.x * 1.4, -1, 1), roll: clamp(-H.z * 1.4, -1, 1), power: ship.power } });
    const p = afoot ? astro.p : null; interior.preview(!p ? null : p.kind === 'machine' ? p : p.kind === 'line' ? { ...p, line: p.line } : null);
    interior.focus(!afoot || p?.kind === 'machine' ? null : astro.t?.wall ? (astro.spotAt(astro.t.wall) && !walk.tool ? { wall: astro.t.wall } : null) : astro.t?.item ? { item: astro.t.item } : (p?.kind === 'quitar' || p?.kind === 'llave') && p.tile ? { tile: p.tile, line: p.line } : null);
    interior.render(renderer, camera, afoot ? _eye.fromArray(walk.eye(ship.calm)) : interior.seat, afoot ? _look.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')) : ship.head(_look), ship.sunDir.clone().applyQuaternion(inv), Math.max(ship.light, 0.05));
    shownT = sceneT;
  }

  /** Marca el destino en pantalla, o señala hacia dónde girar si queda afuera */
  function drawTarget() {
    $('cross').style.transform = `translateY(${-sight().toFixed(1)}px)`; $('cross').style.opacity = ship.gaze.yaw || ship.gaze.pitch ? 0 : 1;
    const el = $('target'), t = selected;
    el.hidden = pc.open || walk.on || !!watch || !(mode === 'ship' || (mode === 'cine' && introT > 28 && introT < intro.OUTSIDE)) || !t || t === ship || (mode === 'ship' && surface.landed && surface.body === t);
    if (el.hidden) return;
    const drill = mode === 'ship' && training() && manual.info;
    const v = t.upos.sub(ship.pos, new THREE.Vector3()), d = v.length();
    if (drill) pointer(v); else v.copy(t.upos.sub(cam, tmp));
    v.applyQuaternion(camera.quaternion.clone().invert());
    const f = H / 2 / Math.tan(camera.fov * Math.PI / 360), mx = W / 2 - 60, my = H / 2 - 110;
    let x = v.x / Math.abs(v.z || 1) * f, y = -v.y / Math.abs(v.z || 1) * f;
    const off = v.z > 0 || Math.abs(x) > W / 2 - 20 || Math.abs(y) > H / 2 - 20;
    if (off) { const k = Math.min(mx / Math.abs(x || 1e-6), my / Math.abs(y || 1e-6)); x *= k; y *= k; if (y > H / 2 - 210 && Math.abs(x) > W / 2 - 340) y = H / 2 - 210; }
    if (indoors() && y > H * 0.02) y = H * 0.02; // no tapa el tablero
    el.classList.toggle('off', off);
    if (off) el.style.setProperty('--a', `${Math.atan2(x, -y)}rad`);
    el.style.transform = `translate(${(W / 2 + x).toFixed(1)}px,${(H / 2 + y).toFixed(1)}px)`;
    const big = !drill && !off && (t.px || 0) > 30; // de cerca, el astro se reconoce solo
    el.firstElementChild.style.opacity = big ? 0 : 1;
    const text = drill ? (manual.info.step === 0 ? 'Primero frená con S' : manual.info.step === 1 ? 'Proa acá' : 'Empujá con W') : big && !auto.target ? '' : `${off ? `${t.name} · ` : ''}${dist(Math.max(0, d - (['body', 'star'].includes(t.kind) ? t.radius : 0)))}${auto.target ? ` · ${etaText()}` : ''}`;
    if (el.lastElementChild.textContent !== text) el.lastElementChild.textContent = text;
  }

  let guideT = 0, callKey = '';
  /** Dibujo de la órbita que seguirías: el mundo, tu recorrido y dónde estás */
  function orbitArt() {
    const r = ship.rel, V = ship.vel, gm = gmOf(dest), d = r.length(), u = r.clone().divideScalar(d), t = new THREE.Vector3().crossVectors(manual.n, u).normalize(), vr = V.dot(u), vt = V.dot(t), h = d * vt, p = h * h / gm, ex = p / d - 1, ey = -vr * h / gm, R = dest.radius, K = 26 / R; // excentricidad en ejes (u, t)
    let path = ''; for (let i = 0; i <= 90; i++) { const a = i / 90 * 6.2832, q = 1 + ex * Math.cos(a) + ey * Math.sin(a), l = q > 0.02 ? Math.min(p / q, R * 9) : R * 9; path += `${i ? 'L' : 'M'}${(70 + Math.sin(a) * l * K).toFixed(1)} ${(70 - Math.cos(a) * l * K).toFixed(1)}`; }
    return `<svg viewBox="0 0 140 140" width="118" height="118" aria-hidden="true"><path d="${path}" fill="none" stroke="${manual.info.ok ? '#7fbf8a' : '#ffb454'}" stroke-width="1.5"/><circle cx="70" cy="70" r="26" fill="#a4522f"/><circle cx="70" cy="${(70 - d * K).toFixed(1)}" r="3.5" fill="#fff"/></svg>`;
  }
  const km = (x) => (x < 0 ? 'bajo el suelo' : x === Infinity ? 'te escapás' : dist(x));
  /** Instrumentos de la órbita a mano, y telemetría de la sonda que está bajando */
  function drawGuide() {
    const el = $('guide'), g = mode === 'ship' && !pc.open && !walk.on && training() ? manual.info : null, d = !g && (mode === 'ship' || mode === 'free') && !tutorial && !watch && !pc.open ? fleet.list.find((x) => x.phase === 'entrada') : null;
    el.classList.toggle('art', !!g); if (g) document.querySelector('#info .trip')?.remove(); // ya llegaste: la estimación de viaje quedó vieja
    el.hidden = !g && !d; if (el.hidden || performance.now() - guideT < 100) return; guideT = performance.now();
    if (g) { const k = clamp(g.side / g.need, 0, 1); el.innerHTML = `${orbitArt()}<div><div class="line"><span>Velocidad de costado</span><b>${fmt(Math.max(0, g.side), 1)} de ${fmt(g.need, 1)} km/s</b></div><div class="gauge"><i style="width:${k * 100}%"></i></div><dl><dt>Altura</dt><dd>${dist(g.alt)}</dd><dt>${g.vr < 0 ? 'Bajando a' : 'Subiendo a'}</dt><dd>${speed(Math.abs(g.vr))}</dd><dt>Punto más bajo</dt><dd class="${g.low > 250 ? 'good' : 'warn'}">${km(g.low)}</dd><dt>Punto más alto</dt><dd class="${g.ok || g.high < 7600 ? 'good' : 'warn'}">${g.high < 0 ? '—' : km(g.high)}</dd></dl></div>`; return; }
    const x = d.t / d.plan.entrada, T = telemetry(bodyOf(d.body), x), left = (d.plan.entrada - d.t) * 3600;
    el.innerHTML = `<div class="line"><strong>${d.name}: ${T.text}</strong></div><div class="gauge"><i style="width:${x * 100}%"></i></div><dl><dt>Altura</dt><dd>${dist(T.alt)}</dd><dt>Velocidad</dt><dd>${T.speed < 1 ? `${fmt(T.speed * 3600, 0)} km/h` : speed(T.speed)}</dd><dt>Falta</dt><dd>${Math.floor(left / 60)} min ${String(Math.floor(left % 60)).padStart(2, '0')} s</dd></dl>`;
  }
  /** Pregunta de una sonda */
  function drawCall() {
    const d = (mode === 'ship' || mode === 'free') && !tutorial ? fleet.call : null, hand = walk.on && walk.tool, key = d ? `${d.id}-${d.n}-${!!hand}` : ''; if (key === callKey) return; callKey = key;
    $('call').hidden = !d; if (d) { const c = CALLS[d.call]; $('call').innerHTML = `<strong>${d.name}: ${c.title}</strong><p>${c.text(d)}</p><div><button class="on" data-yes="1">${c.yes}${hand ? '' : ' (1)'}</button><button data-yes="">${c.no}${hand ? '' : ' (2)'}</button></div>`; document.exitPointerLock?.(); }
  }
  $('call').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; fleet.answer(!!b.dataset.yes); b.blur(); save(); };
  function drawAlert() {
    const n = danger(), el = $('alert'); if (el.dataset.of === n) return;
    el.dataset.of = n; el.hidden = !n; el.innerHTML = n ? `<strong>Peligro</strong><span>Estás muy cerca ${con('de', n)} y te podés estrellar. Soltá los mandos: el piloto automático te pone en órbita</span>` : '';
  }
  /** Marca a pie: qué equipo hay que usar ahora */
  function drawWay() {
    const D = ship.craft.deck, bad = !tutorial && mode === 'ship' && walk.on && !menus() && !watch && !astro.job ? D.faults[0] : null;
    const el = $('way'), o = bad ? null : mode === 'ship' && walk.on && !menus() && !watch && !walk.tool ? (tutorial ? [STEPS[astro.step]?.at || 'puesto', STEPS[astro.step]?.text || 'Sentate a pilotar'] : objective()?.at) : null, kind = Array.isArray(o) ? o[0] : o, m = kind && ship.craft.deck.items.find((x) => x.kind === kind);
    el.classList.toggle('bad', !!bad); el.hidden = bad ? astro.fault(astro.t) === bad : !m || astro.t?.item === m; if (el.hidden) return; const [bx, bz] = bad ? placeOf(D, bad) : [];
    const e = walk.eye(true), v = new THREE.Vector3(...(bad ? [bx, bad.item !== undefined ? 1.4 : 0.15, bz] : astro.spot(m))).sub(new THREE.Vector3(...e)), d = Math.hypot(v.x, v.z); v.applyQuaternion(_look.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')).invert());
    const f = H / 2 / Math.tan(camera.fov * Math.PI / 360), z = Math.max(0.1, Math.abs(v.z)); let x = v.x / z * f, y = -v.y / z * f; const off = v.z > 0 || Math.abs(x) > W / 2 - 60; if (off) { x = Math.sign(x || 1) * (W / 2 - 70); y = 0; } y = clamp(y, 90 - H / 2, H / 2 - 160);
    el.style.transform = `translate(${(W / 2 + x).toFixed(1)}px,${(H / 2 + y).toFixed(1)}px)`; el.dataset.off = off ? (x < 0 ? 'l' : 'r') : ''; const t = `${bad ? what(D, bad) : Array.isArray(o) ? o[1] : MACH[kind].name} · ${fmt(d, 0)} m`; if (el.lastElementChild.textContent !== t) el.lastElementChild.textContent = t;
  }
  /** Teclas útiles en este momento, y la sonda que se está siguiendo */
  let barKey = '', watchKey = '', vitalKey = '';
  /** A pie no se ve el tablero: tanques, bodega y energía, abajo a la izquierda */
  function drawVital() {
    const on = mode === 'ship' && walk.on && !tutorial && !rules.explore && !menus() && !watch, el = $('vital'); el.hidden = !on; if (!on) return;
    const c = ship.craft, sp = c.spec, r = rates(c, fleet.need()), cap = r.nets.reduce((a, n) => a + Math.min(n.supply + n.extra, 120), 0), row = (n, v, k, low) => `<div class="${low ? 'low' : ''}"><span>${n}</span><i><b style="width:${(clamp(k, 0, 1) * 100).toFixed(0)}%"></b></i><em>${v}</em></div>`;
    const h = row('Combustible', `${fmt(c.fuel, 1)} t`, c.fuel / sp.fuel, c.fuel < sp.fuel * 0.2) + row('Oxígeno', `${fmt(c.days, 0)} días`, c.o2 / sp.o2, c.o2 < sp.o2 * 0.2) + row('Bodega', `${fmt(c.load, 1)} de ${fmt(sp.hold, 0)} t`, c.load / sp.hold, c.load > sp.hold * 0.98) + row('Energía en uso', `${fmt(r.load, 0)} de ${fmt(cap, 0)} kW`, cap ? r.load / cap : 0, cap > 0 && r.load > cap * 0.98) + (c.temp > 35 ? row('Temperatura', `${fmt(c.temp, 0)} °C`, (c.temp - 15) / 45, c.temp > 45) : '');
    if (h !== vitalKey) el.innerHTML = vitalKey = h;
  }
  function drawBar() {
    const l = mode === 'free' ? [['F2', 'Volver a la nave'], ['KeyM', 'Computadora']] : mode !== 'ship' || menus() || watch ? [] : walk.on ? (walk.tool ? [] : [['KeyF', 'Usar'], ...(tutorial ? [] : [['KeyB', 'Construir']]), ['KeyM', 'Computadora'], ['F2', 'Mapa']]) : [['KeyF', 'Levantarse'], ['KeyV', ship.view === 'chase' ? 'Cabina' : 'Tercera persona'], ...(pilotOn() ? [['KeyG', auto.target ? 'Cortar piloto' : 'Piloto automático']] : [['KeyR', 'Apuntar']]), ['KeyM', 'Computadora'], ['F2', 'Mapa']];
    const html = l.map(([c, t]) => `<span><kbd>${nameOf(keyOf(c))}</kbd>${t}</span>`).join(''); if (html !== barKey) $('bar').innerHTML = barKey = html;
    const d = mode === 'ship' && watch ? fleet.get(watch) : null; $('watch').hidden = !d; if (!d) { watchKey = ''; return; }
    const q = probes.where?.(d), away = ['caida', 'entrada', 'trabajo'].includes(d.phase) && !d.back, h = `<div><strong>${d.name}: ${d.phase === 'nave' ? 'Acoplada' : q?.text || PHASES[d.phase]}</strong><span>${q ? `${dist(Math.max(0, q.alt))} de altura · ${q.speed < 1 ? `${fmt(q.speed * 3600, 0)} km/h` : speed(q.speed)}` : ''}</span><span>${kgs(fleet.bag(d))}${['espera', 'nave'].includes(d.phase) ? '' : ` · vuelve en ${hours(fleet.left(d))}`}</span></div><button data-w="pc">Computadora</button>${away ? '<button data-w="back">Volver ya</button>' : ''}<button data-w="stop" class="on">Dejar de seguir</button>`;
    if (h !== watchKey && !watchHeld) $('watch').innerHTML = watchKey = h;
  }
  const kgs = (b) => (sum(b) > 1e-6 ? Object.entries(b).map(([r, t]) => `${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`).join(', ') : 'Sin carga'); let watchHeld = false;
  $('watch').onpointerdown = () => { watchHeld = true; }; addEventListener('pointerup', () => setTimeout(() => { watchHeld = false; }, 0));
  $('watch').onclick = (e) => { const w = e.target.closest('button')?.dataset.w; if (w === 'pc') { follow(0); setPc(true, 'planeta'); } if (w === 'back') { const t = fleet.recall(fleet.get(watch)); if (t) hint(t, 5000); save(); } if (w === 'stop') follow(0); };
  const paceName = (x) => (x >= 595 ? '1 min = 10 h' : x > 58 && x < 62 ? '1 min = 1 h' : `tiempo ×${fmt(x, 0)}`);
  function hud(now) {
    updateLevel(now);
    const hide = active ? active.bodies.filter((b) => b.px > 4) : [];
    if (mode === 'ship' && ship.view === 'chase') hide.push({ view: ship.mesh.position, dist: ship.mesh.position.length(), radius: ship.radius * 0.7 });
    labels.update(collectLabels(), camera, W, H, hide, selected);
    drawTarget(); drawAlert(); drawGuide(); drawCall(); drawWay(); astro.draw(mode === 'ship' && walk.on && !menus() && !watch);
    if (now - hudT < 100) return;
    hudT = now;
    if (!$('settings').hidden) $('perf').textContent = `${quality.fps ? `${Math.round(quality.fps)} cuadros por segundo` : 'Midiendo…'} · nivel ${quality.level}`;
    const d = new Date((jd - 2440587.5) * 86400000);
    $('date').textContent = isNaN(d) ? '' : d.toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
    if (mode === 'menu') {
      const r = ship.ref;
      menu.where(where(), r ? `${surface.landed ? `En la superficie ${con('de', r.name)}` : `A ${dist(altitude())} ${con('de', r.name)}`}, a bordo de la ${ship.hull.name}` : `A bordo de la ${ship.hull.name}`);
      return;
    }
    if (mode === 'cine') return;
    if ($('tdist') && selected) $('tdist').textContent = mode === 'ship' && surface.body === selected ? (surface.landed ? 'Estás en la superficie' : dist(Math.max(0, surface.alt))) : dist(Math.max(0, selected.upos.sub(ship.pos, tmp).length() - (!['body', 'star'].includes(selected.kind) ? 0 : selected.radius)));
    if (!paused) $('rate').textContent = clockName();
    $('speed').disabled = !rules.explore && flight();
    drawBar(); drawVital(); drawMission(); shownBack = rules.explore || tutorial ? null : backHome();
    if (mode === 'ship') {
      const ref = ship.ref, c = ship.craft, tank = (n, v, t) => `<div class="tank${v < 0.2 ? ' low' : ''}"><span>${n}</span><i><b style="width:${v * 100}%"></b></i><em>${t}</em></div>`, st = flightStatus(), more = orbit.settled && orbit.body ? keyText(' · [W] para salir') : surface.landed ? keyText(' · [X] para despegar') : auto.target || orbit.body || surface.lander || rising || surface.lift > 0 ? '' : ` · potencia ${Math.round(ship.throttle * 100)} % · máx. ${speed(ship.vmax || 0)}`;
      $('nav').innerHTML = `<div class="big">${speed(ship.speed || 0)}</div>${surface.landed || orbit.body ? '' : `<div class="bar"><b style="width:${ship.throttle * 100}%"></b></div>`}<div>${st}${more}</div><div>${ref ? `${surface.landed ? (surface.landed.water ? 'Sobre el agua, en ' : 'En la superficie ') : `${dist(altitude())} `}` : 'Espacio interestelar'}<span></span></div>${surface.g > 1e-7 && ref.kind !== 'star' ? `<div>Gravedad ${fmt(surface.g * 1000, surface.g < 1e-5 ? 4 : 2)} m/s²${surface.assist ? '' : ' · sin asistencia'}</div>` : ''}${rules.explore ? '' : tank('Combustible', c.fuel / c.spec.fuel, `${fmt(c.fuel, 1)} t`) + tank('Oxígeno', c.o2 / c.spec.o2, `${fmt(c.days, 1)} días`) + (shownBack ? `<div class="home${shownBack.ok ? '' : ' low'}">${shownBack.name}: ${shownBack.text}</div>` : '')}<div class="path"></div>`;
      if (ref) $('nav').querySelector('span').textContent = surface.landed?.water ? con('', ref.name) : con('de', ref.name);
      $('nav').querySelector('.path').textContent = where().map((w) => w[1]).join(' › ');
    } else {
      $('nav').innerHTML = `<div class="big">${dist(free.dist)}</div><div>del foco: <span></span></div><div>Ancho visible: ${dist(2 * free.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect)}</div>${played ? `<div>Tu nave: ${flightStatus()}</div>` : ''}`;
      $('nav').querySelector('span').textContent = free.focus.name;
    }
  }

  function frame(now) {
    // El reloj usa el tiempo transcurrido completo: así no se atrasa con pocos cuadros o en segundo plano.
    // Acelerado se limita a 1 s, para no saltar siglos al volver a la pestaña.
    quality.tick((now - last) / 1000);
    const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(elapsed, 0.1);
    last = now;
    step(dt, now / 1000, mode === 'menu' ? Math.min(elapsed, elapsed / rate) : rate <= 1 ? elapsed : Math.min(elapsed, 1));
    for (const k of released) keys[k] = false;
    released.clear();
    render(); if (quality.level === 'alta') bloom.render(renderer);
    hud(now);
  }
  interior.setDeck(ship.craft.deck, ship.craft.fit); // la primera vez tarda: se arma durante la carga
  await Promise.race([Promise.all([renderer.compileAsync(interior.scene, camera), renderer.compileAsync(interior.top, camera)]), new Promise((r) => setTimeout(r, 6000))]);
  drawTime(); openMenu(); started = true;
  if (import.meta.env.DEV) window.deriva = { bloom, probes, get post() { return post; }, build, objective, rules, orbit, approach, rescue, get done() { return done; }, get fleet() { return fleet; }, astro, walk, pc, setPc, standUp, sit, interior, follow, get watch() { return watch; }, manual, training, sendProbe, get aligning() { return aligning; }, set aligning(v) { aligning = v; }, set pinned(v) { pinned = v; }, get tutorial() { return tutorial; }, set tutorial(v) { tutorial = v; }, cat, auto, terrain, surface, base, landing, parkOnPad, placeIntro, SITES: MOON_SITES, set site(s) { site = s; }, get day() { return day; }, set jd(x) { jd = x; }, menu, intro, cockpit, engage, setTarget, openMenu, startIntro, endIntro, setView, prefs, get mode() { return mode; }, get introT() { return introT; }, set introT(t) { introT = t; }, ship, free, goTo, goBack, tap, trail, deep, quality, galaxy, setMode, keys, select, starTarget, getSystem, body, frame, renderer, camera, cam, local, milkyWay, pick,
    get active() { return active; }, get selected() { return selected; }, get jd() { return jd; }, get level() { return level; }, get world() { return world; }, set rate(r) { setRate(r); },
    /** Avanza la simulación sin depender del refresco de pantalla (pruebas) */
    advance(sec) { for (let t = 0; t < sec; t += 1 / 30) step(1 / 30, performance.now() / 1000); render(); hudT = 0; hud(performance.now()); } };
  renderer.setAnimationLoop(frame);
  $('loading').remove();
}

start().catch((err) => { console.error(err); $('loading').textContent = `No se pudo iniciar: ${err.message}`; });
