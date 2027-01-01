// Nova en pantalla, siempre arriba a la izquierda: su cara, lo que dice y, si hay un video, un reproductor chico.
// El recuadro nunca salta: crece, se achica y cambia de texto con animación, y un estado nuevo espera a confirmarse.
import { keyText } from './keys.js';
import { mouthAt, Settled, speechTime } from './talk.js';
import { NovaFace } from './novaFace.js';

const STATE = { calma: 'En reposo', habla: 'Hablando', alerta: 'Atenta', musica: 'Con tu música', piensa: 'Pensando…' }, REST = { open: 0, wide: 0.5 };
const FADE = 0.14, LEAVE = 0.24, SPRING = 15, SIDE = 34; // segundos del texto y del recuadro al irse · bordes a los lados del video, en px
/** Tamaño del reproductor que muestra Nova: ancho elegido en Opciones, sin tapar más de un tercio del alto */
export const reelWidth = (want) => Math.round(Math.max(110, Math.min(want || 213, innerWidth - 28 - SIDE, innerHeight * 0.6)));
export class TalkView {
  /** el: contenedor · press(hablando): un clic sobre ella · ask(qué, texto): lo que se hace en el chat: 'enviar', 'si', 'no' o 'copiar' */
  constructor(el, press, ask) {
    this.el = el; el.innerHTML = '<div class="in"><canvas aria-hidden="true"></canvas><div class="say"><strong>Nova</strong> <em></em><p aria-live="polite"></p><small></small></div><form class="write" hidden><div class="url" hidden><span></span><button type="button" data-do="copiar">Copiar</button></div><div class="yes" hidden><button type="button" class="on" data-do="si"></button><button type="button" data-do="no">No</button></div><input maxlength="400" autocomplete="off" spellcheck="false" placeholder="Escribile a Nova…" aria-label="Mensaje para Nova"></form><div class="reelBox"></div></div>';
    this.box = el.firstChild; this.face = new NovaFace(el.querySelector('canvas')); this.say = el.querySelector('.say'); this.state = el.querySelector('em'); this.p = el.querySelector('p'); this.note = el.querySelector('small'); this.slot = el.querySelector('.reelBox');
    this.on = false; this.gone = 0; this.line = ''; this.t = 0; this.lips = { open: 0, wide: 0.5 }; this.text = new Settled(''); this.base = new Settled('calma'); this.want = { text: '', now: 'calma', note: '' }; this.seen = { text: null, now: '', note: '' }; this.fade = 0; this.w = this.h = this.vw = this.vh = this.inH = 0; this.size = 213; this.fold = false; this.corners = [[0, 0], [0, 0], [0, 0], [0, 0]]; this.cut = [0, 0];
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.form = el.querySelector('.write'); this.input = el.querySelector('input'); this.talkC = {};
    el.onclick = (e) => { const b = e.target.closest('[data-do]'); if (b) { ask(b.dataset.do); return this.chatC && this.input.focus(); } if (!this.chatC) press(!!this.asked); else if (!e.target.closest('.url')) this.input.focus(); }; this.form.onsubmit = (e) => { e.preventDefault(); ask('enviar', this.input.value); };
    new ResizeObserver(() => { this.inH = this.box.offsetHeight; }).observe(this.box);
  }
  /** on: se la ve · text: lo que dice ('' calla) · more: hay algo después · note: decir cómo seguir · mood: 'alerta', 'musica' o '' */
  show(on, text = '', more = false, note = true, mood = '') { this.on = on; this.asked = text; this.more = more; this.hint = note; this.mood = mood || 'calma'; }
  /** Chat abierto o null. c: {busy, offer, link} · yes: nombre de la tecla que acepta */
  chat(c, yes = 'Y') {
    const S = this.talkC, on = !!c, busy = !!c?.busy, link = c?.link || '', offer = !!c?.offer; this.chatC = on; this.busy = busy; if (S.on === on && S.busy === busy && S.link === link && S.offer === offer && S.yes === yes) return; const f = this.form;
    if (S.on !== on) { f.hidden = !on; this.el.classList.toggle('chat', on); } f.querySelector('.url').hidden = !link; f.querySelector('.url span').textContent = link; f.querySelector('[data-do="copiar"]').textContent = 'Copiar'; f.querySelector('.yes').hidden = !offer; f.querySelector('[data-do="si"]').textContent = `Dale (${yes})`; this.input.readOnly = busy; Object.assign(S, { on, busy, link, offer, yes });
  }
  /** Escribe el estado nuevo. Se llama con el texto viejo ya apagado */
  put() {
    const { text, now, note } = this.want, s = this.seen, el = this.el; if (text !== s.text) { this.p.innerHTML = keyText(text).replace(/&/g, '&amp;').replace(/</g, '&lt;'); this.line = this.p.textContent; this.t = 0; if (text) this.face.bump(); el.classList.toggle('talk', !!text); el.title = text ? '' : 'Opciones (Esc)'; }
    this.state.textContent = STATE[now]; this.note.textContent = note; el.dataset.mood = now; this.face.mood = now === 'piensa' ? 'calma' : now; s.text = text; s.now = now; s.note = note;
  }
  /** Por cuadro: confirma el estado, anima el recuadro y mueve la cara */
  update(dt) {
    dt = Math.min(dt, 0.1); const el = this.el, W = this.want, s = this.seen, text = this.text.set(this.asked || '', dt, this.asked ? 0 : 0.35), base = this.base.set(this.mood, dt, this.mood === 'alerta' ? 0 : this.mood === 'musica' ? 0.4 : 0.9);
    W.text = text; W.now = base === 'alerta' ? base : this.busy && (this.chatC || !text) ? 'piensa' : text ? 'habla' : base; if (this.chatC) W.note = 'Enter: enviar · Esc: cerrar'; else if (this.asked || !text) W.note = text && this.hint ? (this.more ? 'Enter: seguir' : 'Enter: listo') : '';
    if (!this.on) { if (el.hidden) return; this.gone += dt; el.classList.add('off'); if (this.gone < LEAVE && !this.still) return this.face.draw(dt, REST); el.hidden = true; if (this.fold) this.unfold(); return; }
    this.gone = 0; const scene = document.body.dataset.pc === 'on' ? 'pc' : document.body.dataset.screen, fresh = el.hidden || scene !== this.scene; this.scene = scene;
    if (fresh) { el.hidden = false; this.put(); this.fade = 0; this.say.style.opacity = ''; this.inH = this.box.offsetHeight; if (this.fold) this.unfold(); this.w = this.h = 0; } el.classList.remove('off');
    const swap = W.text !== s.text || W.now !== s.now; // primero se apaga lo viejo, después entra lo nuevo
    if (swap) { this.fade += dt; if (this.fade >= FADE || this.still) { this.put(); this.fade = 0; } } else { this.fade = 0; if (W.note !== s.note) this.note.textContent = s.note = W.note; }
    const dim = this.fade > 0; if (dim !== this.dim) { this.dim = dim; this.say.style.opacity = dim ? '0' : ''; }
    this.grow(dt); if (s.text) this.t += dt; this.face.draw(dt, s.text && !dim && this.t < speechTime(this.line) ? mouthAt(this.line, this.t, this.lips) : REST);
  }
  /** El recuadro va hacia el tamaño de lo que tiene adentro */
  grow(dt) {
    if (this.scene === 'pc') { const W = Math.min(innerWidth - 28, Math.max(300, this.reeling || this.fold ? this.size + SIDE : 0)); return this.reach(W, W, this.inH + 2 - (this.fold ? this.slot.offsetHeight + 12 : 0), dt); }
    const cine = this.scene === 'cine', wide = this.reeling ? this.size + SIDE : 247, inner = Math.min(innerWidth - 28, cine ? 540 : Math.max(this.seen.text || this.chatC ? 410 : 247, this.fold ? this.size + SIDE : wide)), W = Math.min(innerWidth - 28, cine ? 540 : Math.max(this.seen.text || this.chatC ? 410 : 247, wide)), H = this.inH + 2 - (this.fold ? this.slot.offsetHeight + 12 : 0); this.reach(W, inner, H, dt);
  }
  /** Acerca el recuadro a ese ancho y alto */
  reach(W, inner, H, dt) {
    if (inner !== this.inner) { this.inner = inner; this.box.style.width = `${inner - 2}px`; this.inH = this.box.offsetHeight; }
    if (this.w === W && this.h === H) return; if (!this.w || this.still) { this.w = W; this.h = H; this.vw = this.vh = 0; } dt = Math.min(dt, 0.033); // un resorte sin rebote: arranca y frena suave
    this.vw += ((W - this.w) * SPRING - this.vw * 2) * SPRING * dt; this.vh += ((H - this.h) * SPRING - this.vh * 2) * SPRING * dt; this.w += this.vw * dt; this.h += this.vh * dt; if (Math.abs(W - this.w) < 0.4 && Math.abs(H - this.h) < 0.4 && Math.abs(this.vw) + Math.abs(this.vh) < 12) { this.vw = this.vh = 0; this.w = W; this.h = H; if (this.fold) this.unfold(); }
    this.el.style.width = `${this.w.toFixed(1)}px`; this.el.style.height = `${this.h.toFixed(1)}px`; document.body.style.setProperty('--nova', `${Math.round(this.h)}px`);
  }
  unfold() { this.fold = false; this.el.classList.remove('reel'); this.inH = this.box.offsetHeight; }
  /** Abre o cierra el lugar del video. Devuelve sus esquinas en la pantalla mientras se vea; `cut` dice cuánto tapa todavía el recuadro, a la derecha y abajo (0 a 1) */
  reel(on, size = 213) {
    const el = this.el, live = this.on && !el.hidden; on &&= live; if (size !== this.size || !this.sized) { this.size = size; this.sized = true; document.body.style.setProperty('--reel', `${size}px`); }
    if (on && !this.reeling) { this.reeling = true; this.fold = false; el.classList.add('reel'); } else if (!on && this.reeling) { this.reeling = false; this.fold = true; } if (!live || !(this.reeling || this.fold)) return null;
    const r = this.slot.getBoundingClientRect(), b = el.getBoundingClientRect(), c = this.corners; if (!r.width) return null; c[0][0] = c[3][0] = r.left; c[1][0] = c[2][0] = r.right; c[0][1] = c[1][1] = r.top; c[2][1] = c[3][1] = r.bottom;
    this.cut[0] = Math.max(0, Math.min(1, (r.right - b.right + 2) / r.width)); this.cut[1] = Math.max(0, Math.min(1, (r.bottom - b.bottom + 2) / r.height)); return c;
  }
}
