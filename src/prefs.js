// Preferencias y partida guardada en este navegador.
const PREFS = 'deriva.ajustes', GAME = 'deriva.partida';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const prefs = { mouse: 1, full: true, invert: false, steer: 0, boards: { izq: 'mapa', der: 'sondas' }, view: 'chase', introSeen: false, show: { orbits: true, labels: true, small: true, deep: true }, ...read(PREFS) };
export const savePrefs = () => write(PREFS, prefs);
export const loadGame = () => { const g = read(GAME); return g?.v === 1 && Array.isArray(g.quat) && Array.isArray(g.pos) ? g : null; };
export const saveGame = (g) => write(GAME, { v: 1, ...g });
