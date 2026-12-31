// La cara de Nova: un triángulo oscuro con ojos y boca de luz, tres aspas que lo rodean y una luna que le da vueltas.
// Todo se dibuja en un lienzo chico. La boca copia las letras de lo que dice (talk.js · mouthAt).
const PI = Math.PI, TAU = PI * 2, SKIN = '#ffe3b8', mix = (a, b, k) => a + (b - a) * k;
/** Cómo se mueve en cada estado: abertura y giro de las aspas, color, brillo de atrás, sonrisa y alto de los ojos */
const MOODS = {
  calma: { open: 0, spin: 0.12, hue: 32, glow: 0.3, smile: 1, eye: 1 },
  habla: { open: 0.55, spin: 0.35, hue: 32, glow: 0.62, smile: 0.85, eye: 1.05 },
  alerta: { open: 1, spin: 1.5, hue: 8, glow: 0.9, smile: -0.35, eye: 1.25 },
  musica: { open: 0.4, spin: 0.9, hue: 38, glow: 0.55, smile: 1.25, eye: 0 },
};
/** Triángulo con las puntas redondeadas, centrado en (0, 0) y con la punta arriba */
function triangle(R, r) { const p = new Path2D(), at = (i) => [Math.sin(i * TAU / 3) * R, -Math.cos(i * TAU / 3) * R], a = at(0), b = at(1); p.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); for (const i of [1, 2, 3]) { const q = at(i), n = at(i + 1); p.arcTo(q[0], q[1], n[0], n[1], r); } p.closePath(); return p; }
/** Un aspa: gruesa al frente y afilada atrás, como la de una turbina */
function blade() { const p = new Path2D(); p.arc(0, 0, 45, -PI / 2 - 0.62, -PI / 2 + 0.5); p.quadraticCurveTo(Math.cos(-PI / 2 + 0.56) * 41, Math.sin(-PI / 2 + 0.56) * 41, Math.cos(-PI / 2 + 0.4) * 37.5, Math.sin(-PI / 2 + 0.4) * 37.5); p.quadraticCurveTo(Math.cos(-PI / 2) * 38.5, Math.sin(-PI / 2) * 38.5, Math.cos(-PI / 2 - 0.62) * 45, Math.sin(-PI / 2 - 0.62) * 45); p.closePath(); return p; }

export class NovaFace {
  constructor(canvas, size = 108) {
    this.c = canvas; this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.mood = 'calma'; this.v = { ...MOODS.calma }; this.t = 0; this.turn = 0; this.wink = 2.5; this.look = [0, 0, 0, 0, 2]; this.mouth = { open: 0, wide: 0.5 }; this.pop = 0; this.wait = 0;
    const k = Math.min(3, Math.max(1, window.devicePixelRatio || 1)); canvas.width = canvas.height = Math.round(size * k); canvas.style.width = canvas.style.height = `${size}px`; const x = this.x = canvas.getContext('2d'); this.k = canvas.width / 118;
    this.body = triangle(50, 15); this.rim = triangle(41, 11); this.blade = blade();
    const g = this.fill = x.createLinearGradient(-18, -34, 16, 30); g.addColorStop(0, '#33407e'); g.addColorStop(0.45, '#161d42'); g.addColorStop(1, '#090c1e');
    const m = this.moon = x.createRadialGradient(-1.6, -1.8, 0.4, 0, 0, 5); m.addColorStop(0, '#fffdf4'); m.addColorStop(1, '#a9a290'); this.halo = {};
  }
  /** Un gesto corto: al empezar a decir algo */
  bump() { this.pop = 1; }
  glowOf(hue) { return (this.halo[hue] ||= (() => { const g = this.x.createRadialGradient(0, 0, 8, 0, 0, 56); g.addColorStop(0, `hsl(${hue} 100% 62% / .75)`); g.addColorStop(0.55, `hsl(${hue} 100% 55% / .28)`); g.addColorStop(1, `hsl(${hue} 100% 50% / 0)`); return g; })()); }
  satellite(front) {
    const x = this.x, a = this.t * 0.9, s = Math.sin(a); if (s > 0 !== front) return; x.save(); x.rotate(-0.3); x.fillStyle = '#ffe9c4';
    for (let i = 7; i > 0; i--) { const b = a - i * 0.09; if (Math.sin(b) > 0 !== front) continue; x.globalAlpha = 0.3 * (1 - i / 8); x.beginPath(); x.arc(Math.cos(b) * 51, Math.sin(b) * 29, 2.6 - i * 0.25, 0, TAU); x.fill(); } x.globalAlpha = 1;
    x.translate(Math.cos(a) * 51, s * 29); const k = 1 + s * 0.16; x.scale(k, k); x.fillStyle = this.moon; x.beginPath(); x.arc(0, 0, 4.8, 0, TAU); x.fill(); x.fillStyle = 'rgb(90 84 70 / .45)'; x.beginPath(); x.arc(1.2, 0.9, 1.1, 0, TAU); x.arc(-1.4, 1.9, 0.7, 0, TAU); x.fill(); x.restore();
  }
  /** dt en segundos · mouth: {open, wide} de 0 a 1 */
  draw(dt, mouth) {
    this.wait -= dt; if (this.still && this.wait > 0) return; this.wait = 0.25; dt = Math.min(dt, 0.1); const x = this.x, v = this.v, to = MOODS[this.mood] || MOODS.calma, e = this.still ? 1 : 1 - Math.exp(-dt * 6), quick = this.still ? 0 : 1 - Math.exp(-dt * 24), M = this.mouth;
    for (const i in v) v[i] = mix(v[i], to[i], e); M.open = mix(M.open, mouth.open, quick); M.wide = mix(M.wide, mouth.wide, quick); this.pop *= Math.exp(-dt * 5); if (!this.still) { this.t += dt; this.turn += v.spin * dt; } const t = this.t, music = this.mood === 'musica', beat = music ? Math.abs(Math.sin(t * PI * 1.8)) : 0;
    this.wink -= dt; if (this.wink < -0.16) this.wink = 1.6 + ((t * 7.3) % 3.4); const L = this.look; L[4] -= dt; if (L[4] < 0) { L[4] = 1.4 + (t * 3.7) % 2.6; const a = t * 12.9; L[2] = this.mood === 'habla' ? 2.2 + Math.sin(a) : Math.sin(a) * 3; L[3] = Math.cos(a * 1.7) * 1.6; } L[0] = mix(L[0], L[2], e); L[1] = mix(L[1], L[3], e);
    x.setTransform(this.k, 0, 0, this.k, 0, 0); x.clearRect(0, 0, 118, 118); x.translate(59, 61 + Math.sin(t * 1.7) * 1.3 - beat * 2.5); const hue = Math.round(v.hue / 4) * 4, size = 1 + this.pop * 0.07 + M.open * 0.012;
    x.globalAlpha = v.glow * (0.86 + 0.14 * Math.sin(t * 2.3)) + M.open * 0.12; x.fillStyle = this.glowOf(hue); x.beginPath(); x.arc(0, 0, 56, 0, TAU); x.fill(); x.globalAlpha = 1; this.satellite(false);
    // aspas: se abren al hablar y giran más rápido cuando pasa algo
    x.save(); x.rotate(this.turn + PI); const out = v.open * 3 + M.open * 2.4 + beat * 2; for (let i = 0; i < 3; i++) { x.save(); x.rotate(i * TAU / 3); x.translate(0, -out); x.fillStyle = `hsl(${hue} 96% ${i === 1 ? 64 : 56}%)`; x.fill(this.blade); x.restore(); } x.restore();
    x.save(); x.rotate(Math.sin(t * 0.8) * 0.035 + (music ? Math.sin(t * PI * 0.9) * 0.13 : 0)); x.scale(size * (1 + beat * 0.02), size * (1 - beat * 0.03)); x.save(); x.scale(0.94, 0.94); x.translate(0, 3); x.fillStyle = this.fill; x.fill(this.body); x.lineWidth = 1.6; x.strokeStyle = 'rgb(150 170 255 / .4)'; x.stroke(this.body); x.lineWidth = 2; x.strokeStyle = `hsl(${hue} 98% 60% / .9)`; x.stroke(this.rim); x.restore();
    // ojos y boca
    x.fillStyle = x.strokeStyle = SKIN; x.lineCap = x.lineJoin = 'round'; x.shadowColor = `hsl(${hue} 100% 60%)`; x.shadowBlur = 5 * this.k; const X = L[0], Y = 1.5 + L[1], shut = this.wink < 0 ? Math.abs(this.wink + 0.08) / 0.08 : 1, h = 11.5 * v.eye * shut;
    for (const s of [-1, 1]) { x.beginPath(); if (v.eye < 0.35) { x.lineWidth = 2.8; x.arc(s * 10 + X, Y + 1.5, 4, PI * 1.12, PI * 1.88); x.stroke(); } else { x.roundRect(s * 10 + X - 3.1, Y - h / 2, 6.2, Math.max(1.6, h), 3.1); x.fill(); } }
    const w = 4.8 + M.wide * 3.8 - M.open * 0.8, y = Y + 11.5, curl = v.smile * (3.2 - M.open * 1.8), drop = M.open * 8.5; x.lineWidth = 2.3; x.beginPath(); x.moveTo(X * 0.7 - w, y); x.quadraticCurveTo(X * 0.7, y + curl * 1.5, X * 0.7 + w, y); if (drop > 0.6) { x.quadraticCurveTo(X * 0.7, y + curl * 1.5 + drop * 1.7, X * 0.7 - w, y); x.fill(); } x.stroke();
    x.shadowBlur = 0; x.restore(); this.satellite(true);
  }
}
