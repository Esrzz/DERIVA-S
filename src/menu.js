// Menú principal y de pausa: partida, nave, ajustes y ubicación.
import { HULLS } from './hulls.js';

const $ = (id) => document.getElementById(id);

export class Menu {
  /** on: { play, observe, launch(hull, intro, explore), hull(id), help } */
  constructor(on) {
    this.on = on; this.page = 'main'; this.hull = 0; this.picking = 'new';
    $('mPlay').onclick = () => on.play();
    $('mNew').onclick = () => { this.picking = 'new'; this.go('ships'); };
    $('mHull').onclick = () => { this.picking = 'swap'; this.go('ships'); };
    $('mObserve').onclick = () => on.observe();
    $('mSet').onclick = () => this.go('settings');
    $('mHelp').onclick = () => on.help();
    document.querySelectorAll('[data-menu-back]').forEach((b) => { b.onclick = () => this.back(); });
    $('hExplore').onchange = () => this.kind();
    $('hPrev').onclick = () => this.step(-1);
    $('hNext').onclick = () => this.step(1);
    $('hGo').onclick = () => { const id = HULLS[this.hull].id; if (this.picking === 'new') on.launch(id, $('hIntro').checked, $('hExplore').checked); else { on.hull(id, true); this.go('main'); } };
    addEventListener('keydown', (e) => {
      if (!this.isOpen || e.defaultPrevented || $('help').open || e.target.matches?.('select, input')) return;
      if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); if (this.page !== 'main') this.back(); else if (this.canResume) on.play(); }
      if (this.page === 'ships' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) this.step(e.key === 'ArrowLeft' ? -1 : 1);
      if (this.page === 'main' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const list = [...$('mMain').querySelectorAll('button:not([hidden])')], i = list.indexOf(document.activeElement);
        list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1) + (i < 0 && e.key === 'ArrowUp' ? 1 : 0)) % list.length].focus();
      }
    });
  }
  get isOpen() { return !$('menu').hidden; }
  open({ hasGame, inGame, hull, introSeen, explore }) {
    this.canResume = inGame; this.current = hull; this.hasGame = hasGame;
    this.hull = Math.max(0, HULLS.findIndex((h) => h.id === hull));
    $('menu').hidden = false;
    $('mPlay').hidden = !hasGame;
    $('mHull').hidden = !hasGame || !explore; // en la historia la nave es una sola, y crece
    $('hIntro').checked = !introSeen; $('hExplore').checked = !!explore && hasGame;
    this.go('main');
  }
  close() { this.stash(); $('menu').hidden = true; }
  /** El panel de ajustes es uno solo: se presta al menú y vuelve a su lugar */
  stash() { if ($('settings').parentElement !== document.body) { document.body.append($('settings')); $('settings').hidden = true; } }
  go(page) {
    this.page = page;
    this.stash();
    for (const [p, id] of [['main', 'mMain'], ['ships', 'mShips'], ['settings', 'mSettings']]) $(id).hidden = p !== page;
    $('mWhere').hidden = page !== 'main';
    if (page === 'settings') { $('mSetSlot').append($('settings')); $('settings').hidden = false; }
    if (page === 'ships') {
      $('hTitle').textContent = this.picking === 'new' ? 'Elegí tu nave' : 'Cambiar de nave';
      $('hExploreRow').hidden = this.picking !== 'new'; this.kind();
      $('hWarn').hidden = !(this.picking === 'new' && this.hasGame);
      $('hGo').textContent = this.picking === 'new' ? 'Empezar' : 'Usar esta nave';
      this.step(0);
      $('hGo').focus();
    } else document.querySelector(page === 'main' ? '#mMain button:not([hidden])' : '#mSettings [data-menu-back]').focus();
  }
  /** La historia muestra siempre el primer despegue, y todas las naves tienen el mismo tope de velocidad */
  kind() { const free = $('hExplore').checked; $('hIntroRow').hidden = this.picking !== 'new' || !free; $('hSpeed').parentElement.hidden = $('hSpeed').parentElement.previousElementSibling.hidden = this.picking === 'new' && !free; }
  back() { if (this.page === 'ships') this.on.hull(this.current); this.hull = HULLS.findIndex((h) => h.id === this.current); this.go('main'); }
  step(d) {
    this.hull = (this.hull + d + HULLS.length) % HULLS.length;
    const h = HULLS[this.hull];
    this.on.hull(h.id);
    if (this.picking === 'swap' && d === 0) this.current = h.id;
    $('hName').textContent = h.name; $('hRole').textContent = `${h.role}, ${this.hull + 1} de ${HULLS.length}`;
    $('hText').textContent = h.text; $('hCompare').textContent = h.compare;
    $('hLen').textContent = `${this.on.length()} m`; $('hCrew').textContent = h.crew;
    for (const [id, v] of [['hTurn', h.turn / 6], ['hSpeed', h.speed / 1.4], ['hThrust', h.thrust / 4.5]]) $(id).value = v;
  }
  where(list, note) {
    const html = list.map(([k, v]) => `<li><small>${k}</small><span></span></li>`).join('');
    if ($('wList').dataset.key !== JSON.stringify(list)) {
      $('wList').dataset.key = JSON.stringify(list);
      $('wList').innerHTML = html;
      $('wList').querySelectorAll('span').forEach((s, i) => { s.textContent = list[i][1]; });
    }
    $('wNote').textContent = note;
  }
}
