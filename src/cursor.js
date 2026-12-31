import { Steady } from './mouse.js';
// Cursor propio para los menús en pantalla completa. Cada vez que el juego suelta o captura el mouse, el navegador repite su aviso de pantalla completa; acá el mouse queda capturado y los clics se pasan a lo que está bajo este cursor.
const MOUSE = ['pointermove', 'pointerdown', 'pointerup', 'mousemove', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'wheel'], FOCUS = 'button, input, select, a[href], [tabindex]';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Cursor {
  /** active(): hay un menú abierto y el mouse sigue capturado */
  constructor(active) {
    this.active = active; this.on = false; this.x = 0; this.y = 0; this.path = []; this.under = this.down = this.grip = this.list = null; this.steady = new Steady(); this.depth = 0; this.look = 0;
    const el = this.el = document.createElement('div'); el.id = 'cursor'; el.popover = 'manual'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<svg width="20" height="26" viewBox="0 0 20 26"><path d="M1.5 1.5v19l4.8-4.4 3.2 7.6 3.6-1.5-3.2-7.4h6.6z"/></svg><p hidden></p>'; this.tip = el.lastChild; document.body.append(el);
    for (const t of MOUSE) addEventListener(t, (e) => { if (!e.isTrusted || !this.sync()) return; e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); this[t]?.(e); }, { capture: true, passive: false });
  }
  /** Lo prende o lo apaga según lo que haya abierto */
  sync() {
    const on = !!this.active(); if (on === this.on) return on; this.on = on; this.down = this.grip = null; this.shut();
    if (on) { this.x = innerWidth / 2; this.y = innerHeight / 2; this.steady.reset(performance.now()); this.depth = -1; this.tick(performance.now()); } else { this.hover(null); this.el.hidePopover(); }
    return on;
  }
  /** Por cuadro: queda encima de los cuadros que se abren y sigue a lo que se redibuja abajo */
  tick(now) {
    if (!this.sync()) return; const n = document.querySelectorAll('dialog[open]').length;
    if (n !== this.depth) { this.depth = n; if (this.el.matches(':popover-open')) this.el.hidePopover(); this.el.showPopover(); this.shut(); }
    if (now - this.look > 100 || (this.under && !this.under.isConnected)) { this.look = now; this.hover(this.at()); const t = this.still && now - this.still > 500 ? this.title() : ''; if (this.tip.textContent !== t) this.tip.textContent = t; this.tip.hidden = !t; }
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`; this.tip.classList.toggle('left', this.x > innerWidth - 260); this.tip.classList.toggle('up', this.y > innerHeight - 90);
  }
  at() { return document.elementFromPoint(this.x, this.y); }
  title() { for (let e = this.under; e && e !== document.body; e = e.parentElement) { const t = e.getAttribute('title') || [...e.children].find((c) => c.localName === 'title')?.textContent; if (t) return t; } return ''; }
  hover(el) {
    if (el === this.under && (!el || el.classList.contains('hov'))) return; if (el !== this.under) this.still = performance.now();
    for (const e of this.path) e.classList.remove('hov'); this.path = []; this.under = el;
    for (let e = el; e && e !== document.body; e = e.parentElement) { e.classList.add('hov'); this.path.push(e); }
  }
  send(el, type, e, more) {
    const C = type === 'wheel' ? WheelEvent : /^(pointer|click)/.test(type) ? PointerEvent : MouseEvent;
    return el.dispatchEvent(new C(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: this.x, clientY: this.y, button: e.button, buttons: e.buttons, detail: e.detail, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, pointerId: e.pointerId ?? 1, pointerType: 'mouse', isPrimary: true, ...more }));
  }
  pointermove(e) {
    const m = this.steady.filter(e.movementX, e.movementY, performance.now()); if (!m) return;
    this.x = clamp(this.x + m[0], 0, innerWidth - 1); this.y = clamp(this.y + m[1], 0, innerHeight - 1); this.still = performance.now();
    if (this.grip) return this.grip(); const el = this.at(); this.hover(el); if (el) { this.send(el, 'pointermove', e, { movementX: m[0], movementY: m[1] }); this.send(el, 'mousemove', e); }
  }
  pointerdown(e) {
    this.still = 0; const el = this.at(); if (!el) return; if (this.list && !this.list.contains(el)) { this.shut(); return; } this.down = el;
    this.send(el, 'pointerdown', e); if (!this.send(el, 'mousedown', e) || e.button !== 0) return;
    const f = el.closest(FOCUS), r = el.getBoundingClientRect(); if (f && !f.matches(':disabled')) f.focus({ preventScroll: true }); else document.activeElement?.blur();
    if (el.matches('input[type="range"]:not(:disabled)')) {
      const was = el.value, fire = (t) => el.dispatchEvent(new Event(t, { bubbles: true }));
      this.grip = () => { const v = el.value, a = +el.min || 0, b = +(el.max || 100), w = 16; el.value = a + (b - a) * clamp((this.x - r.left - w / 2) / (r.width - w), 0, 1); if (el.value !== v) fire('input'); };
      this.grip.end = () => { if (el.value !== was) fire('change'); }; this.grip();
    } else if (el.scrollHeight > el.clientHeight && this.x > r.left + el.clientLeft + el.clientWidth && this.x < r.right) { // la barra de desplazamiento
      const y = this.y, top = el.scrollTop; this.grip = () => { el.scrollTop = top + (this.y - y) * el.scrollHeight / el.clientHeight; };
    }
  }
  pointerup(e) {
    const el = this.at() || document.documentElement, from = this.down, grip = this.grip; this.down = this.grip = null;
    this.send(el, 'pointerup', e); this.send(el, 'mouseup', e); if (grip) { grip.end?.(); if (el !== from) return; }
    if (e.button !== 0 || !from?.isConnected) return; let a = from; while (a && !a.contains(el)) a = a.parentElement;
    if (!a || a.closest(':disabled')) return; const s = a.closest('select'); if (s) return this.choose(s);
    this.send(a, 'click', e, { detail: 1 });
  }
  wheel(e) {
    const el = this.at(); if (!el || !this.send(el, 'wheel', e, { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode })) return;
    for (let a = el; a && a !== document.body; a = a.parentElement) if (a.scrollHeight > a.clientHeight && /auto|scroll/.test(getComputedStyle(a).overflowY)) { const t = a.scrollTop; a.scrollTop += e.deltaY * (e.deltaMode ? 33 : 1); if (a.scrollTop !== t) return; }
  }
  /** Las listas del navegador no se abren con el mouse capturado: se muestran con esta */
  choose(s) {
    if (this.list) return this.shut(); const L = this.list = document.createElement('div'), r = s.getBoundingClientRect(); L.className = 'picklist'; L.popover = 'manual';
    for (const o of s.options) { const b = document.createElement('button'); b.type = 'button'; b.textContent = o.textContent; b.disabled = o.disabled; if (o.selected) b.className = 'on'; b.onclick = () => { this.shut(); if (s.value === o.value) return; s.value = o.value; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true })); }; L.append(b); }
    (s.closest('dialog') || document.body).append(L); L.showPopover(); L.style.minWidth = `${r.width}px`; L.style.left = `${clamp(r.left, 4, innerWidth - L.offsetWidth - 4)}px`; L.style.top = `${r.bottom + L.offsetHeight + 4 > innerHeight ? Math.max(4, r.top - L.offsetHeight - 2) : r.bottom + 2}px`;
    this.el.hidePopover(); this.el.showPopover();
  }
  shut() { this.list?.remove(); this.list = null; }
}
