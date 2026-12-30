// Niveles de calidad. En automático se empieza alto y se baja si el equipo no llega.
export const PRESETS = {
  baja: { pixelRatio: 1, galaxyScale: 0.25, galaxySteps: 36, nebulaScale: 0.28, nebulaSteps: 26, members: 0.25, grains: 0.35, small: 0.4, terrain: 800 },
  media: { pixelRatio: 1.5, galaxyScale: 0.38, galaxySteps: 54, nebulaScale: 0.4, nebulaSteps: 42, members: 0.6, grains: 0.7, small: 0.7, terrain: 620 },
  alta: { pixelRatio: 2, galaxyScale: 0.5, galaxySteps: 72, nebulaScale: 0.55, nebulaSteps: 64, members: 1, grains: 1, small: 1, terrain: 480 },
};
const ORDER = ['baja', 'media', 'alta'], KEY = 'deriva.calidad';

export class Quality {
  constructor(onChange, storage = globalThis.localStorage) {
    this.onChange = onChange; this.storage = storage;
    let saved; try { saved = storage?.getItem(KEY); } catch { /* sin almacenamiento */ }
    this.choice = saved === 'auto' || PRESETS[saved] ? saved : 'auto';
    this.level = this.choice === 'auto' ? 'alta' : this.choice;
    this.fps = 0; this.time = 0; this.frames = 0; this.slow = 0;
  }
  get preset() { return PRESETS[this.level]; }
  set(choice) {
    this.choice = choice;
    this.level = choice === 'auto' ? 'alta' : choice;
    this.slow = 0; this.trial = null; this.capped = false;
    try { this.storage?.setItem(KEY, choice); } catch { /* sin almacenamiento */ }
    this.onChange(this.preset);
  }
  /** dt en segundos. Las pausas largas (pestaña oculta) no cuentan como lentitud. */
  tick(dt) {
    if (dt <= 0 || dt > 0.25) { this.time = this.frames = 0; return; }
    this.time += dt; this.frames++;
    if (this.time < 1) return;
    this.fps = this.frames / this.time;
    this.time = this.frames = 0;
    if (this.choice !== 'auto' || this.capped) return;
    if (this.trial && ++this.trial.sec >= 3) {
      // Bajar no ayudó: el límite es otro (pantalla, batería, navegador). Se vuelve a la calidad anterior.
      const { from, fps } = this.trial; this.trial = null;
      if (this.fps < fps * 1.12) { this.level = from; this.capped = true; this.slow = 0; return this.onChange(this.preset); }
    }
    if (this.trial) return;
    this.slow = this.fps < 40 ? this.slow + 1 : 0;
    const i = ORDER.indexOf(this.level);
    if (this.slow >= 3 && i > 0) { this.trial = { from: this.level, fps: this.fps, sec: 0 }; this.level = ORDER[i - 1]; this.slow = 0; this.onChange(this.preset); }
  }
}
