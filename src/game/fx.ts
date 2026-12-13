import * as THREE from 'three'
import { assets } from '../engine/assets'

/**
 * 戰鬥與世界特效。
 * 粒子：GPU 點精靈，具每粒子旋轉、成長與淡出，貼圖由 `assets` 串流（未載入時使用柔和程序化圓點）。
 * 網格特效：曳光彈、彈孔貼花、爆閃、爆炸環與爆炸煙火。
 */
type TexName = 'spark' | 'flame' | 'smoke'

class Pool {
  readonly points: THREE.Points
  private readonly pos: Float32Array
  private readonly vel: Float32Array
  private readonly col: Float32Array
  private readonly size: Float32Array
  private readonly age: Float32Array
  private readonly life: Float32Array
  private readonly grav: Float32Array
  private readonly drag: Float32Array
  private readonly fade: Float32Array
  private readonly rot: Float32Array
  private readonly spin: Float32Array
  private readonly grow: Float32Array
  private readonly cur: Float32Array
  private next = 0
  alive = 0
  readonly mat: THREE.ShaderMaterial

  constructor(private readonly max: number, additive: boolean, private readonly tex: TexName, opacity = 1) {
    this.pos = new Float32Array(max * 3)
    this.vel = new Float32Array(max * 3)
    this.col = new Float32Array(max * 3)
    this.size = new Float32Array(max)
    this.cur = new Float32Array(max)
    this.age = new Float32Array(max).fill(1e9)
    this.life = new Float32Array(max).fill(1)
    this.grav = new Float32Array(max)
    this.drag = new Float32Array(max)
    this.fade = new Float32Array(max)
    this.rot = new Float32Array(max)
    this.spin = new Float32Array(max)
    this.grow = new Float32Array(max)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.cur, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aFade', new THREE.BufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5)
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 500 }, uMap: { value: null }, uHas: { value: 0 }, uOpacity: { value: opacity } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aFade; attribute float aRot;
        uniform float uScale; varying vec3 vC; varying float vF; varying float vR;
        void main(){ vC = aColor; vR = aRot; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float z = -mv.z;
          vF = aFade * smoothstep(0.5, 2.2, z);
          gl_PointSize = vF > 0.003 ? min(aSize * uScale / max(0.5, z), uScale * 0.4) : 0.0;
          gl_Position = vF > 0.003 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uHas; uniform float uOpacity;
        varying vec3 vC; varying float vF; varying float vR;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float s = sin(vR), co = cos(vR);
          vec2 uv = vec2(co * c.x - s * c.y, s * c.x + co * c.y) + 0.5;
          float d = dot(c, c) * 4.0;
          vec4 t = uHas > 0.5 ? texture2D(uMap, uv) : vec4(1.0, 1.0, 1.0, max(0.0, 1.0 - d));
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
          ${additive
            ? 'vec3 rgb = vC * t.rgb * t.a * vF * 1.5 * uOpacity; gl_FragColor = vec4(rgb, 1.0);'
            : 'float lum = dot(t.rgb, vec3(0.333)); gl_FragColor = vec4(vC * mix(0.7, 1.15, lum), t.a * vF * uOpacity);'}
        }`,
    })
    this.points = new THREE.Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = additive ? 10 : 9
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, size: number, life: number, grav: number, drag: number, grow = 0, spin = 0): void {
    const i = this.next
    this.next = (i + 1) % this.max
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.grav[i] = grav
    this.drag[i] = drag
    this.grow[i] = grow
    this.rot[i] = Math.random() * Math.PI * 2
    this.spin[i] = spin || (Math.random() - 0.5) * 2
  }

  update(dt: number, scale: number): void {
    this.mat.uniforms.uScale.value = scale
    if (!this.mat.uniforms.uHas.value) {
      const t = assets.texture(this.tex)
      if (t) { this.mat.uniforms.uMap.value = t; this.mat.uniforms.uHas.value = 1 }
    }
    let alive = 0
    for (let i = 0; i < this.max; i += 1) {
      if (this.age[i] >= this.life[i]) { this.fade[i] = 0; continue }
      alive += 1
      this.age[i] += dt
      const k = i * 3
      const dr = Math.exp(-this.drag[i] * dt)
      this.vel[k] *= dr
      this.vel[k + 1] = this.vel[k + 1] * dr - this.grav[i] * dt
      this.vel[k + 2] *= dr
      this.pos[k] += this.vel[k] * dt
      this.pos[k + 1] += this.vel[k + 1] * dt
      this.pos[k + 2] += this.vel[k + 2] * dt
      this.rot[i] += this.spin[i] * dt
      const t = this.age[i] / this.life[i]
      this.cur[i] = this.size[i] * (1 + this.grow[i] * t)
      this.fade[i] = Math.max(0, 1 - t) * Math.min(1, t * 10)
    }
    this.alive = alive
    const g = this.points.geometry
    g.getAttribute('position').needsUpdate = true
    g.getAttribute('aColor').needsUpdate = true
    g.getAttribute('aSize').needsUpdate = true
    g.getAttribute('aFade').needsUpdate = true
    g.getAttribute('aRot').needsUpdate = true
  }
}

/** 曳光彈池：淡出中的線段。 */
class Tracers {
  readonly lines: THREE.LineSegments
  private readonly pos: Float32Array
  private readonly col: Float32Array
  private readonly life: Float32Array
  private readonly age: Float32Array
  private readonly N: number
  private next = 0
  constructor(n = 64) {
    this.N = n
    this.pos = new Float32Array(n * 6)
    this.col = new Float32Array(n * 6)
    this.life = new Float32Array(n)
    this.age = new Float32Array(n).fill(1e9)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    this.lines.frustumCulled = false
    this.lines.renderOrder = 11
  }
  add(a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color, life = 0.09): void {
    const i = this.next
    this.next = (i + 1) % this.N
    this.pos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6)
    this.col.set([color.r, color.g, color.b, color.r * 0.2, color.g * 0.2, color.b * 0.2], i * 6)
    this.age[i] = 0
    this.life[i] = life
  }
  update(dt: number): void {
    let any = false
    for (let i = 0; i < this.N; i += 1) {
      if (this.age[i] >= this.life[i]) continue
      this.age[i] += dt
      any = true
      const k = 1 - this.age[i] / this.life[i]
      for (let c = 0; c < 3; c += 1) {
        this.col[i * 6 + c] *= 0.98
        this.col[i * 6 + 3 + c] *= 0.9
      }
      if (this.age[i] >= this.life[i]) this.col.fill(0, i * 6, i * 6 + 6)
      void k
    }
    if (any) {
      this.lines.geometry.getAttribute('position').needsUpdate = true
      this.lines.geometry.getAttribute('color').needsUpdate = true
    }
  }
}

type Ring = { mesh: THREE.Mesh; t: number; life: number; r0: number; r1: number; base: number }
type Flash = { obj: THREE.Object3D; t: number; life: number; s0: number; s1: number }

const C = (hex: string) => new THREE.Color(hex)
const _c = new THREE.Color()

/** 沒有外部貼圖時的柔和光暈（避免 Sprite 變成白色方塊）。 */
let glowFallback: THREE.CanvasTexture | undefined
function glowTexture(): THREE.CanvasTexture {
  if (glowFallback) return glowFallback
  const cv = document.createElement('canvas')
  cv.width = cv.height = 64
  const ctx = cv.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  glowFallback = new THREE.CanvasTexture(cv)
  return glowFallback
}

export class Fx {
  readonly group = new THREE.Group()
  private readonly glow = new Pool(1800, true, 'spark')
  private readonly fire = new Pool(1100, true, 'flame', 0.9)
  private readonly smokeP = new Pool(900, false, 'smoke', 0.6)
  private readonly dust = new Pool(900, false, 'smoke', 0.5)
  private readonly tracers = new Tracers(96)
  private readonly rings: Ring[] = []
  private readonly flashes: Flash[] = []
  private readonly decals: { mesh: THREE.Mesh; t: number; life: number }[] = []
  private readonly ringGeo = new THREE.RingGeometry(0.82, 1, 64).rotateX(-Math.PI / 2)
  private readonly quad = new THREE.PlaneGeometry(1, 1)
  private readonly decalMat = new THREE.MeshBasicMaterial({ color: '#0a0a0c', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: '#3d0808', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
  shakeAmount = 0
  hitstopLeft = 0
  reducedMotion = false

  constructor() {
    this.group.add(this.dust.points, this.smokeP.points, this.fire.points, this.glow.points, this.tracers.lines)
  }

  /** Live particle count (drives the background-loading busy signal). */
  get activeCount(): number {
    return this.glow.alive + this.fire.alive + this.smokeP.alive + this.dust.alive + this.rings.length * 12
  }

  shake(amount: number): void {
    if (this.reducedMotion) amount *= 0.3
    this.shakeAmount = Math.min(1.4, Math.max(this.shakeAmount, amount))
  }

  hitstop(seconds: number): void {
    this.hitstopLeft = Math.max(this.hitstopLeft, seconds)
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color = '#ffd58a'): void {
    this.tracers.add(a, b, C(color))
  }

  sparks(p: THREE.Vector3, color = '#ffe08a', n = 14, speed = 7): void {
    const c = C(color)
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const u = Math.random() * 2 - 1
      const s = speed * (0.4 + Math.random() * 0.8)
      const r = Math.sqrt(1 - u * u)
      _c.copy(c).lerp(C('#ffffff'), Math.random() * 0.4)
      this.glow.emit(p.x, p.y, p.z, Math.cos(a) * r * s, Math.abs(u) * s * 0.8 + 1.5, Math.sin(a) * r * s, _c, 0.14 + Math.random() * 0.14, 0.25 + Math.random() * 0.35, 16, 3, -0.5, 6)
    }
  }

  blood(p: THREE.Vector3, dir: THREE.Vector3, n = 10): void {
    const c = C('#7a0d0d')
    for (let i = 0; i < n; i += 1) {
      _c.copy(c).lerp(C('#d03030'), Math.random() * 0.6)
      this.dust.emit(p.x, p.y, p.z, dir.x * 2 + (Math.random() - 0.5) * 3, Math.random() * 2.4, dir.z * 2 + (Math.random() - 0.5) * 3, _c, 0.12 + Math.random() * 0.12, 0.35 + Math.random() * 0.3, 9, 1.5)
    }
  }

  impactFlash(p: THREE.Vector3, color = '#fff2c8', size = 1.6, life = 0.14): void {
    const tex = assets.texture('spark') ?? glowTexture()
    const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, opacity: 1 })
    const s = new THREE.Sprite(mat)
    s.position.copy(p)
    s.scale.setScalar(size)
    this.group.add(s)
    this.flashes.push({ obj: s, t: 0, life, s0: size, s1: size * 1.6 })
  }

  smoke(x: number, y: number, z: number, n = 6, color = '#8b8f96', spread = 1, rise = 1): void {
    const c = C(color)
    for (let i = 0; i < n; i += 1) {
      this.smokeP.emit(x + (Math.random() - 0.5) * spread, y + Math.random() * spread * 0.6, z + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * 0.6, rise * (0.4 + Math.random()), (Math.random() - 0.5) * 0.6, _c.copy(c).multiplyScalar(0.8 + Math.random() * 0.3), 1 + Math.random() * 1.4, 1.2 + Math.random() * 1.2, -0.2, 0.6, 2.2, 0.3)
    }
  }

  dustPuff(x: number, y: number, z: number, n = 8, color = '#a99a86', spread = 1, rise = 1): void {
    const c = C(color)
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const s = 1.5 + Math.random() * 3
      this.dust.emit(x, y + 0.15, z, Math.cos(a) * s * spread, rise * (0.6 + Math.random()), Math.sin(a) * s * spread, _c.copy(c).multiplyScalar(0.85 + Math.random() * 0.25), 0.7 + Math.random() * 0.8, 0.6 + Math.random() * 0.5, 1.5, 2.5, 2.5, 0.6)
    }
  }

  embers(x: number, y: number, z: number, n = 10, spread = 1.5): void {
    for (let i = 0; i < n; i += 1) {
      _c.copy(C('#ff7a2a')).lerp(C('#ffd06a'), Math.random())
      this.glow.emit(x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * 1.4, 1.6 + Math.random() * 2.4, (Math.random() - 0.5) * 1.4, _c, 0.1 + Math.random() * 0.1, 0.9 + Math.random() * 1.1, -0.6, 0.4, -0.4, 3)
    }
  }

  flame(origin: THREE.Vector3, dir: THREE.Vector3, spread: number, speed: number, n = 6): void {
    for (let i = 0; i < n; i += 1) {
      const vx = dir.x * speed + (Math.random() - 0.5) * spread
      const vy = dir.y * speed + (Math.random() - 0.5) * spread + 1
      const vz = dir.z * speed + (Math.random() - 0.5) * spread
      _c.copy(C('#ff5a1a')).lerp(C('#ffd27a'), Math.random() * 0.7)
      this.fire.emit(origin.x, origin.y, origin.z, vx, vy, vz, _c, 0.35 + Math.random() * 0.4, 0.35 + Math.random() * 0.3, -1.5, 2.2, 0.6, 4)
    }
  }

  fireBurst(p: THREE.Vector3, r = 1.5, n = 22): void {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const u = Math.random() * 2 - 1
      const s = (3 + Math.random() * 6) * (r / 1.5)
      const rr = Math.sqrt(1 - u * u)
      _c.copy(C('#ff5a12')).lerp(C('#ffe39a'), Math.random() * 0.8)
      this.fire.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * rr * s, Math.abs(u) * s + 2, Math.sin(a) * rr * s, _c, 0.5 + Math.random() * 0.7, 0.35 + Math.random() * 0.45, -2, 3.2, 0.8, 5)
    }
    this.smoke(p.x, p.y + 0.6, p.z, Math.round(n * 0.5), '#4a4640', r, 1.4)
    this.embers(p.x, p.y + 0.4, p.z, Math.round(n * 0.8), r * 1.4)
  }

  ring(x: number, y: number, z: number, r0: number, r1: number, color = '#ffd0a0', life = 0.45): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    const m = new THREE.Mesh(this.ringGeo, mat)
    m.position.set(x, y + 0.08, z)
    this.group.add(m)
    this.rings.push({ mesh: m, t: 0, life, r0, r1, base: 1 })
  }

  /** A shockwave ring that hugs the ground (boss slam / grenade). */
  shockwave(x: number, y: number, z: number, radius: number, color = '#9fd0ff'): void {
    this.ring(x, y, z, 0.4, radius, color, 0.55)
    this.dustPuff(x, y, z, 14, '#8f8578', 1.4, 0.6)
  }

  decal(p: THREE.Vector3, normal: THREE.Vector3, size = 0.22, kind: 'bullet' | 'blood' = 'bullet'): void {
    const m = new THREE.Mesh(this.quad, kind === 'bullet' ? this.decalMat : this.bloodMat)
    m.position.copy(p).addScaledVector(normal, 0.03)
    m.lookAt(p.clone().add(normal))
    m.rotateZ(Math.random() * Math.PI * 2)
    m.scale.setScalar(size * (0.7 + Math.random() * 0.6))
    this.group.add(m)
    this.decals.push({ mesh: m, t: 0, life: 14 })
    if (this.decals.length > 140) {
      const old = this.decals.shift()!
      this.group.remove(old.mesh)
    }
  }

  explosion(p: THREE.Vector3, radius: number): void {
    this.impactFlash(p, '#fff3c0', radius * 2.2, 0.2)
    this.fireBurst(p, radius * 0.8, Math.min(70, Math.round(radius * 5)))
    this.smoke(p.x, p.y + 1.2, p.z, Math.min(26, Math.round(radius * 2)), '#5c564d', radius * 0.9, 1.6)
    this.ring(p.x, p.y, p.z, 0.5, radius * 1.5, '#ffb45a', 0.5)
    this.shake(Math.min(1.2, radius / 12))
  }

  update(dt: number, pixelScale: number): void {
    this.glow.update(dt, pixelScale)
    this.fire.update(dt, pixelScale)
    this.smokeP.update(dt, pixelScale)
    this.dust.update(dt, pixelScale)
    this.tracers.update(dt)
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i]
      r.t += dt
      const k = Math.min(1, r.t / r.life)
      const s = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2.2))
      r.mesh.scale.setScalar(Math.max(0.01, s))
      ;(r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k)
      if (k >= 1) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); this.rings.splice(i, 1) }
    }
    for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
      const f = this.flashes[i]
      f.t += dt
      const k = Math.min(1, f.t / f.life)
      const s = f.s0 + (f.s1 - f.s0) * k
      f.obj.scale.setScalar(s)
      ;(f.obj as THREE.Sprite).material.opacity = 1 - k
      if (k >= 1) { this.group.remove(f.obj); ((f.obj as THREE.Sprite).material as THREE.Material).dispose(); this.flashes.splice(i, 1) }
    }
    for (let i = this.decals.length - 1; i >= 0; i -= 1) {
      const d = this.decals[i]
      d.t += dt
      if (d.t > d.life) {
        ;(d.mesh.material as THREE.MeshBasicMaterial).opacity *= 0.98
        if (d.t > d.life + 1) { this.group.remove(d.mesh); this.decals.splice(i, 1) }
      }
    }
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.2)
  }

  clearTransient(): void {
    for (const r of this.rings) { this.group.remove(r.mesh); (r.mesh.material as THREE.Material).dispose() }
    this.rings.length = 0
    for (const f of this.flashes) { this.group.remove(f.obj); ((f.obj as THREE.Sprite).material as THREE.Material).dispose() }
    this.flashes.length = 0
    for (const d of this.decals) this.group.remove(d.mesh)
    this.decals.length = 0
  }
}
