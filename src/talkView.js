// Nova en pantalla: un triángulo que flota, con una luna en órbita, y lo que dice al lado.
import { keyText } from './keys.js';

// La luna recorre la elipse; en la mitad de arriba pasa por detrás del triángulo y en la de abajo, por delante
const PATH = 'M14 52a36 11 0 0 0 72 0a36 11 0 0 0 -72 0', MOVE = `<animateMotion dur="5s" repeatCount="indefinite" path="${PATH}"/>`;
const moon = (front) => `<g opacity="${front ? 1 : 0}"><animate attributeName="opacity" dur="5s" repeatCount="indefinite" calcMode="discrete" values="${front ? '1;0' : '0;1'}" keyTimes="0;.5"/><circle r="5.4" fill="url(#nvM)">${MOVE}</circle></g>`;
export const FIGURE = `<svg viewBox="0 0 100 96" width="74" height="71" aria-hidden="true"><defs>
  <linearGradient id="nvB" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#e4fbff"/><stop offset=".5" stop-color="#7fd4f2"/><stop offset="1" stop-color="#4a7fe0"/></linearGradient>
  <radialGradient id="nvM" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#b9b3a6"/></radialGradient></defs>
  <g transform="rotate(-14 50 52)"><path d="M14 52a36 11 0 0 1 72 0" class="ring back"/>${moon(false)}</g>
  <g class="body"><path d="M50 17 82 72H18Z" fill="url(#nvB)" stroke="url(#nvB)" stroke-width="17" stroke-linejoin="round"/><g class="eyes"><rect x="37.5" y="49" width="7" height="14" rx="3.5"/><rect x="55.5" y="49" width="7" height="14" rx="3.5"/></g></g>
  <g transform="rotate(-14 50 52)"><path d="M14 52a36 11 0 0 0 72 0" class="ring"/>${moon(true)}</g></svg>`;

export class TalkView {
  /** el: contenedor · next(): pasar al siguiente mensaje */
  constructor(el, next) {
    this.el = el; el.innerHTML = `<div class="fig">${FIGURE}</div><div class="say"><strong>Nova</strong><p aria-live="polite"></p><small></small></div>`;
    this.p = el.querySelector('p'); this.note = el.querySelector('small'); this.key = ''; el.onclick = () => next(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) el.querySelector('svg').pauseAnimations?.();
  }
  /** text: lo que dice; '' la esconde. more: hay algo después */
  show(text, more = false, note = true) {
    const k = `${text}|${more}|${note}`; if (k === this.key) return; this.key = k; this.el.hidden = !text; document.body.dataset.nova = text ? 'on' : ''; if (!text) return;
    this.p.innerHTML = keyText(text).replace(/&/g, '&amp;'); this.note.textContent = note ? (more ? 'Enter: seguir' : 'Enter: listo') : '';
    this.el.classList.remove('talk'); void this.el.offsetWidth; this.el.classList.add('talk');
  }
}
