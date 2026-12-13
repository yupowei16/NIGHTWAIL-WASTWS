import * as THREE from 'three'
import { AMMO_NAMES, ITEMS, WEAPONS, type AmmoId, type ItemId, type WeaponId } from './data'
import type { Inv } from './state'
import { itemCount, removeItem } from './state'
import type { Fx } from './fx'
import type { World } from './world'
import type { Audio } from '../engine/audio'
import { clamp } from './noise'
import { assets } from '../engine/assets'
import { WEAPON_MODELS } from '../engine/modelPaths'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** 由殭屍／Boss 系統實作，讓武器不必直接依賴敵人模組。 */
export type EnemyRef = { id: number; type?: 'zombie' | 'boss' }
export type EnemyHit = { t: number; ref: EnemyRef; head: boolean }
export interface CombatTargets {
  hitTest(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): EnemyHit | null
  damage(ref: EnemyRef, amount: number, point: THREE.Vector3, dir: THREE.Vector3, head: boolean): { killed: boolean; headshot: boolean }
  explosion(p: THREE.Vector3, radius: number, damage: number, opts?: { fire?: boolean; knock?: number }): void
  fireZone(p: THREE.Vector3, radius: number, dps: number, duration: number): void
  alert(p: THREE.Vector3, radius: number): void
}

type Ctx = {
  eye: THREE.Vector3
  yaw: number
  pitch: number
  speed: number
  grounded: boolean
  canAct: boolean
  camera: THREE.PerspectiveCamera
  dt: number
}

const mats = {
  steel: new THREE.MeshStandardMaterial({ color: '#6a7076', metalness: 0.85, roughness: 0.34 , emissive: '#8a9298', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  dark: new THREE.MeshStandardMaterial({ color: '#26292c', metalness: 0.7, roughness: 0.42 , emissive: '#3a3f44', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  poly: new THREE.MeshStandardMaterial({ color: '#32363a', metalness: 0.15, roughness: 0.68 , emissive: '#4a4f55', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  wood: new THREE.MeshStandardMaterial({ color: '#5c3a20', metalness: 0.05, roughness: 0.72 , emissive: '#7a5230', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  tan: new THREE.MeshStandardMaterial({ color: '#8a7a58', metalness: 0.2, roughness: 0.6 , emissive: '#a89370', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  grip: new THREE.MeshStandardMaterial({ color: '#4b5157', metalness: 0.55, roughness: 0.5, emissive: '#5e666e', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  brass: new THREE.MeshStandardMaterial({ color: '#c8a050', metalness: 0.95, roughness: 0.28 , emissive: '#d8b060', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  glove: new THREE.MeshStandardMaterial({ color: '#2b2724', metalness: 0, roughness: 0.9 , emissive: '#3d3733', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  glass: new THREE.MeshStandardMaterial({ color: '#7fd0ff', emissive: '#2e6f8f', emissiveIntensity: 1.4, metalness: 0.2, roughness: 0.12 }),
  red: new THREE.MeshStandardMaterial({ color: '#a82a22', metalness: 0.5, roughness: 0.4 , emissive: '#c23a30', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  green: new THREE.MeshStandardMaterial({ color: '#4a5a32', metalness: 0.1, roughness: 0.8 , emissive: '#5e7040', emissiveIntensity: 0.12, envMapIntensity: 0.2 }),
  glassBottle: new THREE.MeshStandardMaterial({ color: '#7a3a12', metalness: 0.1, roughness: 0.2, transparent: true, opacity: 0.85 }),
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  return m
}

function cyl(r0: number, r1: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 10, rx = Math.PI / 2): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat)
  m.position.set(x, y, z)
  m.rotation.x = rx
  return m
}

/** 握槍的手：手掌、四指包握、拇指與袖子，讓第一人稱更有實感。 */
function hand(x: number, y: number, z: number, rz = 0): THREE.Group {
  const g = new THREE.Group()
  // 手掌
  g.add(box(0.05, 0.078, 0.072, mats.glove, 0, 0, 0.02))
  // 四指繞過握把前方，兩節指節帶一點弧度
  for (let i = 0; i < 4; i += 1) {
    const yy = 0.027 - i * 0.019
    g.add(box(0.045, 0.016, 0.03, mats.glove, 0.002, yy, -0.026, 0.4))
    g.add(box(0.04, 0.014, 0.022, mats.glove, 0.004, yy - 0.006, -0.046, 1.0))
  }
  // 拇指貼在槍身左側
  g.add(box(0.016, 0.02, 0.075, mats.glove, -0.028, 0.026, -0.018, 0, 0.12, 0.25))
  // 手腕、袖口與前臂（前臂往畫面外延伸，越遠越粗）
  g.add(box(0.045, 0.055, 0.07, mats.glove, 0, -0.008, 0.085, 0.12))
  g.add(cyl(0.038, 0.038, 0.028, mats.glove, 0.008, -0.03, 0.12, 12))
  g.add(cyl(0.036, 0.05, 0.26, mats.poly, 0.016, -0.048, 0.26, 12))
  g.position.set(x, y, z)
  g.rotation.z = rz
  g.userData.proceduralHands = true
  return g
}

export type ViewModel = { group: THREE.Group; muzzle: THREE.Object3D; hip: THREE.Vector3; ads: THREE.Vector3; adsFov: number }

function buildPistol(): ViewModel {
  const g = new THREE.Group()
  const body = new THREE.Group()
  body.userData.proceduralBody = true
  g.add(body)
  // 套筒：上緣帶斜切、前後準星與後方止滑刻紋
  body.add(box(0.05, 0.05, 0.235, mats.steel, 0, 0.03, -0.075))
  body.add(box(0.044, 0.014, 0.235, mats.steel, 0, 0.056, -0.075))
  for (let i = 0; i < 7; i += 1) {
    body.add(box(0.052, 0.03, 0.0022, mats.grip, 0, 0.032, 0.014 + i * 0.0075))
  }
  body.add(box(0.052, 0.006, 0.05, mats.dark, 0, 0.038, -0.16))
  // 照門（兩顆氚光點）與準星
  body.add(box(0.032, 0.014, 0.012, mats.dark, 0, 0.064, 0.03))
  body.add(box(0.0035, 0.0045, 0.004, mats.glass, -0.008, 0.0645, 0.0365))
  body.add(box(0.0035, 0.0045, 0.004, mats.glass, 0.008, 0.0645, 0.0365))
  body.add(box(0.006, 0.015, 0.008, mats.dark, 0, 0.063, -0.178))
  body.add(box(0.0032, 0.0032, 0.0032, mats.glass, 0, 0.069, -0.181))
  // 槍管襯套與膛口
  body.add(cyl(0.0135, 0.0135, 0.012, mats.dark, 0, 0.03, -0.195, 12))
  body.add(cyl(0.008, 0.008, 0.02, mats.dark, 0, 0.03, -0.205, 12))
  // 下機匣、滑軌與扳機護弓
  body.add(box(0.044, 0.028, 0.21, mats.poly, 0, 0.002, -0.06))
  body.add(box(0.03, 0.008, 0.06, mats.dark, 0, -0.014, -0.15))
  for (let i = 0; i < 3; i += 1) body.add(box(0.032, 0.003, 0.004, mats.dark, 0, -0.018, -0.175 + i * 0.012))
  body.add(box(0.008, 0.006, 0.058, mats.dark, 0, -0.042, -0.052))
  body.add(box(0.008, 0.03, 0.006, mats.dark, 0, -0.028, -0.022))
  body.add(box(0.008, 0.03, 0.006, mats.dark, 0, -0.028, -0.082))
  body.add(box(0.006, 0.024, 0.008, mats.steel, 0, -0.026, -0.05, -0.25))
  // 握把：防滑格紋與彈匣底板
  body.add(box(0.042, 0.125, 0.058, mats.dark, 0, -0.07, 0.028, 0.2))
  body.add(box(0.048, 0.1, 0.04, mats.tan, 0, -0.072, 0.032, 0.2))
  for (let i = 0; i < 5; i += 1) {
    body.add(box(0.044, 0.004, 0.05, mats.dark, 0, -0.028 - i * 0.02, 0.033 + i * 0.004, 0.2))
  }
  body.add(box(0.048, 0.012, 0.066, mats.dark, 0, -0.135, 0.043, 0.2))
  // 擊錘與槍繩環
  body.add(box(0.012, 0.018, 0.01, mats.steel, 0, 0.04, 0.052, 0.5))
  body.add(cyl(0.006, 0.006, 0.006, mats.dark, 0, -0.132, 0.014, 8, 0))
  body.scale.setScalar(0.86)
  // 雙手握持：主手包住握把，支撐手托住扳機下方。
  const rh = hand(0.004, -0.076, 0.06, -0.06)
  g.add(rh)
  const lh = hand(-0.012, -0.098, 0.052, 0.32)
  lh.scale.setScalar(0.9)
  lh.rotation.y = 0.25
  g.add(lh)
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.026, -0.182)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.125, -0.108, -0.36), ads: new THREE.Vector3(0, -0.075, -0.4), adsFov: 1 }
}

function buildRifle(): ViewModel {
  const g = new THREE.Group()
  const body = new THREE.Group()
  body.userData.proceduralBody = true
  g.add(body)
  body.add(box(0.06, 0.075, 0.3, mats.dark, 0, 0, 0))
  body.add(box(0.062, 0.06, 0.34, mats.poly, 0, -0.005, -0.32))
  for (let i = 0; i < 5; i += 1) body.add(box(0.066, 0.012, 0.03, mats.dark, 0, 0.02, -0.2 - i * 0.06))
  body.add(cyl(0.012, 0.012, 0.34, mats.steel, 0, 0.012, -0.62, 10))
  body.add(cyl(0.02, 0.02, 0.07, mats.dark, 0, 0.012, -0.8, 8))
  body.add(box(0.04, 0.03, 0.22, mats.poly, 0, -0.005, 0.24))
  body.add(box(0.05, 0.1, 0.07, mats.poly, 0, -0.075, 0.31, -0.2))
  // 弧形彈匣
  body.add(box(0.045, 0.15, 0.07, mats.dark, 0, -0.1, -0.09, 0.18))
  body.add(box(0.042, 0.06, 0.06, mats.dark, 0, -0.18, -0.06, 0.35))
  // 握把與扳機護弓
  body.add(box(0.04, 0.11, 0.05, mats.poly, 0, -0.09, 0.09, 0.2))
  body.add(box(0.045, 0.012, 0.07, mats.dark, 0, -0.06, 0.02))
  // 光學瞄具
  body.add(box(0.03, 0.022, 0.09, mats.dark, 0, 0.05, -0.05))
  body.add(cyl(0.026, 0.026, 0.1, mats.dark, 0, 0.075, -0.05, 12))
  body.add(cyl(0.022, 0.022, 0.004, mats.glass, 0, 0.075, -0.101, 12))
  body.add(box(0.012, 0.03, 0.02, mats.dark, 0, 0.045, 0.08))
  g.add(hand(0, -0.09, 0.1, -0.12))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.012, -0.84)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.19, -0.17, -0.55), ads: new THREE.Vector3(0, -0.175, -0.5), adsFov: 1.25 }
}

function buildShotgun(): ViewModel {
  const g = new THREE.Group()
  const body = new THREE.Group()
  body.userData.proceduralBody = true
  g.add(body)
  body.add(box(0.06, 0.08, 0.26, mats.dark, 0, 0, 0))
  body.add(box(0.05, 0.05, 0.26, mats.wood, 0, -0.02, 0.26))
  body.add(box(0.06, 0.11, 0.05, mats.wood, 0, -0.07, 0.4, -0.15))
  body.add(cyl(0.017, 0.017, 0.62, mats.steel, 0, 0.02, -0.42, 10))
  body.add(cyl(0.014, 0.014, 0.5, mats.steel, 0, -0.028, -0.36, 8))
  body.add(box(0.06, 0.055, 0.2, mats.wood, 0, -0.03, -0.28))
  for (let i = 0; i < 6; i += 1) body.add(box(0.062, 0.056, 0.008, mats.dark, 0, -0.03, -0.36 + i * 0.032))
  body.add(box(0.05, 0.04, 0.06, mats.poly, 0, -0.06, 0.08, 0.2))
  body.add(box(0.012, 0.016, 0.014, mats.brass, 0, 0.065, -0.68))
  g.add(hand(0, -0.07, 0.1, -0.1))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.02, -0.74)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.18, -0.16, -0.52), ads: new THREE.Vector3(0, -0.16, -0.5), adsFov: 1 }
}

function buildSniper(): ViewModel {
  const g = new THREE.Group()
  g.add(box(0.065, 0.08, 0.34, mats.green, 0, 0, 0))
  g.add(box(0.05, 0.06, 0.3, mats.green, 0, -0.005, 0.3))
  g.add(box(0.055, 0.1, 0.06, mats.green, 0, -0.07, 0.4, -0.15))
  g.add(cyl(0.014, 0.014, 0.8, mats.steel, 0, 0.015, -0.58, 10))
  g.add(cyl(0.024, 0.024, 0.09, mats.dark, 0, 0.015, -1.0, 8))
  // 大型瞄準鏡
  g.add(cyl(0.036, 0.036, 0.34, mats.dark, 0, 0.085, -0.12, 14))
  g.add(cyl(0.042, 0.042, 0.06, mats.dark, 0, 0.085, -0.31, 14))
  g.add(cyl(0.03, 0.03, 0.004, mats.glass, 0, 0.085, -0.341, 14))
  g.add(box(0.02, 0.04, 0.03, mats.dark, 0, 0.045, -0.24))
  g.add(box(0.02, 0.04, 0.03, mats.dark, 0, 0.045, 0.02))
  // 折疊腳架
  g.add(cyl(0.008, 0.008, 0.26, mats.dark, -0.03, -0.06, -0.5, 6, 0.9))
  g.add(cyl(0.008, 0.008, 0.26, mats.dark, 0.03, -0.06, -0.5, 6, -0.9))
  // 拉栓與彈匣
  g.add(box(0.008, 0.05, 0.02, mats.steel, 0.04, 0.02, 0.06, 0, 0, 0.6))
  g.add(box(0.05, 0.08, 0.1, mats.dark, 0, -0.075, -0.06))
  g.add(hand(0, -0.085, 0.1, -0.12))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.015, -1.05)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.19, -0.17, -0.55), ads: new THREE.Vector3(0, -0.16, -0.42), adsFov: 4.2 }
}

function buildMachete(): ViewModel {
  const g = new THREE.Group()
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.5), mats.steel)
  blade.position.set(0, 0.02, -0.34)
  blade.rotation.x = 0.06
  g.add(blade)
  g.add(box(0.01, 0.02, 0.42, mats.steel, 0, 0.055, -0.34, 0.06))
  g.add(box(0.012, 0.09, 0.06, mats.dark, 0, 0, -0.07))
  g.add(box(0.032, 0.035, 0.16, mats.wood, 0, -0.005, 0.02))
  g.add(box(0.036, 0.04, 0.03, mats.brass, 0, -0.005, 0.1))
  g.add(hand(0, -0.01, 0.03, -0.05))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.02, -0.55)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.2, -0.18, -0.46), ads: new THREE.Vector3(0.12, -0.22, -0.46), adsFov: 1 }
}

function buildRpg(): ViewModel {
  const g = new THREE.Group()
  g.add(cyl(0.058, 0.058, 1.0, mats.green, 0, 0, -0.1, 14))
  g.add(cyl(0.07, 0.062, 0.16, mats.dark, 0, 0, -0.62, 14))
  g.add(cyl(0.03, 0.075, 0.1, mats.dark, 0, 0, 0.42, 14))
  // 已裝填的火箭彈頭
  const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 12), mats.red)
  warhead.position.set(0, 0, -0.78)
  warhead.rotation.x = -Math.PI / 2
  g.add(warhead)
  g.add(box(0.04, 0.12, 0.06, mats.dark, 0, -0.1, -0.06, 0.2))
  g.add(box(0.04, 0.12, 0.06, mats.dark, 0, -0.1, 0.16, 0.2))
  g.add(box(0.02, 0.04, 0.02, mats.dark, 0, 0.075, -0.2))
  g.add(box(0.02, 0.04, 0.02, mats.dark, 0, 0.075, 0.1))
  g.add(hand(0, -0.1, 0.16, -0.1))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0, -0.86)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.21, -0.18, -0.53), ads: new THREE.Vector3(0.05, -0.19, -0.52), adsFov: 1.4 }
}

function buildMinigun(): ViewModel {
  const g = new THREE.Group()
  const spin = new THREE.Group()
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2
    spin.add(cyl(0.012, 0.012, 0.62, mats.steel, Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.36, 8))
  }
  spin.add(cyl(0.075, 0.075, 0.06, mats.dark, 0, 0, -0.1, 12))
  spin.add(cyl(0.07, 0.07, 0.05, mats.dark, 0, 0, -0.66, 12))
  spin.name = 'spin'
  g.add(spin)
  g.add(box(0.16, 0.15, 0.26, mats.dark, 0, 0, 0.08))
  g.add(box(0.1, 0.1, 0.12, mats.steel, 0, 0.02, 0.24))
  g.add(box(0.18, 0.2, 0.16, mats.green, -0.12, -0.1, 0.12))
  g.add(box(0.04, 0.13, 0.05, mats.dark, 0, -0.1, 0.0, 0.2))
  g.add(box(0.04, 0.13, 0.05, mats.dark, 0, -0.1, 0.18, 0.2))
  g.add(box(0.03, 0.05, 0.03, mats.dark, 0.06, 0.09, 0.0))
  g.add(hand(0, -0.1, 0.18, -0.1))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0, -0.7)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.2, -0.18, -0.53), ads: new THREE.Vector3(0.06, -0.21, -0.54), adsFov: 1 }
}

function buildThrowable(kind: WeaponId): ViewModel {
  const g = new THREE.Group()
  if (kind === 'grenade') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), mats.green)
    body.position.set(0, 0, -0.05)
    g.add(body)
    for (let i = 0; i < 6; i += 1) g.add(box(0.11, 0.008, 0.008, mats.dark, 0, 0, -0.05, 0, 0, (i / 6) * Math.PI))
    g.add(cyl(0.018, 0.018, 0.03, mats.steel, 0, 0.062, -0.05, 8, 0))
    g.add(box(0.008, 0.03, 0.05, mats.steel, 0.02, 0.07, -0.06, 0.6))
  } else if (kind === 'molotov') {
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.2, 10), mats.glassBottle)
    bottle.position.set(0, 0, -0.05)
    g.add(bottle)
    g.add(cyl(0.016, 0.03, 0.07, mats.glassBottle, 0, 0.13, -0.05, 8, 0))
    g.add(cyl(0.02, 0.02, 0.05, mats.tan, 0, 0.19, -0.05, 8, 0))
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.09, 6), new THREE.MeshBasicMaterial({ color: '#ffb04a' }))
    flame.position.set(0, 0.26, -0.05)
    g.add(flame)
  } else {
    // 戰術核彈：手提箱式發射器
    g.add(box(0.26, 0.18, 0.12, mats.green, 0, 0, -0.06))
    g.add(box(0.1, 0.06, 0.02, mats.dark, 0, 0.04, 0.01))
    g.add(cyl(0.01, 0.01, 0.02, mats.red, 0.06, 0.04, 0.02, 8, 0))
    g.add(box(0.03, 0.03, 0.03, mats.brass, -0.1, 0.09, -0.06))
  }
  g.add(hand(0, -0.06, 0.06, -0.1))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0, -0.1)
  g.add(muzzle)
  return { group: g, muzzle, hip: new THREE.Vector3(0.19, -0.16, -0.44), ads: new THREE.Vector3(0.12, -0.19, -0.44), adsFov: 1 }
}

const BUILDERS: Record<WeaponId, () => ViewModel> = {
  pistol: buildPistol, rifle: buildRifle, shotgun: buildShotgun, sniper: buildSniper, machete: buildMachete,
  rpg: buildRpg, minigun: buildMinigun,
  grenade: () => buildThrowable('grenade'), molotov: () => buildThrowable('molotov'), nuke: () => buildThrowable('nuke'),
}

/**
 * 由素材庫匯入的寫實槍械 GLB（真實尺寸、槍口朝 +Z）。載入後取代程序化槍身，
 * 保留手部、槍口閃光與後座力動畫。y 為模型底部對齊握把的高度。
 */
const GLB_VIEWS: Partial<Record<WeaponId, { url: string; rear: number; hip: THREE.Vector3; ads: THREE.Vector3 }>> = {
  pistol: { url: WEAPON_MODELS.pistol, rear: 0, hip: new THREE.Vector3(0.11, -0.07, -0.52), ads: new THREE.Vector3(0, -0.02, -0.48) },
  rifle: { url: WEAPON_MODELS.rifle, rear: 0.2, hip: new THREE.Vector3(0.17, -0.08, -0.62), ads: new THREE.Vector3(0, -0.02, -0.58) },
  shotgun: { url: WEAPON_MODELS.shotgun, rear: 0.2, hip: new THREE.Vector3(0.17, -0.08, -0.6), ads: new THREE.Vector3(0, -0.02, -0.56) },
}

function upgradeViewModel(id: WeaponId, v: ViewModel): void {
  const cfg = GLB_VIEWS[id]
  if (!cfg) return
  assets.onUrlReady<GLTF>(cfg.url, gltf => {
    const model = gltf.scene
    model.rotation.y = Math.PI
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    // 槍托（+Z 端）退到群組原點前 rear，槍口朝 -Z；頂部略低於視線。
    model.position.z += cfg.rear - box.max.z
    model.position.y += -0.02 - box.max.y
    model.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.frustumCulled = false
      m.renderOrder = 5
      m.castShadow = false
      m.receiveShadow = false
    })
    for (const child of v.group.children) {
      if (child.userData.proceduralBody || child.userData.proceduralHands) child.visible = false
    }
    v.group.add(model)
    v.group.userData.glbModel = model
    v.hip.copy(cfg.hip)
    v.ads.copy(cfg.ads)
    v.muzzle.position.set(0, model.position.y + (box.max.y - box.min.y) * 0.62, model.position.z + box.min.z)
  })
}

type Projectile = {
  mesh: THREE.Object3D
  vel: THREE.Vector3
  kind: 'rocket' | 'grenade' | 'molotov' | 'nuke'
  fuse: number
  damage: number
  blast: number
  spin: number
  alive: boolean
}

/** 投擲物與火箭的飛行、碰撞與爆炸。 */
class Projectiles {
  readonly group = new THREE.Group()
  private list: Projectile[] = []
  constructor(private readonly world: World, private readonly fx: Fx, private readonly targets: CombatTargets, private readonly audio: Audio) {}

  spawn(kind: Projectile['kind'], from: THREE.Vector3, dir: THREE.Vector3, damage: number, blast: number): void {
    let mesh: THREE.Object3D
    const vel = dir.clone()
    if (kind === 'rocket') {
      const g = new THREE.Group()
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 8), mats.green)
      body.rotation.x = Math.PI / 2
      g.add(body)
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8), mats.red)
      nose.rotation.x = -Math.PI / 2
      nose.position.z = -0.24
      g.add(nose)
      for (let i = 0; i < 4; i += 1) {
        const fin = box(0.008, 0.09, 0.08, mats.dark, 0, 0, 0.14)
        fin.rotation.z = (i / 4) * Math.PI
        g.add(fin)
      }
      const light = new THREE.PointLight('#ff9a4a', 6, 9, 2)
      g.add(light)
      mesh = g
      vel.multiplyScalar(62)
    } else {
      const mat = kind === 'molotov' ? mats.glassBottle : kind === 'nuke' ? mats.green : mats.green
      const geo = kind === 'nuke' ? new THREE.BoxGeometry(0.22, 0.16, 0.3) : new THREE.SphereGeometry(kind === 'molotov' ? 0.05 : 0.055, 8, 6)
      mesh = new THREE.Mesh(geo, mat)
      vel.multiplyScalar(17).add(new THREE.Vector3(0, 4.2, 0))
    }
    mesh.position.copy(from)
    this.group.add(mesh)
    this.list.push({ mesh, vel, kind, fuse: kind === 'rocket' ? 0 : kind === 'nuke' ? 3.2 : 2.1, damage, blast, spin: Math.random() * 6, alive: true })
  }

  update(dt: number): void {
    for (const p of this.list) {
      if (!p.alive) continue
      p.fuse -= dt
      const isRocket = p.kind === 'rocket'
      if (!isRocket) p.vel.y -= 20 * dt
      const prev = p.mesh.position.clone()
      p.mesh.position.addScaledVector(p.vel, dt)
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.z += p.spin * 0.7 * dt
      if (isRocket) {
        this.fx.flame(p.mesh.position, p.vel.clone().normalize().negate(), 0.6, 2, 2)
        this.fx.smoke(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, 1, '#6a6660', 0.3, 0.4)
      }
      const ground = this.world.terrain.surfaceAt(p.mesh.position.x, p.mesh.position.z)
      const enemy = this.targets.hitTest(prev, p.vel.clone().normalize(), p.vel.length() * dt + 1)
      if (p.mesh.position.y <= ground || enemy || p.fuse <= 0) {
        this.detonate(p, ground)
      }
    }
    this.list = this.list.filter(p => p.alive)
  }

  private detonate(p: Projectile, ground: number): void {
    p.alive = false
    this.group.remove(p.mesh)
    const at = p.mesh.position.clone()
    if (p.kind !== 'rocket' && p.mesh.position.y > ground) at.y = ground + 0.2
    if (p.kind === 'molotov') {
      this.audio.play('fireHit')
      this.fx.fireBurst(at, 2.2, 26)
      this.targets.explosion(at, p.blast, p.damage * 0.4, { fire: true })
      this.targets.fireZone(at, p.blast, 22, 9)
      this.world.explode(at, p.blast * 0.8, 0.5)
      return
    }
    if (p.kind === 'nuke') {
      this.audio.play('nuke')
      this.fx.explosion(at, p.blast)
      this.fx.impactFlash(at, '#ffffff', 90, 0.8)
      this.fx.shockwave(at.x, at.y, at.z, p.blast * 1.6, '#ffe0a0')
      this.targets.explosion(at, p.blast, p.damage, { knock: 26 })
      this.world.explode(at, p.blast, 2.6)
      this.targets.alert(at, 220)
      return
    }
    this.audio.play('explode')
    this.fx.explosion(at, p.blast)
    this.targets.explosion(at, p.blast, p.damage, { knock: 12 })
    this.world.explode(at, p.blast, 1.4)
    this.targets.alert(at, 80)
  }

  clear(): void {
    for (const p of this.list) this.group.remove(p.mesh)
    this.list = []
  }
}

/**
 * 武器系統：持有、切換、射擊、換彈、開鏡、投擲物與第一人稱武器動畫。
 */
export class Weapons {
  readonly group = new THREE.Group()
  readonly projectiles: Projectiles
  current: WeaponId = 'pistol'
  private views = new Map<WeaponId, ViewModel>()
  private view?: ViewModel
  private cooldown = 0
  reloadLeft = 0
  private switchT = 0
  private throwT = 0
  private kick = 0
  private kickRot = 0
  private sway = new THREE.Vector2()
  private swayTarget = new THREE.Vector2()
  private bobT = 0
  private flash?: THREE.Sprite
  private flashT = 0
  private muzzleLight: THREE.PointLight
  private triggerHeld = false
  private heat = 0
  private spinAngle = 0
  private lastLook = { x: 0, y: 0 }
  private adsNow = false
  /** 本次射擊的統計（供準心／命中回饋）。 */
  hitMarker = 0
  onKill: (headshot: boolean) => void = () => {}
  onShoot: (w: WeaponId) => void = () => {}
  private readonly flashTex: THREE.Texture

  readonly vmScene = new THREE.Scene()
  readonly vmCamera: THREE.PerspectiveCamera

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly world: World, private readonly fx: Fx, private readonly targets: CombatTargets, private readonly audio: Audio, private readonly inv: Inv) {
    this.vmCamera = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 6)
    this.group.scale.setScalar(0.34)
    this.vmScene.add(this.group)
    this.vmScene.add(new THREE.HemisphereLight('#c9d6e8', '#2a2f36', 0.95))
    const key = new THREE.DirectionalLight('#ffe9d0', 1.1)
    key.position.set(1.2, 2, 1.6)
    const rim = new THREE.PointLight('#ffd9a8', 1.2, 3, 1.2)
    rim.position.set(0.4, 0.2, 0.2)
    this.vmScene.add(key, rim)
    this.projectiles = new Projectiles(world, fx, targets, audio)
    world.scene.add(this.projectiles.group)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const c = canvas.getContext('2d')!
    const grd = c.createRadialGradient(32, 32, 2, 32, 32, 30)
    grd.addColorStop(0, 'rgba(255,240,200,1)')
    grd.addColorStop(0.35, 'rgba(255,190,90,0.85)')
    grd.addColorStop(1, 'rgba(255,120,30,0)')
    c.fillStyle = grd
    c.fillRect(0, 0, 64, 64)
    this.flashTex = new THREE.CanvasTexture(canvas)
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }))
    this.flash.scale.setScalar(0.4)
    this.flash.visible = false
    this.flash.renderOrder = 20
    this.muzzleLight = new THREE.PointLight('#ffb060', 0, 14, 2)
    this.vmScene.add(this.muzzleLight)
    this.equip(inv.equipped, true)
  }

  get def() {
    return WEAPONS[this.current]
  }

  get isReloading(): boolean {
    return this.reloadLeft > 0
  }

  private viewFor(id: WeaponId): ViewModel {
    let v = this.views.get(id)
    if (!v) {
      v = BUILDERS[id]()
      v.group.visible = false
      v.group.traverse(o => {
        o.frustumCulled = false
        if (o instanceof THREE.Mesh) o.renderOrder = 5
      })
      this.group.add(v.group)
      this.views.set(id, v)
      upgradeViewModel(id, v)
    }
    return v
  }

  equip(id: WeaponId, instant = false): void {
    if (!this.inv.weapons.includes(id)) return
    if (this.view) this.view.group.visible = false
    this.current = id
    this.inv.equipped = id
    this.view = this.viewFor(id)
    this.view.group.visible = true
    this.view.muzzle.add(this.flash!)
    this.reloadLeft = 0
    this.switchT = instant ? 0 : 0.32
    this.throwT = 0
    if (instant) this.view.group.position.copy(this.view.hip)
  }

  nextWeapon(dir = 1): void {
    const owned = this.inv.weapons.slice().sort((a, b) => WEAPONS[a].slot - WEAPONS[b].slot)
    if (owned.length < 2) return
    const i = owned.indexOf(this.current)
    this.equip(owned[(i + dir + owned.length) % owned.length])
    this.audio.play('click')
  }

  equipSlot(slot: number): void {
    const id = this.inv.weapons.find(w => WEAPONS[w].slot === slot)
    if (id && id !== this.current) {
      this.equip(id)
      this.audio.play('click')
    }
  }

  startReload(): void {
    const d = this.def
    if (!d.ammo || this.reloadLeft > 0 || this.inv.mag[this.current] >= d.mag) return
    if ((this.inv.ammo[d.ammo] ?? 0) <= 0) {
      this.audio.play('dry')
      return
    }
    this.reloadLeft = d.reload
    this.audio.play('reload')
  }

  private finishReload(): void {
    const d = this.def
    if (!d.ammo) return
    const need = d.mag - this.inv.mag[this.current]
    const take = Math.min(need, this.inv.ammo[d.ammo] ?? 0)
    this.inv.mag[this.current] += take
    this.inv.ammo[d.ammo] = (this.inv.ammo[d.ammo] ?? 0) - take
  }

  update(dt: number, ctx: Ctx, input: { fire: boolean; firePressed: boolean; ads: boolean; reload: boolean; look: { x: number; y: number } }): void {
    this.vmCamera.aspect = this.camera.aspect
    this.vmCamera.updateProjectionMatrix()
    const wide = this.camera.aspect > 1.9 ? 0.8 : 1
    if (Math.abs(this.group.scale.x - 0.34 * wide) > 1e-3) this.group.scale.setScalar(0.34 * wide)
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.switchT = Math.max(0, this.switchT - dt)
    this.throwT = Math.max(0, this.throwT - dt)
    this.hitMarker = Math.max(0, this.hitMarker - dt)
    this.flashT = Math.max(0, this.flashT - dt)
    this.heat = Math.max(0, this.heat - dt * 2.2)
    if (this.flash) this.flash.visible = this.flashT > 0
    this.muzzleLight.intensity = this.flashT > 0 ? 9 : 0
    if (this.reloadLeft > 0) {
      this.reloadLeft -= dt
      if (this.reloadLeft <= 0) {
        this.reloadLeft = 0
        this.finishReload()
      }
    }
    if (input.reload) this.startReload()
    const d = this.def
    const canFire = ctx.canAct && this.switchT <= 0 && this.reloadLeft <= 0 && this.throwT <= 0
    this.adsNow = input.ads && ctx.canAct && d.kind !== 'throw'
    if (canFire && (d.auto ? input.fire : input.firePressed)) {
      if (this.cooldown <= 0) this.tryFire(ctx)
    }
    this.triggerHeld = input.fire
    // 投擲物動畫：投出後手回到畫面
    this.updateView(dt, ctx, input)
    this.projectiles.update(dt)
  }

  private tryFire(ctx: Ctx): void {
    const d = this.def
    if (d.kind === 'throw') {
      const itemId = d.id as ItemId
      if (itemCount(this.inv, itemId) <= 0) {
        this.audio.play('dry')
        this.cooldown = 0.4
        return
      }
      removeItem(this.inv, itemId, 1)
      this.cooldown = 60 / d.rpm
      this.throwT = 0.45
      this.kick = 0.06
      const dir = this.aimDir(0.004)
      this.projectiles.spawn(d.id === 'nuke' ? 'nuke' : d.id === 'molotov' ? 'molotov' : 'grenade', ctx.eye.clone().addScaledVector(dir, 0.6), dir, d.damage, d.blast)
      this.audio.play('throw')
      if (d.id === 'nuke' && itemCount(this.inv, 'nuke') <= 0) {
        // 核彈用盡後自動換回步槍／手槍
        const fallback = this.inv.weapons.includes('rifle') ? 'rifle' : 'pistol'
        setTimeout(() => this.equip(fallback), 500)
      }
      return
    }
    if (d.kind === 'melee') {
      this.cooldown = 60 / d.rpm
      this.kick = 0.05
      this.audio.play('melee')
      this.swing(ctx)
      return
    }
    if (d.ammo && this.inv.mag[this.current] <= 0) {
      this.audio.play('dry')
      this.cooldown = 0.3
      this.startReload()
      return
    }
    if (d.ammo) this.inv.mag[this.current] -= 1
    this.cooldown = 60 / d.rpm
    this.heat = Math.min(1.6, this.heat + 0.35)
    this.onShoot(this.current)
    // 後座力與音效
    const kick = d.kind === 'rocket' ? 0.12 : d.id === 'sniper' ? 0.075 : d.id === 'shotgun' ? 0.06 : 0.028
    this.kick = Math.min(0.16, this.kick + kick)
    this.kickRot += kick * 0.9
    this.flashT = 0.055
    if (this.flash) {
      this.flash.scale.setScalar(d.kind === 'rocket' ? 0.7 : 0.35 + Math.random() * 0.15)
      this.flash.material.rotation = Math.random() * 6
    }
    this.audio.play(d.id === 'minigun' ? 'minigun' : d.kind === 'rocket' ? 'rpg' : d.id === 'rifle' ? 'rifle' : d.id === 'shotgun' ? 'shotgun' : d.id === 'sniper' ? 'sniper' : 'pistol')
    const spread = (this.adsNow ? d.spread * d.adsSpread : d.spread) * (1 + this.heat * 0.35)
    const origin = ctx.eye.clone()
    const dir = this.aimDir(spread)
    if (d.kind === 'rocket') {
      this.projectiles.spawn('rocket', origin.clone().addScaledVector(dir, 0.8), dir, d.damage, d.blast)
      this.fx.smoke(origin.x, origin.y, origin.z, 4, '#8a8a86', 0.4, 0.6)
      return
    }
    for (let i = 0; i < d.pellets; i += 1) {
      const dd = i === 0 ? dir : this.aimDir(spread)
      this.shot(origin, dd, d.range, d.damage, d.headMult)
    }
  }

  private aimDir(spread: number): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion)
    if (spread > 0) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * spread
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion)
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion)
      dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize()
    }
    return dir
  }

  private shot(origin: THREE.Vector3, dir: THREE.Vector3, range: number, damage: number, headMult: number): void {
    const worldHit = this.world.raycast(origin, dir, range)
    const maxD = worldHit ? worldHit.dist : range
    const enemy = this.targets.hitTest(origin, dir, maxD)
    const end = origin.clone().addScaledVector(dir, enemy ? enemy.t : maxD)
    if (this.current !== 'sniper' || Math.random() < 0.6) this.fx.tracer(origin.clone().addScaledVector(dir, 1.0), end, '#ffd58a')
    if (enemy) {
      const dmg = damage * (enemy.head ? headMult : 1)
      const res = this.targets.damage(enemy.ref, dmg, end, dir, enemy.head)
      this.fx.blood(end, dir, enemy.head ? 16 : 9)
      this.hitMarker = 0.18
      if (res.killed) this.onKill(res.headshot)
      this.audio.play('impact')
      return
    }
    if (worldHit) {
      this.fx.sparks(worldHit.point, '#c8c0a8', 8, 4)
      this.fx.decal(worldHit.point, worldHit.normal, worldHit.kind === 'terrain' ? 0.18 : 0.12)
      this.fx.dustPuff(worldHit.point.x, worldHit.point.y, worldHit.point.z, 3, '#8a8478', 0.5, 0.4)
      if (worldHit.instance && worldHit.instance.loose === 2 && Math.random() < 0.35) {
        // 脆弱道具被擊中會碎裂
        this.world.explode(worldHit.point, 0.6, 0.3)
      }
    }
  }

  private swing(ctx: Ctx): void {
    const origin = ctx.eye.clone()
    const base = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion)
    let hitAny = false
    for (let i = -1; i <= 1; i += 1) {
      const dir = base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.16)
      const enemy = this.targets.hitTest(origin, dir, WEAPONS.machete.range)
      if (enemy) {
        hitAny = true
        const point = origin.clone().addScaledVector(dir, enemy.t)
        const res = this.targets.damage(enemy.ref, WEAPONS.machete.damage * (enemy.head ? 1.8 : 1), point, dir, enemy.head)
        this.fx.blood(point, dir, 10)
        this.hitMarker = 0.18
        if (res.killed) this.onKill(res.headshot)
        break
      }
    }
    const w = this.world.raycast(origin, base, WEAPONS.machete.range)
    if (w) this.fx.sparks(w.point, '#e8d8b0', 5, 3)
    if (!hitAny) this.audio.play('melee')
  }

  private updateView(dt: number, ctx: Ctx, input: { ads: boolean; look: { x: number; y: number } }): void {
    const v = this.view
    if (!v) return
    const d = this.def
    const adsTarget = input.ads && d.kind !== 'throw' && ctx.canAct ? 1 : 0
    // 槍身晃動：跟隨滑鼠移動、行走搖晃、後座力回復
    this.swayTarget.set(clamp(-(input.look.x) * 0.6, -0.05, 0.05), clamp(-(input.look.y) * 0.6, -0.05, 0.05))
    this.sway.lerp(this.swayTarget, Math.min(1, dt * 8))
    this.lastLook.x = input.look.x
    this.lastLook.y = input.look.y
    const speed = ctx.speed
    this.bobT += dt * (5.5 + speed * 0.6)
    const bobAmp = Math.min(1, speed / 7) * (1 - adsTarget * 0.8) * (ctx.grounded ? 1 : 0.2)
    const bobX = Math.cos(this.bobT) * 0.012 * bobAmp
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.014 * bobAmp
    this.kick *= Math.exp(-dt * 12)
    this.kickRot *= Math.exp(-dt * 10)
    const reloadK = this.reloadLeft > 0 ? Math.sin(clamp(1 - this.reloadLeft / Math.max(0.01, d.reload), 0, 1) * Math.PI) : 0
    const switchK = this.switchT > 0 ? this.switchT / 0.32 : 0
    const throwK = this.throwT > 0 ? Math.sin(clamp(1 - this.throwT / 0.45, 0, 1) * Math.PI) : 0
    const hip = v.hip
    const ads = v.ads
    const tx = hip.x + (ads.x - hip.x) * adsTarget + bobX + this.sway.x
    const ty = hip.y + (ads.y - hip.y) * adsTarget + bobY - switchK * 0.25 - reloadK * 0.12 + this.sway.y
    const tz = hip.z + (ads.z - hip.z) * adsTarget + this.kick + throwK * 0.15
    v.group.position.x += (tx - v.group.position.x) * Math.min(1, dt * 14)
    v.group.position.y += (ty - v.group.position.y) * Math.min(1, dt * 14)
    v.group.position.z += (tz - v.group.position.z) * Math.min(1, dt * 14)
    const targetPitch = this.kickRot * 0.6 + switchK * 0.5 + reloadK * 0.55 - throwK * 0.4 + this.sway.y * 2
    const targetYaw = this.sway.x * 3 + reloadK * 0.2 - 0.05
    const targetRoll = reloadK * 0.5 + switchK * 0.3
    v.group.rotation.x += (targetPitch - v.group.rotation.x) * Math.min(1, dt * 14)
    v.group.rotation.y += (targetYaw - v.group.rotation.y) * Math.min(1, dt * 14)
    v.group.rotation.z += (targetRoll - v.group.rotation.z) * Math.min(1, dt * 14)
    if (this.current === 'minigun') {
      const spin = v.group.getObjectByName('spin')
      if (spin) {
        this.spinAngle += dt * (this.triggerHeld ? 26 : 4)
        spin.rotation.z = this.spinAngle
      }
    }
    if (this.flash) this.flash.position.set(0, 0, 0)
    this.muzzleLight.position.set(v.muzzle.position.x * 0.6, v.muzzle.position.y + 0.1, v.muzzle.position.z * 0.5 - 0.2)
  }

  /** 是否正在瞄準（給相機 FOV 用）。 */
  adsFactor(input: { ads: boolean }, canAct: boolean): number {
    return input.ads && canAct && this.def.kind !== 'throw' ? 1 : 0
  }

  ammoText(): string {
    const d = this.def
    if (d.kind === 'throw') return `${itemCount(this.inv, d.id as ItemId)}`
    if (d.kind === 'melee') return '∞'
    return `${this.inv.mag[this.current]} / ${this.inv.ammo[d.ammo as AmmoId] ?? 0}`
  }

  ammoName(): string {
    const d = this.def
    if (d.kind === 'throw') return 'Throwable'
    if (d.kind === 'melee') return 'Melee'
    return AMMO_NAMES[d.ammo as AmmoId]
  }

  /** 換彈進度 0..1（HUD 用）。 */
  get reloadProgress(): number {
    if (this.reloadLeft <= 0) return 1
    return 1 - this.reloadLeft / Math.max(0.01, this.def.reload)
  }

  clear(): void {
    this.projectiles.clear()
  }
}

export { Projectiles }
export type { Projectile }
export const WEAPON_ITEM: Partial<Record<ItemId, WeaponId>> = { grenade: 'grenade', molotov: 'molotov', nuke: 'nuke' }
export const ITEM_NAMES = ITEMS
