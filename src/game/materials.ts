import * as THREE from 'three'
import { DataUtils } from 'three'
import type { Terrain } from './terrain'
import { WORLD } from './terrain'

/** Uniforms shared by every animated world material (one update per frame). */
export const WORLD_UNIFORMS = {
  uTime: { value: 0 },
  /** Moon direction: low, cold and to the north-west. */
  uSunDir: { value: new THREE.Vector3(-0.42, 0.34, -0.84).normalize() },
  uSkyTop: { value: new THREE.Color('#050912') },
  uSkyHorizon: { value: new THREE.Color('#1b2a33') },
  uSunColor: { value: new THREE.Color('#9fb8d8') },
  /** 0 = dry, 1 = heavy rain: drives wet sheen and puddles. */
  uWet: { value: 0.55 },
}

const NOISE_GLSL = /* glsl */ `
float cw_hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float cw_noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(cw_hash(i), cw_hash(i+vec2(1,0)), u.x), mix(cw_hash(i+vec2(0,1)), cw_hash(i+vec2(1,1)), u.x), u.y); }
float cw_fbm(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<4;i++){ s+=a*cw_noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
`

/**
 * Adds gentle wind sway to an (instanced) foliage material. Displacement grows with the
 * square of local height so roots stay planted; each instance gets its own phase.
 */
export function windify<T extends THREE.Material>(mat: T, strength: number, height: number, flutter = 0): T {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = WORLD_UNIFORMS.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      {
        float hgt = max(0.0, transformed.y) / ${height.toFixed(3)};
        float w = hgt * hgt * ${strength.toFixed(3)};
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz;
        #endif
        float ph = ip.x * 0.11 + ip.z * 0.15;
        float gust = 0.7 + 0.3 * sin(uTime * 0.4 + ip.x * 0.01);
        float s = (sin(uTime * 1.5 + ph) * 0.6 + sin(uTime * 2.6 + ph * 1.9) * 0.3) * gust;
        transformed.x += s * w;
        transformed.z += cos(uTime * 1.2 + ph) * 0.45 * w * gust;
        transformed.y += sin(uTime * 6.5 + ph * 3.0 + transformed.x * 2.0) * ${flutter.toFixed(3)} * hgt;
      }`)
  }
  mat.customProgramCacheKey = () => `wind-${strength}-${height}-${flutter}`
  return mat
}

/**
 * Terrain: vertex colours (painted per biome) + world-space painterly breakup.
 * Rain wets the ground: roughness drops and dark standing water pools appear in hollows.
 */
export function terrainMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = WORLD_UNIFORMS.uTime
    shader.uniforms.uWet = WORLD_UNIFORMS.uWet
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uWet;\nvarying vec3 vWorldP;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float nA = cw_fbm(vWorldP.xz * 0.21);
        float nB = cw_noise(vWorldP.xz * 1.3);
        float nC = cw_fbm(vWorldP.xz * 0.045 + 11.0);
        float pool = smoothstep(0.52, 0.72, nC) * uWet;
        diffuseColor.rgb *= 0.84 + 0.24 * nA + 0.07 * nB;
        diffuseColor.rgb *= 1.0 - 0.32 * pool;`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, uWet * 0.5 + pool * 0.45);`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.03, 0.05, 0.07) * pool * 0.35;`)
  }
  mat.customProgramCacheKey = () => 'nw-terrain'
  return mat
}

/** Height texture shared by the water shader (half-float, linearly filtered). */
export function heightTexture(terrain: Terrain): THREE.DataTexture {
  const N = terrain.N
  const data = new Uint16Array(N * N)
  for (let i = 0; i < N * N; i += 1) data[i] = DataUtils.toHalfFloat(terrain.heights[i])
  const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.HalfFloatType)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

const fogUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog)

/** Storm water: depth tint, shoreline foam, moon glint and expanding rain rings. */
export function waterMaterial(heights: THREE.Texture, level: number, palette: { shallow: string; mid: string; deep: string }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    depthWrite: false,
    uniforms: {
      ...fogUniforms(),
      uTime: WORLD_UNIFORMS.uTime,
      uSunDir: WORLD_UNIFORMS.uSunDir,
      uSky: WORLD_UNIFORMS.uSkyHorizon,
      uHeights: { value: heights },
      uLevel: { value: level },
      uHalf: { value: WORLD.half },
      uShallow: { value: new THREE.Color(palette.shallow) },
      uMid: { value: new THREE.Color(palette.mid) },
      uDeep: { value: new THREE.Color(palette.deep) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime;
      varying vec3 vWorld;
      void main(){
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        wp.y += sin(wp.x * 0.12 + uTime * 1.1) * 0.07 + cos(wp.z * 0.1 + uTime * 0.9) * 0.07;
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSky; uniform sampler2D uHeights;
      uniform float uLevel; uniform float uHalf; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep;
      varying vec3 vWorld;
      void main(){
        vec2 uv = (vWorld.xz + uHalf) / (2.0 * uHalf);
        float ground = texture2D(uHeights, uv).r;
        bool inside = uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0;
        float depth = inside ? uLevel - ground : 30.0;
        if (depth < -0.3) discard;
        vec2 p = vWorld.xz;
        float t = uTime;
        float n1 = cw_noise(p * 0.18 + vec2(t * 0.06, t * 0.04));
        float n2 = cw_noise(p * 0.45 - vec2(t * 0.09, -t * 0.05));
        vec3 nrm = normalize(vec3((n1 - 0.5) * 0.3 + (n2 - 0.5) * 0.2, 1.0, (n2 - 0.5) * 0.3 - (n1 - 0.5) * 0.15));
        vec3 col = mix(uShallow, uMid, smoothstep(0.2, 3.5, depth));
        col = mix(col, uDeep, smoothstep(3.5, 16.0, depth));
        // Rain rings: expanding circles scattered over the surface.
        vec2 cell = floor(p * 0.6);
        float h = cw_hash(cell);
        vec2 c = (cell + vec2(cw_hash(cell + 3.1), cw_hash(cell + 7.7))) / 0.6;
        float phase = fract(t * 0.55 + h);
        float d = length(p - c);
        float ring = smoothstep(0.07, 0.0, abs(d - phase * 1.1)) * (1.0 - phase);
        col += ring * 0.16 * vec3(0.7, 0.85, 0.95);
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(V, nrm), 0.0), 3.0);
        col = mix(col, uSky, fres * 0.45);
        vec3 H = normalize(V + uSunDir);
        float spec = pow(max(dot(nrm, H), 0.0), 260.0) * 0.3;
        col += spec * vec3(0.75, 0.85, 1.0);
        float foam = 0.0;
        if (depth < 1.8) {
          float edge = 1.0 - smoothstep(0.0, 0.4 + 0.15 * sin(t * 1.3 + p.x * 0.3), depth);
          foam = edge * smoothstep(0.42, 0.6, cw_noise(p * 0.9 + t * 0.35) + edge * 0.3);
        }
        col = mix(col, vec3(0.72, 0.8, 0.86), foam * 0.55);
        float alpha = mix(0.72, 0.96, smoothstep(0.0, 2.5, depth));
        alpha = max(alpha, foam * 0.7);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

/** Painted storm sky: deep gradient, drifting storm clouds, a cold moon and faint stars. */
export function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uTime: WORLD_UNIFORMS.uTime, uTop: WORLD_UNIFORMS.uSkyTop, uHorizon: WORLD_UNIFORMS.uSkyHorizon, uSunDir: WORLD_UNIFORMS.uSunDir, uSunColor: WORLD_UNIFORMS.uSunColor },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(smoothstep(-0.02, 0.7, h), 0.7));
        col = mix(col, uHorizon * 0.75, smoothstep(0.02, -0.3, h));
        // Stars, dimmed near the horizon and by cloud cover.
        vec3 sd3 = d * 220.0;
        vec2 sp = floor(sd3.xz) + floor(sd3.y) * 17.0;
        float star = step(0.9972, cw_hash(sp)) * smoothstep(0.12, 0.5, h);
        star *= 0.6 + 0.4 * sin(uTime * 2.0 + cw_hash(sp + 1.0) * 30.0);
        // Storm clouds: two drifting fbm layers projected on the dome.
        vec2 cp = d.xz / max(d.y + 0.22, 0.05);
        float c1 = cw_fbm(cp * 0.55 + vec2(uTime * 0.006, uTime * 0.003));
        float c2 = cw_fbm(cp * 1.6 - vec2(uTime * 0.011, uTime * 0.005));
        float cloud = smoothstep(0.42, 0.78, c1 * 0.7 + c2 * 0.45) * smoothstep(0.0, 0.22, h);
        col = mix(col, mix(vec3(0.09, 0.11, 0.14), vec3(0.2, 0.23, 0.27), c2), cloud * 0.9);
        col += star * (1.0 - cloud) * 0.9;
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 2400.0) * 6.0 + pow(sd, 40.0) * 0.35 + pow(sd, 6.0) * 0.12);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
