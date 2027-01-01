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
import { clamp, smooth, galToLy } from './util.js';
import { physicsOf } from './companions.js';
import { classify } from './stellar.js';
import { Guard, hazardOf } from './hazard.js';
import { Novas } from './supernova.js';
import { NovaView } from './novaView.js';
import { Talk, Settled, Critic, Voice, readTime, FACTS, signal, turnDish, hideProbe } from './talk.js';
import { reelWidth, TalkView } from './talkView.js';
import { Chat, call } from './chat.js';
import { makeTools } from './novaTools.js';
import * as crash from './crash.js';
import { RescueView, TRIP } from './rescueView.js';
import { dist, speed, con, fmt, hours, mins, days } from './format.js';
import { Menu } from './menu.js';
import { Cockpit } from './cockpit.js';
import { tripPlan, range, avoid, Autopilot, stopDistance } from './autopilot.js';
import { turnTo } from './flight.js';
import { Steady, lock } from './mouse.js';
import { Computer } from './computer.js';
import { Walker } from './walker.js';
import { Astro, STEPS, TOOLS, wiredGen, wiredElectro } from './astro.js';
import { Interior } from './interior.js';
import { Deck, MACH, LINES, ROOMS, RADIATOR, LEVEL, levelOf } from './deck.js';
import { translate, keyText, nameOf, keyOf, ACTIONS, bind, resetKeys } from './keys.js';
import { PAGES, VIDEO, turnPage, radioKey, tubeKey } from './monitor.js';
import { Rocks } from './rocks.js';
import { RockView } from './rockView.js';
import { Tube, addFav, favLink, readLink } from './tube.js';
import { watchVersion } from './update.js';
import { Fleet, DRONES, PHASES, telemetry, sum } from './fleet.js';
import { UPGRADES, pay, rates, run, unload, STAGES, creative } from './works.js';
import { GOODS, goodName, sitesOf } from './resources.js';
import { FAULTS, wear, place as placeOf, what, broken, strike, LEAK, patchCost } from './faults.js';
import { setSeen, describe } from './facts.js';
import { buildOf } from './sources.js';
import { G0 } from './craft.js';
import { gmOf } from './gravity.js';
import { routeTo, coastDays } from './spacemaps.js';
import { Sound } from './audio.js';
import { Insertion, canInsert } from './insertion.js';
import { DroneView } from './droneView.js';
import { FlagView } from './flagView.js';
import * as intro from './intro.js';
import { prefs, savePrefs, loadGame, saveGame } from './prefs.js';
import { Terrain } from './terrain.js';
import { isSolid } from './solid.js';
import { Surface } from './surface.js';
import { SITES, MOON_SITES, bestSite } from './sites.js';
import { Cursor } from './cursor.js';
import { rules, canLand, orbitRadius, limitRadius, captureRadius } from './rules.js';
import { Orbiter } from './orbit.js';
import { buildBase } from './base.js';
import { toSlider, fromSlider, stepRate, rateName, WORK } from './timescale.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const NEAR_SYSTEM = 1; // años luz
const dev = new URLSearchParams(location.search).has('dev'); // modo de prueba: control de tiempo, guardado aparte y, con F12, construcción libre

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
  scene.add(ship.mesh, ship.sun, ship.fill); const rocks = new Rocks(), rockView = new RockView(scene);
  const terrain = new Terrain(renderer, scene, camera), surface = new Surface(ship, terrain), base = buildBase();
  base.visible = false; scene.add(base);

  const milkyWay = { kind: 'galaxy', id: 'mw', name: 'Vía Láctea', radius: 52000 * LY, modeled: 'Modelo basado en mediciones de brazos y barra', upos: UPos.fromLy(...galToLy({ x: 0, y: 0, z: 0 }).toArray()) };

  const regions = makeRegions();
  const m31 = local.list[0].upos.toLy(new THREE.Vector3()).multiplyScalar(0.5);
  const localGroup = { kind: 'galaxy', id: 'lg', name: 'Grupo Local', radius: 1.6e6 * LY, modeled: 'Punto medio entre la Vía Láctea y Andrómeda', upos: UPos.fromLy(m31.x, m31.y, m31.z) };

  // ------------------------------------------------------------ sistemas
  const systems = new Map();
  const getSystem = (idx) => {
    idx = cat.twin.get(idx) ?? idx;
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
    const spots = stars.geometry.attributes.absmag, twin = (s, on) => { if (!s?.star2) return; for (const i of [s.idx, s.star2.starIdx]) if (cat.mag[i] !== undefined) spots.setX(i, on ? 60 : cat.mag[i]); spots.needsUpdate = true; }; // de cerca, cada una de la pareja se dibuja en su lugar
    twin(active, false); active?.deactivate(scene);
    active = sys; twin(active, true);
    active?.activate(scene);
  };

  const starTarget = (idx) => {
    if (cat.twin.has(idx)) return getSystem(idx).star2;
    if (systems.has(idx)) return systems.get(idx).star;
    const p = physicsOf(cat, idx);
    return { kind: 'star', starIdx: idx, id: `star${idx}`, name: cat.names[idx], radius: p.radius, lum: p.lum, temp: cat.temp[idx], spect: cat.spect[idx],
      upos: UPos.fromLy(cat.pos[idx * 3], cat.pos[idx * 3 + 1], cat.pos[idx * 3 + 2]) };
  };

  // -------------------------------------------------------------- estado
  const starOf = (t) => (t.system ? t : getSystem(t.starIdx).star2?.starIdx === t.starIdx ? getSystem(t.starIdx).star2 : getSystem(t.starIdx).star);
  const novas = new Novas(), novaView = new NovaView(sky, scene), dead = [...cat.compact.keys()], blues = [...cat.notes.keys()], typeName = (i) => classify(cat.notes.get(i).t || cat.temp[i], cat.notes.get(i).r || 1, cat.spect[i], cat.notes.get(i).kind)[0].toLowerCase(), deadName = (i) => (cat.compact.get(i).hole ? 'agujero negro' : cat.exo[i] ? 'púlsar con planetas' : cat.compact.get(i).disk ? 'estrella de neutrones' : 'púlsar'), guard = new Guard();
  let jd = Date.now() / 86400000 + 2440587.5, worked = 0; // worked: horas de trabajo que lleva la partida
  let rate = 1, paused = false, mode = 'menu', selected = null, aligning = false;
  let tutorial = false, done = {}, fleet = new Fleet(), watch = 0; // historia: armado inicial, misiones cumplidas, sondas y la que se sigue con la cámara
  free.ground = (b, dir) => terrain.ground(b, dir);
  let tour = null; // «Mapa» del menú: recorrer el universo mirando, sin nave ni partida. Guarda la fecha para devolverla al salir
  setSeen((t) => !!tour || fleet.survey.done(t) >= 1);
  const pilotOn = () => rules.explore || !!done.orbit; // el piloto automático se gana con la primera órbita a mano
  const sound = new Sound(); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => sound.unlock(), true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.ctx?.suspend(); else sound.ctx?.resume(); });
  const manual = new Insertion(); let hold = null; /* hold: mundo que frenó la nave y pide ponerse en órbita */ let cruised = false, pinned = false, tapW = 0, rest = false; // pinned: motor fijo, sin sostener W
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
    if (t.kind === 'star') { t = starOf(t); if (t.compact) d ??= t.compact.hole ? t.radius * 34 : 7e6; }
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
      if (free.canLow(t) && !(here && free.low)) acts.push(['Bajar al suelo', () => { goTo(t, free.floor(t) + t.radius * 0.004); hint(LOW_HINT, 9000); }, here]);
      if (!tour && t !== ship.ref && t !== ship) acts.push(['Volver a tu nave', () => { select(ship.ref || t); goTo(ship.ref || milkyWay); }]);
      if (!tour && (rules.explore || (t.system === ship.ref?.system && ['body', 'star'].includes(t.kind)) || (rules.star && t.kind === 'star'))) acts.push(['Fijar destino', () => {
        if (offMission(t)) return setTarget(t);
        const was = auto.target; setMode('ship'); setTarget(t);
        hint(auto.target ? `Seguís en viaje ${con('a', t.name)}` : `${was ? `Dejaste el viaje ${con('a', was.name)}. ` : ''}Destino: ${t.name}. [G] para ir`, 5000);
      }, here]);
      if (t.kind === 'star') { acts.push([starOf(t).other ? (starOf(t).system.star.compact ? 'Ver las órbitas' : 'Ver las dos estrellas') : 'Ver sistema', () => { const s = starOf(t).system; goTo(t, starOf(t).other ? s.star2.orbit.a * 3.4 : s.extent * 2.6); }]); }
      if (t.parent && (t.kind === 'body' || t.kind === 'star')) acts.push([`Ver ${con('a', t.parent.name)}`, () => goTo(t.parent)]);
      if (!tour && rules.explore && t.kind !== 'galaxy' && t.kind !== 'region') acts.push(['Traer la nave acá', () => bringShip(t)]);
    }
    acts.push(['Más datos ([I])', toggleCard]);
    renderInfo(t, cat, acts.map(([a, ...r]) => [keyText(a), ...r]));
    if (tour || rules.explore || !['body', 'star'].includes(t.kind) || t === ship.ref) return;
    const plan = tripPlan(ship.craft, ship.pos.sub(t.upos, tmp).length() - orbitRadius(t), rules.drive), el = document.createElement('div'); // qué puede hacer la nave ahí
    el.className = 'trip';
    el.textContent = !plan ? 'Tu nave no tiene combustible' : rules.star && t.kind === 'star' && t.system !== ship.ref?.system ? `Otra estrella: ${mins(plan.minutes)} de viaje · ${fmt(plan.fuel, 1)} t de combustible de ${fmt(ship.craft.fuel, 1)}`
      : t.system !== ship.ref?.system || plan.minutes > 8760 ? `Fuera de alcance: con este motor tardarías ${long(plan.minutes)}`
      : `${canLand(t) ? 'Podés aterrizar' : 'Solo se puede orbitar'} · ${plan.minutes < 1 ? 'menos de 1 min' : mins(plan.minutes)} de vuelo · ${fmt(plan.fuel, 1)} t de combustible de ${fmt(ship.craft.fuel, 1)}`;
    if (plan && plan.minutes > ship.craft.air && !(rules.star && t.system !== ship.ref?.system)) { el.classList.add('bad'); el.textContent += `. No llegás: tenés oxígeno para ${mins(ship.craft.air)}`; }
    $('info').querySelector('.acts')?.after(el);
  }
  function bringShip(t) {
    surface.reset(); orbit.stop(); auto.stop(); rising = false; hold = null;
    if (t.kind === 'nebula' || t.kind === 'cluster' || t.kind === 'nova') { // punto libre, mirando hacia el objeto
      const at = t.upos.clone().addVec(new THREE.Vector3(0, 0, t.radius * 2).applyQuaternion(free.quat));
      ship.placeAt(at, free.quat);
      return setMode('ship');
    }
    if (t.kind === 'star') t = starOf(t);
    const back = new THREE.Vector3(0, 0, t.kind === 'star' ? orbitRadius(t) : t.radius * 3 + 5).applyQuaternion(free.quat);
    ship.place(t, back, back.clone().negate(), new THREE.Vector3(0, 1, 0).applyQuaternion(free.quat));
    setMode('ship');
  }

  const tube = new Tube($('tube'), { on: (p, held) => sound.hush(p || held), volume: () => prefs.sound.general });
  /** ¿La radio está pasando la lista de YouTube? También cuando no hay otra emisora */
  const onTube = () => tube.has && !sound.radio && (tube.active || !sound.dial);
  /** Pone el video en un monitor, si no está en ninguno */
  function showTube() { if (!['izq', 'der'].some((k) => prefs.boards[k] === 'video')) { prefs.boards.der = 'video'; $('der').value = 'video'; savePrefs(); } }
  /** Tecla de pausa del teclado (Fn+F7 y parecidas): pausa lo que suena, y la misma tecla lo retoma */
  let mediaT = 0, muted = '';
  function media(want) {
    const now = performance.now(); if (now - mediaT < 250) return; mediaT = now; // el navegador puede avisar por dos caminos a la vez
    if (tube.playing) { if (want !== 'play') tube.pause(true); return; }
    if (tube.held || onTube()) { if (want !== 'pause') tube.play(); return; }
    if (sound.radio) { muted = 'radio'; sound.tune(false); sound.hush(true); } else if (muted === 'radio') { muted = ''; sound.hush(false); sound.tune(true); } else { muted = muted ? '' : 'fondo'; sound.hush(!!muted); }
  }
  for (const a of ['play', 'pause']) navigator.mediaSession?.setActionHandler(a, () => media(a));
  addEventListener('keydown', (e) => { if (['MediaPlayPause', 'MediaPlay', 'MediaPause'].includes(e.code) || /^Media(PlayPause|Play|Pause)$/.test(e.key)) { e.preventDefault(); if (!e.repeat) media(); } }, true);
  function askTube() { openOptions(); $('tubeLink').closest('details').open = true; $('tubeLink').focus(); $('tubeLink').select(); }
  function tuneRadio(on, step) {
    if (onTube() && !(on && step)) { showTube(); tube.toggle(); return; }
    if (on && step && sound.radio && tube.has && prefs.sound.station === sound.dial - 1) { sound.tune(false); showTube(); tube.play(); return hint('Radio: tu lista de YouTube', 4000); } // después de la última emisora
    if (on) { tube.pause(); tube.active = false; if (onTube()) return; sound.hush(false); }
    const s = sound.tune(on, step); hint(!sound.dial ? 'La radio todavía no tiene música: los temas van en src/musica/radio' : on ? `Radio: ${s} · [U] otra emisora · [K] apagar` : 'Radio apagada', 4000);
  }
  /** Toca una pantalla de la cabina: los monitores cambian de página, y en la radio va la mano */
  /** Botones del reproductor: a la vista unos segundos después de mover la mira o el cursor; sin ellos, el video ocupa toda la pantalla */
  const REEL = 3; let reelT = 0; const reelAt = [0, 0], mouseAt = [0, 0]; addEventListener('pointermove', (e) => { mouseAt[0] = e.clientX; mouseAt[1] = e.clientY; });
  function reelMoved(x, y, dt, far) { if (Math.hypot(x - reelAt[0], y - reelAt[1]) > far) { reelAt[0] = x; reelAt[1] = y; reelT = REEL; } else reelT = Math.max(0, reelT - dt); }
  function reelKey(k) {
    if (!tube.has) return askTube(); reelT = REEL; if (k === 'anterior') tube.back(); else if (k === 'atras') tube.jump(-10); else if (k === 'adelante') tube.jump(10); else if (k === 'siguiente') tube.next(); else if (k === 'menos') tube.turn(-10); else if (k === 'mas') tube.turn(10); else tube.toggle();
  }
  function touchPad(h) {
    if (h.id === 'teclas' || h.id === 'consola') { const act = () => sound.play('boton', h.u); return h.id === 'teclas' ? interior.tap(h.at, act) : act(); } // todavía no hacen nada: solo suenan
    if (h.id !== 'radio' && prefs.boards[h.id] === 'video' && h.v > 0.14) {
      const k = tubeKey(h.u, h.v), hidden = tube.playing && reelT <= 0; reelT = REEL; return interior.tap(h.at, () => { sound.play('tap'); if (!hidden) reelKey(k); }); // el primer toque saca los botones
    }
    if (h.id !== 'radio' && boards()[h.id] === 'chat' && h.v > 0.14) return interior.tap(h.at, () => { sound.play('tap'); openChat(); });
    if (h.id !== 'radio') { prefs.boards[h.id] = turnPage(prefs.boards[h.id], h.u < 0.5 ? -1 : 1); $(h.id).value = prefs.boards[h.id]; savePrefs(); return sound.play('tap'); }
    const key = radioKey(h.u, h.v), act = () => { sound.play('tap'); if (onTube() && (key !== 'emisora' || !sound.dial)) { showTube(); return key === 'atras' ? tube.back() : key === 'tema' ? tube.next() : tube.toggle(); } if (!sound.dial) return tuneRadio(false); if (key === 'prender') tuneRadio(!sound.radio); else if (key === 'emisora') tuneRadio(true, sound.radio || (onTube() && sound.dial) ? 1 : 0); else sound.track(key === 'atras' ? -1 : 1); }; interior.tap(h.at, act); if (interior.press) interior.press.key = key;
  }
  /** Datos para los monitores de la cabina */
  const power = []; let powerT = 0, seenD = null;
  function board() {
    const c = ship.craft, r = rates(c, fleet.need()), t = auto.target || (selected !== ship ? selected : null), d = t ? Math.max(0, t.upos.sub(ship.pos, new THREE.Vector3()).length() - (t.kind === 'body' ? t.radius : 0)) : 0, now = jd * 86400; if (now - powerT > 1 || now < powerT) { powerT = now; power.push(r.load); if (power.length > 60) power.shift(); }
    if (seenD?.t !== t) seenD = { t, d, at: now, v: 0 }; else if (now - seenD.at > 0.2) { seenD.v = (seenD.d - d) / (now - seenD.at); seenD.d = d; seenD.at = now; }
    return { chat: { log: chat.log, busy: chat.busy, offer: chat.offer, key: nameOf(keyOf('Semicolon')) }, tube: { ...tube.info, panel: reelT > 0 }, rocks: { ...rocks.radar(ship.quat.clone().invert()), on: rocking(), tip: dodgeTip() }, craft: c, r, fleet: tutorial && !done.found ? { list: [] } : fleet, power, where: (x) => pc.where(x), alerts: () => (pc.place ? pc.read().alerts : []), trip: { name: t?.name, d, v: ship.fast, close: seenD.v, auto: auto.target ? etaText() : '', back: shownBack }, map: () => chart(t) };
  }
  // ------------------------------------------------------------- SpaceMaps: la pantalla del medio
  const spot = new Settled(undefined); let spotted, mapT = 0, mapC = null, showing = 0, guest = null;
  /** Destino que muestra el mapa: ninguno hasta que Nova lo carga */
  const mapGoal = () => { const t = auto.target || selected; return mode === 'cine' || tutorial || talk.now?.id === 'mando' || !t || t === ship || !t.upos ? null : t; };
  /** Nova aparece en el mapa con un texto corto. aloud: también lo dice en su recuadro, si no estaba hablando */
  function onMap(text, aloud = false) { guest = { text, t: 0, end: 2 + readTime(text) }; if (aloud && !chat.open && !ordering) talk.remark(text, 'guia'); }
  const tripTime = (t) => { if (rules.explore) return ''; const d = t.upos.sub(ship.pos, tmp).length() - (t.kind === 'body' ? orbitRadius(t) : 0); return d > 0 ? long(tripPlan(ship.craft, d, rules.drive).minutes) : ''; };
  /** Por cuadro: nota cuándo cambió el destino, lo hayas elegido vos o la historia */
  function mapping(dt) {
    showing = Math.max(0, showing - dt); if (guest && (guest.t += dt) > guest.end) guest = null; if (mode !== 'ship') return;
    const t = spot.set(mapGoal(), dt, 0.9); if (t === spotted) return; const first = spotted === undefined; spotted = t; mapT = 0; if (!t || first) return; showing = 10; const time = tripTime(t), stop = mapData(t).marks.find((k) => k.kind === 'desvio');
    if ((surface.landed ? surface.body : orbit.body) === t) return; onMap(`${con('', t.name)[0].toUpperCase()}${con('', t.name).slice(1)} en el mapa. ${time ? `Por la ruta más rápida son ${time}.` : 'Marqué la ruta.'}${stop ? ` Hay un desvío por ${con('', stop.name)}.` : ''}`, true);
  }
  /** Ruta y mapa del sistema, calculados una vez por segundo */
  function mapData(t) {
    const now = performance.now(); if (mapC && mapC.t === t && now - mapT < 1000) return mapC; mapT = now; const sun = active?.star && t?.system === active ? active.star : null, R = t ? routeTo(ship.pos, t, sun ? active.bodies : [], sun) : { total: 0, marks: [] };
    let coast = ''; if (sun && t !== sun && t.kind === 'body') { const a = ship.pos.sub(sun.upos, tmp).length(), b = t.upos.sub(sun.upos, tmp).length(); if (Math.abs(a / b - 1) > 0.05) coast = days(coastDays(a, b, gmOf(sun))); }
    return mapC = { t, ...R, coast, eta: t ? tripTime(t) : '', chart: active ? chart(t) : null };
  }
  const RIGHT = { x: 1, y: 0 }, LEFT = { x: -1, y: 0 }, UP = { x: 0, y: 1 }, DOWN = { x: 0, y: -1 };
  function mapModel(aim) {
    const t = mapGoal(), D = mapData(t), at = surface.landed ? surface.body : orbit.body, r = rocks.radar(_look.copy(ship.quat).invert()), tip_ = dodgeTip(), k = guest ? Math.min(1, guest.t / 0.35, (guest.end - guest.t) / 0.35) : 0;
    return { target: t?.name || '', km: t ? Math.max(0, t.upos.sub(ship.pos, tmp).length() - (t.kind === 'body' ? t.radius : 0)) : 0, total: D.total, marks: D.marks, coast: D.coast, chart: D.chart, eta: auto.target ? etaText() : D.eta, auto: r.auto, size: r.size, rocks: r.list, hits: r.list.filter((x) => x.hit && x.t > 0).length, tip: tip_, dir: r.esc || (/derecha/.test(tip_) ? RIGHT : /izquierda/.test(tip_) ? LEFT : /arriba/.test(tip_) ? UP : /abajo/.test(tip_) ? DOWN : null), aim,
      arrived: at && at === t ? (surface.landed ? 'En tierra' : 'En órbita') : '', place: crashing ? '' : at ? `${surface.landed ? 'En' : 'Órbita de'} ${con('', at.name)}` : '', still: !!at || mode !== 'ship' || ship.speed < 1, preview: showing > 0 && !r.list.some((x) => x.hit && x.t > 0), nova: guest && { face: talkView.face.c, text: guest.text, k: Math.max(0, k) } };
  }
  /** El sistema visto desde arriba, en km desde la estrella */
  function chart(t) {
    const sys = active; if (!sys?.star) return null; const o = sys.star.upos, P = sys.planets.filter((p) => p.label !== 'Planeta enano').map((p) => [p, p.upos.sub(o, new THREE.Vector3())]); if (!P.length) return null; const n = new THREE.Vector3(); let best = 0; for (const [, a] of P) for (const [, b] of P) { const q = a.clone().normalize().cross(b.clone().normalize()), l = q.length(); if (l > best) { best = l; n.copy(q).divideScalar(l); } } if (!best) n.set(0, 0, 1); if (n.z < 0) n.negate();
    const X = new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x).normalize(), Y = n.clone().cross(X), flat = (v) => ({ x: v.dot(X), y: v.dot(Y) }), of = t?.parent && t.parent !== sys.star ? t.parent : t, near = t && t !== ship && t.upos.sub(o, new THREE.Vector3()), far = Math.max(...P.map(([, v]) => v.length())); return { bodies: P.map(([p, v]) => ({ name: p.name, ...flat(v) })), ship: flat(ship.pos.sub(o, new THREE.Vector3())), target: near && near.length() < far * 1.5 ? { name: of.name, ...flat(near) } : null };
  }
  /** Lo que mide el lector de mano */
  function scan() {
    const c = ship.craft, D = c.deck, room = D.roomAt(Math.round(walk.x), Math.round(walk.z)); let fault = null; for (const f of D.faults) { const [x, z] = placeOf(D, f), d = levelOf(x) === walk.floor ? Math.hypot(x - walk.x, z - walk.z) : null; if (!fault || (d ?? 1e9) < (fault.d ?? 1e9)) fault = { name: FAULTS[f.kind].name, d }; }
    return { craft: c, r: rates(c, fleet.need()), aim: { ...astro.t, room: room && ROOMS[room.type].name }, fault };
  }
  /** Computadora de a bordo: la nave sigue su viaje mientras la usás */
  function setPc(on, tab) {
    if (tour) return;
    if (on && mode !== 'ship') setMode('ship');
    if (on) { letGo(); watch = 0; astro.cancel(); walk.drop(); $('hint').style.opacity = 0; }
    pc.show(null); pc.set(on, tab); refreshInfo(); if (!on) grab();
  }
  /** Suelta el mouse a propósito, para usar un panel. En pantalla completa queda capturado y aparece el cursor propio (cursor.js) */
  let freeing = false; function letGo() { if (document.pointerLockElement && !document.fullscreenElement) { freeing = true; document.exitPointerLock(); } }
  /** Lo vuelve a anclar al cerrar lo que estaba abierto. Si el navegador no quiere, lo hace el próximo clic */
  const flying = () => mode === 'ship' && !chat.open && !menus() && !watch && !$('help').open && !$('binds').open && !$('opts').open;
  function grab(again = true) { if (flying() && !document.pointerLockElement && matchMedia('(pointer: fine)').matches) lock(canvas).catch(() => { if (again) setTimeout(() => grab(false), 1400); }); } // recién soltado con Esc, el navegador hace esperar un segundo
  /** Panel chico frente a una máquina o una pared */
  function showBox(box) { if (box) letGo(); pc.show(box); if (!box) grab(); }
  const menus = () => pc.open || !!pc.box;
  const place = () => { const out = !rules.explore && !tutorial; return { tutorial, steps: astro.step, dish: tutorial && done.story && !done.found ? { angle: done.dish, k: signal(done.dish, done.aim), heard: !!done.heard, eta: done.eta || 0, ready: astro.step >= STEPS.length && !!done.rule } : null, moon: atHome(), moonFull: !done.probe, second: out && !!done.flag && !done.twin && fleet.list.length < ship.craft.spec.slots, away: out && !atHome(), goal: pc.open && !tutorial && !rules.explore ? goal() : null }; };
  const goal = () => { const o = objective(), s = o?.steps.find(([, ok]) => !ok); return s ? [o.title, s[0]] : null; };
  /** Del asiento a la cubierta y de vuelta */
  function standUp() { if (walk.on) return; walk.stand(0, 2.45, Math.PI); document.body.dataset.walk = 'on'; aligning = pinned && !pilotOn(); /* a mano, la computadora sostiene el rumbo */ refreshInfo(); }
  function sit() {
    if (tutorial) { const o = objective(), miss = o.steps.find(([, ok]) => !ok)?.[0]; if (!canLeave()) return hint(`Todavía no se puede salir. ${miss}`, 4000); tutorial = false; if (!done.stock) starter(); seat(); return startIntro(true, true); }
    seat(); hint(`${surface.landed ? '[X] para despegar · ' : ''}[V] para verla desde afuera · [F] para levantarte`, 5000); refreshInfo();
  }
  function seat() { walk.on = false; rest = true; walk.drop(); document.body.dataset.walk = ''; ship.view = 'cockpit'; ship.gaze.yaw = ship.gaze.pitch = 0; document.body.dataset.view = 'cockpit'; }
  function follow(id) { watch = id; if (id) { pc.set(false); pc.yaw = 0.6; pc.pitch = -0.25; letGo(); hint('Arrastrá para girar · rueda para acercar · Esc para volver', 5000); } else grab(); }
  function setMode(m, keep = false) {
    if (tour && m === 'ship') return;
    if (m === mode && free.focus) return;
    if (m === 'free') { pc.show(null); pc.set(false); watch = 0; walk.drop(); if (tutorial) keep = false; }
    aligning = false; ship.shot = null;
    if (m === 'free') {
      trip = auto.target; // el viaje sigue mientras mirás el mapa
      letGo();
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
    if (tour) hint('Arrastrá para girar · rueda para acercarte o alejarte · clic para ver un astro · muy cerca del suelo, la vista sube sola al horizonte', 9000);
    else if (auto.target) hint(m === 'ship' ? `Seguís en viaje ${con('a', auto.target.name)}` : `Tu nave sigue viajando ${con('a', auto.target.name)} mientras mirás el mapa`, 5000);
    else if (m === 'free') hint('Arrastrá para girar · rueda para alejarte hasta ver la galaxia · clic para ver un astro · doble clic para acercarte');
    $('scales').hidden = m !== 'free';
    $('cross').hidden = m !== 'ship'; $('search').hidden = m !== 'free'; $('toShip').hidden = m !== 'free' || !!tour; $('toShip').textContent = tour ? 'Menú principal' : keyText(walk.on ? 'Volver a la nave ([F2])' : 'Volver a pilotar ([F2])');
    drawBack();
    refreshInfo(); if (m === 'ship') grab();
  }
  let hintTimer, trip = null;
  let told = ''; // el último aviso, para que Nova sepa qué contestó el juego
  function hint(text, ms = 7000) {
    told = text;
    $('hint').textContent = keyText(text); $('hint').style.opacity = 1;
    clearTimeout(hintTimer); hintTimer = setTimeout(() => { $('hint').style.opacity = 0; }, ms);
  }

  // ------------------------------------------------------------- escalas
  let level = 0, world = null, lastSystem = sol, lastWorld = body('earth'), membersKey = '';
  const worldView = (w) => goTo(w, Math.max(w.moons.length ? w.reach * 2.4 : 0, w.radius * 5));
  /** Desde lejos, elegir una estrella lleva a ver su sistema completo */
  const visit = (t) => {
    if (t.kind === 'star' && level >= 3) { const b = starOf(t); goTo(b, b.parent ? b.orbit.a * 3 : b.system.range * 3.2); }
    else goTo(t);
  };
  const LEVEL_GO = {
    1: () => (lastWorld.system === lastSystem || !lastSystem.planets.length ? worldView(lastWorld) : worldView(lastSystem.planets[0])),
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
      deep: (free.focus.kind === 'nova' || free.focus.kind === 'nebula' || free.focus.kind === 'cluster') && free.dist < Math.max(free.focus.radius * 40, 300 * LY) }, level);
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
    if (level === 2 && active) list = [[active.star, active.star.compact ? (active.star.compact.hole ? 'agujero negro' : 'púlsar') : 'estrella'], ...active.bodies.filter((b) => b.kind === 'star' && b.parent).map((b) => [b, active.star.compact?.hole ? 'estrella' : 'compañera']), ...active.planets.map((p) => [p, p.moons.length ? `${p.moons.length} luna${p.moons.length > 1 ? 's' : ''}` : p.label === 'Planeta enano' ? 'enano' : '', 1])];
    if (level === 3) {
      const own = lastSystem.star.starIdx;
      list = [...(own === 0 ? [[sol.star, '8 planetas']] : []), ...nearHosts.slice(0, 25).map((h) => [starTarget(h.i), `${h.n} planeta${h.n > 1 ? 's' : ''}`]), ...blues.filter((i) => !cat.exo[i] && Math.hypot(cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]) < 2000).map((i) => [starTarget(i), typeName(i)])];
    }
    if (level === 4) list = [...novas.list.map((n) => [n, 'supernova']), ...dead.map((i) => [starTarget(i), deadName(i)]).sort((a, b) => (a[1] > b[1] ? 1 : -1)), ...blues.filter((i) => cat.pos[i * 3] ** 2 + cat.pos[i * 3 + 1] ** 2 + cat.pos[i * 3 + 2] ** 2 > 4e6).map((i) => [starTarget(i), typeName(i)]), ...nearNebulae.map((x) => [x, 'nebulosa']), ...nearClusters.filter((c) => c.famous).slice(0, 12).map((c) => [c, 'cúmulo']), ...nearClusters.filter((c) => !c.famous).slice(0, 15).map((c) => [c, 'cúmulo'])];
    if (level === 5) list = [[milkyWay, 'centro'], [starTarget(dead.find((i) => cat.compact.get(i).mass > 1e5)), 'agujero negro', 1], ...regions.map((r) => [r, '', 1]), [sol.star, 'estás acá', 1]];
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
  $('toShip').onclick = (e) => { e.currentTarget.blur(); if (tour) openMenu(); else setMode('ship'); };
  const LOW_HINT = 'Arrastrá para mirar: hacia abajo levanta la vista · [W] [A] [S] [D] recorren el suelo · rueda para la altura';

  // ----------------------------------------------------------- buscador
  const proper = cat.meta.proper;
  const findPlaces = (q) => {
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
    for (const n of novas.list) if (`supernova ${n.name.toLowerCase()}`.includes(q)) out.push({ s: 0.4, name: n.name, note: 'supernova', get: () => n });
    for (let i = 1; i < cat.n; i++) {
      const s = Math.min(score(cat.lower[i]), cat.compact.has(i) ? (plain(cat.names[i]).includes(pq) ? 0.2 : (cat.compact.get(i).hole ? 'agujero negro' : 'pulsar estrella de neutrones').includes(pq) ? 0.6 : 9) : cat.notes.has(i) ? Math.min(plain(cat.names[i]).includes(pq) ? 0.2 : 9, pq.length > 3 && plain(typeName(i)).includes(pq) ? 0.7 : 9) : 9);
      if (s < 9) out.push({ s: s + (cat.exo[i] ? -0.1 : 0) + cat.names[i].length / 100, name: cat.names[i], note: cat.exo[i] ? `${cat.exo[i].planets.length} planeta${cat.exo[i].planets.length > 1 ? 's' : ''}` : cat.compact.has(i) ? deadName(i) : cat.notes.has(i) ? typeName(i) : cat.pairs.has(i) ? 'estrella doble' : 'estrella', get: () => starTarget(i) });
    }
    for (const [i, s] of Object.entries(cat.exo)) for (const p of s.planets) {
      const k = score(p.n.toLowerCase());
      if (k < 9) out.push({ s: k + 0.05 + p.n.length / 100, name: p.n, note: 'exoplaneta', get: () => getSystem(+i).bodies.find((b) => b.id === p.n) });
    }
    return out.sort((a, b) => a.s - b.s).slice(0, 12);
  };
  setupSearch(findPlaces, (r) => {
    const t = r.get();
    if (mode === 'free') goTo(t); else if (setTarget(t)) aligning = true;
  });

  // ------------------------------------------------------------ entrada
  const halted = () => paused || $('opts').open; // con las opciones abiertas el juego espera
  const typing = () => document.activeElement === $('q') || $('opts').open || $('help').open || $('binds').open || !!document.activeElement?.matches('[data-name]') || chat.open || (mode !== 'ship' && mode !== 'free');
  function drawTime() {
    $('speed').value = toSlider(rate);
    $('rate').textContent = paused ? 'En pausa' : clockName();
    $('speed').setAttribute('aria-valuetext', $('rate').textContent);
  }
  const clockName = () => { return rateName(pace()); };
  for (const id of ['speed', 'now']) $(id).hidden = !dev;
  const setRate = (r) => { rate = r; paused = false; drawTime(); };
  const togglePause = () => { paused = !paused; drawTime(); };
  addEventListener('keydown', (e) => {
    if (mode === 'cine' && ['Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); if (prepared === true) endIntro(true); return; }
    if (typing() || e.metaKey) return;
    const code = translate(e.code), busy = mode === 'ship' && menus(); if (!code || (e.ctrlKey && !e.code.startsWith('Control')) || (e.altKey && !e.code.startsWith('Alt'))) return;
    if (/^(F\d+|Tab|Space|Alt)/.test(e.code)) { if (!(busy && ['Tab', 'Space'].includes(e.code))) e.preventDefault(); }
    if (code === 'Escape') { e.preventDefault(); if (e.repeat) return; return escape(); }
    if (tour && ['F2', 'KeyM'].includes(code)) return;
    if (code === 'F2') { if (!e.repeat) setMode(mode === 'ship' ? 'free' : 'ship'); return; }
    if (code === 'KeyM' && !e.repeat) return mode === 'free' ? setPc(true, 'resumen') : setPc(!pc.open);
    if (code === 'Semicolon') { e.preventDefault(); if (!e.repeat) openChat(); return; }
    if (e.code === 'Enter' && talk.on && !busy && !document.activeElement?.matches('button, a, input, select')) { e.preventDefault(); if (!e.repeat) talk.next(); return; }
    if (busy) { if (code === 'KeyF' && !e.repeat) { showBox(null); setPc(false); } return; } // con una pantalla abierta, el teclado recorre los botones
    if (code === 'Tab' && mode === 'ship') { if (!e.repeat && !walk.on) nextTarget(e.shiftKey ? -1 : 1); return; }
    if (e.code.startsWith('Arrow') && document.activeElement?.matches('input, select')) return;
    keys[code] = true; released.delete(code);
    if (e.repeat) return;
    if (auto.target && mode === 'ship' && !walk.on && !watch && (THRUST.includes(code) || code.startsWith('Arrow') || code === 'KeyR')) { return hint('Piloto automático encendido: [G] lo apaga · [Shift] empuja el doble', 3500); }
    if (mode === 'ship' && !watch && !tutorial && code === 'KeyK') return tuneRadio(!sound.radio);
    if (mode === 'ship' && !watch && !tutorial && code === 'KeyU') return tuneRadio(true, sound.radio || (onTube() && sound.dial) ? 1 : 0);
    if (e.key === '/' && mode === 'free') { e.preventDefault(); $('q').focus(); return; }
    if (dev && e.key === ',') setRate(stepRate(rate, -1));
    if (dev && e.key === '.') setRate(stepRate(rate, 1));
    if (dev && code === 'KeyP') togglePause();
    if (e.key === '?') openHelp();
    if (code === 'KeyY' && mode === 'ship' && !watch) { if (missionGo) { sound.play('tap'); missionGo(); } else hint('Ahora la misión no pide nada más: seguí los pasos del panel', 3000); return; }
    if (mode === 'ship' && walk.on && !watch) {
      if (code === 'KeyF') astro.use();
      if (code === 'KeyB') { if (tutorial && astro.step < STEPS.length) hint('Primero terminá los arreglos', 2500); else { astro.choose(walk.tool || TOOLS[0]); done.built = true; } }
      if (code.startsWith('Digit') && walk.tool && +code.slice(5) >= 1 && walk.tool !== TOOLS[+code.slice(5) - 1]) astro.choose(TOOLS[+code.slice(5) - 1]);
      if (code === 'KeyR') astro.turn();
      if (walk.tool && (code === 'KeyQ' || code === 'KeyE')) astro.cycle(code === 'KeyE' ? 1 : -1);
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
      if (code === 'KeyR' && selected) aligning = true; if (code === 'KeyZ') ship.gaze.back = true;
      if (code === 'KeyV') setView(ship.view === 'chase' ? 'cockpit' : 'chase');
    }
    if (code === 'KeyT' && mode === 'ship') { const t = pick(innerWidth / 2, innerHeight / 2 - (turned() ? 0 : sight()), 60); if (t) setTarget(t); }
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
  $('now').onclick = (e) => { const today = Date.now() / 86400000 + 2440587.5; jd = rules.explore ? today : Math.max(jd, today); setRate(1); /* la historia no retrocede */ e.currentTarget.blur(); };
  const drawHelp = () => { $('help').innerHTML = HELP.replace(/\[(Espacio|Tab|Shift|F2|[A-Z])\]/g, (m) => `<kbd>${keyText(m)}</kbd>`); };
  const openHelp = () => { drawHelp(); letGo(); $('help').showModal(); $('help').focus(); $('help').scrollTop = 0; };
  $('helpBtn').onclick = (e) => { openHelp(); e.currentTarget.blur(); };

  const drawShow = () => document.querySelectorAll('[data-show]').forEach((c) => { c.checked = show[c.dataset.show]; });
  document.querySelectorAll('[data-show]').forEach((c) => { c.onchange = () => { show[c.dataset.show] = c.checked; c.blur(); savePrefs(); }; });
  drawShow();
  $('mouse').value = prefs.mouse; $('mouse').oninput = (e) => { prefs.mouse = +e.target.value; savePrefs(); };
  $('mouse').addEventListener('pointerup', (e) => e.target.blur());
  for (const v of ['general', 'fx', 'music']) { $(v).value = prefs.sound[v]; $(v).oninput = (e) => { sound.set(v, +e.target.value); }; $(v).onchange = (e) => { if (v !== 'music') sound.play('step'); e.target.blur(); }; }
  for (const id of ['izq', 'der']) { $(id).innerHTML = Object.entries(PAGES).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $(id).value = prefs.boards[id]; $(id).onchange = (e) => { prefs.boards[id] = e.target.value; e.target.blur(); savePrefs(); }; }
  $('tubeLink').value = prefs.tube.list ? `https://music.youtube.com/playlist?list=${prefs.tube.list}` : prefs.tube.video ? `https://youtu.be/${prefs.tube.video}` : ''; function putTube() { const ok = tube.set($('tubeLink').value); $('tubeNote').textContent = ok ? 'Lista puesta. Se ve en la cabina, en la computadora (Video) o junto a Nova' : 'Ese enlace no es de una lista o un video de YouTube'; if (ok) showTube(); } $('tubeSet').onclick = (e) => { e.preventDefault(); putTube(); }; $('tubeLink').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); putTube(); } if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } };
  /** Favoritas en Ajustes: tocar el nombre la pone, la cruz la borra */
  function drawFavs() {
    const btn = (text, title, onclick) => Object.assign(document.createElement('button'), { textContent: text, title, onclick });
    $('favs').replaceChildren(...(prefs.tube.saved || []).map((f) => { const li = document.createElement('li'); li.append(btn(f.titulo, 'Poner', () => { $('tubeLink').value = favLink(f); putTube(); }), btn('✕', `Borrar ${f.titulo}`, () => { prefs.tube.saved = prefs.tube.saved.filter((x) => x !== f); savePrefs(); drawFavs(); })); return li; }));
  }
  $('favAdd').onclick = () => { // guarda el enlace escrito o, si no hay, lo que está puesto
    const l = readLink($('tubeLink').value) || prefs.tube; if (!l.list && !l.video) { $('tubeNote').textContent = 'Primero pegá el enlace de una lista o un video'; return; }
    const playing = l.list === prefs.tube.list && l.video === prefs.tube.video ? tube.info.title : ''; prefs.tube.saved = addFav(prefs.tube.saved, l, $('favName').value || playing); savePrefs(); drawFavs(); $('favName').value = ''; $('tubeNote').textContent = `Guardada en favoritas: ${prefs.tube.saved.at(-1).titulo}`;
  };
  $('favName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); $('favAdd').click(); } if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } };
  drawFavs();
  $('reelSize').value = prefs.reel || 213; $('reelSize').oninput = (e) => { prefs.reel = +e.target.value; sizing = 1.6; savePrefs(); };
  $('chat').checked = prefs.chat !== false; $('chat').onchange = (e) => { prefs.chat = e.target.checked; e.target.blur(); savePrefs(); }; $('facts').checked = prefs.facts !== false; $('facts').onchange = (e) => { prefs.facts = e.target.checked; e.target.blur(); savePrefs(); };
  $('steer').value = String(prefs.steer); $('steer').onchange = (e) => { prefs.steer = +e.target.value; e.target.blur(); savePrefs(); };
  $('invert').checked = prefs.invert; $('invert').onchange = (e) => { prefs.invert = e.target.checked; e.target.blur(); savePrefs(); };
  /** Opciones, encima del juego. El menú principal queda a un botón */
  function openOptions() {
    if (mode !== 'ship' && mode !== 'free') return; save(); letGo(); $('hint').style.opacity = 0;
    $('optSlot').append($('settings')); $('settings').hidden = false; $('opts').showModal(); $('oBack').focus();
  }
  $('opts').addEventListener('close', () => { if (mode !== 'menu') menu.stash(); });
  $('oBack').onclick = () => $('opts').close(); $('oHelp').onclick = () => openHelp(); $('oMenu').onclick = () => { $('opts').close(); openMenu(); };
  /** Escape cierra lo que esté más arriba; si no hay nada, abre las opciones */
  function escape() {
    if (watch) { follow(0); return setPc(true, 'planeta'); }
    if (pc.box) return showBox(null); if (pc.open) return setPc(false); if (mode === 'ship' && astro.cancel()) return; openOptions();
  }
  // Controles: clic en una acción y después la tecla nueva
  let waiting = null, bindNote = '';
  function drawBinds() {
    $('binds').innerHTML = `<h2>Controles</h2><p>${waiting ? 'Apretá la tecla nueva, o Esc para dejarla como está.' : bindNote || 'Elegí una acción y apretá la tecla nueva.'}</p><div class="binds">${ACTIONS.map(([g, l]) => `<section><h3>${g}</h3>${l.map(([c, t]) => `<button data-key="${c}" class="${waiting === c ? 'on' : ''}"><span>${t}</span><kbd>${waiting === c ? '…' : nameOf(keyOf(c))}</kbd></button>`).join('')}</section>`).join('')}</div><p class="dim">Fijas: mouse, flechas, números, Esc, Retroceso y /.</p><div class="mActs"><button data-reset>Volver a las originales</button><button data-ok class="on">Listo</button></div>`;
  }
  const openBinds = () => { letGo(); waiting = null; bindNote = ''; drawBinds(); $('binds').showModal(); };
  $('binds').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('ok' in b.dataset) return $('binds').close(); if ('reset' in b.dataset) { resetKeys(); waiting = null; bindNote = 'Quedaron las originales.'; } else waiting = b.dataset.key; drawBinds(); };
  addEventListener('keydown', (e) => { if (!waiting || !$('binds').open) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code !== 'Escape') bindNote = bind(waiting, e.code); const was = waiting; waiting = null; drawBinds(); $('binds').querySelector(`[data-key="${was}"]`)?.focus(); }, true);
  $('binds').addEventListener('cancel', (e) => { if (waiting) e.preventDefault(); });
  $('binds').addEventListener('close', () => { refreshInfo(); barKey = ''; tagKeys(); });
  const tagKeys = () => document.querySelectorAll('[data-k]').forEach((x) => { x.textContent = nameOf(keyOf(x.dataset.k)); }); tagKeys();
  $('keysBtn').onclick = openBinds; $('mKeys').onclick = openBinds;

  const setView = (v) => { ship.view = prefs.view = v; ship.gaze.yaw = ship.gaze.pitch = 0; $('first').checked = v === 'cockpit'; document.body.dataset.view = v; savePrefs(); };
  document.body.dataset.view = prefs.view;
  $('first').checked = prefs.view === 'cockpit'; $('first').onchange = (e) => { setView(e.target.checked ? 'cockpit' : 'chase'); e.target.blur(); };

  // ----------------------------------------------- destino y piloto automático
  function toggleCard() { const on = $('info').classList.toggle('open'), b = [...document.querySelectorAll('#info .acts button')].at(-1); if (b) b.textContent = keyText(on ? 'Menos datos ([I])' : 'Más datos ([I])'); }
  /** Hasta pisar Marte, la misión fija el destino: un toque de más no te manda a Júpiter */
  const offMission = (t) => !rules.explore && !done.mars && !done.probe && t !== dest;
  function setTarget(t) {
    if (t.kind === 'star') { t = starOf(t); if (t.near && t.parent) t = t.parent; } // a una pareja apretada se la orbita entera
    if (offMission(t)) { hint('Tu destino es Marte. Vas a poder elegir otro cuando tu nave trabaje sola', 4500); return false; }
    if (auto.target !== t) auto.stop();
    select(t); return true;
  }
  function nextTarget(dir) {
    if (!active) return hint('No hay planetas cerca', 2500);
    const near = ship.ref && ship.ref.kind !== 'star' ? (ship.ref.isMoon ? ship.ref.parent : ship.ref) : null;
    const list = [...(near ? [near, ...near.moons] : []), ...active.planets.filter((p) => p !== near), ...(active.star2 && !active.star2.near ? [active.star2] : []), active.star];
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
    const far = !rules.explore && rules.star && selected.kind === 'star' && selected.system !== active;
    if (!rules.explore && !far && (selected.system !== active || !['body', 'star'].includes(selected.kind))) return hint(selected.kind === 'star' ? `Con este motor tardarías ${long(selected.upos.sub(ship.pos, tmp).length() / rules.drive.cap / rules.drive.warp / 60)} en llegar ${con('a', selected.name)}. Hace falta el motor estelar` : 'Con este motor no se puede salir del sistema', 6000);
    if (!rules.explore && !ship.craft.fuel) return hint('No queda combustible. Pedí rescate desde la computadora ([M])', 5000);
    const plan = rules.explore ? null : tripPlan(ship.craft, selected.upos.sub(ship.pos, tmp).length() - orbitRadius(selected), rules.drive);
    if (plan && !far && plan.minutes > ship.craft.air) return hint(`${con('', selected.name)}: ${mins(plan.minutes)} de viaje y tenés oxígeno para ${mins(ship.craft.air)}. No llegás`, 6000);
    if (!['body', 'star'].includes(selected.kind) && selected.upos.sub(ship.pos, tmp).length() < stopDistance(selected) * 1.05) return hint(`Ya estás en ${con('', selected.name)}`, 3000);
    if (orbit.body) leaveOrbit();
    aligning = false; surface.lander = null; if (surface.landed) launch(); if (surface.landed) return; hold = null; auto.start(selected, ship.pos); quip('viajar');
    hint(far ? `Rumbo ${con('a', selected.name)}: ${mins(plan.minutes)} de viaje, muy por encima de la velocidad de la luz (**)` : `Rumbo ${con('a', selected.name)}`, far ? 7000 : 3000);
    refreshInfo();
  }

  let rising = false; // en la historia, despegar sigue solo hasta la órbita
  /** X: aterriza en el mundo cercano o despega */
  function launch() { if (tutorial) return hint('Terminá de arreglar la nave', 3000); if (!rules.explore && !done.launch && atHome()) return startIntro(true, true); if (!rules.explore && !ship.craft.accel) return hint('No podés despegar sin combustible', 4000); surface.takeOff(); rising = !rules.explore; quip('despegar'); }
  function landing() {
    if (walk.on) return hint('Sentate en el puesto de pilotaje para volar', 3500);
    const b = surface.body;
    if (surface.landed) { launch(); return refreshInfo(); }
    if (surface.lander) { surface.lander = null; hint('Descenso cancelado', 2500); return refreshInfo(); }
    if (ship.ref && ship.ref.kind !== 'star' && !canLand(ship.ref)) return hint(b ? `Tu nave no está preparada para bajar ${con('a', b.name)}: perderías el control y te estrellarías` : `${ship.ref.name} es gaseoso: no tiene suelo donde aterrizar`, 6000);
    if (!b) return hint('No hay ningún mundo cerca. Elegí uno y viajá con [G]', 4500);
    if (surface.alt > b.radius * 5) return hint(`Estás lejos ${con('de', b.name)}: acercate con [G]`, 4000);
    if (training()) return hint(`Primero ponete en órbita ${con('de', b.name)}: a mano, o con [G]`, 5000);
    if (!pilotOn()) return hint('El descenso automático se desbloquea con tu primera órbita a mano en Marte', 5000);
    auto.stop(); aligning = false;
    if (!surface.land()) { hint('Leyendo el relieve…', 2500); terrain.load(b).then(() => { if (mode === 'ship' && ship.ref === b && !auto.target && !surface.landed && !surface.lander && surface.land()) { if (orbit.body) leaveOrbit(); refreshInfo(); } }).catch(() => hint('No se pudo cargar el relieve', 4000)); return; }
    if (orbit.body) leaveOrbit(); // hasta acá sigue en órbita, sin perder altura ni velocidad
    quip('aterrizar'); hint(`Descenso automático ${con('a', b.name)}`, 3500); refreshInfo();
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
  const talk = new Talk(); let plans = {}; // exploración: plano de cada casco que ampliaste
  const chat = new Chat({}); let ordering = false; // ordering: el juego obedece un pedido hecho en el chat; contesta ella, sin los comentarios de siempre
  let played = !!saved, resume = 'ship', introT = 0, sceneT = 0;
  const save = () => {
    if (!played || mode === 'cine' || tour) return;
    const r = ship.ref;
    saveGame({ hull: ship.hull.id, jd, worked, trip: !!auto.target, rising, quat: ship.quat.toArray(), ref: r ? [r.system.idx, r.id] : null, rel: ship.rel.toArray(), vel: ship.vel.toArray(), explore: rules.explore, craft: ship.craft.save(), tutorial, done, said: talk.save(), chat: chat.save(), plans, fleet: fleet.save(), walk: walk.save(), orbit: orbit.body ? orbit.n.toArray() : null, surface: surface.save(),
      pos: [ship.pos.cx, ship.pos.cy, ship.pos.cz, ship.pos.x, ship.pos.y, ship.pos.z], target: ((t) => (t?.kind === 'body' || t?.kind === 'star' ? [t.system?.idx ?? t.starIdx, t.id] : null))(auto.target || selected) });
  };
  setInterval(() => { if (mode === 'ship' || mode === 'free') save(); }, 5000);
  addEventListener('pagehide', save); // también guarda al recargar
  if (import.meta.env.PROD) watchVersion(new URL(import.meta.url).pathname, () => { $('update').hidden = false; });
  $('update').querySelector('button').onclick = () => location.reload();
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
    ship.power = p.power; ship.brake = p.power * smooth(6, 0.6, surface.alt); ship.shake = ship.calm ? 0 : p.shake * 0.0026;
    return p;
  }
  /** Lo que la nave trae de la Luna para practicar en el taller */
  function starter() { const c = ship.craft; done.stock = true; c.drop('hielo', 0.03); c.drop('regolito', 0.2); }
  if (saved) {
    // La historia sigue en la fecha en que quedó; la exploración libre, en la de hoy si no estaba adelantada
    worked = +saved.worked || 0; if (!rules.explore || saved.jd - jd > 1) { jd = saved.jd; sol.update(jd); }
    const r = findBody(saved.ref);
    if (r) { ship.place(r, new THREE.Vector3(...saved.rel)); if (isSolid(r)) terrain.load(r).catch(() => {}); } else [ship.pos.cx, ship.pos.cy, ship.pos.cz, ship.pos.x, ship.pos.y, ship.pos.z] = saved.pos;
    ship.quat.fromArray(saved.quat).normalize(); ship.body.copy(ship.quat);
    if (saved.vel) ship.vel.fromArray(saved.vel);
    ship.craft.restore(saved.craft || { hull: ship.hull.id, fuel: Infinity }); rules.star = ship.craft.star >= 4; ship.refit(); ship.craft.fuel = Math.min(ship.craft.fuel, ship.craft.spec.fuel); if (!saved.craft) ship.craft.fill();
    ship.showParts(); tutorial = !!saved.tutorial; done = saved.done || {}; talk.load(saved.said); chat.load(saved.chat); if (tutorial && !done.story) newStory(); if (saved.post?.dir) done.flag ||= { dir: saved.post.dir, f: [0, 1, 0] }; // las partidas con el puesto viejo quedan con la bandera en ese lugar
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
    observe: () => { menu.close(); tour = { jd, selected }; document.body.dataset.tour = 'on'; jd = Date.now() / 86400000 + 2440587.5; sol.update(jd); setActive(sol); free.focus = null; setMode('free'); const e = body('earth'); free.focus = e; free.offset.set(0, 0, 0); free.dist = free.goal = e.radius * 14; trail.length = 0; goTo(e, e.radius * 4); trail.length = 0; drawBack(); },
    length: () => fmt(ship.hull.length, 0),
    // mientras se eligen naves, la tuya queda guardada tal como estaba
    hull: (id, keep) => { stash ||= JSON.parse(JSON.stringify(ship.craft.save())); if (id === stash.hull) { ship.craft.restore(stash); ship.refit(); } else ship.setHull(id, plans[id] && new Deck(plans[id])); if (keep) { plans[stash.hull] = stash.deck; stash = null; save(); } },
    help: () => openHelp(),
    launch: (id, film, explore) => {
      rules.explore = explore; stash = null; ship.craft.up = {}; ship.craft.star = 0; rules.star = false; ship.craft.swap(id); ship.refit(); seat(); ship.throttle = 1; menu.close(); played = true;
      jd = Date.now() / 86400000 + 2440587.5; worked = 0; setRate(1); sol.update(jd);
      setActive(sol); select(dest);
      site = pickSite();
      done = {}; plans = {}; cruised = false; fleet = new Fleet(); watch = 0; hold = null; manual.reset(); pinned = false; tutorial = !explore; talk.load([]); chat.load(); ship.craft.fill(); if (tutorial) newStory(); ship.showParts();
      if (tutorial) startCrash(); else startIntro(film);
    },
  });
  function openMenu() {
    if (tour) { jd = tour.jd; selected = tour.selected; tour = null; delete document.body.dataset.tour; free.leave(); free.focus = null; trail.length = 0; sol.update(jd); ship.ref?.system?.update(jd); ship.sync(); }
    else resume = mode === 'free' ? 'free' : 'ship';
    save();
    aligning = false; ship.shake = 0; mode = 'menu'; stash = null; watch = 0; pc.show(null); pc.set(false); walk.drop(); // el viaje queda en pausa y sigue al volver
    letGo(); $('hint').style.opacity = 0;
    document.body.dataset.screen = 'menu';
    $('settings').hidden = true;
    menu.open({ hasGame: played, inGame: started, hull: ship.hull.id, introSeen: prefs.introSeen, explore: rules.explore });
  }
  let started = false, lines = [], line = '';
  $('skip').onclick = () => { if (prepared === true) endIntro(true); };
  const fade = (k) => { $('fade').style.opacity = k; };

  let film = true;
  const flagView = new FlagView(scene); let flagAt = -1e9;
  const atHome = () => surface.landed && surface.body === home;
  /** Historia nueva: la sonda perdida queda en un rumbo al azar */
  function newStory() { Object.assign(done, { story: 1, aim: hideProbe(), dish: 0 }); }
  /** ¿La nave está lista para salir de la Luna? */
  const canLeave = () => creative.on || astro.step >= STEPS.length && !!done.rule && !!done.found;
  const astro = new Astro(walk, {
    sit, computer: (tab) => setPc(true, tab), panel: showBox, hint: (t, ms) => hint(t, ms), refit: () => ship.refit(), save: () => save(), grown: () => { done.grown = true; unpin('room', 'sala'); },
    built: (m) => { if (m) unpin('mach', m.kind); if (m) hint(`${MACH[m.kind].name}: ${MACH[m.kind].use && ship.craft.deck.links(m).some((l) => l.line !== 'cable') ? 'ya tiene energía. Faltan sus tubos y caños' : m.kind === 'silo' ? 'unilo a la red de tubos' : 'conectado a la red'}`, 4500); wired(); },
  }, { get craft() { return ship.craft; }, get tutorial() { return tutorial; }, get free() { return rules.explore || creative.on; } });
  /** Se fija si una conexión nueva cumple un objetivo */
  const unpin = (t, id) => { if (done.pin?.t === t && done.pin.id === id) done.pin = null; };
  function wired() { const D = ship.craft.deck; if (!done.wired && wiredElectro(D)) { done.wired = true; hint('Electrolizador conectado. Usalo ([F]) y ponelo en Automática', 7000); }
    if (D.items.some((m) => m.kind === 'electro' && m.mode !== 'off' && D.ready(m))) done.rule = true; save(); }
  const drone = (id) => fleet.get(String(id).split('-')[0]);
  const pc = new Computer({
    close: () => { if (pc.box) showBox(null); else setPc(false); }, map: () => setMode('free'),
    tube: ({ v }) => { sound.play('tap'); reelKey(v); }, tubeask: () => askTube(), chat: (d, v) => (typeof d === 'string' ? chatDo(d, v) : chatDo(d.k, '', d.id)),
    skip: () => { const c = ship.craft, { cargo, bay } = c; c.fill(); Object.assign(c, { cargo, bay }); astro.job = null; ship.refit(); setPc(false); hint('Todo arreglado. Falta conectar el electrolizador', 6000); save(); },
    dish: ({ v }) => { done.dish = turnDish(done.dish, +v); sound.play('tap'); }, hail: () => { if (signal(done.dish, done.aim) < 1 || done.heard) return; done.heard = true; done.eta = 14; save(); },
    refill: () => { const c = ship.craft; c.fuel = Math.max(c.fuel, c.spec.fuel * (done.probe ? 0.5 : 1)); c.o2 = c.spec.o2; save(); }, 
    second: () => secondProbe(), name: ({ id, v }) => { const d = drone(id), was = d?.name, n = fleet.rename(d, v); if (n && n !== was) { quip('nombre', n); save(); } }, keep: () => {},
    order: (o) => sendProbe(o), repeat: ({ id }) => { const d = drone(id); d.repeat = !d.repeat; if (d.repeat) quip('repetir', d.name); save(); },
    recall: ({ id }) => { const t = fleet.recall(drone(id)); if (t) hint(t, 5000); else quip('volver', drone(id).name); save(); }, watch: ({ id }) => follow(+id),
    toss: ({ id }) => { const d = drone(id), r = id.slice(id.indexOf('-') + 1), t = fleet.drop(d, r, d.body ? bodyOf(d.body) : null, ship.craft.up); if (t) hint(`${d.name} soltó ${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`, 4000); save(); },
    dig: ({ id, v }) => { const d = drone(id); if (fleet.dig(d, v, bodyOf(d.body), ship.craft.up)) hint(`${d.name} ahora junta ${GOODS[v].name.toLowerCase()}`, 4000); save(); },
    mode: ({ id, v }) => { const m = ship.craft.deck.get(id); m.mode = v; m.run = false; quip('modo', '', true); wired(); }, level: ({ id, v }) => { ship.craft.deck.get(id).level = +v; save(); }, first: ({ id }) => { ship.craft.deck.first(+id); save(); },
    wire: ({ id }) => { const D = ship.craft.deck, m = D.get(id), left = D.wire(m, D.links(m).every((l) => l.ok || l.opt), rules.explore || creative.on ? { cargo: { metal: 1 } } : ship.craft); if (left.length) hint(`No pude unir: ${left.map((l) => (m.kind === 'boca' ? 'el depósito' : goodName(l.res).toLowerCase())).join(', ')}. Despejá el piso o hacelo a mano`, 6000); wired(); },
    take: ({ id }) => { astro.take(ship.craft.deck.get(id)); if (pc.box) showBox(null); pc.pick = null; save(); },
    room: ({ type, i, j }) => { const c = ship.craft, D = c.deck; if (D.canRoom(type, +i, +j) || (!rules.explore && !pay(c, ROOMS[type].cost))) return; D.addRoom(type, +i, +j); ship.refit(); done.grown = true; unpin('room', type); pc.pick = null; if (pc.box) showBox(null); hint(`${ROOMS[type].name}, lista: ${ROOMS[type].text}`, 5000); quip('sala'); save(); },
    dropRoom: ({ i, j }) => {
      const c = ship.craft, D = c.deck, r = D.room(+i, +j); if (!r || D.canDropRoom(r)) return; if (r.type === 'bodega' && c.wait > c.spec.bay - 6) return hint('Primero vacialo: lo que hay no entra en los otros módulos', 4000); if (r.type === 'hangar' && fleet.list.length > c.spec.slots - 2) return hint('Hay sondas en ese hangar', 4000);
      const stairs = D.items.filter((m) => MACH[m.kind].stair && D.roomAt(m.x, m.z) === r).length; D.dropRoom(r); let lost = 0; if (!rules.explore) for (const [k, t] of Object.entries(MACH.escalera.cost)) c.store(k, t * stairs); if (!rules.explore) for (const [k, t] of Object.entries(RADIATOR.cost)) lost += t * (r.rad || 0) - c.store(k, t * (r.rad || 0)); if (!rules.explore && !r.base) for (const [k, t] of Object.entries(ROOMS[r.type].cost)) lost += t - c.store(k, t); if (lost > 1e-6) hint(`El depósito está lleno: se perdieron ${fmt(lost * 1000, 0)} kg de materiales`, 6000); c.fuel = Math.min(c.fuel, c.spec.fuel); c.o2 = Math.min(c.o2, c.spec.o2); ship.refit(); pc.pick = null; save();
    },
    upgrade: ({ id }) => { const c = ship.craft; if (c.up[id] || (!rules.explore && !pay(c, UPGRADES[id].cost))) return; c.up[id] = true; done.upgrade = true; unpin('up', id); ship.refit(); hint(`${UPGRADES[id].name}: ${UPGRADES[id].text}`, 5000); quip('mejora'); save(); },
    drone: ({ id }) => { const c = ship.craft; if (fleet.list.length >= (creative.on ? 8 : c.spec.slots) || (!rules.explore && !pay(c, DRONES[id].cost))) return; fleet.add(id); unpin('drone', id); hint(`${fleet.list.at(-1).name} lista`, 4000); quip('nueva', fleet.list.at(-1).name); save(); },
    recipe: ({ id, v }) => { ship.craft.deck.get(id).recipe = v; quip('modo', '', true); save(); },
    valve: ({ line, x, z, h }) => { ship.craft.deck.valve(line, +x, +z, +h || 0); save(); },
    move: ({ id }) => { const m = ship.craft.deck.get(id); if (!m) return; if (pc.box) showBox(null); setPc(false); if (!walk.on) standUp(); astro.hold(m); hint('Apuntá al lugar nuevo y hacé clic · [R] gira · clic derecho para soltar', 7000); },
    patch: () => { const c = ship.craft, need = patchCost(c), free = rules.explore || atHome(), k = free ? 1 : Math.min(1, (c.cargo.metal || 0) / need); if (!(need > 0) || !(k > 0)) return; if (!free) { c.cargo.metal -= need * k; if (c.cargo.metal < 1e-6) delete c.cargo.metal; } c.hurt *= 1 - k; if (c.hurt < 1e-6) c.hurt = 0; sound.play('place'); quip('casco'); hint(`Casco al ${fmt((1 - c.hurt) * 100, 0)} %`, 4000); save(); },
    refuel: () => { const n = ship.craft.refuel(); if (n > 1e-4) quip('tanque'); hint(n > 1e-4 ? `El tanque subió ${fmt(n, n < 1 ? 2 : 1)} t` : 'El tanque está lleno', 4000); save(); },
    rad: ({ i, j, v }) => {
      const c = ship.craft, r = c.deck.room(+i, +j), n = +v - (r?.rad || 0); if (!r || !n || +v > RADIATOR.max || (n > 0 && c.deck.room(r.i + LEVEL, r.j))) return; const cost = Object.fromEntries(Object.entries(RADIATOR.cost).map(([k, t]) => [k, t * Math.abs(n)]));
      if (!rules.explore) { if (n > 0) { if (!pay(c, cost)) return hint('Faltan materiales para el radiador', 3000); } else for (const k in cost) c.store(k, cost[k]); } r.rad = +v; c.deck.touch(); ship.refit(); save();
    },
    mod: ({ id, v }) => { const no = fleet.fit(fleet.get(id), v, ship.craft, rules.explore); if (no) hint(no, 3000); save(); },
    pin: ({ t, id }) => { done.pin = done.pin?.t === t && done.pin.id === id ? null : { t, id }; if (done.pin) hint(`${buildOf(done.pin).name}: lo que falta queda a la vista mientras jugás`, 4000); save(); },
    hold: ({ id }) => { if (pc.box) showBox(null); setPc(false); if (!walk.on) standUp(); if (walk.tool !== id) astro.choose(id); done.built = true; if (!LINES[id]) quip('construir', '', true); hint(LINES[id] ? 'Un clic donde empieza y otro donde termina · clic derecho para soltar' : 'Apuntá al piso y hacé clic · [R] gira · clic derecho para soltar', 6000); },
    enqueue: ({ id }) => { const d = drone(id), b = orbit.body; if (!b || !orbit.settled) return hint('La cola se arma con la nave en órbita', 4000); fleet.enqueue(d, b, pc.trip); quip('cola', d.name, true); save(); },
    requeue: ({ id, i, v }) => { fleet.requeue(drone(id), +i, +v); save(); }, resume: ({ id }) => { drone(id).paused = false; save(); },
    stage: ({ id }) => {
      const c = ship.craft, s = Object.entries(STAGES)[c.star]; if (!s || s[0] !== id || !orbit.body || !orbit.settled || !pay(c, s[1].cost)) return;
      c.star++; rules.star = c.star >= 4; unpin('star', id); ship.refit(); quip('estrella'); hint(rules.star ? 'Motor estelar listo. Marcá una estrella en el mapa ([F2]) y viajá' : `${s[1].name}: montaje terminado. Salí a verla con «Ver por fuera», en Nave`, 8000); refreshInfo(); save();
    },
    scan: () => { const b = orbit.body; if (!b || !orbit.settled) return hint('El escáner funciona con la nave en órbita', 4000); fleet.survey.on = b.id; quip('escanear'); save(); },
    dump: ({ id }) => { delete ship.craft.cargo[id]; save(); },
    rescue: () => { setPc(false); rescue(active === sol ? `Te remolcaron hasta la Luna y perdiste la carga${done.probe ? '. El tanque quedó a un cuarto' : ''}` : 'Te trajeron hasta la Luna y perdiste la carga'); },
  }, { get craft() { return ship.craft; }, get fleet() { return fleet; }, get tube() { return tube; }, get chat() { return chat; }, body: () => (orbit.body && orbit.settled ? orbit.body : null), bodyOf, get free() { return rules.explore; }, get wired() { return !!done.wired || !!done.probe; }, get pin() { return done.pin; }, worlds: () => (ship.ref?.system || active)?.bodies || [], get target() { return selected?.kind === 'body' ? selected : null; } });
  const probes = new DroneView(scene), rescueView = new RescueView(scene);
  const docked = () => (orbit.body && orbit.settled ? orbit.body.id : '');
  function sendProbe(o) {
    const d = fleet.get(o.drone), b = orbit.body; if (!b || !orbit.settled) return hint('Las sondas salen con la nave en órbita', 4000);
    if (!fleet.launch(d, b, o, ship.craft.up, ship.craft)) return; d.at = [b.system.idx, b.id]; done.sent = true; quip('sonda', d.name); save();
  }
  /** Sondas y taller: siguen el reloj del juego, estés donde estés */
  const lapOf = (b) => 2 * Math.PI * Math.sqrt(orbitRadius(b) ** 3 / gmOf(b)) / 3600;
  function industry(h) {
    const star = active?.star; ship.craft.au = star ? star.upos.sub(ship.pos, tmp).length() / AU / Math.sqrt(star.lum || 1) : 1e3;
    if (docked() && fleet.survey.on) { const b = orbit.body, all = fleet.survey.run(h, b, lapOf(b)); if (all.length) { done.scan = true; hint(fleet.survey.done(b) >= 1 ? `${b.name}: escaneo completo, ${sitesOf(b).length} lugares para tus sondas` : `Escáner: ${all[0].name}`, 5000); if (fleet.survey.done(b) >= 1) refreshInfo(); save(); } }
    run(h, ship.craft, fleet); fleet.run(h, docked(), ship.craft, ship.craft.up, bodyOf);
    for (const [e, d] of fleet.events.splice(0)) {
      if (e === 'sale') hint(`${d.name} en camino ${con('a', d.world)}: ${d.site}`, 5000);
      if (e === 'entrada') { if (!done[`baja-${d.body}`] && orbit.body?.id === d.body) { done[`baja-${d.body}`] = true; slow = d.id; } hint(d.body === 'mars' ? 'La entrada a Marte: la sonda baja sola y no la podés ayudar' : `${d.name} empieza el descenso`, 6000); }
      if (e === 'trabajo') hint(`${d.name} se posó en ${d.site}. Empieza a juntar ${GOODS[d.res].name.toLowerCase()}`, 6000);
      if (e === 'agotada') hint(`${d.name} no salió: ya no queda ${GOODS[d.order.res].name.toLowerCase()} en ${d.site}. Elegile otra veta`, 8000);
      if (e === 'espera') hint(`${d.name} te espera en órbita ${con('de', d.world)}`, 6000);
      if (e === 'vuelve') { const l = fleet.log[0], got = Object.entries(l.bag); if (got.length) done.back = true; if (got.length && done.twin === d.id && d.body === dest.id && !done.load) { done.load = true; done.haul = { ...l.bag }; refreshInfo(); } hint(got.length ? `${l.name} volvió con ${got.map(([r, t]) => `${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`).join(' y ')}${d.cargo ? '. El módulo de sonda está lleno: parte quedó en la sonda' : ''}` : `${l.name} volvió vacía`, 8000); if (watch === d.id) setTimeout(() => { if (watch === d.id && d.phase === 'nave') follow(0); }, 3500); }
      save();
    }
    const s = fleet.get(slow); if (slow && s?.phase !== 'entrada') slow = 0;
    if (!done.probe && done.back && done.rule && wiredGen(ship.craft.deck)) { done.probe = true; hint('Tu nave ya trabaja sola. Desde ahora podés elegir cualquier destino', 9000); refreshInfo(); save(); }
  }
  let slow = 0; // sonda cuyo primer descenso se mira más despacio
  /** La baliza de visita: queda donde bajaste, para siempre */
  function plantFlag() {
    const L = surface.landed; if (!L || surface.body !== dest || done.flag) return; setPc(false); if (walk.on) sit(); ship.view = 'cockpit'; document.body.dataset.view = 'cockpit'; ship.gaze.yaw = ship.gaze.pitch = 0;
    done.flag = { dir: L.p.clone().normalize().toArray(), f: new THREE.Vector3(0, 0, -1).applyQuaternion(L.q).toArray() }; flagAt = sceneT; sound.play('place'); hint('Baliza de visita plantada en Marte', 5000); refreshInfo(); save();
  }
  /** La segunda sonda sale de las piezas del cohete roto: no gasta materiales */
  function secondProbe() {
    if (done.twin || !done.flag || fleet.list.length >= ship.craft.spec.slots) return; fleet.add('chingolo', pc.fresh); const d = fleet.list.at(-1); done.twin = d.id; pc.trip.drone = d.id; pc.fresh = '';
    sound.play('place'); hint(`${d.name} lista para salir`, 4000); quip('nueva', d.name); refreshInfo(); save();
  }
  /** Sin game over: te traen de vuelta a la base, con los tanques llenos y el depósito vacío */
  function rescue(text) {
    auto.stop(); orbit.stop(); rising = false; ship.craft.fill(); if (done.probe) ship.craft.fuel = ship.craft.spec.fuel / 4; ship.showParts(); pinned = false; hold = null; manual.reset(); follow(0);
    sol.update(jd); setActive(sol); site = pickSite(); parkOnPad(); terrain.load(home).then(() => { if (atHome() && mode === 'ship') { parkOnPad(); hint(text, 8000); } }).catch(() => {});
    setMode('ship'); hint(text, 8000);
  }
  /** Qué hacer ahora: título, pasos [texto, hecho] y un botón que lleva al lugar. null: nada que mostrar */
  const CONNECT = { descarga: '[B] y elegí Tubo. Un clic junto a la boca de descarga y otro junto al depósito.', tubo: '[B] y elegí Tubo. Un clic junto al depósito y otro en la entrada de hielo de la máquina.', cano: '[B] y elegí Caño. Un clic en la salida de oxígeno de la máquina y otro junto al tanque de la cabina.' };
  const lack = (miss) => miss.map((l) => ({ cable: 'energía', tubo: 'tubo de hielo', cano: 'caño de oxígeno' })[l.line]).join(', ').replace(/, ([^,]*)$/, ' y $1');
  /** ¿El módulo de sonda ya descarga en el depósito? */
  const unloads = (D) => D.items.some((m) => m.kind === 'boca' && D.links(m)[0].ok);
  function objective() {
    if (rules.explore) return null;
    if (tutorial) {
      const i = astro.step, D = ship.craft.deck, el = D.items.find((x) => x.kind === 'electro'), wire = !!done.wired || wiredElectro(D), miss = el ? D.links(el).filter((l) => !l.ok && !l.opt) : [], hear = signal(done.dish, done.aim) === 1;
      const need = (l) => i > 3 && (wire || !miss.some((x) => x.line === l)), steps = [['Montá el motor: sala del fondo', i > 0], ['Cargá la reserva de combustible: válvula de la misma sala', i > 1], ['Conectá el oxígeno: tanque de la cabina', i > 2], ['Rearmá el electrolizador', i > 3], ['Tubo: del módulo de sonda al depósito', i > 3 && unloads(D)], ['Tubo: del depósito al electrolizador', need('tubo')], ['Caño: del electrolizador al tanque de oxígeno', need('cano')], ['Prendelo: Automática', i > 3 && !!done.rule], ['Buscá la señal: computadora, Planeta y sondas', !!done.heard || (hear && !!done.rule)], ['Llamá a la Chingolo', !!done.heard], ['Esperá a que llegue', !!done.found], ['Sentate a pilotar', false]];
      const now = steps.findIndex(([, ok]) => !ok), k = now < 3 ? 0 : now < 8 ? 1 : 2, part = [[0, 3], [3, 8], [8, 12]][k];
      return { title: ['Arreglá la nave', 'Aire propio', 'La sonda perdida'][k], count: `${k + 1} de 3`, steps: steps.slice(...part), go: now === 8 || now === 9 ? (pc.open && pc.tab === 'planeta' ? null : ['Abrir la antena', () => setPc(true, 'planeta')]) : null,
        nova: ['motor', 'tanque', 'oxigeno', 'electro', 'descarga', 'tubo', 'cano', 'prender', 'antena', 'llamar', 'vuelve', 'despegar'][now], at: now < 4 ? [STEPS[now].at, STEPS[now].text] : now === 4 ? ['boca', 'Unir con el depósito'] : now < 8 ? ['electro', ['Traer el hielo del depósito', 'Llevar el oxígeno a la cabina', 'Prender el electrolizador'][now - 5]] : now < 11 ? ['computadora', 'Buscar la sonda'] : ['puesto', 'Sentate a pilotar'],
        note: ['', 'Deuterio y helio-3. Acelerar gasta, y frenar gasta lo mismo.', 'Respirás 0,84 kg por día. El tanque alcanza para unas cinco horas y media de juego (**).', 'Los cables se tienden solos.', CONNECT.descarga, CONNECT.tubo, CONNECT.cano, 'Parate enfrente y usalo con [F].', '', '', '', 'El despegue te deja en órbita de la Luna.'][now] };
    }
    const m = dest, c = ship.craft, landed = surface.landed, there = landed && surface.body === m, here0 = orbit.body === m && orbit.settled;
    const travel = (b) => (auto.target === b || surface.lander || surface.lift > 0 || rising ? null : ship.ref === b && !landed && surface.alt < b.radius * 5 ? orbit.body && !orbit.settled ? null : [`Aterrizar en ${con('', b.name)} ([X])`, () => { take(); landing(); }] : [`Viajar ${con('a', b.name)}${selected === b ? ' ([G])' : ''}`, () => { take(); if (setTarget(b)) engage(); }]);
    const tab = (name, text) => (pc.open && pc.tab === name ? null : [text, () => setPc(true, name)]), take = () => { setPc(false); if (walk.on) sit(); };
    if (training()) { const g = manual.info, i = g?.step ?? 0; if (walk.on) return { title: `Ponete en órbita ${con('de', hold.name)}`, nova: hold === dest ? 'frenar' : null, steps: [['Sentate a pilotar', false]], go: ['Sentarte', () => { take(); }], note: 'La computadora sostiene la nave hasta que te sientes.' }; return { title: `Ponete en órbita ${con('de', hold.name)}`, nova: hold === dest ? 'frenar' : null, steps: [['La nave frena sola', i > 0 && manual.phase !== 'freno'], ['Llevá la proa a la marca: [R], o clic apretado y mouse', i > 1], [`Acelerá con [W] hasta ${speed(g?.need || 3)} de costado`, false]], note: ['Vas demasiado rápido para quedar en órbita. [S] frena.', 'La marca apunta hacia donde tenés que empujar.', 'Estar en órbita es caer sin llegar nunca al suelo: vas tan rápido de costado que el mundo se curva debajo tuyo.'][i] }; }
    if (!done.orbit) {
      const off = pointAngle(), near = ship.ref === m, fast = !landed && (cruised ||= ship.speed > 100), hid = hidden(m);
      return { title: 'Volá a Marte a mano', nova: landed ? null : fast && !near ? 'viaje' : ['mando', 'apuntar'], steps: [['Despegá de la Luna', !landed], ['Apuntá a Marte: [R]', !landed && (fast || off < 0.05)], ['Acelerá: [W] dos veces deja el motor fijo', fast || near], ['La computadora frena al acercarte', near]],
        go: atHome() ? ['Despegar ([X])', () => { take(); launch(); refreshInfo(); }] : off > 0.05 && !aligning ? ['Apuntar a Marte ([R])', () => { take(); aligning = true; }] : null, note: landed ? '' : hid ? `${con('', hid.name).replace(/^./, (x) => x.toUpperCase())} tapa a Marte. Rodeala o esperá a que asome` : fast && off > 0.05 ? 'Marte se mueve: volvé a apuntar cada tanto' : walk.on ? 'El motor sigue fijo y la computadora sostiene el rumbo.' + (done.wired ? '' : ' Tenés unos minutos para unir el electrolizador ([B]).') : pinned ? 'Mientras viajás podés levantarte ([F]) y adelantar trabajo en la nave.' : '' };
    }
    if (!done.probe) { // tres misiones cortas. Aterrizar antes de tiempo no saltea esta parte
      const d = fleet.out[0], kg = (c.cargo.metal || 0) * 1000, D = c.deck, gen = wiredGen(D), built = D.items.some((x) => x.kind === 'generador'), here = orbit.body === m, el = D.items.find((x) => x.kind === 'electro'), wire = !!done.wired || wiredElectro(D), miss = el ? D.links(el).filter((l) => !l.ok && !l.opt) : [], smelt = built || kg >= 25, horno = D.items.find((x) => x.kind === 'horno');
      const out = !!done.sent && (!!done.back || fleet.out.length > 0), seen = !!done.scan || out || fleet.survey.found(m).length > 0, steps = [['Escaneá Marte: computadora, Planeta', seen], ['Lanzá la Chingolo a una de las vetas', out], [!el ? 'Construí un electrolizador en tu nave ([B])' : wire || !miss.length ? 'Uní el electrolizador' : `Uní el electrolizador. Falta: ${lack(miss)}`, wire], ['Prendé el electrolizador: Automática o Prendida', !!done.rule], [`${horno || smelt ? 'Conectá' : 'Construí ([B]) y conectá'} la fundidora: ${fmt(Math.min(25, smelt ? 25 : kg), 0)} de 25 kg de metal`, smelt], ['Construí un generador', gen], ['Recibí la carga de la sonda', !!done.back]], now = steps.findIndex(([, ok]) => !ok);
      const how = [fleet.survey.on ? `Barriendo la superficie: ${fmt(fleet.survey.done(m) * 100, 0)} %` : 'El escáner mira el suelo desde la órbita y marca dónde hay más de cada mineral.', done.sent && !out ? 'La sonda volvió vacía: mandala otra vez.' : '', CONNECT[miss[0]?.line] || '', 'Parate enfrente y usalo con [F].', horno && D.ready(horno) ? 'Prendela con [F]. El reactor da 60 kW: no alcanza para todo a la vez.' : 'Necesita dos tubos al depósito: uno para el mineral que entra y otro para el metal que sale.', '[B] y elegí Generador. El cable se tiende solo.', ''][now] || '';
      const part = now < 2 ? [0, 2] : now < 4 ? [2, 4] : [4, 7];
      return { title: ['Tu primera sonda', 'Aire propio', 'Metal propio'][part[0] / 2], nova: ['escanear', 'lanzar', miss[0]?.line || 'tubo', 'prender', 'metal', 'generador', 'esperar'][now], count: done.story ? `${part[0] ? 2 : 1} de 2` : `${part[0] / 2 + 1} de 3`, steps: steps.slice(...part), go: !here && !done.back ? (landed && there ? ['Volver a la órbita ([X])', () => { take(); launch(); refreshInfo(); }] : auto.target || orbit.body || landed || rising ? travel(m) : ['Volver a la órbita ([G])', () => { take(); if (setTarget(m)) engage(); }]) : now < 2 ? tab('planeta', now ? 'Preparar la sonda' : 'Abrir el escáner') : now < 6 && !walk.on ? ['Levantarte ([F])', () => { setPc(false); standUp(); }] : null,
        note: how || (d ? `${d.name}: ${PHASES[d.phase].toLowerCase()}${d.phase === 'espera' ? '' : `, ${fleet.left(d) < 1 / 60 ? 'llegando' : `vuelve en ${hours(fleet.left(d))}`}`}` : ''), at: [null, null, 'electro', 'electro', 'horno', null, null][now] };
    }
    if (done.story && !done.robot) return { title: 'Buscá al Ñandú', nova: !there ? 'bajar' : done.bot > 0 ? 'sube' : 'robot', steps: [...(there ? [] : [['Volvé a la órbita de Marte', ship.ref === m]]), ['Aterrizá junto al robot', there], ['Llamalo', done.bot > 0], ['Esperá a que suba', false]],
      go: !there ? travel(m) : done.bot > 0 ? null : ['Llamar al Ñandú', () => { if (done.bot > 0) return; setPc(false); done.bot = 0.01; if (!walk.on) { ship.view = 'cockpit'; document.body.dataset.view = 'cockpit'; ship.gaze.yaw = ship.gaze.pitch = 0; } }], note: there && !(done.bot > 0) ? walk.on ? 'Se ve desde el puesto de pilotaje.' : 'Está adelante, a la derecha, junto a su cohete roto.' : '' };
    if (!done.mars) return { title: 'Aterrizá en Marte', steps: [['Volvé a la órbita de Marte', ship.ref === m], ['Aterrizá', false]], go: travel(m) };
    if (!done.load && !done.home) {
      const S = fleet.get(done.twin), fly = S && S.phase !== 'nave';
      if (!done.flag) return { title: 'Dejá tu marca', nova: there && done.story ? 'bandera' : null, steps: [...(there ? [] : [['Volvé a Marte', false]]), ['Plantá la bandera', false]], go: there ? ['Plantar la bandera', plantFlag] : travel(m), note: there ? 'Una baliza de visita: queda en Marte aunque te vayas.' : '' };
      return { title: 'Tu segunda sonda', nova: !S ? 'segunda' : fly ? 'traer' : here0 ? 'mandar' : there ? 'subir' : null, steps: [['Armala y ponele nombre: computadora, Planeta y sondas', !!S], ['Volvé a la órbita de Marte', !!S && (here0 || fly)], [`Mandá ${S ? `a ${S.name}` : 'la sonda'} a una veta`, !!fly], ['Recibí su carga', false]],
        go: !S ? tab('planeta', 'Armar la sonda') : here0 ? fly ? null : tab('planeta', 'Elegir la veta') : there ? ['Despegar ([X])', () => { take(); launch(); refreshInfo(); }] : travel(m), note: fly ? `${S.name}: ${PHASES[S.phase].toLowerCase()}${S.phase === 'espera' ? '' : `, ${fleet.left(S) < 1 / 60 ? 'llegando' : `vuelve en ${hours(fleet.left(S))}`}`}` : S && here0 && S.charge < 1 ? `${S.name} está cargando la batería.` : '' };
    }
    if (!done.home) return { title: 'Primera entrega', nova: done.story ? 'casa' : null, steps: [['Conseguí la carga de Marte', true], ['Llevala a la Luna', false]], go: travel(home), note: 'La base paga la primera entrega con titanio, silicio y nitrógeno.' };
    const D = c.deck, shop = D.items.some((x) => x.kind === 'taller');
    if (done.star) return null;
    if (done.grown && done.upgrade) { // la meta larga
      const list = Object.values(STAGES), k = c.star, s = selected?.kind === 'star' && selected.starIdx !== 0 ? selected : null, near = k >= 4 && !s ? starTarget(nextStar()) : null;
      return { title: 'La primera estrella', steps: [...list.map((x, i) => [`Montá: ${x.name.toLowerCase()}`, i < k]), ['Viajá a otra estrella', false]], go: auto.far ? null : k < 4 ? tab('bodega', 'Ver el motor estelar') : s ? [`Viajar ${con('a', s.name)} ([G])`, () => { take(); engage(); }] : [`Elegir ${near.name}`, () => { setTarget(near); }], note: k < 4 ? 'Se arma en órbita. Fijá una etapa para ver lo que falta. El helio-3 está en la Luna y en los planetas gigantes.' : auto.far ? 'Dormís mientras la nave viaja.' : '' };
    }
    return { title: 'Hacé crecer tu nave', steps: [['Construí un Taller de piezas ([B])', shop || !!done.shop], ['Fabricá placas con metal', !!done.plates], ['Sumá una sala: computadora, Nave, Ampliar', !!done.grown], ['Instalá una mejora: computadora, Depósito', !!done.upgrade]], note: shop ? '' : 'Cuesta 120 kg de metal y 5 de silicio, que sale de fundir sílice.' };
  }
  let nearStar = 0; const nextStar = () => { if (nearStar) return nearStar; let bd = Infinity; for (let i = 1; i < cat.n; i++) { const d = Math.hypot(cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]); if (d > 0.1 && d < bd) { bd = d; nearStar = i; } } return nearStar; };
  /** Lo fijado como objetivo de construcción, siempre a la vista */
  function pinHtml() {
    const b = mode === 'ship' && !tutorial && !rules.explore ? buildOf(done.pin) : null; if (!b) return ''; const c = ship.craft, row = Object.entries(b.cost).map(([r, t]) => [r, c.cargo[r] || 0, t]), miss = row.filter(([, h, t]) => h + 1e-9 < t), kg = (t) => fmt(t * 1000, 0);
    return `<div class="pin2"><b>${miss.length ? 'Falta para' : 'Ya podés hacer'}: ${b.name}</b>${row.map(([r, h, t]) => `<div class="${h + 1e-9 >= t ? 'ok' : ''}"><span>${GOODS[r].name}</span><i><b style="width:${Math.min(100, h / t * 100).toFixed(0)}%"></b></i><em>${h + 1e-9 >= t ? 'listo' : `${kg(h)} de ${kg(t)} kg`}</em></div>`).join('')}</div>`;
  }
  const talkView = new TalkView($('nova'), (talking) => { if (talking) talk.next(); else openOptions(); }, (what, text) => chatDo(what, text)); let calm = 0;
  const critic = new Critic(), voice = new Voice();
  /** Contesta a una opción que elegiste. small: a veces se calla */
  function quip(kind, name, small) { if (rules.explore || prefs.chat === false || chat.open || ordering) return; const t = voice.pick(kind, name, small); if (t) talk.remark(t, 'dato', true); }
  // ------------------------------------------------------------- chat con Nova
  const order = (fn) => { told = ''; ordering = true; try { fn(); } finally { ordering = false; } return keyText(told); }, by = (r) => Object.fromEntries(Object.entries(r).filter(([, t]) => t > 1e-6).map(([g, t]) => [goodName(g), t < 1 ? `${fmt(t * 1000, 0)} kg` : `${fmt(t, 1)} t`]));
  Object.assign(chat, { ask: (b) => call('/api/nova', b), card: () => {
    const c = ship.craft, o = objective(), t = auto.target || (selected !== ship ? selected : null), at = surface.landed ? surface.body : orbit.body, i = tube.info;
    return JSON.stringify({ viaje: rules.explore ? 'exploración libre, sin misión asignada' : 'en misión', lugar: at ? `${surface.landed ? 'en la superficie' : 'en órbita'} ${con('de', at.name)}` : `en vuelo${ship.ref ? `, cerca ${con('de', ship.ref.name)}` : ''}`, haciendo: flightStatus() || 'volando a mano', velocidad: speed(surface.landed ? 0 : ship.fast), astronauta: walk.on ? 'caminando por la nave' : 'sentado en el puesto de pilotaje', destino: t?.name || 'ninguno', falta: auto.target ? etaText() : undefined,
      mision: o ? { titulo: o.title, paso: keyText(o.steps.find(([, ok]) => !ok)?.[0] || o.note || '').replace(/<[^>]*>/g, '') } : undefined, ...(rules.explore ? {} : { combustible: `${fmt(c.fuel, 1)} de ${fmt(c.spec.fuel, 0)} t`, oxigeno: `para ${mins(c.air)}`, casco: `${fmt((1 - c.hurt) * 100, 0)} %`, averias: c.deck.faults.length }), musica: tube.playing ? i.title : sound.radio ? 'la radio' : 'nada', listasGuardadas: (prefs.tube.saved || []).map((x) => x.titulo) });
  } });
  chat.run = makeTools({
    find: findPlaces,
    distance: (t) => { if (!t.upos) return { error: 'Ese lugar no tiene una posición' }; const d = Math.max(0, t.upos.sub(ship.pos, tmp).length() - (t.kind === 'body' ? t.radius : 0)), light = d / 299792.458; return { distancia: dist(d), laLuzTarda: light < 86400 * 700 ? mins(light / 60) : `${fmt(light / 31557600)} años`, viajeConTuMotor: tripTime(t) || undefined, motorEstelar: rules.explore ? undefined : rules.star ? 'listo' : 'sin armar: sin él no se sale del sistema' }; },
    info: (t) => { const f = describe(t, cat), veins = t.kind === 'body' ? fleet.survey.found(t) : []; return { tipo: f.type, descripcion: f.text, datos: Object.fromEntries(f.groups.flatMap(([, rows]) => rows.map(([k, v, x]) => [k, `${v}${x === 'e' ? ' (*)' : x === 'g' ? ' (**)' : ''}`])).slice(0, 24)), sePuedeAterrizar: t.kind === 'body' && canLand(t), ...(veins.length ? { vetas: veins.map((s) => goodName(s.main)) } : {}) }; },
    ship: () => { const c = ship.craft, r = rates(c, fleet.need()), D = c.deck; return { energia: `usa ${fmt(r.load, 0)} de ${fmt(r.supply, 0)} kW`, oxigeno: `para ${mins(c.air)}`, temperatura: `${fmt(c.temp, 0)} °C`, casco: `${fmt((1 - c.hurt) * 100, 0)} %`, combustible: `${fmt(c.fuel, 1)} de ${fmt(c.spec.fuel, 0)} t`, averias: D.faults.map((f) => what(D, f)), maquinas: D.items.filter((m) => MACH[m.kind]?.use).map((m) => `${MACH[m.kind].name}: ${m.mode === 'off' ? 'apagada' : r.why[m.id] || `al ${fmt((r.k[m.id] || 0) * 100, 0)} %`}`), deposito: by(c.cargo), lugarDeposito: `${fmt(c.load, 1)} de ${fmt(c.spec.hold, 0)} t`, moduloDeSonda: by(c.bay) }; },
    probes: () => (tutorial && !done.found ? { error: 'La sonda Chingolo está perdida y sin señal' } : { sondas: fleet.list.map((d) => ({ nombre: d.name, estado: pc.where(d), ...(d.phase !== 'nave' ? { lugar: `${d.site}, ${d.world}` } : {}), carga: by(fleet.bag(d)) })) }),
    controls: () => Object.fromEntries(ACTIONS.flatMap(([, l]) => l.map(([k, t]) => [t, nameOf(keyOf(k))]))),
    /** Por qué no se puede pedir eso ahora, o '' */
    cannot: (a, t) => {
      if (!rules.explore && (tutorial || !done.launch)) return 'Todavía se hace a mano: primero hay que arreglar la nave y hacer el primer despegue'; if (walk.on) return 'Quien pilotea está caminando: tiene que sentarse en el puesto de pilotaje'; if (!pilotOn()) return 'Todavía se vuela a mano: el piloto automático se desbloquea con la primera órbita a mano en Marte';
      if (a === 'despegar') return surface.landed ? '' : 'La nave ya está en vuelo'; if (a === 'aterrizar') return surface.landed ? 'La nave ya está en tierra' : surface.lander ? 'Ya está bajando' : !surface.body || !canLand(surface.body) ? 'No hay cerca un mundo donde se pueda aterrizar: solo la Luna y Marte' : '';
      return !t.upos || t === ship ? 'No es un destino' : (surface.landed ? surface.body : orbit.body) === t ? 'Ya están ahí' : auto.target === t ? 'Ya van para allá' : offMission(t) ? 'Hasta llegar a Marte, la misión fija el destino' : '';
    },
    go: (a, t) => {
      if (a !== 'viajar') { const r = order(landing); return (a === 'despegar' ? !surface.landed : surface.lander || /relieve/.test(r)) ? (a === 'despegar' ? 'Despegamos. Agarrate.' : 'Bajando. Busco un lugar llano.') : r || 'No se pudo'; }
      const time = tripTime(t), r = order(() => { if (setTarget(t) && !auto.target) engage(); }); return auto.target && auto.target.name === selected?.name ? `Rumbo ${con('a', selected.name)}.${time ? ` Son ${time}.` : ''}` : r || 'No se pudo salir';
    },
    stop: () => { if (auto.target) return order(engage); if (surface.lander) return order(landing); return 'No había ningún piloto prendido'; },
    search: async (q, tipo) => (await call('/api/musica', { q, tipo })).list, saved: () => prefs.tube.saved || [], log: () => chat.log,
    play: (link) => { if (!tube.set(link)) return false; if (sound.radio) sound.tune(false); $('tubeLink').value = link; showTube(); return true; },
    keep: (n) => { const { list, video } = prefs.tube; if (!list && !video) return 'No hay música puesta para guardar'; prefs.tube.saved = addFav(prefs.tube.saved, prefs.tube, n); savePrefs(); drawFavs(); return `Guardada como ${n}`; },
    player: (a) => {
      if (!tube.has) return 'No hay ninguna lista puesta'; const go = { pausa: () => { if (tube.playing) tube.pause(); else if (sound.radio) tuneRadio(false); }, seguir: () => { if (!tube.playing) tube.play(); }, siguiente: () => tube.next(), anterior: () => tube.back(), subir: () => tube.turn(20), bajar: () => tube.turn(-20) }[a];
      if (!go) return 'No existe esa acción'; go(); return /subir|bajar/.test(a) ? `Volumen al ${prefs.tube.vol} %` : 'Hecho';
    },
  }, (o) => chat.propose(o));
  const novaTab = () => pc.open && pc.tab === 'nova', chatInput = () => (novaTab() ? $('pc').querySelector('[data-chat]') : talkView.input); // en la pestaña Nova se escribe ahí, no en su recuadro
  /** Abre el chat. No responde mientras Nova habla, ni en escenas o con otra ventana */
  function openChat() { if (chat.open || mode !== 'ship' || crashing || tour || halted() || watch || pc.box || talk.on || !talkView.on) return; chat.open = true; late = ''; chat.tab = novaTab(); for (const k in keys) keys[k] = false; letGo(); if (chat.tab) pc.draw(true); else talkView.chat(chat, nameOf(keyOf('KeyY'))); chatInput()?.focus({ preventScroll: true }); }
  function closeChat() { if (!chat.open) return; chat.open = false; talkView.chat(null); talkView.input.blur(); if (pc.open) $('pc').focus({ preventScroll: true }); grab(); }
  async function chatDo(kind, text = '', id) {
    if (kind === 'borrar') { chat.load(); return save(); }
    if (kind === 'copiar' && id !== undefined) { const m = chat.log[id]; if (m?.link) try { await navigator.clipboard.writeText(m.link); pc.copied = +id; setTimeout(() => { pc.copied = null; }, 2000); } catch { hint('El navegador no dejó copiar el enlace', 4000); } return; }
    if (kind === 'copiar') { const link = chat.link; if (!link) return; const b = talkView.form.querySelector('[data-do="copiar"]'); try { await navigator.clipboard.writeText(link); b.textContent = 'Copiado'; } catch { b.textContent = 'No se pudo'; } return; }
    if (kind === 'si') { sound.play('tap'); chat.accept(); save(); return chatNext(); } if (kind === 'no') { chat.reject(); return chatNext(); } if (chat.busy) { chat.wait(text); return; } if (!text.trim()) return novaTab() ? undefined : closeChat();
    talkView.input.value = ''; const sent = chat.send(text); if (!chat.tab) closeChat(); const r = await sent; if (r === null) return; if (!chat.open) late = chat.offer ? `${r} Abrí el chat con [Ñ] para contestarme.` : r; save(); chatNext(); // en el recuadro flotante, enviar lo cierra y volvés a jugar; en la pestaña Nova se queda
  }
  let late = ''; // respuesta que llegó con el chat cerrado y todavía no dijo
  const chatNext = () => { const t = chat.take(); if (t) chatDo('enviar', t); };
  // Con el chat abierto, el teclado es suyo: el juego no recibe ninguna tecla
  addEventListener('keydown', (e) => {
    if (!chat.open || $('opts').open || $('help').open || $('binds').open || /^(F\d+|Media)/.test(e.code) || /^Media/.test(e.key)) return; const I = chatInput(); if (!I) return; const inside = document.activeElement === I, button = document.activeElement?.closest?.('#nova button, #pc button'); e.stopImmediatePropagation();
    if (e.code === 'Escape') { e.preventDefault(); const tab = chat.tab; closeChat(); if (tab) setPc(false); return; } if (e.ctrlKey && e.code === 'KeyC' && chat.link && !String(getSelection()) && I.selectionStart === I.selectionEnd) { e.preventDefault(); return chatDo('copiar'); }
    if (!e.ctrlKey && !e.altKey && !e.repeat && chat.offer && !I.value && translate(e.code) === 'KeyY') { e.preventDefault(); return chatDo('si'); }
    if (inside && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!e.repeat) I.form.requestSubmit(); return; } // no depende de que el navegador envíe solo el formulario
    if (!inside && !(button && ['Enter', 'Space', 'Tab'].includes(e.code)) && !e.ctrlKey && (e.key.length === 1 || e.code === 'Enter')) I.focus({ preventScroll: true });
  }, true);
  /** Nova: siempre a la vista. Habla cuando no hay un peligro ni una pantalla abierta, y cuenta algo de cada lugar nuevo */
  function speak(dt) {
    if (crashing) { const t = prepared === true && crash.LINES.find(([a, b]) => introT > a && introT < b)?.[2] || ''; talkView.show(!!t, t, false, false); return talkView.update(dt); }
    if (chat.open && (mode !== 'ship' || crashing || chat.tab !== novaTab())) closeChat(); if (!chat.open && novaTab()) openChat(); voice.update(dt); const on = (mode === 'ship' || mode === 'free') && !tour && !(pc.open && pc.tab === 'video' && tube.active && tube.ready), inTab = novaTab(), danger = !$('alert').hidden, mood = danger ? 'alerta' : tube.playing || tube.changing || sound.radio ? 'musica' : ''; talkView.chat(chat.open && !inTab ? chat : null, nameOf(keyOf('KeyY'))); talkView.busy = chat.busy; // sigue pensando aunque cierres el chat
    if (chat.open) { calm = 0; if (!on) closeChat(); talkView.show(on, inTab ? '' : chat.text, false, false, mood); return talkView.update(dt); } // la historia espera a que cierres el chat
    if (late && mode === 'ship' && talk.remark(late, 'chat')) late = ''; // si está en medio de una guía, espera
    if (mode !== 'ship' || (rules.explore && !talk.now)) { talkView.show(on, '', false, false, mood); return talkView.update(dt); }
    if (mood === 'musica') { const s = tube.playing ? tube.info.title || 'video' : sound.radio && !tube.changing ? sound.dialNow.track || 'radio' : critic.song, line_ = critic.update(dt, s, !chat.busy && !talk.on && !halted() && !pc.box && prefs.chat !== false); if (line_) talk.remark(line_); } else if (!danger) critic.update(dt, '');
    const hush = halted() || !!pc.box || !!watch || danger || $('help').open || $('binds').open; talk.update(dt, hush); talkView.show(on, hush ? '' : talk.now?.text || '', talk.queue.length > 0, !pc.open, mood); talkView.update(dt);
    calm = hush || chat.busy || pc.open || talk.on || tutorial || (done.bot > 0 && !done.robot) ? 0 : calm + dt; if (calm < 5 || prefs.facts === false) return; calm = 0;
    const b = surface.landed ? surface.body : orbit.body && orbit.settled ? orbit.body : null; if (!b) return;
    if (b.system === sol) talk.say(`dato-${b.id}`, 'dato', FACTS[b.id]); else talk.say(`luz-${b.system.idx}`, 'dato', `La luz del Sol que ves desde acá salió hace ${fmt(b.system.origin.toLy(tmp).length(), 0)} años.`);
  }
  let missionKey = '', missionGo = null;
  /** Lista corta: lo hecho en un renglón, el paso actual y los dos que siguen */
  function stepList(steps, now) {
    const li = (c, t) => `<li class="${c}">${t}</li>`, done = steps.filter(([, ok]) => ok), rest = steps.filter(([, ok], i) => !ok && i !== now);
    return (done.length > 1 ? li('done', `${done.length} de ${steps.length} pasos listos`) : done.map(([t]) => li('done', t)).join('')) + (now >= 0 ? li('now', steps[now][0]) : '') + rest.slice(0, 2).map(([t]) => li('', t)).join('') + (rest.length > 2 ? li('more', `y ${rest.length - 2} más`) : '');
  }
  function drawMission() {
    const o = mode === 'ship' || (mode === 'free' && tutorial && !tour) ? objective() : null; missionGo = o?.go?.[1] || null; if (mode === 'ship' && o?.nova) for (const id of [].concat(o.nova)) talk.say(id, id === 'mando' ? 'orden' : 'guia');
    const now = o ? o.steps.findIndex(([, ok]) => !ok) : -1, busy = o && !o.go && (auto.target || rising || surface.lift > 0 || surface.lander || orbit.body) ? flightStatus() : '';
    const html = keyText(o ? `<strong>${o.title}${o.count ? ` <small>${o.count}</small>` : ''}</strong>${o.steps.length ? `<ol>${stepList(o.steps, now)}</ol>` : ''}${o.note || busy ? `<p>${o.note || busy}</p>` : ''}${o.go ? `<button>${o.go[0]}${/\(\[\w+\]\)$/.test(o.go[0]) ? '' : ' ([Y])'}</button>` : ''}` : '') + pinHtml();
    if (html === missionKey || missionHeld) return;
    const focused = $('mission').contains(document.activeElement);
    missionKey = html; $('mission').innerHTML = html; $('mission').hidden = !html; if (focused) $('mission').querySelector('button')?.focus({ preventScroll: true });
  }
  let missionHeld = false;
  $('mission').onpointerdown = () => { missionHeld = true; }; addEventListener('pointerup', () => setTimeout(() => { missionHeld = false; }, 0));
  $('mission').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (e.detail) b.blur(); missionGo?.(); };

  /** Viajes fuera de alcance: días o años */
  const long = (m) => (m < 1440 * 700 ? mins(m) : `${fmt(m / 525960, 0)} años`);
  const etaText = () => (auto.eta > 5400 ? `${fmt(auto.eta / 3600, 1)} h` : auto.eta > 90 ? `${Math.round(auto.eta / 60)} min` : `${Math.max(1, Math.round(auto.eta || 1))} s`);
  /** Qué está haciendo la nave, en dos o tres palabras */
  function flightStatus() {
    if (crashing) return introT < crash.HIT ? 'Bajando a la Luna' : 'Sin motor';
    if (mode === 'cine') return introT < intro.IGNITION ? 'Listos para despegar' : 'Despegue';
    if (paused) return 'En pausa';
    if (surface.landed) return surface.landed.water ? 'Sobre el agua' : 'En tierra';
    if (surface.lander) return 'Descenso automático';
    if (training()) return manual.phase === 'freno' ? 'Freno de seguridad' : manual.phase === 'espera' ? 'Quieta: ponete en órbita' : 'Órbita a mano';
    if (pinned && mode === 'ship') return 'Motor fijo';
    if (orbit.body) return orbit.settled ? 'En órbita' : 'Entrando en órbita';
    if (auto.target) return `Piloto automático, ${etaText()}`;
    if (surface.lift > 0 || rising) return 'Subiendo a la órbita';
    return mode !== 'ship' ? 'Detenida mientras mirás el mapa' : keys.KeyS ? 'Frenando' : keys.KeyW ? 'Acelerando' : ship.speed > 0.001 ? 'Por inercia' : 'Detenida';
  }
  /** ¿Alcanza para volver a la Luna? Si vas a otro lado, o estás en casa con un destino marcado, cuenta la ida y la vuelta */
  let wasLow = false;
  function backHome() {
    if (auto.far || (ship.ref?.system || active) !== sol) return null; const h = ship.ref === home && !auto.target, via = auto.target || (h ? selected : null), to = via && via !== home && via.system === home.system ? via : null;
    if (h && !to) return null;
    const gap = (a, b, t) => Math.max(1, a.sub(b, tmp).length() - orbitRadius(t));
    const r = range(ship.craft, to ? [gap(ship.pos, to.upos, to), gap(to.upos, home.upos, home)] : [gap(ship.pos, home.upos, home)], rules.drive, surface.landed || orbit.body ? 0 : ship.speed || 0);
    return { ok: r.ok, name: to ? `Ir ${con('a', to.name)} y volver` : 'Volver a la Luna', text: r.ok ? `alcanza (${fmt(r.fuel, 1)} t, ${mins(r.minutes)})` : `no alcanza el ${r.lack}` };
  }
  function startIntro(watch = true, armed = false) {
    skipOutside = armed; auto.stop(); trip = null; rising = false;
    mode = 'cine'; introT = 0; line = ''; prepared = 0; film = watch;
    if (armed && atHome()) site = { name: site?.name || 'Luna', dir: surface.landed.p.clone().normalize().toArray() }; // despega de donde está
    site ||= pickSite();
    terrain.load(home).catch(() => {});
    lines = intro.captions(ship.hull.name, new Date().toLocaleDateString('es-AR', { dateStyle: 'long' }), site.name, armed && !!done.story);
    document.body.dataset.screen = 'cine';
    $('cine').hidden = false; $('skip').hidden = true; // no hay nada que saltar hasta que empiece la película
    placeIntro(0); fade(1);
  }
  // Llegada a la Luna con el motor roto: así empieza la historia
  let crashing = false, alarmT = 0, bumps = 0, route = null;
  function startCrash() {
    auto.stop(); trip = null; rising = false; mode = 'cine'; introT = 0; line = ''; prepared = 0; film = true; crashing = true; route = null; bumps = 0; alarmT = 0; site = null;
    terrain.load(home).catch(() => {}); document.body.dataset.screen = 'cine'; $('cine').hidden = false; $('skip').hidden = true; site = pickSite(); placeIntro(0); fade(1);
  }
  function placeCrash(t) {
    const up = new THREE.Vector3(...site.dir).applyQuaternion(home.quat), r0 = home.radius + (home.relief ? home.relief.ground(...site.dir) : 0) + surface.legs, sun = sol.star.upos.sub(home.upos, new THREE.Vector3()).normalize();
    route ||= crash.clearing(up, r0, sun, (d) => { const v = inBody(home, d.clone()); return home.radius + home.relief.ground(v.x, v.y, v.z) + surface.legs; });
    const p = crash.pose(t, up, r0, sun, route); surface.reset(); orbit.stop(); freed = null; surface.alt = crash.high(t) + route(t); surface.gear = 1 - smooth(0.05, 0.6, surface.alt);
    ship.place(home, p.rel); ship.quat.copy(p.quat); ship.body.copy(p.quat); ship.level = null; ship.roll = 0; ship.warp = 1; ship.power = p.power; ship.brake = p.brake; ship.shake = ship.calm ? 0 : p.shake; ship.view = 'cockpit'; ship.shot = null; return p;
  }
  function stepCrash(dt) {
    if (prepared !== true) {
      prepared += dt; fade(1); if (!route && home.relief) { site = crash.wreck(site, home.radius, (x, y, z) => home.relief.ground(x, y, z)); placeCrash(0); } else if (route) placeCrash(0);
      if (prepared > 0.6 && line !== 'wait') { line = 'wait'; $('caption').textContent = 'Acercándose a la Luna…'; $('caption').style.opacity = 1; }
      if (!home.relief) { if (home.noRelief || prepared > 60) endCrash(); return; }
      if (!(terrain.body === home && terrain.settled && prepared > 0.6) && prepared < 25) return;
      prepared = true; line = ''; $('caption').style.opacity = 0; $('skip').hidden = false; $('skip').focus();
    }
    introT += dt; if (introT >= crash.END) return endCrash();
    const c = ship.craft; c.fuel = c.spec.fuel * (introT < crash.HIT ? 0.62 : Math.max(0, 0.62 - (introT - crash.HIT) * 0.07)); // el tanque se vacía por el golpe
    const was = ship.rel.clone(), p = placeCrash(introT); ship.speed = Math.min(2.4, was.distanceTo(ship.rel) / Math.max(dt, 1e-3)); fade(p.fade);
    if ((bumps === 0 && introT > crash.HIT) || (bumps === 1 && introT > crash.TOUCH)) { ship.jolt = bumps ? 0.05 : 0.035; bumps++; sound.play('hit'); }
    if (introT > crash.HIT + 0.8 && introT < crash.TOUCH && introT > alarmT) { alarmT = introT + 1.4; sound.play('alarm'); }
  }
  /** Despierta a pie, en la nave ya quieta. La imagen vuelve de a poco */
  function endCrash() {
    crashing = false; ship.craft.strip(); starter(); ship.showParts(); $('caption').classList.remove('wait'); $('caption').style.opacity = 0; $('cine').hidden = true; $('skip').blur(); ship.shake = ship.jolt = ship.speed = 0; ship.shot = null; ship.view = prefs.view; document.body.dataset.view = prefs.view;
    parkOnPad(); enter(); setMode('ship'); $('fade').style.transition = 'opacity 2.6s ease-in'; requestAnimationFrame(() => fade(0)); setTimeout(() => { $('fade').style.transition = ''; }, 2800); save();
  }
  function endIntro(skipped) {
    if (mode !== 'cine') return; if (crashing) return endCrash();
    if (skipped) placeIntro(intro.DURATION);
    $('caption').classList.remove('wait');
    $('cine').hidden = true; $('caption').style.opacity = 0; $('skip').blur(); fade(0);
    ship.shake = 0; ship.shot = null; ship.view = prefs.view; document.body.dataset.view = prefs.view;
    if (film) { orbit.start(ship, home); orbit.look = false; if (!rules.explore) done.launch = true; }
    prefs.introSeen = true; savePrefs();
    setMode('ship'); save(); if (film && !pilotOn() && !done.story) hint('Estás en órbita de la Luna. El mouse mueve la cabeza y, si sostenés el clic, gira la nave. [R] apunta a Marte y [W] acelera; dos toques lo dejan fijo', 10000);
  }
  let skipOutside = false;
  function stepIntro(dt) {
    if (crashing) return stepCrash(dt);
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
    ship.warp = 1; ship.speed = introT < intro.IGNITION ? 0 : Math.min(before.distanceTo(ship.rel) / Math.max(dt, 1e-3), 1.5 * smooth(intro.IGNITION, intro.IGNITION + 32, introT)); // hasta la velocidad orbital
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
  const cursor = new Cursor(() => locked() && (!flying()));
  // Sentado, el mouse mueve la cabeza; con el botón apretado (se elige en Ajustes) gira la nave y la vista vuelve al frente
  // Un clic corto es solo un clic: para girar hay que sostenerlo, y en tierra o con el descenso automático no gira
  const steady = new Steady(), HOLD_MS = 240; let steering = false, touched = false, pressed = 0; const letHelm = () => { steering = false; pressed = 0; };
  const canTurn = () => !surface.landed && !surface.lander && !(surface.lift > 0);
  const helmHold = () => { if (!canTurn()) steering = false; else if (pressed && !steering && performance.now() - pressed > HOLD_MS) steering = true; };
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); if (e.button === prefs.steer && !touched) pressed = performance.now(); });
  addEventListener('mouseup', (e) => { if (e.button === prefs.steer) letHelm(); }); addEventListener('blur', letHelm); addEventListener('pointercancel', letHelm);
  document.addEventListener('pointerlockchange', () => { steady.reset(performance.now()); if (locked()) { freeing = false; return; } letHelm();
    if (!freeing && performance.now() - wideT > 1500 && mode === 'ship' && document.hasFocus() && !chat.open && !menus() && !$('help').open && !$('binds').open && !$('opts').open) { lostT = performance.now(); escape(); } freeing = false; }); // el navegador soltó el mouse con Esc: cuenta como apretar Esc
  let lostT = -1e9, wideT = -1e9; addEventListener('keydown', (e) => { if (e.code === 'Escape' && performance.now() - lostT < 400) { e.preventDefault(); e.stopImmediatePropagation(); } else if (e.code === 'Escape' && !waiting) { const d = document.querySelector('dialog[open]'); if (d) { e.preventDefault(); e.stopImmediatePropagation(); d.close(); } } }, true);
  for (const id of ['help', 'binds', 'opts']) $(id).addEventListener('close', () => grab());
  // Pantalla completa: entra con el primer clic y F11 la abre o la cierra. Ahí Esc queda para el juego: abre las opciones sin soltar el mouse
  const wide = () => !!document.fullscreenElement; let wideAsked = !prefs.full;
  document.addEventListener('fullscreenchange', () => { wideT = performance.now(); if (!wide() && !flying()) letGo(); grab(); }); // al cambiar de tamaño el navegador puede soltar el mouse
  function fullscreen(on) { if (on === wide()) return; wideT = performance.now(); if (!on) return document.exitFullscreen().catch(() => {}); document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => {}); }
  addEventListener('click', () => { if (!wideAsked) { wideAsked = true; fullscreen(true); } }, true);
  if (dev) { // F12 (o el cartel) prende y apaga la construcción libre
    const tag = document.body.appendChild(document.createElement('button'));
    tag.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;padding:4px 10px;font:600 12px monospace;border:1px solid currentColor;border-radius:4px;background:#000a;cursor:pointer';
    const show = () => { tag.textContent = `DEV · F12 construcción libre: ${creative.on ? 'SÍ' : 'no'}`; tag.style.color = creative.on ? '#7dffa0' : '#aab'; };
    const toggle = () => { creative.on = !creative.on; show(); hint(creative.on ? 'Construcción libre: todo sin costo' : 'Construcción normal', 2500); if (menus()) pc.draw(true); };
    tag.onclick = () => { toggle(); tag.blur(); }; show();
    addEventListener('keydown', (e) => { if (e.code !== 'F12') return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) toggle(); }, true);
  }
  addEventListener('keydown', (e) => { if (e.code !== 'F11') return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { wideAsked = true; fullscreen(!wide()); } }, true);
  $('full').checked = prefs.full; $('full').onchange = (e) => { prefs.full = e.target.checked; wideAsked = true; e.target.blur(); savePrefs(); fullscreen(prefs.full); };
  const helming = () => mode === 'ship' && steering && !walk.on && !menus() && !watch && !pc.outside && !auto.target;
  const gaze = () => mode === 'ship' && !walk.on && !helming();
  const turned = () => Math.abs(ship.gaze.yaw) + Math.abs(ship.gaze.pitch) > 0.05;
  const turn = (dx, dy) => {
    if (mode === 'menu' || mode === 'cine') return;
    dx *= prefs.mouse; dy *= prefs.mouse * (prefs.invert && mode === 'ship' ? -1 : 1);
    if (mode === 'ship') { if (watch || pc.outside) return pc.rotate(dx, dy); if (menus()) return; if (walk.on) return walk.look(dx, dy); if (!helming()) return ship.glance(dx * 0.0025, dy * 0.0025); ship.steer(dx * 0.0022, dy * 0.0022); if (Math.hypot(dx, dy) > 2) aligning = false; }
    else free.rotate(dx * 0.005, dy * 0.005);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (chat.open) closeChat(); document.activeElement?.blur();
    touched = false; if (e.button === 0 && mode === 'ship' && !menus() && !watch && !pc.outside && indoors() && !(walk.on && walk.tool)) { // una pantalla de la cabina: la que está en la mira, o donde va el cursor
      const t = Math.tan(camera.fov * Math.PI / 360), free = locked() ? [0, 0] : [(e.clientX / innerWidth * 2 - 1) * t * camera.aspect, (1 - e.clientY / innerHeight * 2) * t], h = interior.hit(_eye.fromArray(walk.on ? walk.eye(ship.calm) : interior.seat.toArray()), new THREE.Vector3(...free, -1).normalize().applyQuaternion(_gaze)); if (h) { touched = true; touchPad(h); if (locked()) return; }
    }
    drag = { x: e.clientX, y: e.clientY, moved: 0 }; if (e.pointerType !== 'mouse' && !touched) pressed = performance.now(); // con el dedo, arrastrar gira la nave
    if (mode === 'ship' && walk.on && !menus() && !watch) { if (e.button === 2) astro.cancel(); else if (e.button === 0 && walk.tool) astro.click(); }
    if (pc.box) return showBox(null);
    if (mode === 'ship' && !pc.open && !watch && e.pointerType === 'mouse') {
      // Si el navegador no permite capturar el puntero, arrastrar funciona igual.
      try { if (!locked()) lock(canvas).catch(() => { noLock = true; }); } catch { noLock = true; }
    } else if (!locked()) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => {
    if (locked() && !cursor.on) { const m = steady.filter(e.movementX, e.movementY, performance.now()); return m && turn(...m); }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    turn(dx, dy);
  });
  addEventListener('pointerup', (e) => {
    if (drag && drag.moved < 5 && mode === 'free' && e.target === canvas) { const t = pick(e.clientX, e.clientY, 9); if (t) tap(t); }
    drag = null; if (e.pointerType !== 'mouse') letHelm();
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = clamp(e.deltaY / 100, -4, 4);
    if (mode === 'free') free.zoom(s);
    else if (mode === 'ship' && watch) chase = clamp(chase * Math.exp(s * 0.15), 0.4, 6);
    else if (mode === 'ship' && walk.on) { if (Math.abs(e.deltaY) > 20) astro.wheel(Math.sign(s)); }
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
    if (level !== 6) for (const n of novas.list) if (n.m < 6) consider(n, n.upos.sub(cam, new THREE.Vector3()), Math.max(n.px, 8));
    if (far?.kind === 'nova') return far;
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
      if (b.kind === 'star' && b.parent && b !== selected && b.orbit.a / b.dist / pixAngle < 14) continue;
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
      if (p.i === active?.idx || cat.twin.has(p.i) || (level === 3 && cat.exo[p.i]) || (m > 2.2 && (d > 14 || (D < 0.5 && m > 6)) && !(D > 100 && cat.mag[p.i] < -4))) continue;
      p.t ||= starTarget(p.i);
      items.push({ target: p.t, name: cat.names[p.i], cls: m > 1 ? 'star far' : 'star', view: tmp.clone().multiplyScalar(LY), pri: 200 - m * 5 });
    }
    if (level < 5) for (const n of novas.list) if (n.m < 3 || level === 4) items.push({ target: n, name: n.name, cls: 'star', level: 4, view: n.upos.sub(cam, new THREE.Vector3()), pri: 640 });
    if (level === 4) for (const i of [...dead, ...blues]) if (cat.compact.has(i) || Math.hypot(cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]) > 2000) { const t = starTarget(i); items.push({ target: t, name: t.name, cls: 'star', level: 4, view: t.upos.sub(cam, new THREE.Vector3()), pri: 420 }); }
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
    if (mode === 'free' && !tour && level < 5) items.push({ target: ship, name: 'Tu nave', cls: 'ship', view: ship.mesh.position.clone(), pri: 250 });
    const v0 = mode === 'ship' ? orbit.body : world, veins = v0 && v0.kind === 'body' && !surface.landed && !watch && !tour ? fleet.survey.found(v0) : [];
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
    if (rules.explore && dt) return industry(dt * work() / 3600);
    if (tutorial && done.heard && !done.found && dt) { done.eta -= dt; if (done.eta <= 0) { done.found = true; sound.play('place'); hint('La Chingolo está a bordo', 5000); save(); } }
    if (tutorial && dt && ship.craft.wait > 0) unload(ship.craft, dt * work() / 3600); // el resto de las máquinas espera a que la nave esté lista
    if (!out || !dt) return;
    if (done.story && surface.landed && surface.body === dest && done.probe && !done.robot) { // el Ñandú espera cerca de donde bajes
      const L = surface.landed, dir = L.p.clone().normalize(); if (!done.nandu || dir.angleTo(tmp.set(...done.nandu.dir)) * dest.radius > 0.4) { done.nandu = { dir: dir.toArray(), f: new THREE.Vector3(0, 0, -1).applyQuaternion(L.q).toArray() }; save(); }
      if (done.bot > 0) { done.bot += dt; if (done.bot > TRIP) { done.robot = true; sound.play('place'); hint('El Ñandú está a bordo', 5000); refreshInfo(); save(); } }
    } else if (done.bot > 0 && !done.robot) done.bot = 0;
    const sec = dt * work();
    if (asleep()) return industry(sec / 3600); // entre estrellas van en las cápsulas: no se respira
    if (!done.star && orbit.body && orbit.body.system !== sol) { done.star = true; hint(`Llegaste a ${orbit.body.system.star.name}, tu primera estrella. Hay mundos nuevos para tus sondas`, 14000); save(); }
    if (!atHome()) { c.breathe(sec); if (!surface.landed) c.o2 = Math.max(0, c.o2 - c.spec.o2 * LEAK * dt * c.deck.faults.filter((f) => f.kind === 'brecha').length); }
    industry(sec / 3600);
    if (mode === 'ship' && done.wired && broken(c.deck, done.shop) && flight() && !training() && !surface.lander && !(surface.lift > 0) && !rising) {
      const f = wear(c, dt); if (f) { const S = FAULTS[f.kind]; hint(`${what(c.deck, f)}. ${S.text}. ${walk.on ? 'Seguí la marca para arreglarlo' : 'Levantate ([F]) y seguí la marca'}`, 10000); save(); }
    }
    if (surface.landed && surface.body === dest) done.mars = true;
    if (done.flag && !done.twin && fleet.list.length > 1) done.twin = fleet.list[1].id; // ya habías construido otra
    if (!done.shop && c.deck.items.some((x) => x.kind === 'taller')) done.shop = true; if (!done.plates && c.cargo.placas > 0.01) done.plates = true;
    if (atHome() && done.load && !done.home) { // la base se queda con lo que trajo la segunda sonda y lo paga
      let t = 0; for (const r in done.haul) for (const box of [c.bay, c.cargo]) { const n = Math.min(done.haul[r], box[r] || 0); if (n > 0) { t += n; done.haul[r] -= n; box[r] -= n; if (box[r] < 1e-6) delete box[r]; } }
      done.home = done.nitro = true; const ti = c.store('titanio', 0.2), si = c.store('silicio', 0.15), ni = c.store('nitrogeno', 0.05); hint(`Primera entrega${t > 0.001 ? `: dejaste ${fmt(t * 1000, 0)} kg` : ''}. La base te pagó con ${fmt(ti * 1000, 0)} kg de titanio, ${fmt(si * 1000, 0)} de silicio y ${fmt(ni * 1000, 0)} de nitrógeno: lo que pide una Benteveo`, 10000); save();
    }
    if (atHome() && done.home && !done.nitro) { done.nitro = true; if (c.store('nitrogeno', 0.05) > 0) { hint('La base te mandó 50 kg de nitrógeno: lo que pide una sonda Benteveo', 8000); save(); } } // entregas hechas antes de que se pagara
    if (!c.o2) return rescue('Te quedaste sin oxígeno. El equipo de rescate te llevó a la Luna y perdiste la carga');
    if (sceneT > alarm && !surface.landed && !training() && (c.o2 < c.spec.o2 * 0.15 || !c.fuel)) { alarm = sceneT + 25; hint(!c.fuel ? 'Sin combustible: vas a la deriva. Podés pedir rescate desde la computadora ([M])' : `Queda oxígeno para ${mins(c.air)}`, 7000); }
  }
  const asleep = () => auto.far && ship.warp > 600;
  // ------------------------------------------------------------- rocas en el camino
  /** Solo en viaje y lejos de los mundos */
  const rocking = () => !rules.explore && !tutorial && !tour && (mode === 'ship' || mode === 'free') && !surface.landed && !surface.lander && !(surface.lift > 0) && !rising && !orbit.body && !hold && !asleep() && ship.speed > 2 && clearance > 4000;
  let spokeRock = 0, tipFor = 0, tip = '', beep = 0, met = 0;
  /** Hacia dónde esquivar a mano: se decide una vez por roca */
  function dodgeTip() {
    const t = rocks.threat; if (!t) return ''; if (walk.on) return 'Sentate a pilotar o te choca'; if (t.id !== tipFor) { tipFor = t.id; const ax = [['a la derecha: [D]', 1, 0], ['a la izquierda: [A]', -1, 0], ['hacia arriba: [Espacio]', 0, 1], ['hacia abajo: [C]', 0, -1]].map(([s, x, y]) => [s, new THREE.Vector3(x, y, 0).applyQuaternion(ship.quat)]), best = rocks.way(ax.map((a) => a[1])); tip = keyText(`Movete ${ax.find((a) => a[1] === best)[0]}`); } return tip;
  }
  function dodge(dt, input) {
    const on = rocking(), can = !!auto.target && ship.craft.fuel > 0, side = _side.set((input.KeyD ? 1 : 0) - (input.KeyA ? 1 : 0), (input.Space ? 1 : 0) - (input.KeyC ? 1 : 0), 0).applyQuaternion(ship.quat), au = ship.pos.sub(sol.star.upos, tmp).length() / AU;
    rocks.update(dt, { on, clear: mode === 'cine' || !!surface.landed || rules.explore, dir: on ? _dir.copy(ship.vel).normalize() : null, size: ship.radius * 1000, auto: can, side: can || !ship.craft.fuel ? null : side, nose: !can && input.KeyW ? _nose.set(0, 0, -1).applyQuaternion(ship.quat) : null, often: active === sol && au > 2.1 && au < 3.3 ? 2 : 1 }); // en el cinturón de asteroides, el doble
    if (rocks.esc) ship.craft.burn(0.4 * dt);
    const t = rocks.threat, ahead = () => rocks.list.filter((r) => rocks.hits(r)).length; if (t && !halted()) { beep -= dt; if (beep <= 0) { beep = can ? 1e9 : rocks.time(t) < 5 ? 0.5 : 1.2; sound.play('alarm'); } } else if (!t) beep = 0;
    for (const [what_, a, r] of rocks.events.splice(0)) {
      if (what_ === 'ruta' && a > 20) { const n = ahead(); onMap(n > 1 ? `Veo ${n} rocas en la ruta. ${can ? 'Ya marqué los desvíos.' : 'Te marco por dónde pasar.'}` : `Hay una roca en la ruta, a ${Math.round(a)} segundos. ${can ? 'Ya marqué el desvío.' : 'Te marco por dónde pasar.'}`, spokeRock++ < 2); }
      if (what_ === 'nueva' && rocks.threat && met < 2) { met++; hint(can ? 'Una roca viene de frente. El piloto automático la esquiva solo' : `Una roca viene de frente: corré la nave con ${walk.on ? 'los mandos, sentado' : '[A] [D] [Espacio] [C]'}`, 6000); }
      if (what_ === 'esquivada' && !can) hint(`La esquivaste por ${fmt(Math.max(1, a), 0)} m`, 3000);
      if (what_ === 'choque') {
        ship.jolt = 0.012 + 0.03 * a; sound.play('hit'); rockView.burst(rocks.off(r).setLength(ship.radius * 500).addScaledVector(r.a, ship.radius * 1700), r.a, r.r * 0.5, a); const c = ship.craft, l = strike(c, a); if (!surface.landed) ship.vel.multiplyScalar(1 - 0.02 * a);
        if (c.hurt >= 1) { rocks.reset(); return rescue('La nave no aguantó el golpe. El equipo de rescate te llevó a la Luna y perdiste la carga'); }
        hint(`Chocaste una roca. Casco al ${fmt((1 - c.hurt) * 100, 0)} %${l.length ? ` · ${l.map((f) => what(c.deck, f)).join(' y ')}. ${walk.on ? 'Seguí la marca para arreglarlo' : 'Levantate ([F]) y seguí la marca'}` : '. Se repara desde la computadora ([M])'}`, 10000); save();
      }
    }
  }
  const _side = new THREE.Vector3(), _dir = new THREE.Vector3(), _nose = new THREE.Vector3(), _lean = new THREE.Vector3(), _bank = new THREE.Vector3();
  /** Al acercarse a un mundo, el piloto automático toma la nave y la pone en órbita. Si salís a mano hacia abajo, avisa */
  function approach() {
    const b = ship.ref; if (guard.flee) return; if (!b || orbit.body || surface.landed || surface.lander || surface.lift > 0) return;
    if (rising) {
      rising = false;
      if (!auto.target && canLand(b) && (pilotOn() || b !== dest) && !(mode === 'ship' && (keys.KeyW || keys.KeyS))) { orbit.start(ship, b); hint(`Subiendo a la órbita ${con('de', b.name)} · [W] para volar a mano`, 5000); return refreshInfo(); }
    }
    const r = ship.rel.length(), low = limitRadius(b), first = !pilotOn() && b === dest; // first: la órbita con la que se aprende
    if (freed && (freed !== b || r > orbitRadius(b) * 1.9)) freed = null;
    if (hold && (hold !== b || auto.target || !manual.inside(ship, b, 1.08))) { hold = null; manual.reset(); refreshInfo(); }
    if (hold) return;
    const mine = auto.target === b, down = ship.vel.dot(ship.rel) < 0, byHand = b.kind === 'body' && (pilotOn() || first) && canInsert(ship, b);
    if (byHand && !auto.target && manual.inside(ship, b) && (first ? surface.alt > 25 : (freed !== b && down) || (low && r < low + (orbitRadius(b) - low) * 0.1))) {
      hold = b; manual.reset('freno'); aligning = pinned = false; freed = null; rest = true; if (selected !== b) select(b); refreshInfo();
      return hint(`Muy cerca ${con('de', b.name)}: la nave frena sola`, 6000);
    }
    if (first) return;
    if (r < captureRadius(b) && (mine || (!auto.target && !byHand && !hazardOf(b) && ((freed !== b && down) || (low && idle > 4))))) {
      if (mine) auto.stop();
      aligning = false; freed = null; rest = true; orbit.start(ship, b); refreshInfo();
      return hint(`El piloto automático te pone en órbita ${con('de', b.name)}`, 5000);
    }
    if (low && !auto.target) { // cayendo hacia un mundo peligroso, o ya casi en el límite
      const near = (r - low) / (orbitRadius(b) - low);
      if (near < 0.25 || (near < 0.75 && ship.vel.dot(ship.rel) < -0.02 * r * ship.vel.length())) dangerT = sceneT + 1.2;
    }
  }
  /** Alerta roja: solo volando a mano */
  const danger = () => (sceneT < dangerT && mode === 'ship' && ship.ref && !auto.target && !orbit.body && !surface.landed && !hold ? ship.ref.name : '');

  let day = 0, clearance = 1000, last = performance.now(), hudT = 0;

  /** Segundos simulados por segundo: siempre 1, salvo el control del Mapa y del modo de pruebas */
  const cruising = () => !!(auto.target || orbit.body || rising); // la nave se maneja sola: sigue aunque mires el mapa
  const flight = () => !tour && !surface.landed && (mode === 'ship' || (mode === 'free' && cruising()));
  const pace = () => (flight() && !rules.explore ? Math.min(rate, 1) : rate);
  /** A qué ritmo van máquinas, sondas y oxígeno */
  const work = () => (slow && orbit.body?.id === fleet.get(slow)?.body ? 10 : rules.explore && !surface.landed && !(orbit.body && orbit.settled) ? Math.max(1, rate) : Math.max(WORK, rate));
  const workJd = () => jd + worked / 24;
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
  let siren = 0; /** Astros que hay que vigilar */ const menaces = (sys) => [...(sys ? sys.bodies.filter((b) => b.kind === 'star') : []), ...novas.list];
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
    const alarm = guard.update(ship, menaces(sys), dt > 0 && !auto.target && !orbit.body && !surface.landed && !tutorial && !hold); approach();
    if (alarm === 'desvio') { aligning = pinned = false; freed = null; rest = true; hint(`${guard.flee.h.name}: demasiado cerca. La nave toma el control y se aparta`, 7000); } if (alarm === 'libre') hint('A distancia segura. Volvés a tener el control', 5000);
    if (guard.warn) { siren -= dt; if (siren <= 0) { siren = guard.flee ? 0.8 : 1.5; sound.play('alarm'); } } else siren = 0;
    if (surface.lander && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => input[k])) { surface.lander = null; hint('Tomaste el control', 2000); refreshInfo(); }
    const order = surface.lift > 0 ? surface.climb(dt) : auto.target ? auto.update(ship, [...(sys ? sys.bodies : []), ...novas.list], clearance) : guard.flee ? guard.order(ship, clearance, rules.drive) : null;
    if (order && !order.hold && rocks.esc) { order.nose = _lean.copy(order.dir).addScaledVector(rocks.esc, 0.2).normalize(); order.bank = _bank.copy(rocks.esc).applyQuaternion(_look.copy(ship.quat).invert()).setZ(0); } // se inclina para esquivar, sin cambiar el rumbo
    if (order && !order.hold && surface.body && surface.alt < surface.body.radius * 0.06) order.dir.lerp(surface.up, 0.9 * smooth(0.06, 0.004, surface.alt / surface.body.radius)).normalize(); // salir hacia arriba
    if (auto.target && !order) { const t = auto.target; auto.stop(); if (!rules.explore || !['body', 'star'].includes(t.kind)) ship.vel.set(0, 0, 0); hint(`Llegaste ${con('a', t.name)}`, 5000); refreshInfo(); }
    if (!dt) { /* en pausa */ } else if (orbit.body) {
      if (orbit.update(dt, ship, canLand(orbit.body) ? surface.floor(orbit.body) : limitRadius(orbit.body))) { const b = orbit.body;  hint(mode === 'free' ? `Tu nave quedó en órbita ${con('de', b.name)}. [F2] para volver a ella` : `En órbita ${con('de', b.name)}, a ${dist(ship.rel.length() - b.radius)}${walk.on ? '' : ` · [W] para salir${canLand(b) && pilotOn() ? ' · [X] para aterrizar' : ''}`}`, 7000); save(); }
    } else if (training() && manual.phase !== 'mano') {
      const was = manual.phase, now = manual.stop(dt, ship, input, hold);
      if (was === 'freno' && now === 'espera') { aligning = true; hint(walk.on ? `La nave se detuvo ${con('junto a', hold.name)}: sentate a pilotar` : `La nave se detuvo. Ponete en órbita: la proa va sola a la marca y [W] empuja${pilotOn() ? ' · [G] lo hace por vos' : ''}`, 10000); refreshInfo(); }
    } else if (training()) {
      if (manual.update(dt, ship, input, hold)) {
        const b = hold, news = !pilotOn(); hold = null; done.orbit = rest = true; aligning = false; manual.reset(); orbit.start(ship, b); 
        hint(news ? '¡Estás en órbita! Piloto automático desbloqueado: [G] viaja solo y [X] aterriza solo' : `¡Lograste la órbita ${con('de', b.name)}!`, news ? 10000 : 6000); refreshInfo(); save();
      }
    } else if (surface.lander) surface.descend(dt);
    else if (!surface.landed) ship.move(dt, input, clearance, sys, order, surface.env());
    surface.settle(dt, input, !order && !orbit.body); dodge(dt, input);
    for (const [what, a, b] of surface.events.splice(0)) {
      if (what === 'posada') { hint(`${b ? 'Te posaste sobre el agua en' : 'Aterrizaste en'} ${con('', a.name)} · gravedad ${fmt(surface.g * 1000, 2)} m/s² · [X] para despegar · ${a === home && !rules.explore ? 'la base te da combustible: pedilo en la computadora ([M])' : '[F] para caminar por la nave'}`, 8000); refreshInfo(); save(); }
      if (what === 'despegue') { freed = a; hint(`Despegue. [W] para subir${selected && selected !== a ? ` · [G] para ir ${con('a', selected.name)}` : ' · [G] para entrar en órbita'}`, 5000); refreshInfo(); }
      if (what === 'golpe') hint(`Golpe contra el suelo a ${fmt(a * 3600, 0)} km/h`, 3000);
    }
  }
  /** La nave te frenó cerca de un mundo: gravedad real y órbita a mano */
  const training = () => !!hold && ship.ref === hold && !tutorial && !auto.target && !surface.landed && !surface.lander && surface.lift <= 0 && !orbit.body;
  /** Hacia dónde conviene apuntar: la marca de la maniobra o el destino */
  const pointer = (out) => (training() && manual.aim && manual.info ? out.copy(manual.aim).multiplyScalar(1e5) : selected.upos.sub(ship.pos, out));
  const pointAngle = () => (selected ? new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quat).angleTo(pointer(new THREE.Vector3())) : 0);
  /** Mundo que tapa el camino, si hay */
  const hidden = (t) => { const v = t.upos.sub(ship.pos, new THREE.Vector3()), d = v.length(); v.divideScalar(d); return active?.bodies.find((b) => b !== t && b.kind === 'body' && b.radius > 500 && avoid(v.clone(), b.upos.sub(ship.pos, new THREE.Vector3()), b.radius, d * 0.98)) || null; };
  function step(dt, time, clock = dt) {
    if (!halted()) { jd += clock * pace() / 86400; if (mode !== 'cine' && mode !== 'menu' && !tour) { const h = clock * Math.min(rate, 1) * work() / 3600; worked += h; } }
    // Un sistema con foco o con la nave sigue moviéndose aunque no esté a la vista
    const updated = new Set([active, ship.ref?.system, free.focus?.system, selected?.system]);
    for (const s of updated) s?.update(jd);
    surface.carry();
    ship.sync();

    sceneT += dt;
    const now = dt; const own = halted() ? 0 : rules.explore ? dt : dt * Math.min(rate, 1); // en pausa la nave también se detiene
    if (mode === 'ship') dt = own;
    if (mode === 'ship' || (mode === 'free' && !tour)) onboard(now, own);
    if (mode !== 'free') {
      if (mode === 'cine') stepIntro(dt);
      const flying = mode === 'ship' && !typing() && !menus() && !walk.on && !watch, afoot = mode === 'ship' && walk.on && !typing() && !menus() && !watch;
      if (mode === 'ship' && walk.on) { walk.move(now, ship.craft.deck, afoot && !astro.job ? keys : {}); astro.update(now, afoot); }
      if (flying && (keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown)) { if (!auto.target) { aligning = false; ship.helm.hold((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0), 0); } }
      idle = flying && THRUST.some((k) => keys[k]) ? 0 : idle + dt;
      if (flying && !auto.target && (keys.KeyQ || keys.KeyE)) ship.helm.hold(0, 0, (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0));
      if (mode === 'ship' && aligning && selected) {
        const up = training() ? ship.rel.clone().normalize() : new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quat), to = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), pointer(tmp).normalize(), up));
        if (turnTo(ship.quat, to, dt, ship.hull, ship.speed) < 0.002 && pilotOn() && !training()) aligning = false; // volando a mano, sigue apuntando hasta que muevas el timón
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
      helmHold(); ship.gaze.on = gaze(); ship.relax(now); ship.settle(dt);
      probes.tick({ ship, fleet, bodyOf, time: sceneT, jd: workJd(), pace: WORK });
      if (mode === 'ship' && watch && fleet.get(watch)?.phase !== 'nave' && probes.cameraFrom(cam, camera, fleet.get(watch), pc.yaw, pc.pitch, chase)) { /* sigue a la sonda */ }
      else if (mode === 'ship' && (pc.outside || watch)) ship.cameraManage(cam, camera, pc.yaw, pc.pitch, camera.aspect > 0.9 ? 0.15 : 0, 1.5);
      else if (mode === 'menu') {
        ship.cameraAround(cam, camera, sceneT, camera.aspect);
      } else if (mode === 'ship' && walk.on) ship.cameraWalk(cam, camera, walk.realEye(ship.calm), walk.yaw, walk.pitch);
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
    galaxy.composite.material.uniforms.uGain.value = (0.42 + 1.5 * smooth(3, 4.6, Math.log10(D + 1))) * (active?.star.radius > 1e6 && active.star.compact ? 0.2 : 1);
    for (const g of local.list) g.update(cam);
    deep.group.visible = show.deep;
    novas.update(jd + worked * 5 / 24); /* con el reloj 1:1 no se vería ninguna nueva: van con el trabajo (**) */
    novaView.update(novas, cam, camLy, pixAngle, px, su.uLimit.value, 1 - smooth(0.2, 0.9, day)); if (show.deep) deep.update(cam, camLy, camera, pixAngle, px, su.uLimit.value, level === 4 ? 1 : 0);
    active?.updateView(cam, camera, pixAngle, time, show.orbits ? (mode === 'ship' ? 0.55 : mode === 'free' ? 1 : 0) * (1 - day) * (surface.landed ? 0.4 : 1) : 0, px, level, world, day);
    let near = null;
    if (active) for (const b of active.bodies) if (isSolid(b) && (!near || b.dist / b.radius < near.dist / near.radius)) near = b;
    // Luz del cielo en la cámara: ilumina la nave y tapa las estrellas
    day = 0; let dusk = 0;
    if (near?.look.atmo) {
      const h = (near.dist / near.radius - 1) / (near.look.atmo.height / 6), out = tmp.copy(near.rel).sub(active.star.rel), mu = near.view.dot(out) / near.dist / out.length(); // altura del Sol
      day = Math.min(1, near.look.atmo.strength * 1.4) * Math.exp(-Math.max(h, 0)) * smooth(-0.14, 0.15, mu); dusk = day * smooth(0.35, 0, mu);
    }
    ship.updateView(cam, camera, active, sceneT, indoors(), (pc.outside || watch ? 0.7 : 0) + (mode === 'menu' ? 0.9 : mode === 'cine' && introT < intro.INSIDE ? 0.7 : 0) + day * 1.1);
    if (tour) ship.mesh.visible = false; rockView.update(rocks, ship.pos.sub(cam, tmp), mode === 'ship' ? dt : 0, mode === 'ship');
    ship.sun.color.setRGB(1, 1 - 0.35 * dusk, 1 - 0.6 * dusk);
    const low = surface.body ? surface.alt : Infinity, sunUp = surface.body ? surface.up.dot(ship.sunDir) : 1;
    terrain.update(near, cam, camera, pixAngle, probes.ground({ bodies: active?.bodies, ship, inside: indoors(), detail: quality.preset.terrain, time: sceneT,
      dust: low < 0.12 && !surface.landed ? smooth(ship.length * 4, ship.length * 0.6, low) * clamp(Math.max(ship.power, ship.brake || 0) * 1.6, 0, 1) : 0,
      lamp: low < 1.5 ? 0.85 * smooth(0.08, -0.02, sunUp) * smooth(1.5, 0.6, low) : 0 }, cam));
    drawBase(); probes.update({ ship, fleet, bodyOf, camera, time: sceneT, jd: workJd(), pace: WORK, system: active, on: (mode === 'ship' || mode === 'free') && !tutorial && !tour, sunDir: ship.sunDir, inside: indoors() }); rescueView.update(dest, done.nandu, done.bot || 0, !!done.robot, !tour && mode !== 'cine' && terrain.body === dest && dest.dist < dest.radius * 1.02, sceneT, ship.sun); flagView.update(dest, done.flag, sceneT - flagAt, !tour && mode !== 'cine' && terrain.body === dest && dest.dist < dest.radius * 1.02, sceneT);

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
    const v = cam.sub(b.upos, tmp), r = v.length(), min = b.radius + terrain.ground(b, v) + (mode === 'free' ? 0.0025 : 0.0016);
    if (r < min) cam.addVec(v, min / r - 1);
  }
  let baseSite = null;
  function drawBase() {
    const e = terrain.body; base.visible = false;
    if (tour || !e?.relief || (e.id !== 'earth' && e !== home) || e.dist > e.radius * 1.12) { baseSite = null; return; }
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
  /** Qué muestra cada monitor: con una roca de frente, uno pasa solo al radar */
  const _boards = {}; function boards() { const B = prefs.boards; Object.assign(_boards, B); if (rocks.threat && B.izq !== 'radar' && B.der !== 'radar') _boards[B.izq === 'video' ? 'der' : 'izq'] = 'radar'; return _boards; }
  /** Esquinas en la pantalla de esa parte del monitor, o null si queda fuera de la vista */
  function screenAt(id, eye, quat, area) {
    const q = interior.frameOf(id, eye, quat, area); if (!q?.every((v) => v.z < -0.05)) return null; const f = innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360), at = q.map((v) => [innerWidth / 2 - v.x / v.z * f, innerHeight / 2 + v.y / v.z * f]), x = (at[0][0] + at[2][0]) / 2, y = (at[0][1] + at[2][1]) / 2, m = tube.box.dataset.at === 'nova' ? 0.02 : -0.03;
    const front = (at[1][0] - at[0][0]) * (at[3][1] - at[0][1]) > (at[1][1] - at[0][1]) * (at[3][0] - at[0][0]); // de atrás no se ve
    return front && x > innerWidth * m && x < innerWidth * (1 - m) && y > 0 && y < innerHeight * (1 - m) ? at : null;
  }
  /** Ubica el video: en la computadora si está abierta en Video, en el monitor que se mira o, si no se ve ninguno, junto a Nova. Con los botones a la vista se achica para dejarles lugar */
  let sizing = 0; const onAir = new Settled(false); // sizing: segundos que queda a la vista el tamaño recién elegido
  function placeTube(dt) {
    const air = onAir.set(tube.playing || tube.changing, dt, tube.playing ? 0 : 0.7); sizing = Math.max(0, sizing - dt);
    const flag = (k, v) => { if (document.body.dataset[k] !== v) document.body.dataset[k] = v; }; if (mode === 'menu' || mode === 'cine' || tour) { tube.pause(); talkView.reel(false); return tube.place(null); }
    const inPc = pc.open && pc.tab === 'video', b = boards(), id = ['der', 'izq'].find((k) => b[k] === 'video'), cabin = mode === 'ship' && !menus() && !watch && !pc.outside, foot = cabin && walk.on, seat = cabin && !walk.on && ship.view === 'cockpit'; let at = null, wide = 640, tall = 360, how = '';
    const inCab = foot && ship.craft.deck.roomAt(Math.round(walk.x), Math.round(walk.z))?.type === 'cabina';
    if (tube.has && !tube.ready && (inPc || (id && (seat || inCab)))) tube.open();
    if ($('opts').open) reelT = 0; // con las opciones abiertas solo queda el de Nova, y así se ve el tamaño
    else if (inPc) {
      reelMoved(cursor.on ? cursor.x : mouseAt[0], cursor.on ? cursor.y : mouseAt[1], dt, 3); const full = air && reelT <= 0, r = tube.has && (tube.ready && !tube.error) ? (full ? $('pc') : $('pc').querySelector('.cinema'))?.getBoundingClientRect() : null; flag('reel', full ? 'full' : '');
      if (r?.width) { how = 'pc'; wide = Math.round(r.width); tall = Math.round(r.height); at = [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]]; }
    } else if (seat && id) {
      if (over?.id === id) reelMoved(over.u, over.v, dt, 0.004); else reelT = 0; if (!tube.error) at = screenAt(id, interior.seat, ship.head(_look), air && reelT <= 0 ? undefined : VIDEO); tall = 400;
    } else if (foot) { // a pie: en la cabina el monitor se ve sin apuntarle; si no, la computadora si quedó en Video
      const eye = _eye.fromArray(walk.eye(ship.calm)), look = _look.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')), aimed = !!id && over?.id === id;
      if (aimed) reelMoved(over.u, over.v, dt, 0.004); else reelT = 0;
      if (id && (inCab || aimed) && !tube.error && (at = screenAt(id, eye, look, air && reelT <= 0 ? undefined : VIDEO))) tall = 400;
      else if (!aimed && pc.tab === 'video' && air && astro.t?.item?.kind === 'computadora') at = screenAt('pc', eye, look);
    } else reelT = 0;
    if (!inPc) flag('reel', ''); const small = !at && air && !inPc, rw = pc.open ? Math.min(266, reelWidth(prefs.reel)) : reelWidth(prefs.reel), rh = Math.round(rw * 0.5625); let spot = talkView.reel(small || sizing > 0, rw), cut = spot && talkView.cut; if (small && !spot && !talkView.on) { const x = innerWidth - rw - 14, y = innerHeight - rh - 14; spot = [[x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]]; } flag('tube', small ? 'mini' : '');
    if (at) tube.place(at, how, tall, wide); else tube.place(tube.active ? spot : null, 'nova', 360, 640, cut);
  }
  let shownT = 0, shownBack = null, over = null; const _way = new THREE.Vector3(), _gaze = new THREE.Quaternion(), _eye = new THREE.Vector3(), _look = new THREE.Quaternion(), _turn = new THREE.Euler();
  function render() {
    galaxy.render(renderer, camera, camLy);
    if (show.deep) deep.render(renderer, camera, cam);
    renderer.clear();
    renderer.render(sky, camera); if (active?.star.hole?.mesh.visible) active.star.hole.grab(renderer);
    renderer.render(scene, camera);
    if (!indoors()) return;
    const afoot = mode === 'ship' && walk.on, frame = afoot ? ship.frame() : camera.quaternion.clone().multiply(ship.head(_look).invert()), inv = frame.clone().invert(), drill = mode === 'ship' && training() && manual.info, t = crashing ? null : mode === 'cine' ? dest : selected, at = t && t !== ship ? t.upos.sub(ship.pos, new THREE.Vector3()) : null;
    const v = (drill ? pointer(new THREE.Vector3()) : at)?.clone().applyQuaternion(inv), d = new Date((jd - 2440587.5) * 86400000);
    const c = ship.craft, state = { ...(rules.explore ? {} : { fuel: c.fuel / c.spec.fuel, o2: c.o2 / c.spec.o2, fuelText: `${fmt(c.fuel, 1)} t`, o2Text: mins(c.air), accel: ship.power > 0.02 ? c.accel / G0 * Math.min(1, ship.power) : 0, warp: ship.warp }), speed: ship.fast, power: ship.power, brake: ship.brake || 0, maps: () => mapModel(v && { x: v.x, y: v.y, ang: Math.atan2(Math.hypot(v.x, v.y), -v.z) }), ref: ship.ref?.name, alt: altitude(), status: flightStatus(), alert: crashing && introT > crash.HIT && 'Motor perdido' || guard.warn && `Peligro: ${guard.warn.h.name}` || rocks.threat && `Roca en la trayectoria: ${Math.ceil(rocks.time(rocks.threat))} s` || danger() && `Peligro: muy cerca ${con('de', danger())}` || (c.deck.faults[0] ? `Avería: ${what(c.deck, c.deck.faults[0])}` : ''), back: rules.explore || mode === 'cine' ? null : shownBack, target: surface.landed && surface.body === t ? '' : t?.name, targetDist: at ? Math.max(0, at.length() - (t.kind === 'body' ? t.radius : 0)) : 0,
      aim: v && { x: v.x, y: v.y, ang: Math.atan2(Math.hypot(v.x, v.y), -v.z) }, date: isNaN(d) ? '' : d.toLocaleDateString('es-AR', { dateStyle: 'medium' }) };
    const D = c.deck, H = ship.helm.spin, dt = clamp(sceneT - shownT, 0, 0.1), w = rates(c, fleet.need()), k = afoot || mode === 'cine' ? {} : keys;
    interior.setDeck(D, c.fit); if (afoot) _gaze.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')); else ship.head(_gaze); over = mode === 'ship' && !menus() && !steering && !walk.tool ? interior.hit(afoot ? _eye.fromArray(walk.eye(ship.calm)) : interior.seat, _way.set(0, 0, -1).applyQuaternion(_gaze)) : null;
    const flows = (kind) => { const on = D.grid(kind).map(() => false); for (const m of D.items) if (w.k[m.id] > 0) for (const l of D.links(m)) if (l.line === kind && l.ok) on[l.net] = true; if (kind === 'tubo' && w.haul) for (const m of D.items) if (m.kind === 'boca') { const l = D.links(m)[0]; if (l.ok) on[l.net] = true; } return on; };
    interior.update(dt, { time: sceneT, seated: !afoot, walk: walk.pace, step: walk.step, board, quick: !!rocks.threat, lively: !!guest, pages: boards(), hover: over, radio: () => (onTube() ? { ...sound.dialNow, tube: { ...tube.info, dial: sound.dial } } : sound.dialNow), scan: afoot && !pc.open ? scan : null, tool: afoot ? walk.tool : null, page: afoot && !pc.open ? () => pc.html() : null, warn: w.why, work: w.k, load: c.load / (c.spec.hold || 1), haul: w.haul, panel: reelT > 0, flow: { cable: flows('cable'), cano: flows('cano'), tubo: flows('tubo') }, screens: state,
      helm: { x: clamp(-H.y * 1.4 + (k.KeyD ? 0.6 : 0) - (k.KeyA ? 0.6 : 0), -1, 1), y: clamp(H.x * 1.4, -1, 1), roll: clamp(-H.z * 1.4, -1, 1), power: ship.power } });
    const p = afoot ? astro.p : null; interior.preview(!p ? null : p.machine ? p : p.kind === 'line' ? { ...p, line: p.line } : null);
    interior.focus(!afoot || !walk.tool || p?.machine ? null : /* el halo es solo para construir */ (p?.kind === 'quitar' || p?.kind === 'llave') && p.tile ? { tile: p.tile, line: p.line, h: p.h } : astro.t?.item ? { item: astro.t.item } : null);
    interior.render(renderer, camera, afoot ? _eye.fromArray(walk.eye(ship.calm)) : interior.seat, afoot ? _look.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')) : ship.head(_look), ship.sunDir.clone().applyQuaternion(inv), Math.max(ship.light, 0.05));
    shownT = sceneT;
  }

  /** Marca el destino en pantalla, o señala hacia dónde girar si queda afuera */
  function drawTarget() {
    { // el punto marca la proa; el aro, hacia dónde mira la cabeza cuando no coinciden
      const seated = mode === 'ship' && !walk.on && !watch, n = tmp.set(0, 0, -1).applyQuaternion(ship.quat).applyQuaternion(_look.copy(camera.quaternion).invert()), k = H / 2 / Math.tan(camera.fov * Math.PI / 360) / Math.max(0.01, -n.z);
      $('cross').style.transform = seated ? `translate(${(n.x * k).toFixed(1)}px,${(-n.y * k).toFixed(1)}px)` : ''; $('cross').style.opacity = seated && n.z > -0.05 ? 0 : 1; $('look').hidden = !seated || pc.open || !turned();
    }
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
    const text = drill ? (manual.phase === 'freno' ? 'Frenando' : manual.info.step === 0 ? 'Frená con S' : manual.info.step === 1 ? 'Proa acá' : 'Empujá con W') : big && !auto.target ? '' : `${off ? `${t.name} · ` : ''}${dist(Math.max(0, d - (['body', 'star'].includes(t.kind) ? t.radius : 0)))}${auto.target ? ` · ${etaText()}` : ''}`;
    if (el.lastElementChild.textContent !== text) el.lastElementChild.textContent = text;
  }

  let guideT = 0;
  /** Dibujo de la órbita que seguirías: el mundo, tu recorrido y dónde estás */
  function orbitArt() {
    const r = ship.rel, V = ship.vel, gm = gmOf(hold), d = r.length(), u = r.clone().divideScalar(d), t = new THREE.Vector3().crossVectors(manual.n, u).normalize(), vr = V.dot(u), vt = V.dot(t), h = d * vt, p = h * h / gm, ex = p / d - 1, ey = -vr * h / gm, R = hold.radius, K = 26 / R; // excentricidad en ejes (u, t)
    let path = ''; for (let i = 0; i <= 90; i++) { const a = i / 90 * 6.2832, q = 1 + ex * Math.cos(a) + ey * Math.sin(a), l = q > 0.02 ? Math.min(p / q, R * 9) : R * 9; path += `${i ? 'L' : 'M'}${(70 + Math.sin(a) * l * K).toFixed(1)} ${(70 - Math.cos(a) * l * K).toFixed(1)}`; }
    return `<svg viewBox="0 0 140 140" width="118" height="118" aria-hidden="true"><path d="${path}" fill="none" stroke="${manual.info.ok ? '#7fbf8a' : '#ffb454'}" stroke-width="1.5"/><circle cx="70" cy="70" r="26" fill="${hold === dest ? '#a4522f' : '#5d6b7a'}"/><circle cx="70" cy="${(70 - d * K).toFixed(1)}" r="3.5" fill="#fff"/></svg>`;
  }
  const km = (x) => (x < 0 ? 'bajo el suelo' : x === Infinity ? 'te escapás' : dist(x));
  /** Instrumentos de la órbita a mano, y telemetría de la sonda que está bajando */
  function drawGuide() {
    const el = $('guide'), g = mode === 'ship' && !pc.open && !walk.on && training() ? manual.info : null, d = !g && (mode === 'ship' || mode === 'free') && !tutorial && !tour && !watch && !pc.open ? fleet.list.find((x) => x.phase === 'entrada') : null;
    el.classList.toggle('art', !!g); if (g) document.querySelector('#info .trip')?.remove(); // ya llegaste: la estimación de viaje quedó vieja
    el.hidden = !g && !d; if (el.hidden || performance.now() - guideT < 100) return; guideT = performance.now();
    if (g) { const k = clamp(g.side / g.need, 0, 1); el.innerHTML = `${orbitArt()}<div><div class="line"><span>Velocidad de costado</span><b>${g.need < 0.1 ? `${fmt(Math.max(0, g.side) * 1000, 1)} de ${fmt(g.need * 1000, 1)} m/s` : `${fmt(Math.max(0, g.side), 1)} de ${fmt(g.need, 1)} km/s`}</b></div><div class="gauge"><i style="width:${k * 100}%"></i></div><dl><dt>Altura</dt><dd>${dist(g.alt)}</dd><dt>${g.vr < 0 ? 'Bajando a' : 'Subiendo a'}</dt><dd>${speed(Math.abs(g.vr))}</dd><dt>Punto más bajo</dt><dd class="${g.low > g.least ? 'good' : 'warn'}">${km(g.low)}</dd><dt>Punto más alto</dt><dd class="${g.ok || g.high < g.top ? 'good' : 'warn'}">${g.high < 0 ? '—' : km(g.high)}</dd></dl></div>`; return; }
    const x = d.t / d.plan.entrada, T = telemetry(bodyOf(d.body), x), left = (d.plan.entrada - d.t) * 3600 / work(), v = T.speed * work();
    el.innerHTML = `<div class="line"><strong>${d.name}: ${T.text}</strong></div><div class="gauge"><i style="width:${x * 100}%"></i></div><dl><dt>Altura</dt><dd>${dist(T.alt)}</dd><dt>Velocidad</dt><dd>${v < 1 ? `${fmt(v * 3600, 0)} km/h` : speed(v)}</dd><dt>Falta</dt><dd>${Math.floor(left / 60)} min ${String(Math.floor(left % 60)).padStart(2, '0')} s</dd></dl>`;
  }
  function drawAlert() {
    const risk = mode === 'ship' && !menus() ? guard.warn : null, rock = !risk && mode === 'ship' && !menus() ? rocks.threat : null, mark = $('rock'); mark.hidden = !rock || walk.on || !!watch || pc.outside; if (!mark.hidden) { const v = _way.copy(rock.p).multiplyScalar(0.001).add(ship.pos.sub(cam, tmp)).applyQuaternion(_look.copy(camera.quaternion).invert()), f = H / 2 / Math.tan(camera.fov * Math.PI / 360), k = f / Math.max(0.01, -v.z), s = clamp(rock.r * 0.0022 * k, 26, H * 0.7); mark.hidden = v.z > 0; mark.style.transform = `translate(${(W / 2 + v.x * k).toFixed(1)}px,${(H / 2 - v.y * k).toFixed(1)}px)`; mark.firstElementChild.style.width = mark.firstElementChild.style.height = `${s.toFixed(0)}px`; }
    const n = risk ? `astro${risk.t.id}${!!guard.flee}` : rock ? `roca${Math.ceil(rocks.time(rock))}${!!rocks.esc}${dodgeTip()}` : danger(), el = $('alert'); if (el.dataset.of === n) return; el.classList.toggle('slim', !!rock || !!risk); if (risk) { el.classList.remove('calm'); el.dataset.of = n; el.hidden = false; const s = document.createElement('strong'), p = document.createElement('span'); s.textContent = `Peligro: ${risk.h.name}`; p.textContent = guard.flee ? `${risk.h.why}. La nave se aparta sola` : `${risk.h.why}. Alejate o la nave se va a desviar`; el.replaceChildren(s, p); return; } el.classList.toggle('calm', !!rock && !!auto.target && ship.craft.fuel > 0);
    if (rock) { el.dataset.of = n; el.hidden = false; const auto_ = auto.target && ship.craft.fuel > 0; el.innerHTML = `<strong>${auto_ ? 'Esquivando una roca' : `Roca de frente: ${Math.ceil(rocks.time(rock))} s`}</strong><span>${auto_ ? 'El piloto automático corre la nave' : !ship.craft.fuel ? 'Sin combustible no se puede esquivar' : dodgeTip()}</span>`; return; }
    el.dataset.of = n; el.hidden = !n; el.innerHTML = n ? `<strong>Peligro</strong><span>Estás muy cerca ${con('de', n)} y te podés estrellar. Si seguís bajando, la nave frena sola y hay que volver a ponerse en órbita</span>` : '';
  }
  /** Marca a pie: qué equipo hay que usar ahora */
  function drawWay() {
    const D = ship.craft.deck, bad = !tutorial && mode === 'ship' && walk.on && !menus() && !watch && !astro.job ? D.faults[0] : null;
    const el = $('way'), o = bad ? null : mode === 'ship' && walk.on && !menus() && !watch && !walk.tool ? objective()?.at : null, kind = Array.isArray(o) ? o[0] : o, m = kind && D.items.filter((x) => x.kind === kind).sort((a, b) => (levelOf(b.x) === walk.floor) - (levelOf(a.x) === walk.floor))[0];
    el.classList.toggle('bad', !!bad); el.hidden = bad ? astro.fault(astro.t) === bad : !m || astro.t?.item === m; if (el.hidden) return; const [bx, bz] = bad ? placeOf(D, bad) : [], goal = bad ? [bx, bad.item !== undefined ? 1.4 : ({ [-1]: 0, 1: 1.1, 2: 2.4 })[bad.h] ?? 0.15, bz] : astro.spot(m), up = Math.sign(levelOf(goal[0]) - walk.floor), st = up && D.items.filter((x) => MACH[x.kind].stair === up && levelOf(x.x) === walk.floor).sort((a, b) => Math.hypot(a.x - walk.x, a.z - walk.z) - Math.hypot(b.x - walk.x, b.z - walk.z))[0]; // en otro piso: primero, la escalera
    const e = walk.eye(true), v = new THREE.Vector3(...(st ? astro.spot(st) : goal)).sub(new THREE.Vector3(...e)), d = Math.hypot(v.x, v.z); v.applyQuaternion(_look.setFromEuler(_turn.set(walk.pitch, walk.yaw, 0, 'YXZ')).invert());
    const f = H / 2 / Math.tan(camera.fov * Math.PI / 360), z = Math.max(0.1, Math.abs(v.z)); let x = v.x / z * f, y = -v.y / z * f; const off = v.z > 0 || Math.abs(x) > W / 2 - 60; if (off) { x = Math.sign(x || 1) * (W / 2 - 70); y = 0; } y = clamp(y, 90 - H / 2, H / 2 - 160);
    el.style.transform = `translate(${(W / 2 + x).toFixed(1)}px,${(H / 2 + y).toFixed(1)}px)`; el.dataset.off = off ? (x < 0 ? 'l' : 'r') : ''; const t = `${st ? `${up > 0 ? 'Subí' : 'Bajá'} · ` : ''}${bad ? what(D, bad) : Array.isArray(o) ? o[1] : MACH[kind].name} · ${fmt(d, 0)} m`; if (el.lastElementChild.textContent !== t) el.lastElementChild.textContent = t;
  }
  /** Teclas útiles en este momento, y la sonda que se está siguiendo */
  let barKey = '', watchKey = '', vitalKey = '';
  /** A pie no se ve el tablero: tanques, depósito y energía, abajo a la izquierda */
  function drawVital() {
    const on = mode === 'ship' && walk.on && !tutorial && !rules.explore && !menus() && !watch, el = $('vital'); el.hidden = !on; if (!on) return;
    const c = ship.craft, sp = c.spec, r = rates(c, fleet.need()), cap = r.nets.reduce((a, n) => a + n.supply + n.extra, 0), row = (n, v, k, low) => `<div class="${low ? 'low' : ''}"><span>${n}</span><i><b style="width:${(clamp(k, 0, 1) * 100).toFixed(0)}%"></b></i><em>${v}</em></div>`;
    const h = row('Combustible', `${fmt(c.fuel, 1)} t`, c.fuel / sp.fuel, c.fuel < sp.fuel * 0.2) + row('Oxígeno', mins(c.air), c.o2 / sp.o2, c.o2 < sp.o2 * 0.2) + row('Depósito', `${fmt(c.load, 1)} de ${fmt(sp.hold, 0)} t`, c.load / sp.hold, c.load > sp.hold * 0.98) + row('Energía en uso', `${fmt(r.load, 0)} de ${fmt(cap, 0)} kW`, cap ? r.load / cap : 0, cap > 0 && r.load > cap * 0.98) + (c.temp > 35 ? row('Temperatura', `${fmt(c.temp, 0)} °C`, (c.temp - 15) / 45, c.temp > 45) : '');
    if (h !== vitalKey) el.innerHTML = vitalKey = h;
  }
  function drawBar() {
    const l = tour ? [['Escape', 'Opciones y menú principal']] : mode === 'free' ? [['F2', 'Volver a la nave'], ['KeyM', 'Computadora']] : mode !== 'ship' || menus() || watch ? [] : walk.on ? (walk.tool ? [] : [['KeyF', 'Usar'], ...(tutorial && astro.step < STEPS.length ? [] : [['KeyB', 'Construir']]), ['KeyM', 'Computadora'], ['F2', 'Mapa']]) : [['KeyF', 'Levantarse'], ['KeyV', ship.view === 'chase' ? 'Cabina' : 'Tercera persona'], ...(pilotOn() ? [['KeyG', auto.target ? 'Cortar piloto' : 'Piloto automático']] : [['KeyR', 'Apuntar']]), ...(sound.dial || tube.has ? [['KeyK', onTube() ? (tube.playing ? 'Pausar YouTube' : 'YouTube') : sound.radio ? 'Apagar radio' : 'Radio']] : []), ['KeyM', 'Computadora'], ['F2', 'Mapa']];
    const html = l.map(([c, t]) => `<span><kbd>${nameOf(keyOf(c))}</kbd>${t}</span>`).join(''); if (html !== barKey) $('bar').innerHTML = barKey = html;
    const d = mode === 'ship' && watch ? fleet.get(watch) : null; $('watch').hidden = !d; if (!d) { watchKey = ''; return; }
    const q = probes.where?.(d), qv = q ? q.speed * (['nave', 'espera'].includes(d.phase) ? 1 : work() / WORK) : 0, away = ['caida', 'entrada', 'trabajo'].includes(d.phase) && !d.back, h = `<div><strong>${d.name}: ${d.phase === 'nave' ? 'Acoplada' : q?.text || PHASES[d.phase]}</strong><span>${q ? `${dist(Math.max(0, q.alt))} de altura · ${qv < 1 ? `${fmt(qv * 3600, 0)} km/h` : speed(qv)}` : ''}</span><span>${kgs(fleet.bag(d))}${['espera', 'nave'].includes(d.phase) ? '' : ` · vuelve en ${hours(fleet.left(d))}`}</span></div><button data-w="pc">Computadora</button>${away ? '<button data-w="back">Volver ya</button>' : ''}<button data-w="stop" class="on">Dejar de seguir</button>`;
    if (h !== watchKey && !watchHeld) $('watch').innerHTML = watchKey = h;
  }
  const kgs = (b) => (sum(b) > 1e-6 ? Object.entries(b).map(([r, t]) => `${fmt(t * 1000, 0)} kg de ${GOODS[r].name.toLowerCase()}`).join(', ') : 'Sin carga'); let watchHeld = false;
  $('watch').onpointerdown = () => { watchHeld = true; }; addEventListener('pointerup', () => setTimeout(() => { watchHeld = false; }, 0));
  $('watch').onclick = (e) => { const w = e.target.closest('button')?.dataset.w; if (w === 'pc') { follow(0); setPc(true, 'planeta'); } if (w === 'back') { const t = fleet.recall(fleet.get(watch)); if (t) hint(t, 5000); save(); } if (w === 'stop') follow(0); };
  function hud(now) {
    updateLevel(now);
    const hide = active ? active.bodies.filter((b) => b.px > 4) : [];
    if (mode === 'ship' && ship.view === 'chase') hide.push({ view: ship.mesh.position, dist: ship.mesh.position.length(), radius: ship.radius * 0.7 });
    labels.update(collectLabels(), camera, W, H, hide, selected);
    drawTarget(); drawAlert(); drawGuide(); drawWay(); astro.draw(mode === 'ship' && walk.on && !menus() && !watch);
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
    if (!!free.low !== wasLow) { wasLow = !!free.low; refreshInfo(); }
    if ($('tdist') && selected) $('tdist').textContent = mode === 'free' && tour && free.low && free.focus === selected ? dist(free.low.alt) : mode === 'ship' && surface.body === selected ? (surface.landed ? 'Estás en la superficie' : dist(Math.max(0, surface.alt))) : dist(Math.max(0, selected.upos.sub(tour ? cam : ship.pos, tmp).length() - (!['body', 'star'].includes(selected.kind) ? 0 : selected.radius)));
    if (!paused) $('rate').textContent = clockName();
    $('speed').disabled = !rules.explore && flight();
    drawBar(); drawVital(); drawMission(); shownBack = rules.explore || tutorial ? null : backHome();
    if (mode === 'ship') {
      const ref = ship.ref, c = ship.craft, tank = (n, v, t) => `<div class="tank${v < 0.2 ? ' low' : ''}"><span>${n}</span><i><b style="width:${v * 100}%"></b></i><em>${t}</em></div>`, st = flightStatus(), more = orbit.settled && orbit.body ? keyText(' · [W] para salir') : surface.landed ? keyText(' · [X] para despegar') : auto.target || orbit.body || surface.lander || rising || surface.lift > 0 ? '' : ` · potencia ${Math.round(ship.throttle * 100)} % · máx. ${speed((ship.vmax || 0) * ship.warp)}`;
      $('nav').innerHTML = `<div class="big">${speed(ship.fast || 0)}</div>${surface.landed || orbit.body ? '' : `<div class="bar"><b style="width:${ship.throttle * 100}%"></b></div>`}<div>${st}${more}</div><div>${ref ? `${surface.landed ? (surface.landed.water ? 'Sobre el agua, en ' : 'En la superficie ') : `${dist(altitude())} `}` : 'Espacio interestelar'}<span></span></div>${surface.g > 1e-7 && ref.kind !== 'star' ? `<div>Gravedad ${fmt(surface.g * 1000, surface.g < 1e-5 ? 4 : 2)} m/s²${surface.assist ? '' : ' · sin asistencia'}</div>` : ''}${rules.explore ? '' : tank('Combustible', c.fuel / c.spec.fuel, `${fmt(c.fuel, 1)} t`) + tank('Oxígeno', c.o2 / c.spec.o2, mins(c.air)) + (shownBack ? `<div class="home${shownBack.ok ? '' : ' low'}">${shownBack.name}: ${shownBack.text}</div>` : '')}<div class="path"></div>`;
      if (ref) $('nav').querySelector('span').textContent = surface.landed?.water ? con('', ref.name) : con('de', ref.name);
      $('nav').querySelector('.path').textContent = where().map((w) => w[1]).join(' › ');
    } else {
      const low = free.low; $('nav').innerHTML = low ? `<div class="big">${dist(low.alt)}</div><div>de altura sobre <span></span></div>` : `<div class="big">${dist(free.dist)}</div><div>del foco: <span></span></div><div>Ancho visible: ${dist(2 * free.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect)}</div>${played && !tour ? `<div>Tu nave: ${flightStatus()}</div>` : ''}`;
      $('nav').querySelector('span').textContent = free.focus.name;
    }
  }

  let made = null;
  /** Lo que se oye: adentro llega todo; desde afuera, apagado, porque en el vacío solo vibra el casco */
  function hear(dt) {
    const on = (mode === 'ship' || mode === 'cine') && !(halted() && mode === 'ship'), afoot = mode === 'ship' && walk.on, inside = indoors(), k = !on || typing() || menus() || walk.on || auto.target ? {} : keys, H = ship.helm.spin;
    const jets = on && !surface.landed ? (['KeyA', 'KeyD', 'KeyC', 'Space', 'KeyQ', 'KeyE'].some((c) => k[c]) ? 0.8 : 0) + Math.min(0.5, H.length() * 0.8) : 0, long = Math.max(6, ...ship.craft.deck.rooms.map((r) => r.j * 5 + 4));
    sound.update(dt, { power: on ? Math.max(ship.power, 0.75 * (ship.brake || 0)) : 0, jets: inside ? jets : jets * 0.4, near: afoot ? 0.45 + 0.55 * clamp(walk.z / long, 0, 1) : inside ? 0.7 : 0.5, seat: !afoot, steps: afoot ? walk.step : null });
    const c = ship.craft, was = made; made = mode === 'ship' ? { deck: c.deck, bad: c.deck.faults.length, n: [c.deck.version, Object.values(c.fit).filter(Boolean).length, Object.values(c.up).filter(Boolean).length, c.star, fleet.list.length] } : null; // algo nuevo quedó montado
    if (was && made && was.deck === made.deck && made.bad <= was.bad && made.n.some((x, i) => x > was.n[i])) sound.play('place');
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
    mapping(dt); speak(dt); hear(dt); render(); placeTube(dt); if (quality.level === 'alta') bloom.render(renderer);
    hud(now); cursor.tick(now);
  }
  interior.setDeck(ship.craft.deck, ship.craft.fit); // la primera vez tarda: se arma durante la carga
  await Promise.race([Promise.all([renderer.compileAsync(interior.scene, camera), renderer.compileAsync(interior.top, camera)]), new Promise((r) => setTimeout(r, 6000))]);
  drawTime(); openMenu(); started = true;
  if (import.meta.env.DEV) window.deriva = { chat, talk, guard, novas, cat, getSystem, goTo, rocks, tube, dodge, cursor, sound, keys, get hold() { return hold; }, get steering() { return steering; }, bloom, probes, secondProbe, plantFlag, mission: () => missionGo?.(), objective, rules, orbit, approach, rescue, get done() { return done; }, get fleet() { return fleet; }, astro, walk, pc, setPc, standUp, sit, interior, follow, get watch() { return watch; }, manual, training, sendProbe, get aligning() { return aligning; }, set aligning(v) { aligning = v; }, set pinned(v) { pinned = v; }, get tutorial() { return tutorial; }, set tutorial(v) { tutorial = v; }, cat, auto, terrain, surface, base, landing, parkOnPad, placeIntro, SITES: MOON_SITES, set site(s) { site = s; }, get day() { return day; }, set jd(x) { jd = x; }, menu, intro, cockpit, engage, setTarget, openMenu, startIntro, endIntro, setView, prefs, get mode() { return mode; }, get introT() { return introT; }, set introT(t) { introT = t; }, ship, free, goTo, goBack, tap, trail, deep, quality, galaxy, setMode, keys, select, starTarget, getSystem, body, frame, renderer, camera, cam, local, milkyWay, pick,
    get active() { return active; }, get selected() { return selected; }, get jd() { return jd; }, get level() { return level; }, get world() { return world; }, set rate(r) { setRate(r); },
    /** Avanza la simulación sin depender del refresco de pantalla (pruebas) */
    advance(sec) { for (let t = 0; t < sec; t += 1 / 30) step(1 / 30, performance.now() / 1000); render(); hudT = 0; hud(performance.now()); } };
  renderer.setAnimationLoop(frame);
  $('loading').remove();
}

start().catch((err) => { console.error(err); $('loading').textContent = `No se pudo iniciar: ${err.message}`; });
