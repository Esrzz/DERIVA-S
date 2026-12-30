// La computadora de la nave muestra la misma página que se abre: el mismo HTML con los mismos estilos, dibujado en una textura.

/** Tamaño de la ventana abierta, para que el texto corte igual (ver #pc en style.css) */
const size = () => { const w = innerWidth > 1000 ? Math.min(innerWidth * 0.94, ((innerHeight - 96) * 16) / 9) : 1280; return [Math.round(w), Math.round((w * 9) / 16)]; };

/** Reglas vigentes. Las de pantalla angosta se resuelven acá: dentro de la imagen medirían otra cosa */
function rules() {
  const walk = (list) => [...list].map((r) => (r.media ? (innerWidth > 1000 && matchMedia(r.conditionText).matches ? walk(r.cssRules) : '') : r.type === 1 ? r.cssText : '')).join('\n');
  return [...document.styleSheets].map((s) => { try { return walk(s.cssRules); } catch { return ''; } }).join('\n'); // una hoja ajena (una extensión) no se puede leer
}

export class Page {
  constructor(canvas, done) { this.canvas = canvas; this.done = done; this.key = ''; this.busy = false; this.css = ''; this.at = ''; const x = canvas.getContext('2d'); x.fillStyle = '#0b0d11'; x.fillRect(0, 0, canvas.width, canvas.height); }
  /** Dibuja la página si cambió. No espera: la textura se actualiza cuando la imagen está lista */
  async show(html) {
    const [w, h] = size(), key = `${w}x${h}|${html}`; if (!html || this.busy || key === this.key) return; this.busy = true; this.key = key;
    try {
      if (this.at !== `${innerWidth}x${innerHeight}`) { this.at = `${innerWidth}x${innerHeight}`; this.css = rules(); }
      const box = document.createElement('section'), style = document.createElement('style'), { width, height } = this.canvas; box.id = 'pc'; box.innerHTML = html;
      style.textContent = `${this.css}\n#pc { position: static; translate: none; margin: 0; width: ${w}px; height: ${h}px; max-height: none; border-radius: 0; box-shadow: none; } #pc::before, #pc::after { display: none; }`;
      const xml = new XMLSerializer(), img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"><body xmlns="http://www.w3.org/1999/xhtml">${xml.serializeToString(style)}${xml.serializeToString(box)}</body></foreignObject></svg>`)}`;
      await img.decode(); this.canvas.getContext('2d').drawImage(img, 0, 0, width, height); this.done();
    } catch (e) { console.warn('Monitor de la nave:', e.message || e); } finally { this.busy = false; }
  }
}
