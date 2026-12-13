import * as THREE from 'three'
import type { World } from './world'
import type { Audio } from '../engine/audio'

const DROPS = 5200
const BOX = { w: 52, h: 30, d: 52 }

/**
 * 固定夜晚的暴雨：以相機為中心的雨絲盒、閃電照明、雨霧與環境音。
 * 雨絲用 LineSegments 繪製，每滴有長度與風向，落地前回收至盒頂。
 */
export class Weather {
  intensity = 1
  private rain: THREE.LineSegments
  private pos: Float32Array
  private base: Float32Array
  private mat: THREE.LineBasicMaterial
  private wind = new THREE.Vector3(2.2, 0, 1.1)
  private bolt = 9
  private boltT = 0
  private boltLight: THREE.DirectionalLight
  private flashV = 0
  onFlash: (v: number) => void = () => {}
  onThunder: () => void = () => {}
  private ambT = 0

  constructor(private readonly world: World, private readonly audio: Audio) {
    this.pos = new Float32Array(DROPS * 6)
    this.base = new Float32Array(DROPS * 3)
    for (let i = 0; i < DROPS; i += 1) {
      this.resetDrop(i, true)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.mat = new THREE.LineBasicMaterial({ color: '#a8c4d8', transparent: true, opacity: 0.34, depthWrite: false, fog: true })
    this.rain = new THREE.LineSegments(geo, this.mat)
    this.rain.frustumCulled = false
    this.rain.renderOrder = 3
    world.scene.add(this.rain)
    this.boltLight = new THREE.DirectionalLight('#cfe0ff', 0)
    this.boltLight.position.set(60, 90, -40)
    world.scene.add(this.boltLight)
    world.scene.fog = new THREE.FogExp2('#0a0d13', 0.0075)
  }

  private resetDrop(i: number, randomY = false): void {
    const x = (Math.random() - 0.5) * BOX.w
    const y = randomY ? Math.random() * BOX.h : BOX.h * (0.5 + Math.random() * 0.5)
    const z = (Math.random() - 0.5) * BOX.d
    this.base[i * 3] = x
    this.base[i * 3 + 1] = y
    this.base[i * 3 + 2] = z
    this.writeDrop(i, 0, 0, 0)
  }

  private writeDrop(i: number, cx: number, cy: number, cz: number): void {
    const o = i * 6
    const x = this.base[i * 3] + cx
    const y = this.base[i * 3 + 1] + cy
    const z = this.base[i * 3 + 2] + cz
    const len = 0.32 + (i % 5) * 0.045
    this.pos[o] = x
    this.pos[o + 1] = y
    this.pos[o + 2] = z
    this.pos[o + 3] = x + this.wind.x * 0.02
    this.pos[o + 4] = y + len
    this.pos[o + 5] = z + this.wind.z * 0.02
  }

  update(dt: number, center: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    // 雨滴下落並隨相機移動盒子
    const fall = 24 * dt
    const wx = this.wind.x * dt
    const wz = this.wind.z * dt
    const cx = camera.position.x
    const cy = camera.position.y
    const cz = camera.position.z
    for (let i = 0; i < DROPS; i += 1) {
      this.base[i * 3 + 1] -= fall
      this.base[i * 3] += wx
      this.base[i * 3 + 2] += wz
      if (this.base[i * 3 + 1] < -BOX.h * 0.35) this.resetDrop(i)
      if (this.base[i * 3] > BOX.w / 2) this.base[i * 3] -= BOX.w
      if (this.base[i * 3] < -BOX.w / 2) this.base[i * 3] += BOX.w
      if (this.base[i * 3 + 2] > BOX.d / 2) this.base[i * 3 + 2] -= BOX.d
      if (this.base[i * 3 + 2] < -BOX.d / 2) this.base[i * 3 + 2] += BOX.d
      this.writeDrop(i, cx, cy, cz)
    }
    ;(this.rain.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    this.rain.visible = this.intensity > 0.05
    this.mat.opacity = 0.14 + this.intensity * 0.14

    // 閃電
    this.bolt -= dt
    if (this.bolt <= 0) {
      this.bolt = 7 + Math.random() * 16
      this.boltT = 0.55
      this.audio.play('thunder', 0.7 + Math.random() * 0.5)
      this.onThunder()
    }
    if (this.boltT > 0) {
      this.boltT -= dt
      const t = 1 - this.boltT / 0.55
      this.flashV = t < 0.08 ? 1 : t < 0.16 ? 0.2 : t < 0.24 ? 0.9 : Math.max(0, 1 - t)
      this.onFlash(this.flashV)
    } else if (this.flashV > 0) {
      this.flashV = 0
      this.onFlash(0)
    }
    this.boltLight.intensity = this.flashV * 4.5
    const fog = this.world.scene.fog as THREE.FogExp2 | null
    if (fog) fog.density = 0.0062 + this.intensity * 0.0026 + this.flashV * 0.004

    // 環境音：依所在區域混合，每秒更新
    this.ambT -= dt
    if (this.ambT <= 0) {
      this.ambT = 1
      const r = this.world.terrain.regionAt(center.x, center.z)
      const region = r === 'forest' || r === 'lake' || r === 'desert' || r === 'hills' ? r : 'city'
      this.audio.setNightAmbience(region, this.intensity)
    }
    void center
  }

  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v))
  }
}
