// Tus temas: los archivos de src/musica, de fondo o como emisoras de radio.

/** Una lista de temas: suena en orden al azar, sin repetir hasta terminar la vuelta */
export class Tape {
  constructor(ctx, out, name, tracks) { this.ctx = ctx; this.title = name; this.tracks = tracks; this.queue = []; this.past = []; this.on = false; this.bad = 0; this.gain = ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(out); }
  get name() { return this.now ? `${this.title} · ${this.now.name}` : this.title; }
  start() { if (this.on) return; this.on = true; clearTimeout(this.off); this.gain.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.8); if (this.el) this.el.play().catch(() => {}); else this.skip(); }
  stop() { if (!this.on) return; this.on = false; this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); this.off = setTimeout(() => this.el?.pause(), 2500); }
  skip() {
    if (!this.queue.length) this.queue = this.tracks.map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); if (this.queue.length > 1 && this.queue[0] === this.now) this.queue.push(this.queue.shift());
    if (this.now) { this.past.push(this.now); if (this.past.length > 50) this.past.shift(); } this.play(this.queue.shift());
  }
  /** El tema anterior; si no hay, arranca de nuevo el que suena */
  back() { const t = this.past.pop(); if (t && this.now) this.queue.unshift(this.now); if (t || this.now) this.play(t || this.now); }
  play(t) {
    if (!this.el) { this.el = new Audio(); this.ctx.createMediaElementSource(this.el).connect(this.gain); this.el.onended = () => this.skip(); this.el.onplaying = () => { this.bad = 0; }; this.el.onerror = () => { if (++this.bad < this.tracks.length) this.skip(); }; }
    this.now = t; this.el.src = this.now.url; if (this.on) this.el.play().catch(() => {});
  }
}
/** Ordena los archivos encontrados: { ruta: url } → fondo y emisoras. Un tema en dos formatos (el .wav y su copia) cuenta una vez */
export function sortTracks(files) {
  const back = [], radio = new Map(), seen = new Set();
  for (const [path, url] of Object.entries(files)) { const id = path.replace(/\.[^.]+$/, ''); if (seen.has(id)) continue; seen.add(id); const all = path.split('/'), p = all.slice(all.indexOf('musica') + 1), t = { name: p.at(-1).replace(/\.[^.]+$/, ''), url }; if (p[0] === 'fondo') back.push(t); else if (p[0] === 'radio') { const s = p.length > 2 ? p[1] : 'Tu música'; radio.set(s, [...(radio.get(s) || []), t]); } }
  return { back, radio: [...radio] };
}
