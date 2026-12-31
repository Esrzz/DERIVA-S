// Controles reasignables. El juego siempre pregunta por la tecla original; acá se traduce lo que apretaste a esa tecla.
import { prefs, savePrefs } from './prefs.js';

/** [tecla original, qué hace] por grupo */
export const ACTIONS = [
  ['Volar y caminar', [['KeyW', 'Acelerar · caminar adelante'], ['KeyS', 'Frenar · caminar atrás'], ['KeyA', 'Ir a la izquierda'], ['KeyD', 'Ir a la derecha'], ['Space', 'Subir'], ['KeyC', 'Bajar'], ['KeyQ', 'Rolar a la izquierda'], ['KeyE', 'Rolar a la derecha'], ['ShiftLeft', 'Doble aceleración · correr']]],
  ['Nave', [['KeyY', 'Hacer lo que pide la misión'], ['KeyG', 'Piloto automático'], ['KeyR', 'Apuntar al destino · girar la pieza'], ['KeyX', 'Aterrizar o despegar'], ['KeyV', 'Primera o tercera persona'], ['KeyH', 'Asistencia'], ['KeyT', 'Marcar lo que está en la mira'], ['Tab', 'Siguiente destino'], ['KeyZ', 'Volver a mirar al frente'], ['KeyK', 'Prender o apagar la radio'], ['KeyU', 'Otra emisora'], ['Semicolon', 'Chatear con Nova']]],
  ['Astronauta', [['KeyF', 'Usar · levantarse del asiento'], ['KeyB', 'Construir']]],
  ['Pantallas', [['KeyM', 'Computadora'], ['F2', 'Mapa'], ['KeyI', 'Ficha completa'], ['KeyO', 'Órbitas'], ['KeyL', 'Nombres'], ['KeyN', 'Nebulosas'], ['KeyJ', 'Asteroides y cometas']]],
];
const ALL = ACTIONS.flatMap(([, l]) => l.map(([c]) => c)), FIXED = new Set(['Escape', 'Enter', 'Backspace', 'Slash', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
prefs.keys ||= {}; for (const c in prefs.keys) if (/^(Control|Alt|Meta)/.test(prefs.keys[c])) delete prefs.keys[c];
const NAMES = { Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift derecho', ControlLeft: 'Ctrl', ControlRight: 'Ctrl derecho', AltLeft: 'Alt', AltRight: 'Alt derecho', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Bloq Mayús', Comma: ',', Period: '.', Minus: '-', Semicolon: 'Ñ', Quote: '´', Backquote: '|', BracketLeft: '`', BracketRight: '+' };
export const keyOf = (code) => prefs.keys[code] || code;
export const nameOf = (code) => NAMES[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
let back = null;
/** Tecla apretada → tecla original de la acción que tiene asignada ('' si quedó libre) */
export function translate(code) {
  if (code === 'ShiftRight' && keyOf('ShiftLeft') === 'ShiftLeft') return 'ShiftLeft';
  back ||= new Map([...ALL].sort((a, b) => !!prefs.keys[a] - !!prefs.keys[b]).map((c) => [keyOf(c), c])); return back.get(code) ?? (ALL.includes(code) ? '' : code);
}
/** Asigna una tecla. Si ya la usaba otra acción, se intercambian. Devuelve el aviso */
export function bind(action, code) {
  if (/^(Control|Alt|Meta|OS)/.test(code)) return `${nameOf(code)} no se puede usar: la necesita el navegador`;
  if (FIXED.has(code)) return `${nameOf(code)} no se puede usar: ya cumple otra función`;
  const other = ALL.find((c) => c !== action && keyOf(c) === code), was = keyOf(action); prefs.keys[action] = code; if (other) prefs.keys[other] = was;
  for (const c of ALL) if (prefs.keys[c] === c) delete prefs.keys[c]; back = null; savePrefs(); return other ? 'Se intercambió con la acción que la usaba' : '';
}
export function resetKeys() { prefs.keys = {}; back = null; savePrefs(); }
/** Cambia [G], [Espacio] o [F2] por el nombre de la tecla que hoy hace eso */
export const keyText = (s) => String(s).replace(/\[(Espacio|Tab|Shift|F2|[A-ZÑ])\]/g, (_, n) => nameOf(keyOf({ Espacio: 'Space', Shift: 'ShiftLeft', Tab: 'Tab', F2: 'F2', Ñ: 'Semicolon' }[n] || `Key${n}`)));
