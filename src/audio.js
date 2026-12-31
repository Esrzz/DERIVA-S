// Sonido del juego: propulsor, pasos y construcción, generados acá. La música y la radio salen de los archivos de src/musica.
import { Tape, sortTracks } from './music.js';
import { prefs, savePrefs } from './prefs.js';
import { clamp } from './util.js';
import { STRIDE } from './walker.js';

const MINE = sortTracks(import.meta.glob('./musica/**/*.{mp3,ogg,m4a,opus,wav,flac}', { query: '?url', import: 'default', eager: true }));
prefs.sound = { general: 0.8, fx: 0.8, music: 0.5, station: 0, ...prefs.sound };

export class Sound {
  constructor() { this.radio = false; this.ctx = null; this.pace = 0; this.foot = null; this.stations = []; }
  /** Cantidad de emisoras: sin archivos no hay radio */
  get dial() { return MINE.radio.length; }
  /** El navegador deja sonar recién después del primer clic o tecla */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    const C = window.AudioContext; if (!C) return; const c = this.ctx = new C(), G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const top = c.createDynamicsCompressor(); top.threshold.value = -8; top.ratio.value = 6; top.connect(c.destination); this.top = G(0, top); this.fx = G(0, this.top); this.music = G(0, this.top);
    const n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const F = (type, f, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }, loop = (rate) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(); return s; }, osc = (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const E = this.E = { out: G(0, this.fx), low: F('lowpass', 120), body: F('lowpass', 90, 2), tone: osc('sawtooth', 38), sub: osc('sine', 31) }; loop(0.5).connect(E.low).connect(E.out); E.tone.connect(E.body).connect(G(0.35, E.out)); E.sub.connect(G(0.5, E.out)); // motor principal: rugido, zumbido y graves
    this.jets = G(0, this.fx); loop(1).connect(F('bandpass', 2600, 0.6)).connect(this.jets); // propulsores chicos
    // la música de fondo va directo; la radio, por un parlante chico que se oye menos lejos del asiento
    this.cone = F('lowpass', 9000); this.speaker = F('highpass', 140); this.speaker.connect(this.cone).connect(this.music); this.ear = c.createAnalyser(); this.ear.fftSize = 256; this.ear.smoothingTimeConstant = 0.75; this.speaker.connect(this.ear); this.bins = new Uint8Array(128);
    this.back = MINE.back.length ? new Tape(c, this.music, 'Fondo', MINE.back) : null; this.stations = MINE.radio.map(([name, l]) => new Tape(c, this.speaker, name, l)); this.volumes(); this.back?.start();
  }
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime, P = prefs.sound; for (const [g, v, k] of [[this.top, P.general, 1], [this.fx, P.fx, 1.7], [this.music, P.music, 1]]) g.gain.setTargetAtTime(v * v * k, t, 0.05); } // al cuadrado: así el control se siente parejo
  set(what, v) { prefs.sound[what] = v; savePrefs(); this.volumes(); }
  /** Prende o apaga la radio. step: cambia de emisora. Devuelve el nombre de lo que suena */
  tune(on, step = 0) {
    this.unlock(); const L = this.stations, P = prefs.sound; if (!L.length) return ''; P.station = (P.station + step) % L.length; this.radio = on; savePrefs();
    L.forEach((s, i) => (on && i === P.station ? s.start() : s.stop())); if (on) this.back?.stop(); else if (!this.hushed) this.back?.start(); return on ? L[P.station].name : '';
  }
  /** Suena otra cosa (el video): se callan la radio y la música de fondo */
  hush(on) { this.hushed = on; if (on) { this.radio = false; this.stations.forEach((s) => s.stop()); this.back?.stop(); } else if (!this.radio) this.back?.start(); }
  /** Otro tema de la misma emisora: 1 el siguiente, −1 el anterior */
  track(step) { const s = this.stations[prefs.sound.station]; if (!s || !this.radio) return this.tune(true); if (step < 0) s.back(); else s.skip(); return s.name; }
  /** Lo que muestra la pantalla de la radio */
  get dialNow() {
    const n = this.dial, at = n ? prefs.sound.station % n : 0, s = this.stations[at], wave = []; if (this.radio && this.ear) { this.ear.getByteFrequencyData(this.bins); for (let i = 0; i < 16; i++) { const a = Math.floor(1.5 ** (i * 0.72)), b = Math.max(a + 1, Math.floor(1.5 ** ((i + 1) * 0.72))); let v = 0; for (let j = a; j < b && j < 128; j++) v = Math.max(v, this.bins[j]); wave.push(v / 255); } }
    return { on: this.radio, dial: n, at, station: MINE.radio[at]?.[0] || '', track: s?.now?.name || '', wave };
  }
  puff(d, f, g, type = 'lowpass', at = 0, out = this.fx) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), l = c.createBiquadFilter(), v = c.createGain(); s.buffer = this.noise; l.type = type; l.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.004); v.gain.exponentialRampToValueAtTime(g * 0.001, t + d); s.connect(l).connect(v).connect(out); s.start(t, Math.random() * 2); s.stop(t + d); }
  knock(f, d, g, type = 'sine', to = f, at = 0, out = this.fx) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + d); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.006); v.gain.exponentialRampToValueAtTime(g * 0.001, t + d); o.connect(v).connect(out); o.start(t); o.stop(t + d + 0.02); }
  /** Un paso con bota sobre la chapa: talón, planta y un eco corto del piso. run: 0 caminando, 1 corriendo */
  stride(run) {
    const c = this.ctx, side = this.left = !this.left, r = (k) => 1 + (Math.random() - 0.5) * k, g = (0.75 + 0.35 * run) * r(0.25), p = c.createStereoPanner(), toe = (0.085 - 0.035 * run) * r(0.2); p.pan.value = side ? -0.16 : 0.16; p.connect(this.fx); setTimeout(() => p.disconnect(), 600);
    this.knock(104 * r(0.1), 0.085, 0.42 * g, 'sine', 52, 0, p); this.puff(0.06, 520 * r(0.3), 0.5 * g, 'lowpass', 0, p); // talón
    this.puff(0.075, 1250 * r(0.35), 0.15 * g, 'bandpass', toe, p); this.knock(150 * r(0.12), 0.05, 0.1 * g, 'sine', 90, toe, p); // planta
    this.knock((side ? 236 : 251) * r(0.05), 0.16, 0.035 * g, 'triangle', 228, 0.008, p); // la chapa resuena apenas
  }
  /** 'alarm': algo viene de frente · 'hit': golpe contra el casco
   *  'step': un paso sobre la chapa · 'place': una pieza que encaja · 'tap': dedo en una pantalla · 'boton': tecla del tablero, más aguda hacia la derecha (tone 0 a 1) */
  play(name, tone = 0.5) {
    if (this.ctx?.state !== 'running') return;
    if (name === 'step') this.stride(0); if (name === 'tap') { this.puff(0.03, 2100, 0.16, 'bandpass'); this.knock(880, 0.05, 0.05); }
    if (name === 'boton') { this.puff(0.02, 3000, 0.3, 'bandpass'); this.knock(190, 0.05, 0.22, 'triangle', 120); this.knock(620 + 520 * tone, 0.09, 0.06, 'sine', 620 + 520 * tone, 0.03); this.puff(0.015, 2200, 0.14, 'bandpass', 0.09); }
    if (name === 'alarm') for (const [f, at] of [[740, 0], [988, 0.13]]) this.knock(f, 0.16, 0.16, 'triangle', f, at);
    if (name === 'hit') { this.puff(0.9, 260, 1.5); this.puff(0.25, 1700, 0.7, 'bandpass'); this.knock(62, 0.8, 1.1, 'sine', 30); this.knock(143, 0.5, 0.4, 'triangle', 96, 0.02); for (let i = 0; i < 5; i++) this.puff(0.06, 2400 + 900 * Math.random(), 0.18, 'bandpass', 0.25 + 0.9 * Math.random()); }
    if (name === 'place') { this.puff(0.14, 1100, 0.6); this.knock(165, 0.18, 0.5, 'triangle', 85); this.puff(0.05, 3200, 0.25, 'bandpass', 0.11); this.knock(1250, 0.09, 0.07, 'sine', 1180, 0.11); }
  }
  /** Lo continuo. power: motor 0..1 · jets: propulsores · near: qué tan cerca se oye el motor · seat: sentado frente a la radio · steps: avance de los pasos (Walker.step), null si no camina */
  update(dt, { power = 0, jets = 0, near = 1, seat = true, steps = null }) {
    if (this.ctx?.state !== 'running') return; const n = steps === null ? null : Math.floor(steps / STRIDE), T = this.ctx.currentTime; if (n !== this.foot) { if (n !== null && n === this.foot + 1) { this.stride(clamp((0.38 - (T - (this.fell || 0))) / 0.08, 0, 1)); this.fell = T; } this.foot = n; } // suena justo cuando el pie apoya: ahí la vista está en su punto más bajo
    this.pace -= dt; if (this.pace > 0) return; this.pace = 0.05; // veinte veces por segundo alcanza
    const t = this.ctx.currentTime, to = (x, v, k = 0.12) => x.setTargetAtTime(v, t, k), E = this.E, p = clamp(power, 0, 1);
    to(E.out.gain, p < 0.01 ? 0 : (0.08 + 0.36 * p) * near); to(E.low.frequency, 90 + 420 * p * near); to(E.body.frequency, 70 + 180 * p); to(E.tone.frequency, 34 + 16 * p, 0.4); to(E.sub.frequency, 28 + 10 * p, 0.4);
    to(this.jets.gain, 0.12 * clamp(jets, 0, 1), 0.05); to(this.cone.frequency, seat ? 9000 : 1100, 0.3);
  }
}
