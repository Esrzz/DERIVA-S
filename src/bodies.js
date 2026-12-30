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

const NOISE = /* glsl */ `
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

const VERT = /* glsl */ `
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
const FRAG_HEAD = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vP, vV; varying vec2 vUv;`;

const ringUniforms = (ring) => ({
  uRing: { value: new THREE.Vector2(ring ? ring.inner : 1, ring ? ring.outer : 0) }, uRingKind: { value: ring ? ring.kind : 0 },
});

/**
 * look: { type: 'rock'|'gas'|'ocean', map, height, tint, colors: [c1,c2,c3], atmo: {color, strength}, gaps, seed }
 * uSunL y uCamL están en el marco local del cuerpo (unidad = radio).
 */
export function planetMaterial(look, ring) {
  const col = (c) => new THREE.Color(c || '#888888');
  const colors = look.colors || [look.tint, look.tint, look.tint];
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: look.map ? texture(look.map) : blank }, uHasMap: { value: look.map ? 1 : 0 },
      uHeight: { value: look.height ? texture(look.height, false) : blank }, uHasHeight: { value: look.height ? 1 : 0 },
      uType: { value: { rock: 0, gas: 1, ocean: 2 }[look.type] }, uGray: { value: look.gray ? 1 : 0 },
      uTint: { value: look.map && !look.gray ? new THREE.Color(1, 1, 1) : col(look.tint) }, uGain: { value: look.gain || 1 },
      uC1: { value: col(colors[0]) }, uC2: { value: col(colors[1]) }, uC3: { value: col(colors[2]) },
      uAtmo: { value: col(look.atmo?.color || '#000') }, uAtmoK: { value: look.atmo?.strength || 0 },
      uSeed: { value: look.seed || 0 }, uLava: { value: look.lava ? 1 : 0 }, uSmooth: { value: look.smooth ? 1 : 0 },
      uSunL: { value: new THREE.Vector3(1, 0, 0) }, uCamL: { value: new THREE.Vector3(0, 0, 3) },
      uSunColor: { value: new THREE.Color(1, 1, 1) }, uPixel: { value: 0.001 }, ...ringUniforms(ring),
    },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + NOISE + RING + /* glsl */ `
      uniform sampler2D uMap, uHeight;
      uniform float uHasMap, uHasHeight, uType, uGray, uGain, uAtmoK, uSeed, uLava, uSmooth, uPixel;
      uniform vec3 uTint, uC1, uC2, uC3, uAtmo, uSunL, uCamL, uSunColor;

      // Cráteres: gradiente analítico de un perfil cuenco + borde
      vec3 craters(vec3 x) {
        vec3 i = floor(x), g = vec3(0.0);
        for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
          vec3 cell = i + vec3(a, b, c), h = hash3(cell), d = x - cell - h;
          float R = 0.12 + 0.33 * h.x * h.y, r = length(d) / R;
          if (r < 1.6) g += d / (r * R + 1e-5) * (r < 1.0 ? 2.2 * r : -3.4 * (1.6 - r) * 1.2);
        }
        return g;
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = normalize(vP), N = P, view = normalize(uCamL - vP);
        float px = max(length(uCamL - vP) * uPixel, 1e-7); // tamaño de un píxel, en radios
        vec3 S = P * 1.0 + uSeed * vec3(3.1, 1.7, 2.3);
        vec3 col; float spec = 0.0, emit = 0.0, sea = 0.0;

        if (uHasMap > 0.5) {
          col = texture2D(uMap, vUv).rgb;
          float l = dot(col, vec3(0.333));
          if (uGray > 0.5) col = mix(uTint * clamp(l * uGain, 0.0, 1.3), uTint * 0.5, max(smoothstep(0.88, 0.97, l), smoothstep(0.004, 0.0, l)));
          else col *= uGain;
          if (uType > 1.5) { sea = smoothstep(0.02, 0.06, col.b - col.r * 1.05) * smoothstep(0.35, 0.2, l); spec = sea; }
        } else if (uType > 0.5 && uType < 1.5) {
          float warp = fbm(S * vec3(2.0, 5.0, 2.0)) - 0.5;
          float y = P.y + warp * 0.05 * (1.0 - uSmooth);
          float b1 = fbm(vec3(y * 7.0 + uSeed, uSeed, 0.5)), b2 = fbm(vec3(y * 24.0, uSeed + 4.0, 2.5));
          float t = clamp((b1 - 0.3) * 2.2 + (b2 - 0.5) * 0.5, 0.0, 1.0);
          col = mix(uC1, mix(uC2, uC3, smoothstep(0.5, 1.0, t)), smoothstep(0.0, 0.55, t));
          col = mix(col, uC2, uSmooth * 0.75);
          col *= 0.93 + 0.14 * fbm(S * vec3(6.0, 40.0, 6.0));
        } else {
          float h = fbm(S * 1.7 + fbm(S * 3.1) * 0.8), m = fbm(S * 6.0 + 9.0);
          if (uType > 1.5) {
            sea = smoothstep(0.525, 0.505, h); spec = sea;
            vec3 land = mix(uC2, uC3, smoothstep(0.35, 0.65, m));
            land = mix(land, vec3(0.9), smoothstep(0.78, 0.92, abs(P.y) + (m - 0.5) * 0.3));
            col = mix(land, uC1, sea);
            float cl = smoothstep(0.5, 0.72, fbm(S * vec3(2.6, 4.6, 2.6) + fbm(S * 5.0)));
            col = mix(col, vec3(0.92), cl * 0.85); spec *= 1.0 - cl;
          } else {
            col = mix(uC1, uC2, smoothstep(0.32, 0.62, h)); col = mix(col, uC3, smoothstep(0.5, 0.72, m) * 0.7);
            emit = uLava * smoothstep(0.06, 0.0, abs(fbm(S * 4.0) - 0.5)) ;
          }
        }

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
        if (uType < 0.5) {
          float f = 14.0;
          for (int k = 0; k < 11; k++) {
            float w = 1.0 - smoothstep(0.12, 0.45, f * px);
            if (w <= 0.0) break;
            if (uHasMap > 0.5) w *= smoothstep(40.0, 260.0, f);   // el mapa ya trae lo grande
            if (w > 0.0) {
              vec4 n = noised(S * f + float(k) * 5.3);
              grad += n.yzw * w * 0.17;
              if (k > 0 && k < 9 && (k & 1) == 0) grad += craters(S * f * 0.6 + float(k)) * w * 0.15;
              col *= 1.0 + (n.x - 0.5) * 0.13 * w;
            }
            f *= 2.17;
          }
        }
        N = normalize(P - (grad - dot(grad, P) * P));

        float mu = dot(P, uSunL), nl = dot(N, uSunL);
        float soft = 0.02 + 0.10 * uAtmoK;
        float light = uType < 0.5 ? max(nl, 0.0) * smoothstep(-0.03, 0.05, mu) : smoothstep(-soft, 1.0, mu) * (1.0 + soft);
        if (uType < 0.5) light = mix(light, light / (light + max(dot(N, view), 0.0) + 0.05) * 1.35 * step(0.0, nl), 0.55); // Lommel-Seeliger
        if (uRing.y > 0.0 && abs(uSunL.y) > 1e-4) { // sombra de los anillos
          float t = -P.y / uSunL.y;
          if (t > 0.0) light *= 1.0 - 0.85 * ringAlpha(length((P + uSunL * t).xz));
        }
        vec3 outc = col * uSunColor * (light * 1.25 + 0.0035);
        outc += spec * uSunColor * pow(max(dot(reflect(-uSunL, P), view), 0.0), 70.0) * 0.55 * smoothstep(0.0, 0.1, mu);
        outc += emit * vec3(1.0, 0.25, 0.04) * 0.8;
        float rim = pow(1.0 - max(dot(P, view), 0.0), 3.0);
        outc = mix(outc, uAtmo * uSunColor * smoothstep(-0.12, 0.5, mu), clamp(uAtmoK * (0.10 + rim * 0.9), 0.0, 0.92));
        gl_FragColor = vec4(outc, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Halo atmosférico: densidad integrada en el punto de máximo acercamiento del rayo. */
export function atmosphereMaterial(atmo) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uSunL: { value: new THREE.Vector3(1, 0, 0) }, uCamL: { value: new THREE.Vector3(0, 0, 3) }, uColor: { value: new THREE.Color(atmo.color) }, uK: { value: atmo.strength }, uTop: { value: atmo.height } },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + /* glsl */ `
      uniform vec3 uSunL, uCamL, uColor; uniform float uK, uTop;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = vP * (1.0 + uTop), rd = normalize(P - uCamL);
        float t = max(-dot(uCamL, rd), 0.0);
        vec3 c = uCamL + rd * t; float h = max(length(c) - 1.0, 0.0) / uTop;
        float dens = exp(-h * 5.0) * smoothstep(1.0, 0.6, h);
        float day = smoothstep(-0.25, 0.25, dot(normalize(c), uSunL));
        float fwd = pow(max(dot(rd, uSunL), 0.0), 6.0);
        gl_FragColor = vec4(uColor * (1.0 + fwd * 1.5), dens * day * uK);
        #include <colorspace_fragment>
      }`,
  });
}

export function starMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color().setRGB(...color, THREE.SRGBColorSpace) }, uTime: { value: 0 }, uCamL: { value: new THREE.Vector3(0, 0, 3) } },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + NOISE + /* glsl */ `
      uniform vec3 uColor, uCamL; uniform float uTime;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = normalize(vP); float mu = max(dot(P, normalize(uCamL - vP)), 0.0);
        float g = fbm(P * 26.0 + uTime * 0.05) * 0.6 + fbm(P * 90.0 - uTime * 0.04) * 0.4;
        float spots = smoothstep(0.33, 0.25, fbm(P * 5.0 + 3.0));
        vec3 c = mix(uColor * uColor, vec3(1.0), 0.25 + 0.45 * mu) * (0.55 + 0.45 * pow(mu, 0.6)) * (0.72 + 0.56 * g);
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
