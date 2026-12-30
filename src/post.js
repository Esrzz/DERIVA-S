// Resplandor de lámparas, pantallas, motores, plasma y Sol. Se suma encima del cuadro ya dibujado: no cambia cómo dibuja el resto.
import * as THREE from 'three';

const VERT = 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (body, uniforms, extra) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tA: { value: null }, uPx: { value: new THREE.Vector2() }, ...uniforms }, vertexShader: VERT, fragmentShader: `uniform sampler2D tA; uniform vec2 uPx; varying vec2 vU; ${body}`, ...extra });
const SIZES = [4, 8, 16, 32];

export class Bloom {
  constructor(renderer) {
    this.w = this.h = 0; this.shot = null; this.size = new THREE.Vector2(); this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.targets = SIZES.map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    // El umbral va después de promediar 4×4 píxeles: una estrella suelta no llega, una lámpara sí. Lo claro y sin color (paredes, nieve) pesa menos que lo que brilla
    this.bright = pass(`uniform float uFrom; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) c += min(texture2D(tA, vU + uPx * (vec2(i & 1, i >> 1) * 2.0 - 1.0)).rgb, 1.0); c *= 0.25; float m = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), k = smoothstep(uFrom, 1.0, m), s = (m - lo) / max(m, 1e-3); gl_FragColor = vec4(c * k * (0.3 + 0.7 * max(smoothstep(0.12, 0.45, s), smoothstep(0.93, 0.99, lo))), 1.0); }`, { uFrom: { value: 0.8 } });
    this.down = pass('void main() { vec3 c = texture2D(tA, vU).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture2D(tA, vU + uPx * (vec2(i & 1, i >> 1) * 2.0 - 1.0)).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }');
    const TENT = 'vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2.0 - 1.0; c += texture2D(tA, vU + uPx * d * 0.5).rgb * 2.0 + texture2D(tA, vU + uPx * (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, d.x))).rgb; } c /= 12.0;';
    this.up = pass(`void main() { ${TENT} gl_FragColor = vec4(c, 1.0); }`, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.last = pass(`uniform float uK; void main() { ${TENT} c = 1.0 - exp(-c * uK); float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) / 255.0; gl_FragColor = vec4(c + n * step(0.002, c.r + c.g + c.b), 1.0); }`, { uK: { value: 0.2 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor }); // mezcla en trama: nunca pasa de blanco
    for (const m of [this.bright, this.down, this.up, this.last]) { this.quad.material = m; renderer.compile(this.scene, this.camera); }
  }
  draw(r, mat, from, w, h, to) { mat.uniforms.tA.value = from; mat.uniforms.uPx.value.set(1 / w, 1 / h); this.quad.material = mat; r.setRenderTarget(to); r.render(this.scene, this.camera); }
  /** Copia lo ya dibujado. blitFramebuffer resuelve el suavizado de bordes una sola vez; copyFramebufferToTexture cuesta más */
  grab(r) { const gl = r.getContext(), { w, h } = this; r.setRenderTarget(null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.properties.get(this.shot).__webglFramebuffer); gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  /** Llamar con el cuadro terminado. amount: 0 a 1 */
  render(renderer, amount = 1) {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size); if (!w || !h || amount <= 0) return;
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.shot?.dispose(); this.shot = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); renderer.initRenderTarget(this.shot); this.targets.forEach((t, i) => t.setSize(Math.max(1, Math.round(w / SIZES[i])), Math.max(1, Math.round(h / SIZES[i])))); }
    const T = this.targets, auto = renderer.autoClear; renderer.autoClear = false; this.grab(renderer); this.draw(renderer, this.bright, this.shot.texture, w, h, T[0]);
    for (let i = 1; i < T.length; i++) this.draw(renderer, this.down, T[i - 1].texture, T[i - 1].width, T[i - 1].height, T[i]);
    for (let i = T.length - 1; i > 0; i--) this.draw(renderer, this.up, T[i].texture, T[i].width, T[i].height, T[i - 1]);
    this.last.uniforms.uK.value = 0.6 * amount; this.draw(renderer, this.last, T[0].texture, T[0].width, T[0].height, null); renderer.autoClear = auto;
  }
  dispose() { this.shot?.dispose(); for (const t of this.targets) t.dispose(); for (const m of [this.bright, this.down, this.up, this.last]) m.dispose(); this.quad.geometry.dispose(); }
}
