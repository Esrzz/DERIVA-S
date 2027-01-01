// Reproductor oficial de YouTube: se ve en un monitor de la cabina, en la computadora o junto a Nova. Abre listas públicas o no listadas de YouTube y de YouTube Music.
// No se descarga nada de YouTube hasta que la persona pone una lista.
import { prefs, savePrefs } from './prefs.js';

prefs.tube = { list: '', video: '', vol: 70, ...prefs.tube };
/** Enlace o identificador → {list, video}; null si no sirve */
export function readLink(text) {
  const t = String(text || '').trim(); if (!t) return null; const ok = (s) => (/^[\w-]{10,}$/.test(s || '') ? s : ''), vid = (s) => (/^[\w-]{11}$/.test(s || '') ? s : '');
  if (/^[\w-]+$/.test(t)) return /^(PL|OL|RD|UU|FL|VL)/.test(t) && t.length > 12 ? { list: t.replace(/^VL/, ''), video: '' } : vid(t) ? { list: '', video: t } : null;
  let u; try { u = new URL(/^https?:/.test(t) ? t : `https://${t}`); } catch { return null; } if (!/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(u.hostname)) return null;
  const p = u.pathname.split('/').filter(Boolean), list = ok(u.searchParams.get('list') || (p[0] === 'browse' && /^VL/.test(p[1] || '') ? p[1].slice(2) : '')), video = vid(u.searchParams.get('v') || (u.hostname.endsWith('youtu.be') ? p[0] : ['shorts', 'embed', 'live'].includes(p[0]) ? p[1] : '')); return list || video ? { list, video } : null;
}
/** Enlace de una favorita {id, tipo: 'lista' o 'tema'} */
export const favLink = (f) => (f.tipo === 'lista' ? `https://music.youtube.com/playlist?list=${f.id}` : `https://youtu.be/${f.id}`);
/** Favoritas con lo de {list, video} sumado al final. Sin repetir lista ni nombre; quedan las últimas 20 */
export function addFav(saved, { list, video }, name) {
  const id = list || video, titulo = String(name || '').trim().slice(0, 60) || `Mi lista ${(saved?.length || 0) + 1}`; if (!id) return saved || [];
  return [...(saved || []).filter((f) => f.id !== id && f.titulo.toLowerCase() !== titulo.toLowerCase()), { id, tipo: list ? 'lista' : 'tema', titulo }].slice(-20);
}
/** Transformación CSS que lleva un rectángulo de w × h a cuatro puntos de la pantalla: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda */
export function quadCss(w, h, [a, b, c, d]) {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
  return [(b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w, (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h, 0, 0, 1, 0, a[0], a[1], 0, 1];
}
const W = 640, H = 360, WHY = { 2: 'El enlace no sirve', 5: 'Este video no se pudo reproducir', 100: 'El video ya no existe o es privado', 101: 'El dueño no deja verlo fuera de YouTube', 150: 'El dueño no deja verlo fuera de YouTube', 153: 'YouTube no reconoció la página' };

export class Tube {
  /** on(playing, held): avisa cuando empieza o deja de sonar; held: lo pausó la tecla del teclado, y hay que esperar en silencio para poder retomarlo · volume(): 0 a 1, el general del juego */
  constructor(box, { on, volume }) { this.box = box; this.on = on; this.volume = volume; this.p = null; this.ready = false; this.state = -1; this.error = ''; this.bad = 0; this.active = false; this.held = false; this.asked = false; this.css = ''; addEventListener('blur', () => setTimeout(() => { if (document.activeElement === this.frame) { this.frame.blur(); window.focus(); } }, 0)); } // el teclado vuelve al juego después de tocar el video
  get has() { return !!(prefs.tube.list || prefs.tube.video); }
  get playing() { return this.state === 1 || this.state === 3; }
  /** Está pasando de un video a otro: no suena, pero no hay que tomarlo como un corte */
  get changing() { return this.ready && this.active && !this.error && (this.state === -1 || this.state === 0 || this.state === 5) && performance.now() - this.since < 5000; }
  /** Pone una lista nueva. Devuelve false si el enlace no sirve */
  set(text) { const l = readLink(text); if (!l) return false; Object.assign(prefs.tube, l); savePrefs(); this.error = ''; this.bad = 0; this.alone = false; if (this.ready) this.cue(true); else this.open(true); return true; }
  open(play = false) {
    if (!this.has) return; this.want = play || this.want; if (this.p || this.loading) return; this.loading = true;
    const make = () => { const el = document.createElement('div'); this.box.replaceChildren(el); this.p = new window.YT.Player(el, { width: W, height: H, playerVars: { playsinline: 1, rel: 0, disablekb: 1, fs: 0, origin: location.origin, ...(prefs.tube.list ? { listType: 'playlist', list: prefs.tube.list } : {}) }, ...(prefs.tube.video ? { videoId: prefs.tube.video } : {}), events: { onReady: () => { this.ready = true; this.frame = this.p.getIframe(); this.frame.tabIndex = -1; this.loud(true); if (this.want) this.play(); }, onStateChange: (e) => this.change(e.data), onError: (e) => this.fail(e.data) } }); };
    if (window.YT?.Player) return make(); window.onYouTubeIframeAPIReady = make; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { this.loading = false; this.error = 'No se pudo conectar con YouTube'; s.remove(); }; document.head.append(s);
  }
  cue(play) { const { list, video } = prefs.tube; if (list) this.p[play ? 'loadPlaylist' : 'cuePlaylist']({ listType: 'playlist', list, index: 0 }); else this.p[play ? 'loadVideoById' : 'cueVideoById'](video); if (play) this.active = true; }
  change(s) { const was = this.playing; if (was) this.since = performance.now(); this.state = s; if (s === 1) { this.error = ''; this.bad = 0; this.active = true; this.held = this.asked = false; } if (s === 2) { this.held = !this.asked; this.asked = false; } if (this.playing !== was) this.on(this.playing, this.held); if (navigator.mediaSession) navigator.mediaSession.playbackState = this.playing ? 'playing' : this.held ? 'paused' : 'none'; }
  fail(code) {
    if (prefs.tube.list && !this.p.getPlaylist?.()?.length) { // la lista no abre: si el enlace traía un tema, suena ese
      if (prefs.tube.video && !this.alone) { this.alone = true; this.p.loadVideoById(prefs.tube.video); return; }
      this.error = 'La lista no abre: tiene que ser pública o no listada'; return;
    }
    this.error = WHY[code] || 'YouTube no pudo reproducirlo'; if (prefs.tube.list && ++this.bad < 6) setTimeout(() => this.next(), 1500); // de una lista, sigue con el próximo
  }
  play() { this.active = true; this.error = ''; if (this.ready) this.p.playVideo(); else this.open(true); }
  /** held: fue la tecla de pausa del teclado */
  pause(held = false) { this.want = false; if (!this.ready || !this.playing) { if (!held && this.held) { this.held = false; this.on(false, false); } return; } this.asked = !held; this.p.pauseVideo(); }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  next() { if (this.ready) this.p.nextVideo(); else this.play(); }
  back() { if (this.ready) this.p.previousVideo(); else this.play(); }
  jump(sec) { if (this.ready) this.p.seekTo(Math.max(0, Math.min((this.p.getDuration() || 1e9) - 1, this.p.getCurrentTime() + sec)), true); }
  turn(step) { prefs.tube.vol = Math.max(0, Math.min(100, prefs.tube.vol + step)); savePrefs(); this.loud(true); }
  loud(force) { const v = Math.round(prefs.tube.vol * this.volume()); if (this.ready && (force || v !== this.v)) { this.v = v; if (v) this.p.unMute(); this.p.setVolume(v); } }
  /** Lo que muestran el monitor y la radio */
  get info() { const d = this.ready ? this.p.getVideoData?.() || {} : {}; this.loud(); return { has: this.has, on: this.playing, loading: !this.ready && !!this.loading, title: d.title || '', by: String(d.author || '').replace(/ - Topic$/, ''), at: this.ready ? this.p.getCurrentTime?.() || 0 : 0, of: this.ready ? this.p.getDuration?.() || 0 : 0, vol: prefs.tube.vol, error: this.error }; }
  /** Dónde se ve: cuatro puntos de la pantalla o null (escondido) · how: 'nova', 'pc' o '' (monitor) · wide y tall: medidas del cuadro antes de llevarlo a esas esquinas · cut: parte tapada a la derecha y abajo, de 0 a 1 */
  place(at, how = '', tall = H, wide = W, cut = null) {
    const clip = cut && (cut[0] > 0.002 || cut[1] > 0.002) ? `inset(0 ${(cut[0] * 100).toFixed(1)}% ${(cut[1] * 100).toFixed(1)}% 0)` : ''; if (clip !== this.clip) { this.clip = clip; this.box.style.clipPath = clip; }
    const shown = !!at && this.ready, css = !shown ? 'none' : `${how}|${wide}|${tall}|${quadCss(wide, tall, at).map((x) => +x.toFixed(7)).join(',')}`; if (css === this.css) return; this.css = css;
    this.box.hidden = !shown; if (!shown) return; if (this.box.dataset.at !== how) this.box.dataset.at = how; if (tall !== this.tall || wide !== this.wide) { this.tall = tall; this.wide = wide; this.box.style.width = `${wide}px`; this.box.style.height = `${tall}px`; } this.box.style.transform = `matrix3d(${css.slice(css.lastIndexOf('|') + 1)})`;
  }
}
