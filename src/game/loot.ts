import * as THREE from 'three'
import type { AmmoId, ItemId } from './data'
import type { World } from './world'
import type { Fx } from './fx'
import type { Audio } from '../engine/audio'

export type LootKind = 'money' | ItemId | AmmoId

type Loot = {
  kind: LootKind
  amount: number
  mesh: THREE.Group
  pos: THREE.Vector3
  t: number
  life: number
  taken: boolean
  baseY: number
}

const mats = {
  money: new THREE.MeshStandardMaterial({ color: '#6f9a5a', emissive: '#1a2a12', emissiveIntensity: 0.6, roughness: 0.7 }),
  band: new THREE.MeshStandardMaterial({ color: '#d8c070', metalness: 0.7, roughness: 0.4 }),
  ammo: new THREE.MeshStandardMaterial({ color: '#5a6040', roughness: 0.8 }),
  brass: new THREE.MeshStandardMaterial({ color: '#d0a850', metalness: 0.9, roughness: 0.3 }),
  med: new THREE.MeshStandardMaterial({ color: '#e8e8e0', roughness: 0.6, emissive: '#303030', emissiveIntensity: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: '#c03028', roughness: 0.6, emissive: '#3a0a08', emissiveIntensity: 0.8 }),
  energy: new THREE.MeshStandardMaterial({ color: '#3a7ac8', emissive: '#1a4a8a', emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 }),
  cloth: new THREE.MeshStandardMaterial({ color: '#b8a888', roughness: 1 }),
  chem: new THREE.MeshStandardMaterial({ color: '#7ac060', emissive: '#204a18', emissiveIntensity: 0.8, roughness: 0.3 }),
  metal: new THREE.MeshStandardMaterial({ color: '#8a8e90', metalness: 0.8, roughness: 0.5 }),
  elec: new THREE.MeshStandardMaterial({ color: '#4a8ac8', emissive: '#1a3a6a', emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.35 }),
  fuel: new THREE.MeshStandardMaterial({ color: '#b03a28', roughness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: '#a05a20', transparent: true, opacity: 0.85, roughness: 0.2 }),
  nuke: new THREE.MeshStandardMaterial({ color: '#5a6a3a', metalness: 0.5, roughness: 0.5, emissive: '#2a3a10', emissiveIntensity: 0.7 }),
}

function bx(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.castShadow = true
  return m
}

/** 依類型建立小模型：鈔票、彈藥箱、急救包、材料等。 */
function build(kind: LootKind): THREE.Group {
  const g = new THREE.Group()
  if (kind === 'money') {
    for (let i = 0; i < 4; i += 1) g.add(bx(0.22, 0.03, 0.12, mats.money, 0, i * 0.032, 0))
    g.add(bx(0.1, 0.14, 0.13, mats.band, 0, 0.05, 0))
  } else if (kind === 'medkit') {
    g.add(bx(0.3, 0.2, 0.16, mats.med))
    g.add(bx(0.2, 0.06, 0.02, mats.red, 0, 0.02, 0.08))
    g.add(bx(0.06, 0.2, 0.02, mats.red, 0, 0.02, 0.08))
  } else if (kind === 'bandage') {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 10), mats.cloth)
    roll.rotation.z = Math.PI / 2
    roll.position.y = 0.08
    g.add(roll)
  } else if (kind === 'energy') {
    g.add(bx(0.12, 0.24, 0.12, mats.energy, 0, 0.12, 0))
    g.add(bx(0.13, 0.06, 0.13, mats.metal, 0, 0.26, 0))
  } else if (kind === 'grenade') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mats.ammo)
    b.position.y = 0.1
    g.add(b)
    g.add(bx(0.03, 0.08, 0.03, mats.metal, 0, 0.21, 0))
  } else if (kind === 'molotov') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.24, 10), mats.glass)
    b.position.y = 0.12
    g.add(b)
    g.add(bx(0.03, 0.09, 0.03, mats.cloth, 0, 0.28, 0))
  } else if (kind === 'nuke') {
    g.add(bx(0.34, 0.22, 0.22, mats.nuke, 0, 0.12, 0))
    g.add(bx(0.08, 0.06, 0.02, mats.red, 0, 0.18, 0.12))
    g.add(bx(0.1, 0.04, 0.04, mats.metal, 0.18, 0.16, 0))
  } else if (kind === 'scrap') {
    g.add(bx(0.16, 0.08, 0.12, mats.metal, 0, 0.05, 0))
    g.add(bx(0.1, 0.06, 0.18, mats.metal, 0.02, 0.12, 0.02))
  } else if (kind === 'cloth') {
    g.add(bx(0.22, 0.1, 0.18, mats.cloth, 0, 0.06, 0))
  } else if (kind === 'chem') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), mats.chem)
    b.position.y = 0.1
    g.add(b)
    g.add(bx(0.06, 0.04, 0.06, mats.metal, 0, 0.21, 0))
  } else if (kind === 'electronics') {
    g.add(bx(0.18, 0.04, 0.14, mats.elec, 0, 0.04, 0))
    g.add(bx(0.04, 0.06, 0.04, mats.metal, -0.04, 0.09, 0))
    g.add(bx(0.04, 0.06, 0.04, mats.metal, 0.05, 0.09, 0.02))
  } else if (kind === 'fuel') {
    g.add(bx(0.18, 0.22, 0.14, mats.fuel, 0, 0.11, 0))
    g.add(bx(0.06, 0.04, 0.06, mats.metal, 0.04, 0.24, 0))
  } else {
    // 彈藥箱
    g.add(bx(0.26, 0.14, 0.18, mats.ammo, 0, 0.07, 0))
    g.add(bx(0.28, 0.03, 0.2, mats.metal, 0, 0.15, 0))
    for (let i = 0; i < 3; i += 1) g.add(bx(0.02, 0.06, 0.02, mats.brass, -0.06 + i * 0.06, 0.19, 0))
  }
  return g
}

/** 掉落物場：世界撒點、殭屍掉落、磁吸拾取。 */
export class LootField {
  readonly group = new THREE.Group()
  private items: Loot[] = []
  private respawnT = 0

  constructor(private readonly world: World, private readonly fx: Fx, private readonly audio: Audio) {
    world.scene.add(this.group)
  }

  spawn(kind: LootKind, pos: THREE.Vector3, amount: number, life = 240): void {
    const mesh = build(kind)
    const baseY = this.world.terrain.surfaceAt(pos.x, pos.z)
    mesh.position.set(pos.x, baseY + 0.06, pos.z)
    this.group.add(mesh)
    this.items.push({ kind, amount, mesh, pos: new THREE.Vector3(pos.x, baseY, pos.z), t: Math.random() * 6, life, taken: false, baseY })
  }

  /** 在指定區域撒出隨機彈藥、血包與投擲物。 */
  sprinkle(center: THREE.Vector3, radius: number, n: number): void {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * radius
      const x = center.x + Math.cos(a) * r
      const z = center.z + Math.sin(a) * r
      const h = this.world.terrain.surfaceAt(x, z)
      if (h < 0.3) continue
      if (this.world.colliders.blockedAt(x, z, h, 1)) continue
      const roll = Math.random()
      if (roll < 0.34) this.spawn('money', new THREE.Vector3(x, h, z), 8 + Math.floor(Math.random() * 24))
      else if (roll < 0.6) this.spawn(this.randomAmmo(), new THREE.Vector3(x, h, z), 0)
      else if (roll < 0.75) this.spawn(Math.random() < 0.6 ? 'bandage' : 'medkit', new THREE.Vector3(x, h, z), 1)
      else if (roll < 0.85) this.spawn('grenade', new THREE.Vector3(x, h, z), 1)
      else this.spawn(this.randomResource(), new THREE.Vector3(x, h, z), 1)
    }
  }

  randomAmmo(): AmmoId {
    const r = Math.random()
    if (r < 0.5) return 'pistol'
    if (r < 0.85) return 'rifle'
    if (r < 0.92) return 'shotgun'
    if (r < 0.98) return 'sniper'
    return 'minigun'
  }

  randomResource(): ItemId {
    const list: ItemId[] = ['scrap', 'cloth', 'chem', 'electronics', 'fuel']
    return list[Math.floor(Math.random() * list.length)]
  }

  update(dt: number, playerPos: THREE.Vector3, onPickup: (kind: LootKind, amount: number) => void): void {
    for (const it of this.items) {
      if (it.taken) continue
      it.t += dt
      it.life -= dt
      const dx = playerPos.x - it.pos.x
      const dz = playerPos.z - it.pos.z
      const dy = playerPos.y + 1.1 - it.mesh.position.y
      const dist = Math.hypot(dx, dz)
      if (dist < 2.6 && Math.abs(dy) < 2.4) {
        // 磁吸
        const pull = Math.min(1, dt * 6 * (2.6 - dist))
        it.mesh.position.x += dx * pull
        it.mesh.position.z += dz * pull
        it.mesh.position.y += dy * pull
        if (dist < 0.9 && Math.abs(dy) < 1.6) {
          it.taken = true
          this.group.remove(it.mesh)
          this.audio.play('pickup')
          this.fx.sparks(it.mesh.position, '#ffe08a', 6, 2)
          onPickup(it.kind, it.amount)
          continue
        }
      } else {
        it.mesh.position.set(it.pos.x, it.baseY + 0.06 + Math.sin(it.t * 1.6) * 0.03, it.pos.z)
      }
      it.mesh.rotation.y += dt * 0.8
      if (it.life <= 0) {
        it.taken = true
        this.group.remove(it.mesh)
      }
    }
    this.items = this.items.filter(i => !i.taken)
    // 周圍偶爾補充彈藥與血包
    this.respawnT -= dt
    if (this.respawnT <= 0) {
      this.respawnT = 26
      if (this.items.length < 26) this.sprinkle(playerPos, 55, 3)
    }
  }

  /** 附近可拾取物的數量（HUD 提示用）。 */
  countNear(p: THREE.Vector3, r: number): number {
    let n = 0
    for (const it of this.items) if (!it.taken && Math.hypot(it.pos.x - p.x, it.pos.z - p.z) < r) n += 1
    return n
  }

  clear(): void {
    for (const it of this.items) this.group.remove(it.mesh)
    this.items = []
  }
}
