// Materiales y mallas de planetas, lunas, estrellas, anillos y atmósferas.
import * as THREE from 'three';

const loader = new THREE.TextureLoader(), cache = new Map();
function texture(file, srgb = true) {
  if (!cache.has(file)) {
    const t = loader.load(`textures/${file}`);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    cache.set(file, t);
  }
  return cache.get(file);
}
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;

export const SPHERE_HI = new THREE.SphereGeometry(1, 512, 256);
export const SPHERE_LO = new THREE.SphereGeometry(1, 64, 32);
const QUAD = new THREE.PlaneGeometry(2, 2);

export const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // valor en x, gradiente analítico en yzw
  vec4 noised(vec3 x) {
    vec3 i = floor(x), w = fract(x), u = w*w*w*(w*(w*6.0-15.0)+10.0), du = 30.0*w*w*(w*(w-2.0)+1.0);
    float a = hash(i), b = hash(i+vec3(1,0,0)), c = hash(i+vec3(0,1,0)), d = hash(i+vec3(1,1,0));
    float e = hash(i+vec3(0,0,1)), f = hash(i+vec3(1,0,1)), g = hash(i+vec3(0,1,1)), h = hash(i+vec3(1,1,1));
    float k0=a, k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+g, k6=a-b-e+f, k7=-a+b+c-d+e-f-g+h;
    return vec4(k0+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,
      du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z, k2+k5*u.z+k4*u.x+k7*u.z*u.x, k3+k6*u.x+k5*u.y+k7*u.x*u.y));
  }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noised(p).x; p = p * 2.03 + 11.7; a *= 0.5; } return s; }
`;

const RING = /* glsl */ `
  uniform vec2 uRing; uniform float uRingKind; // radios en radios planetarios
  float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * smoothstep(b + s, b - s, x); }
  float ringNoise(float x) { float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(fract(sin(i * 127.1) * 43758.55), fract(sin((i + 1.0) * 127.1) * 43758.55), f); }
  float ringAlpha(float r) {
    if (r < uRing.x || r > uRing.y) return 0.0;
    if (uRingKind < 0.5) { // Saturno, límites reales de los anillos C, B y A en km
      float km = r * 58232.0, g = ringNoise(km / 420.0) * 0.6 + ringNoise(km / 130.0) * 0.4;
      return band(km, 74658.0, 92000.0, 300.0) * (0.10 + 0.14 * g) + band(km, 92000.0, 117580.0, 250.0) * (0.72 + 0.27 * g)
        + band(km, 117580.0, 122170.0, 200.0) * 0.07 + band(km, 122170.0, 136775.0, 200.0) * (0.45 + 0.18 * g) * (1.0 - band(km, 133400.0, 133745.0, 60.0));
    }
    if (uRingKind < 1.5) return band(r, 1.9935, 2.0, 0.0012) * 0.5 + band(r, 1.87, 1.873, 0.0008) * 0.2 + band(r, 1.80, 1.802, 0.0008) * 0.2; // Urano
    float x = (r - uRing.x) / (uRing.y - uRing.x);
    return smoothstep(0.0, 0.08, x) * smoothstep(1.0, 0.85, x) * (0.15 + 0.65 * ringNoise(x * 23.0 + uRingKind) * ringNoise(x * 7.0 + uRingKind * 2.0));
  }`;

export const VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vP, vV; varying vec2 vUv;
  void main() {
    vP = position; vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = mv.xyz;
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
export const FRAG_HEAD = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vP, vV; varying vec2 vUv;`;

// Aire: luz dispersada y transparencia a lo largo de un rayo (unidad = radio del cuerpo).
// La misma función pinta el cielo, el borde del planeta y la bruma sobre el terreno.
export const AIR = /* glsl */ `
  uniform vec3 uAtmo; uniform float uAtmoK, uAirTop, uInside;
  vec4 air(vec3 ro, vec3 rd, float tmax, vec3 sun, const int steps) {
    if (uAtmoK <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
    float top = 1.0 + uAirTop, b = dot(ro, rd), disc = b * b - (dot(ro, ro) - top * top);
    if (disc <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
    float sq = sqrt(disc), t0 = max(-b - sq, 0.0), t1 = min(-b + sq, tmax);
    if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);
    float H = uAirTop / 6.0, beta = 0.34 * uAtmoK / H, tau = 0.0, prev = 0.0; vec3 L = vec3(0.0);
    for (int i = 0; i < steps; i++) {
      float x = float(i + 1) / float(steps); x = mix(x, x * x, uInside);
      vec3 p = ro + rd * (t0 + (t1 - t0) * (x + prev) * 0.5); float r = length(p), mu = dot(p, sun) / r;
      float od = beta * exp(-max(r - 1.0, 0.0) / H) * smoothstep(uAirTop, uAirTop * 0.6, r - 1.0) * (t1 - t0) * (x - prev);
      float lit = smoothstep(-0.16, 0.22, mu);
      vec3 c = mix(uAtmo, vec3(dot(uAtmo, vec3(0.34))) + 0.45, (1.0 - exp(-tau * 0.35)) * 0.55);
      c = mix(vec3(1.0, 0.42, 0.16) * (0.35 + 0.65 * uAtmo.r) + uAtmo * 0.15, c, smoothstep(-0.03, 0.3, mu));
      L += exp(-tau - od * 0.5) * (1.0 - exp(-od)) * lit * c;
      tau += od; prev = x;
    }
    float s = max(dot(rd, sun), 0.0);
    return vec4(L * (1.0 + 0.9 * pow(s, 8.0) + 1.2 * pow(s, 90.0)), exp(-tau));
  }`;

const ringUniforms = (ring) => ({
  uRing: { value: new THREE.Vector2(ring ? ring.inner : 1, ring ? ring.outer : 0) }, uRingKind: { value: ring ? ring.kind : 0 },
});

/**
 * Geografía generada (ver geography.js): dos juegos de seis imágenes, una por cara de cubo, que comparten la esfera lejana y el
 * terreno cercano. gA = altura, temperatura, humedad y tono · gB = normal y hondonada.
 */
const GEO = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uGeoA, uGeoB; uniform float uGeo, uGeoN, uRange, uKind; uniform vec3 uSeaC;
  vec4 gA, gB;
  void geoRead(vec3 P) {
    vec3 a = abs(P), q; float f;
    if (a.x >= a.y && a.x >= a.z) { f = P.x > 0.0 ? 0.0 : 1.0; q = P.x > 0.0 ? P.yzx : vec3(P.z, P.y, -P.x); }
    else if (a.y >= a.z) { f = P.y > 0.0 ? 2.0 : 3.0; q = P.y > 0.0 ? P.zxy : vec3(P.x, P.z, -P.y); }
    else { f = P.z > 0.0 ? 4.0 : 5.0; q = P.z > 0.0 ? P.xyz : vec3(P.y, P.x, -P.z); }
    vec3 uv = vec3(((atan(q.xy / q.z) * 0.63661977 + 0.5) * uGeoN + 0.5) / (uGeoN + 1.0), f);
    float lod = log2(max(length(fwidth(P)) * uGeoN * 0.42, 1.0));
    gA = textureLod(uGeoA, uv, lod); gB = textureLod(uGeoB, uv, lod);
  }
  float geoHeight() { float v = (gA.r * 255.0 - 128.0) / 127.0; return sign(v) * v * v * uRange; }
  vec3 geoNormal() { return normalize(gB.xyz * 2.0 - 1.0); }

  /** Color del mar según la profundidad (km, negativa hacia abajo) */
  vec3 seaColor(float h) {
    vec3 shallow = uSeaC * 1.4 + vec3(0.01, 0.13, 0.13);
    return mix(uSeaC * 0.42, mix(uSeaC, shallow, exp(h * 14.0)), exp(h * 1.1));
  }
  /** near: 1 pegado al suelo, 0 visto de lejos · alt: altura exacta (solo cuenta de cerca) · slope: 0 llano, 1 pared */
  void geoColor(vec3 P, float alt, float slope, float near, out vec3 col, out float spec, out float emit, out float sea) {
    float h = mix(geoHeight(), alt, near), px = length(fwidth(P)), tone = gA.a, z = h / uRange;
    vec3 S = P + uSeed;
    float n1 = noised(S * 29.0).x - 0.5, n2 = (noised(S * 113.0).x - 0.5) * smoothstep(0.6, 0.15, px * 113.0), n3 = (noised(S * 470.0).x - 0.5) * smoothstep(0.6, 0.15, px * 470.0);
    float d = n1 * 0.9 + n2 * 0.7 + n3 * 0.5; spec = 0.0; emit = 0.0; sea = 0.0;
    float steep = max(slope * near, (1.0 - dot(geoNormal(), P)) * 0.45 * (1.0 - near));
    if (uKind < 0.5) { // roca sin aire: mares oscuros, tierras altas y material recién removido
      col = tone < 0.5 ? mix(uC1, uC2, smoothstep(0.05, 0.5, tone + d * 0.12)) : mix(uC2, uC3, tone * 2.0 - 1.0);
      col *= 1.0 + d * 0.32 + 0.12 * z; col = mix(col, uC3, smoothstep(0.12, 0.45, steep) * 0.3);
    } else if (uKind < 1.5) { // con mares y vida: el bioma sale de la temperatura, la humedad, la altura y la pendiente
      float T = gA.g * 200.0 - 100.0 - max(h, 0.0) * 6.5 + d * 7.0, w = gA.b + d * 0.3;
      vec3 rock = mix(uC3 * 0.42, vec3(0.13, 0.115, 0.1), 0.55), grass = mix(uC2, uC3, 0.35);
      col = mix(uC3 * (0.9 + 0.35 * d), grass, smoothstep(0.1, 0.38, w)); col = mix(col, uC2 * 0.5, smoothstep(0.4, 0.75, w));
      col = mix(col, mix(uC2 * 0.55, vec3(0.13, 0.1, 0.06), 0.55), smoothstep(5.0, -3.0, T));
      col = mix(col, rock * (1.0 + 0.5 * d), max(smoothstep(0.05, 0.2, steep), smoothstep(1.6, 3.6, h + d) * 0.75));
      col = mix(col, uSeaC * 0.9 + 0.01, (0.5 - tone) * 1.5 * (1.0 - near) * step(tone, 0.5));
      float beach = smoothstep(0.012, 0.003, h + d * 0.006) * near; col = mix(col, uC3 * 1.15, beach * (1.0 - smoothstep(0.03, 0.1, slope)));
      float snow = smoothstep(-2.0, -7.0, T + steep * 22.0); col = mix(col, vec3(0.80, 0.85, 0.9), snow);
      sea = mix(smoothstep(0.004, -0.004, h), step(h, 0.0), near);
      float ice = smoothstep(-9.0, -13.0, gA.g * 200.0 - 100.0 + d * 9.0);
      col = mix(col, mix(seaColor(min(h, 0.0)), vec3(0.62, 0.7, 0.76) * (1.0 + 0.3 * d), ice), sea); spec = sea * (1.0 - ice);
    } else if (uKind < 2.5) { // desierto: llanos de arena, roca en capas, salares y escarcha
      col = mix(uC1, uC2, smoothstep(-0.25, 0.3, z + d * 0.18)); col = mix(col, uC3, smoothstep(0.3, 0.75, z + d * 0.25) * 0.6);
      col = mix(col, uC1, smoothstep(0.42, 0.1, tone + d * 0.1) * 0.75); col = mix(col, uC3, smoothstep(0.5, 0.75, tone + d * 0.12) * 0.45); col *= 1.0 + d * 0.22; col = mix(col, mix(uC3, vec3(0.75, 0.72, 0.66), 0.6), smoothstep(0.74, 0.92, tone + d * 0.08) * (1.0 - smoothstep(0.05, 0.2, steep)));
      float layer = sin(h * 95.0 + d * 9.0) + 0.6 * sin(h * 233.0 + d * 5.0);
      col = mix(col, uC1 * (1.05 + 0.32 * layer * near), smoothstep(0.03, 0.2, steep) * 0.75);
      col = mix(col, vec3(0.72, 0.74, 0.76), smoothstep(-28.0, -46.0, gA.g * 200.0 - 100.0 - max(h, 0.0) * 4.0 + d * 14.0 + steep * 40.0) * 0.8);
    } else if (uKind < 3.5) { // hielo: grietas teñidas, terreno viejo y escarcha limpia
      col = tone < 0.5 ? mix(uC1, uC2, smoothstep(0.02, 0.5, tone + d * 0.09)) : mix(uC2, uC3, tone * 2.0 - 1.0);
      col *= 1.0 + d * 0.2; col = mix(col, uC1 * vec3(0.8, 0.92, 1.08), smoothstep(0.1, 0.4, steep) * 0.45);
    } else { // lava
      float heat = max(tone * 2.0 - 1.0, 0.0), c = min(abs(n1), 1.0);
      col = mix(uC1, uC2, smoothstep(-0.1, 0.5, z + d * 0.3)) * (1.0 + 0.5 * d);
      float fine = max(smoothstep(0.05, 0.0, abs(n2 + n1 * 0.3)), 0.8 * smoothstep(0.05, 0.0, abs(n3 + n2 * 0.4))) * smoothstep(0.02, 0.3, heat) * step(px * 113.0, 0.5);
      emit = clamp(heat * (0.85 + 0.6 * d) + fine * 0.45 * near, 0.0, 1.0); col *= 1.0 - 0.6 * emit;
    }
    col *= 1.0 - clamp((gB.a - 0.5) * 1.3, -0.25, 0.55) * (1.0 - sea);
  }
  /** Brillo de la roca fundida: rojo oscuro, naranja y casi blanco */
  vec3 lavaLight(float e) { return mix(vec3(0.5, 0.03, 0.002), vec3(1.0, 0.42, 0.07), smoothstep(0.15, 0.95, e)) * e * (0.3 + 1.05 * e); }
  /** Nubes sueltas de los mundos con mares; solo se ven desde el espacio */
  float clouds(vec3 P) {
    vec3 S = P * vec3(1.0, 1.55, 1.0) + uSeed * vec3(3.1, 1.7, 2.3), w = vec3(noised(S * 1.9).x, noised(S * 1.9 + 7.0).x, noised(S * 1.9 + 13.0).x) - 0.5;
    float c = fbm(S * 2.7 + w * 2.6), e = fbm(S * 13.0 + w * 7.0);
    return smoothstep(0.47, 0.74, c + (e - 0.48) * 0.42);
  }
  /** Reflejo del Sol en agua con oleaje: rough es la dispersión de las pendientes de las olas */
  vec3 glint(vec3 N, vec3 view, vec3 sun, float rough) {
    vec3 H = normalize(view + sun); float p = 2.0 / rough, f = 0.02 + 0.98 * pow(1.0 - max(dot(view, H), 0.0), 5.0);
    float s = f * (p + 2.0) * pow(max(dot(N, H), 0.0), p) * 0.155 / max(dot(N, view), 0.12) * smoothstep(0.0, 0.12, dot(N, sun));
    return vec3(s / (1.0 + 0.35 * s));
  }`;

/** Color de la superficie según el aspecto del mundo. Lo comparten la esfera lejana y el terreno cercano. */
export const SURFACE = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap, uType, uGray, uGain, uFill, uBlank, uSeed, uSmooth, uGround;
  uniform vec3 uTint, uC1, uC2, uC3, uSunL, uSunColor;
  ${GEO}
  void surface(vec3 P, vec2 uv, float alt, float slope, float near, out vec3 col, out float spec, out float emit, out float sea) {
        vec3 S = P + uSeed * vec3(3.1, 1.7, 2.3);
        spec = 0.0; emit = 0.0; sea = 0.0;
        if (uGeo > 0.5) geoRead(P);

        if (uHasMap > 0.5) {
          col = texture2D(uMap, uv).rgb;
          float l = dot(col, vec3(0.333));
          if (uGray > 0.5) {
            // Zonas sin fotografiar (negro o blanco puro): se funden con un gris parecido al de alrededor
            float b = dot(textureLod(uMap, uv, 5.0).rgb, vec3(0.333));
            float gap = max(max(smoothstep(0.88, 0.97, l), smoothstep(0.004, 0.0, l) * (1.0 - uBlank)), max(smoothstep(0.02, 0.004, b) * (1.0 - uBlank), uBlank * smoothstep(0.24, 0.56, b)));
            float old = gap > 0.0 ? fbm(S * 5.0) * 0.6 + fbm(S * 23.0) * 0.4 : 0.5;
            col = uTint * mix(clamp(l * uGain, 0.0, 1.3), uFill * uGain * (0.55 + 0.9 * old), gap);
          } else col *= uGain;
          if (uType > 1.5) { sea = smoothstep(0.02, 0.06, col.b - col.r * 1.05) * smoothstep(0.35, 0.2, l); spec = sea; }
        } else if (uType > 0.5 && uType < 1.5) {
          float warp = fbm(S * vec3(2.0, 5.0, 2.0)) - 0.5;
          float y = P.y + warp * 0.05 * (1.0 - uSmooth);
          float b1 = fbm(vec3(y * 7.0 + uSeed, uSeed, 0.5)), b2 = fbm(vec3(y * 24.0, uSeed + 4.0, 2.5));
          float t = clamp((b1 - 0.3) * 2.2 + (b2 - 0.5) * 0.5, 0.0, 1.0);
          col = mix(uC1, mix(uC2, uC3, smoothstep(0.5, 1.0, t)), smoothstep(0.0, 0.55, t));
          col = mix(col, uC2, uSmooth * 0.75);
          col *= 0.93 + 0.14 * fbm(S * vec3(6.0, 40.0, 6.0));
        } else if (uGeo > 0.5) geoColor(P, alt, slope, near, col, spec, emit, sea);
        else if (uGround > 0.5) { // suelo medido por radar, sin fotos (Venus)
          float h = fbm(S * 1.7 + fbm(S * 3.1) * 0.8), m = fbm(S * 6.0 + 9.0);
          col = mix(uC1, uC2, smoothstep(0.32, 0.62, h)); col = mix(col, uC3, smoothstep(0.5, 0.72, m) * 0.7);
        } else col = uType > 1.5 ? mix(uSeaC, uC2, 0.35) : uC2; // hasta que llega su geografía: un color parejo
  }`;
export function surfaceUniforms(look) {
  const col = (c) => new THREE.Color(c || '#888888'), colors = look.colors || [look.tint, look.tint, look.tint];
  return {
      uMap: { value: look.map ? texture(look.map) : blank }, uHasMap: { value: look.map ? 1 : 0 },
      uHeight: { value: look.height ? texture(look.height, false) : blank }, uHasHeight: { value: look.height ? 1 : 0 },
      uType: { value: { rock: 0, gas: 1, ocean: 2 }[look.type] }, uGray: { value: look.gray ? 1 : 0 },
      uTint: { value: look.map && !look.gray ? new THREE.Color(1, 1, 1) : col(look.tint) }, uGain: { value: look.gain || 1 }, uFill: { value: look.fill || 0.2 }, uBlank: { value: look.blank ? 1 : 0 },
      uC1: { value: col(colors[0]) }, uC2: { value: col(colors[1]) }, uC3: { value: col(colors[2]) },
      ...airUniforms(look.atmo),
      uGeoA: { value: null }, uGeoB: { value: null }, uGeo: { value: 0 }, uGeoN: { value: 1 }, uRange: { value: 1 }, uKind: { value: 0 }, uSeaC: { value: col(look.map ? '#0d3350' : colors[0]) },
      uSeed: { value: look.seed || 0 }, uSmooth: { value: look.smooth ? 1 : 0 }, uGround: { value: 0 },
      uSunL: { value: new THREE.Vector3(1, 0, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
  };
}
/** Pone en un material la geografía de un mundo: { a, b, n, range, kind } */
export function setGeo(m, geo) {
  const u = m.uniforms; m.geo = geo;
  u.uGeo.value = geo ? 1 : 0; if (!geo) return;
  u.uGeoA.value = geo.a; u.uGeoB.value = geo.b; u.uGeoN.value = geo.n; u.uRange.value = geo.range; u.uKind.value = geo.kind;
}
export const airUniforms = (atmo) => ({ uAtmo: { value: new THREE.Color(atmo?.color || '#000') }, uAtmoK: { value: atmo?.strength || 0 }, uAirTop: { value: atmo?.height || 0.01 }, uInside: { value: 0 } });

/**
 * look: { type: 'rock'|'gas'|'ocean', map, height, tint, colors: [c1,c2,c3], atmo: {color, strength}, gaps, seed }
 * uSunL y uCamL están en el marco local del cuerpo (unidad = radio).
 */
export function planetMaterial(look, ring) {
  return new THREE.ShaderMaterial({
    uniforms: { ...surfaceUniforms(look), uCamL: { value: new THREE.Vector3(0, 0, 3) }, uPixel: { value: 0.001 }, ...ringUniforms(ring) },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + NOISE + RING + AIR + SURFACE + /* glsl */ `
      uniform sampler2D uHeight;
      uniform float uHasHeight, uPixel;
      uniform vec3 uCamL;

      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = normalize(vP), N = P, view = normalize(uCamL - vP);
        float px = max(length(uCamL - vP) * uPixel, 1e-7); // tamaño de un píxel, en radios
        vec3 S = P + uSeed * vec3(3.1, 1.7, 2.3), col; float spec, emit, sea;
        surface(P, vUv, 0.0, 0.0, 0.0, col, spec, emit, sea);

        // Relieve: altimetría real donde existe + detalle generado que aparece al acercarse
        vec3 grad = vec3(0.0);
        if (uHasHeight > 0.5) {
          vec2 e = vec2(1.0 / 2048.0, 0.0);
          float cosLat = max(sqrt(1.0 - P.y * P.y), 0.05);
          float du = texture2D(uHeight, vUv + e.xy).r - texture2D(uHeight, vUv - e.xy).r;
          float dv = texture2D(uHeight, vUv + e.yx).r - texture2D(uHeight, vUv - e.yx).r;
          vec3 east = normalize(vec3(P.z, 0.0, -P.x) + 1e-6), north = cross(P, east);
          grad += (east * du / cosLat + north * dv * 2.0) * 3.2;
        }
        if (uHasMap > 0.5 && uType < 0.5) for (float f = 66.0; f < 9000.0; f *= 2.17) { // el mapa ya trae lo grande
          float w = 1.0 - smoothstep(0.12, 0.45, f * px); if (w <= 0.0) break;
          w *= smoothstep(40.0, 260.0, f); vec4 n = noised(S * f);
          grad += n.yzw * w * 0.17; col *= 1.0 + (n.x - 0.5) * 0.13 * w;
        }
        N = normalize(P - (grad - dot(grad, P) * P));
        bool geo = uGeo > 0.5 && uHasMap < 0.5; float cloud = 0.0;
        if (geo) {
          N = normalize(mix(geoNormal(), P, sea));
          if (uKind > 0.5 && uKind < 1.5) { cloud = clouds(P); col = mix(col, vec3(0.9), cloud); spec *= 1.0 - cloud; N = normalize(mix(N, P, cloud)); }
        }

        float mu = dot(P, uSunL), nl = dot(N, uSunL);
        float soft = 0.02 + 0.10 * uAtmoK;
        bool rough = uType < 0.5 || geo;
        float light = rough ? max(nl, 0.0) * smoothstep(-0.03, 0.05, mu) : smoothstep(-soft, 1.0, mu) * (1.0 + soft);
        if (uAtmoK < 0.3 && rough) light = mix(light, light / (light + max(dot(N, view), 0.0) + 0.05) * 1.35 * step(0.0, nl), 0.55); // Lommel-Seeliger
        if (uRing.y > 0.0 && abs(uSunL.y) > 1e-4) { // sombra de los anillos
          float t = -P.y / uSunL.y;
          if (t > 0.0) light *= 1.0 - 0.85 * ringAlpha(length((P + uSunL * t).xz));
        }
        vec3 outc = col * uSunColor * (light * 1.25 + 0.0035);
        if (spec > 0.0) outc += spec * uSunColor * glint(P, view, uSunL, 0.045);
        if (emit > 0.0) outc += lavaLight(emit);
        vec4 haze = air(uCamL, -view, length(uCamL - vP), uSunL, 8);
        outc = outc * haze.a + haze.rgb * uSunColor;
        gl_FragColor = vec4(outc, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Cielo: visto desde afuera es el halo del borde; desde adentro, tapa las estrellas de día. */
export function atmosphereMaterial(atmo) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...airUniforms(atmo), uSunL: { value: new THREE.Vector3(1, 0, 0) }, uCamL: { value: new THREE.Vector3(0, 0, 3) }, uSunColor: { value: new THREE.Color(1, 1, 1) }, uDome: { value: new THREE.Color(0, 0, 0) }, uDomeK: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + AIR + /* glsl */ `
      uniform vec3 uSunL, uCamL, uSunColor, uDome; uniform float uDomeK;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 rd = normalize(vP * (1.0 + uAirTop) - uCamL);
        vec4 a = air(uCamL, rd, 1e3, uSunL, 14);
        float day = smoothstep(-0.2, 0.3, dot(normalize(uCamL), uSunL));
        vec3 c = mix(a.rgb, uDome * day * (0.75 + 0.35 * max(dot(rd, uSunL), 0.0)), uDomeK) * uSunColor;
        float cover = max(1.0 - a.a, uInside * (1.0 - exp(-dot(a.rgb, vec3(1.0)) * 32.0)));
        gl_FragColor = vec4(c, max(cover, uDomeK));
        #include <colorspace_fragment>
      }`,
  });
}

/** cool: 1 para una enana marrón, con bandas de nubes y luz débil · seed: cambia el dibujo · spots: 0 a 1, cuántas manchas · grain: tamaño de las burbujas de gas (26 en una enana, 5 en una supergigante) */
export function starMaterial(color, { cool = 0, seed = 0, spots = 0.5, grain = 26 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color().setRGB(...color, THREE.SRGBColorSpace) }, uCool: { value: cool }, uLook: { value: new THREE.Vector3(seed, spots, grain) }, uTime: { value: 0 }, uCamL: { value: new THREE.Vector3(0, 0, 3) } },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + NOISE + /* glsl */ `
      uniform vec3 uColor, uCamL, uLook; uniform float uTime, uCool;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = normalize(vP); float mu = max(dot(P, normalize(uCamL - vP)), 0.0);
        vec3 Q = P + uLook.x; float big = smoothstep(20.0, 6.0, uLook.z), g = fbm(Q * uLook.z + uTime * 0.05) * 0.6 + fbm(Q * uLook.z * 3.5 - uTime * 0.04) * 0.4; g = mix(g, 0.5 + (g - 0.5) * 2.2, big);
        float belt = exp(-pow((abs(P.y) - 0.32) * 4.2, 2.0)), lim = 0.2 + 0.16 * uLook.y * belt, sp = fbm(Q * 8.0 + 3.0), spots = smoothstep(lim, lim - 0.05, sp) * step(0.01, uLook.y); // en dos franjas, como en el Sol
        float cold = smoothstep(0.92, 0.5, uColor.b); vec3 c = mix(pow(uColor, vec3(2.0 + 2.2 * cold)), vec3(1.0), (0.25 + 0.45 * mu) * (1.0 - 0.85 * cold)) * (0.55 + 0.45 * pow(mu, 0.6)) * (0.72 + 0.56 * g) * mix(vec3(1.0), vec3(1.0, 0.84, 0.6), cold);
        if (uCool > 0.0) { float n = fbm(vec3(P.x * 2.0 + uTime * 0.01, P.y * 9.0, P.z * 2.0) + uLook.x), k = smoothstep(0.3, 0.7, fbm(vec3(P.y * 7.0 + n * 1.6, n * 2.0, 4.0) + uLook.x)); c = mix(vec3(0.16, 0.035, 0.05), uColor * vec3(0.8, 0.5, 0.42), k * uCool + (1.0 - uCool) * 0.12) * (0.35 + 0.65 * pow(mu, 0.7)); spots = 0.0; }
        gl_FragColor = vec4(c * (1.0 - spots * 0.6) * 1.15, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Resplandor: cartel siempre mirando a la cámara; los planetas lo tapan por profundidad. */
export function makeGlow(color) {
  const m = new THREE.Mesh(QUAD, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color().setRGB(...color, THREE.SRGBColorSpace) }, uDisk: { value: 0.1 }, uK: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + /* glsl */ `
      uniform vec3 uColor; uniform float uDisk, uK;
      void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP.xy); if (r > 1.0) discard;
        float x = max(r - uDisk * 0.92, 0.0) / (1.0 - uDisk);
        float a = exp(-x * 9.0) * 0.75 + exp(-x * 30.0) * 0.6 + 0.012 / (x + 0.03) ;
        a *= smoothstep(1.0, 0.35, r) * uK;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), exp(-x * 26.0) * 0.8), min(a, 1.0));
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Los dos haces de un púlsar, de punta en el centro. Largo 1 */
export function makeBeams() {
  const half = new THREE.ConeGeometry(0.075, 1, 48, 24, true).translate(0, -0.5, 0), other = half.clone().rotateX(Math.PI), n = half.attributes.position.count, g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) { const a = new Float32Array(n * 6); a.set(half.attributes[k].array); a.set(other.attributes[k].array, n * 3); g.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  g.setIndex([...half.index.array, ...[...half.index.array].map((i) => i + n)]);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying float vL, vN; void main() { vL = abs(position.y); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz))); gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying float vL, vN; void main() {
      #include <logdepthbuf_fragment>
      gl_FragColor = vec4(mix(vec3(0.85, 0.93, 1.0), vec3(0.42, 0.6, 1.0), vL), vN * vN * vN * 0.55 * pow(1.0 - vL, 2.2)); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 4; return m;
}

export function makeRing(ring) {
  const seg = 256, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, k = 1 / Math.cos(Math.PI / seg);
    for (const r of [ring.inner * 0.99, ring.outer * k]) pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { ...ringUniforms(ring), uColor: { value: new THREE.Color(ring.color) }, uSunL: { value: new THREE.Vector3(1, 0, 0) }, uCamL: { value: new THREE.Vector3() } },
    vertexShader: VERT.replace('vUv = uv;', 'vUv = vec2(0.0);'),
    fragmentShader: FRAG_HEAD + RING + /* glsl */ `
      uniform vec3 uColor, uSunL, uCamL;
      void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP.xz), a = ringAlpha(r);
        if (a < 0.004) discard;
        float b = dot(vP, uSunL), lit = 1.0;                       // sombra del planeta
        if (b < 0.0) lit = smoothstep(0.985, 1.015, length(vP - uSunL * b));
        float same = step(0.0, uSunL.y * uCamL.y);                  // cara iluminada o a contraluz
        gl_FragColor = vec4(uColor * (0.65 + 0.45 * a) * mix(0.35, 1.0, same) * (lit + 0.004), a);
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return m;
}
