import * as THREE from 'three'
import { ZOMBIES, type ZombieDef, type ZombieKind } from './data'
import type { Fx } from './fx'
import type { World } from './world'
import type { Audio } from '../engine/audio'
import type { Player } from './player'
import type { EnemyHit, EnemyRef } from './weapons'
import { clamp } from './noise'
import { resolveCircleAgainstCircles } from './colliders'
import { assets } from '../engine/assets'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mergeZombieMeshes, ZombieAnimator } from './zombieModel'
import { ZOMBIE_CAST } from '../engine/modelPaths'

type Part = { pivot: THREE.Group; mesh: THREE.Mesh }
type ZombieParts = { torso: THREE.Mesh; head: THREE.Group; armL: Part; armR: Part; legL: Part; legR: Part }

export type Zombie = {
  id: number
  kind: ZombieKind
  def: ZombieDef
  root: THREE.Group
  mats: THREE.MeshStandardMaterial[]
  parts?: ZombieParts
  pos: THREE.Vector3
  vel: THREE.Vector3
  yaw: number
  hp: number
  maxHp: number
  state: 'wander' | 'chase' | 'attack' | 'stagger' | 'dead'
  timer: number
  phase: number
  attackT: number
  stagger: number
  flash: number
  burning: number
  aggro: number
  deadT: number
  seed: number
  radius: number
  height: number
  home: THREE.Vector3
  target: THREE.Vector3
  hitHeadY: number
  hitBodyY: number
  lastRoar: number
  wanderPause?: boolean
  /** 骨架動畫控制器（有載入高細節模型時才有）。 */
  anim?: ZombieAnimator
}

type Callbacks = {
  onPlayerHit: (amount: number, from: THREE.Vector3) => void
  onKill: (z: Zombie, headshot: boolean) => void
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 10, 8),
}

let nextId = 1

function tint(hex: string, amt: number): THREE.Color {
  const c = new THREE.Color(hex)
  c.offsetHSL(0, 0, amt)
  return c
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.scale.set(sx, sy, sz)
  m.position.set(x, y, z)
  m.castShadow = true
  return m
}

/** 建立寫實 GLB 殭屍外觀；模型尚未就緒或載入失敗時使用可動程序化備援。 */
function buildBody(def: ZombieDef, source?: THREE.Object3D): { root: THREE.Group; mats: THREE.MeshStandardMaterial[]; parts?: ZombieParts } {
  if (source) {
    const root = new THREE.Group()
    const body = new THREE.Group()
    // 骨架模型必須用 SkeletonUtils 複製，否則所有個體會共用同一副骨頭而凍結。
    body.add(cloneSkinned(source))
    root.add(body)
    body.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(body)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const fit = 1.83 / Math.max(0.01, size.y)
    body.scale.setScalar(fit)
    body.position.set(-center.x * fit, -bounds.min.y * fit, -center.z * fit)
    root.scale.setScalar(def.scale)
    const mats: THREE.MeshStandardMaterial[] = []
    body.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      object.castShadow = true
      object.receiveShadow = true
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      const copies = materials.map(material => {
        const copy = material.clone() as THREE.MeshStandardMaterial
        if ('emissive' in copy) copy.emissive.set(0x000000)
        mats.push(copy)
        return copy
      })
      object.material = Array.isArray(object.material) ? copies : copies[0]
    })
    return { root, mats }
  }
  const seed = Math.random()
  const skinMat = new THREE.MeshStandardMaterial({ color: tint(def.skin, (seed - 0.5) * 0.08), roughness: 0.85, metalness: 0 })
  const shirtMat = new THREE.MeshStandardMaterial({ color: tint(def.shirt, (seed - 0.5) * 0.06), roughness: 0.95 })
  const pantsMat = new THREE.MeshStandardMaterial({ color: tint(def.pants, (seed - 0.5) * 0.06), roughness: 0.95 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', emissive: def.eye, emissiveIntensity: 2.2 })
  const mats = [skinMat, shirtMat, pantsMat, eyeMat]
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)

  const bloater = def.kind === 'bloater'
  const brute = def.kind === 'brute'
  const torsoW = brute ? 0.72 : bloater ? 0.66 : 0.5
  const torsoD = brute ? 0.4 : bloater ? 0.46 : 0.3

  const torso = mesh(GEO.box, shirtMat, torsoW, 0.62, torsoD, 0, 1.2, 0)
  body.add(torso)
  if (bloater) {
    const belly = mesh(GEO.sphere, skinMat, 0.4, 0.34, 0.36, 0, 1.02, 0.04)
    body.add(belly)
    const boil1 = mesh(GEO.sphere, skinMat, 0.1, 0.1, 0.1, 0.16, 1.3, -0.2)
    body.add(boil1)
  }
  if (brute) {
    const shoulderL = mesh(GEO.sphere, skinMat, 0.24, 0.2, 0.24, -0.36, 1.44, 0)
    const shoulderR = shoulderL.clone()
    shoulderR.position.x = 0.36
    body.add(shoulderL, shoulderR)
  }
  body.add(mesh(GEO.box, pantsMat, 0.38, 0.2, 0.28, 0, 0.9, 0))
  // 破損衣物下擺
  body.add(mesh(GEO.box, shirtMat, torsoW * 0.9, 0.16, torsoD * 0.9, 0, 0.94, 0))

  const head = new THREE.Group()
  head.position.set(0, 1.56, 0)
  const skull = mesh(GEO.box, skinMat, 0.27, 0.3, 0.27, 0, 0.08, 0)
  head.add(skull)
  head.add(mesh(GEO.box, skinMat, 0.18, 0.09, 0.06, 0, -0.02, -0.14))
  head.add(mesh(GEO.box, eyeMat, 0.045, 0.035, 0.02, -0.065, 0.1, -0.14))
  head.add(mesh(GEO.box, eyeMat, 0.045, 0.035, 0.02, 0.065, 0.1, -0.14))
  head.add(mesh(GEO.box, shirtMat, 0.28, 0.08, 0.28, 0, 0.23, 0))
  body.add(head)

  const makeArm = (side: number): Part => {
    const pivot = new THREE.Group()
    pivot.position.set(side * (torsoW / 2 + 0.07), 1.44, 0)
    const upper = mesh(GEO.box, shirtMat, 0.14, 0.36, 0.14, 0, -0.16, 0)
    const fore = mesh(GEO.box, skinMat, 0.12, 0.34, 0.12, 0, -0.48, -0.02)
    const hand = mesh(GEO.box, skinMat, 0.13, 0.13, 0.1, 0, -0.67, -0.04)
    pivot.add(upper, fore, hand)
    body.add(pivot)
    return { pivot, mesh: upper }
  }
  const makeLeg = (side: number): Part => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.13, 0.9, 0)
    const thigh = mesh(GEO.box, pantsMat, 0.17, 0.42, 0.18, 0, -0.21, 0)
    const shin = mesh(GEO.box, pantsMat, 0.15, 0.4, 0.16, 0, -0.6, 0.01)
    const foot = mesh(GEO.box, new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 1 }), 0.16, 0.1, 0.26, 0, -0.84, -0.05)
    pivot.add(thigh, shin, foot)
    body.add(pivot)
    return { pivot, mesh: thigh }
  }
  const armL = makeArm(-1)
  const armR = makeArm(1)
  const legL = makeLeg(-1)
  const legR = makeLeg(1)
  root.scale.setScalar(def.scale)
  root.traverse(o => {
    o.frustumCulled = true
    if (o instanceof THREE.Mesh) o.castShadow = true
  })
  return { root, mats, parts: { torso, head, armL, armR, legL, legR } }
}

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z
  const b = ox * d.x + oy * d.y + oz * d.z
  const cc = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - cc
  if (disc < 0) return null
  const t = -b - Math.sqrt(disc)
  return t >= 0 ? t : null
}

/** Find a nearby open spawn point instead of placing an actor inside a solid prop. */
export function findSafeZombieSpawnPosition(
  x: number,
  z: number,
  radius: number,
  isSafe: (x: number, z: number) => boolean,
  maxDistance = 12,
): { x: number; z: number } | null {
  if (isSafe(x, z)) return { x, z }
  const spacing = Math.max(1.2, radius * 2.4)
  const rings = Math.ceil(maxDistance / spacing)
  const directions = 16
  for (let ring = 1; ring <= rings; ring += 1) {
    const distance = Math.min(maxDistance, ring * spacing)
    const phase = (ring % 2) * 0.5
    for (let i = 0; i < directions; i += 1) {
      const angle = ((i + phase) / directions) * Math.PI * 2
      const candidateX = x + Math.cos(angle) * distance
      const candidateZ = z + Math.sin(angle) * distance
      if (isSafe(candidateX, candidateZ)) return { x: candidateX, z: candidateZ }
    }
  }
  return null
}

type FireZone = { p: THREE.Vector3; r: number; dps: number; t: number; max: number }

/** 殭屍群：AI、生成、受擊、掉落、燃燒區域。 */
export class Zombies {
  readonly group = new THREE.Group()
  list: Zombie[] = []
  private byId = new Map<number, Zombie>()
  private spawnT = 0
  private zoneT = 0
  private fireZones: FireZone[] = []
  private detailed?: { scene: THREE.Object3D; clips: THREE.AnimationClip[] }
  private callbacks: Callbacks
  /** 夜晚強度 0..1（由遊戲依時間與事件調整）。 */
  night = 1

  constructor(private readonly world: World, private readonly fx: Fx, private readonly audio: Audio, player: Player, callbacks: Callbacks) {
    void player
    this.callbacks = callbacks
    world.scene.add(this.group)
    // 高細節骨架殭屍：載入後把現有的程序化替身逐一換成可動畫的模型。
    assets.onReady<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(ZOMBIE_CAST, gltf => {
      const scene = mergeZombieMeshes(gltf.scene)
      scene.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return
        o.castShadow = true
        o.receiveShadow = true
        o.frustumCulled = false
      })
      this.detailed = { scene, clips: gltf.animations }
      for (const zombie of this.list) if (zombie.state !== 'dead' && !zombie.anim) this.installModel(zombie)
    })
  }

  private installModel(zombie: Zombie): void {
    if (!this.detailed) return
    const built = buildBody(zombie.def, this.detailed.scene)
    built.root.position.copy(zombie.root.position)
    built.root.rotation.copy(zombie.root.rotation)
    this.group.remove(zombie.root)
    this.group.add(built.root)
    for (const material of zombie.mats) material.dispose()
    zombie.anim?.dispose()
    zombie.root = built.root
    zombie.mats = built.mats
    zombie.parts = built.parts
    const animator = new ZombieAnimator(built.root, this.detailed.clips)
    animator.play('Idle')
    zombie.anim = animator
  }

  get aliveCount(): number {
    let n = 0
    for (const z of this.list) if (z.state !== 'dead') n += 1
    return n
  }

  spawnAt(x: number, z: number, kind: ZombieKind): Zombie | null {
    const def = ZOMBIES[kind]
    const radius = 0.38 * def.scale
    const spawn = findSafeZombieSpawnPosition(x, z, radius, (cx, cz) => {
      const terrain = this.world.terrain
      if (!terrain.walkable(cx, cz) || terrain.isWater(cx, cz) || terrain.surfaceAt(cx, cz) < 0.2) return false
      if (!this.world.colliders.clear(cx, cz, radius)) return false
      for (const other of this.list) {
        if (other.state === 'dead') continue
        const min = radius + other.radius + 0.25
        if ((cx - other.pos.x) ** 2 + (cz - other.pos.z) ** 2 < min * min) return false
      }
      return true
    })
    if (!spawn) return null
    x = spawn.x
    z = spawn.z
    const built = buildBody(def, this.detailed?.scene)
    const y = this.world.terrain.surfaceAt(x, z)
    built.root.position.set(x, y, z)
    this.group.add(built.root)
    const zb: Zombie = {
      id: nextId++, kind, def, root: built.root, mats: built.mats, parts: built.parts,
      pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), yaw: Math.random() * Math.PI * 2,
      hp: def.hp, maxHp: def.hp, state: 'wander', timer: 2 + Math.random() * 4, phase: Math.random() * 6,
      attackT: 0, stagger: 0, flash: 0, burning: 0, aggro: 0, deadT: 0, seed: Math.random() * 100,
      radius, height: 1.9 * def.scale, home: new THREE.Vector3(x, y, z),
      target: new THREE.Vector3(x, y, z), hitHeadY: 1.66 * def.scale, hitBodyY: 1.1 * def.scale, lastRoar: 0, wanderPause: false,
    }
    if (this.detailed) {
      const animator = new ZombieAnimator(built.root, this.detailed.clips)
      animator.play('Idle')
      zb.anim = animator
    }
    built.root.rotation.y = zb.yaw
    this.list.push(zb)
    this.byId.set(zb.id, zb)
    return zb
  }

  /** 依區域密度與夜晚強度維持殭屍數量，於玩家周圍環帶生成。 */
  update(dt: number, playerPos: THREE.Vector3): void {
    this.spawnT -= dt
    this.zoneT -= dt
    const density = this.world.zombieDensityAt(playerPos.x, playerPos.z)
    const target = Math.round((10 + density * 9) * (0.55 + this.night * 0.45))
    if (this.spawnT <= 0) {
      this.spawnT = Math.max(0.7, 3.2 - density * 1.4) / (0.7 + this.night * 0.3)
      if (this.aliveCount < target) {
        for (let tries = 0; tries < 8; tries += 1) {
          const a = Math.random() * Math.PI * 2
          const dist = 34 + Math.random() * 32
          const x = playerPos.x + Math.cos(a) * dist
          const z = playerPos.z + Math.sin(a) * dist
          if (Math.abs(x) > 330 || Math.abs(z) > 330) continue
          const h = this.world.terrain.surfaceAt(x, z)
          if (h < 0.2) continue
          if (!this.world.colliders.clear(x, z, 0.5)) continue
          if (this.world.colliders.blockedAt(x, z, h, 1.8)) continue
          const kind = this.pickKind(density)
          if (this.spawnAt(x, z, kind)) break
        }
      }
    }
    for (const z of this.list) this.updateZombie(z, dt, playerPos)
    // 清除死亡且沉入地面的個體
    this.list = this.list.filter(z => {
      if (z.state === 'dead' && z.deadT > 7) {
        this.group.remove(z.root)
        z.anim?.dispose()
        for (const material of z.mats) material.dispose()
        this.byId.delete(z.id)
        return false
      }
      return true
    })
    // 過遠的殭屍回收（避免無限累積）
    for (const z of this.list) {
      if (z.state !== 'dead' && z.pos.distanceToSquared(playerPos) > 190 * 190) {
        this.group.remove(z.root)
        z.anim?.dispose()
        for (const material of z.mats) material.dispose()
        this.byId.delete(z.id)
        z.state = 'dead'
        z.deadT = 99
      }
    }
    this.list = this.list.filter(z => z.deadT < 99)
    this.updateFire(dt)
  }

  /** Keep the player outside every living zombie after their movement step. */
  resolvePlayerCollision(player: Player): void {
    const bodies = this.list
      .filter(z => z.state !== 'dead')
      .map(z => ({ x: z.pos.x, z: z.pos.z, radius: z.radius }))
    if (!bodies.length) return

    let x = player.pos.x
    let z = player.pos.z
    for (let pass = 0; pass < 8; pass += 1) {
      const staticResult = this.world.colliders.resolve(x, z, player.radius)
      const actorResult = resolveCircleAgainstCircles(staticResult.x, staticResult.z, player.radius, bodies)
      const moved = Math.hypot(actorResult.x - x, actorResult.z - z)
      x = actorResult.x
      z = actorResult.z
      if (moved < 1e-3) break
    }
    const safe = this.world.colliders.resolve(x, z, player.radius)
    player.pos.x = safe.x
    player.pos.z = safe.z
  }

  private pickKind(density: number): ZombieKind {
    const roll = Math.random()
    const brute = 0.035 + density * 0.05
    const bloater = 0.06 + density * 0.05
    const runner = 0.18 + density * 0.14
    if (roll < brute) return 'brute'
    if (roll < brute + bloater) return 'bloater'
    if (roll < brute + bloater + runner) return 'runner'
    return 'walker'
  }

  private updateZombie(z: Zombie, dt: number, playerPos: THREE.Vector3): void {
    if (z.state === 'dead') {
      z.deadT += dt
      if (z.anim) {
        z.anim.play('Idle', 0.4)
        z.anim.update(dt * Math.min(1, z.deadT * 3))
      }
      z.root.rotation.x = Math.min(Math.PI / 2, z.root.rotation.x + dt * 3.2)
      if (z.deadT > 4) z.root.position.y -= dt * 0.35
      return
    }
    const def = z.def
    z.flash = Math.max(0, z.flash - dt * 5)
    for (const m of z.mats) {
      if (m.emissiveIntensity > 2.5) continue
      m.emissive.setRGB(z.flash, z.flash * 0.35, z.flash * 0.25)
    }
    if (z.burning > 0) {
      z.burning -= dt
      z.hp -= 16 * dt
      if (Math.random() < dt * 14) this.fx.embers(z.pos.x, z.pos.y + 1.1 * def.scale, z.pos.z, 2, 0.4)
      if (z.hp <= 0) {
        this.kill(z, false)
        return
      }
    }
    const dx = playerPos.x - z.pos.x
    const dz = playerPos.z - z.pos.z
    const dist = Math.hypot(dx, dz)
    z.aggro = Math.max(0, z.aggro - dt)
    z.lastRoar -= dt

    // 感知：近距離或已被激怒
    if (dist < 26 * (0.7 + this.night * 0.3) || z.aggro > 0) {
      if (z.state === 'wander') z.state = 'chase'
    }
    if (dist > 46 && z.aggro <= 0 && z.state === 'chase') {
      z.state = 'wander'
      z.home.set(z.pos.x, z.pos.y, z.pos.z)
      z.timer = 1
    }
    if (z.stagger > 0) {
      z.stagger -= dt
      z.state = 'stagger'
    } else if (z.state === 'stagger') {
      z.state = z.aggro > 0 || dist < 26 ? 'chase' : 'wander'
    }

    let moveX = 0
    let moveZ = 0
    let speed = 0
    if (z.state === 'wander') {
      z.timer -= dt
      if (z.timer <= 0) {
        z.timer = 3 + Math.random() * 5
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * 16
        z.target.set(z.home.x + Math.cos(a) * r, 0, z.home.z + Math.sin(a) * r)
        z.wanderPause = Math.random() < 0.35
      }
      if (!z.wanderPause) {
        const tx = z.target.x - z.pos.x
        const tz = z.target.z - z.pos.z
        const tl = Math.hypot(tx, tz)
        if (tl > 1) {
          moveX = tx / tl
          moveZ = tz / tl
          speed = def.speed * 0.28
        }
      }
    } else if (z.state === 'chase') {
      const l = Math.max(0.001, dist)
      moveX = dx / l
      moveZ = dz / l
      speed = def.speed
      if (dist < def.attackRange && z.attackT <= 0) {
        z.state = 'attack'
        z.attackT = 0.55
        z.timer = def.attackCd
        this.audio.playAt('zombieAttack', z.pos, 18)
      }
      if (z.lastRoar <= 0 && dist < 20 && Math.random() < 0.15) {
        z.lastRoar = 6 + Math.random() * 8
        this.audio.playAt('zombie', z.pos, 30)
      }
    } else if (z.state === 'attack') {
      z.attackT -= dt
      const l = Math.max(0.001, dist)
      moveX = dx / l * 0.35
      moveZ = dz / l * 0.35
      speed = def.speed * 0.4
      if (z.attackT <= 0) {
        z.timer -= dt
        if (dist < def.attackRange + 0.5 && z.timer <= 0) {
          z.timer = def.attackCd
          z.attackT = 0.4
          this.callbacks.onPlayerHit(def.damage, z.pos)
          this.fx.blood(playerPos.clone().setY(playerPos.y + 1.2), new THREE.Vector3(-moveX, 0, -moveZ), 6)
        }
        if (z.timer <= 0) z.state = 'chase'
      }
    } else if (z.state === 'stagger') {
      speed = 0
    }

    // 彼此推擠，避免完全重疊
    for (const other of this.list) {
      if (other === z || other.state === 'dead') continue
      const ox = z.pos.x - other.pos.x
      const oz = z.pos.z - other.pos.z
      const od = ox * ox + oz * oz
      const min = (z.radius + other.radius) * 0.9
      if (od > 0.0001 && od < min * min) {
        const d = Math.sqrt(od)
        moveX += (ox / d) * 0.6
        moveZ += (oz / d) * 0.6
      }
    }
    const ml = Math.hypot(moveX, moveZ)
    if (ml > 1) {
      moveX /= ml
      moveZ /= ml
    }
    // 擊退速度
    const stepX = (moveX * speed + z.vel.x) * dt
    const stepZ = (moveZ * speed + z.vel.z) * dt
    const moved = this.world.colliders.moveCircle(z.pos.x, z.pos.z, stepX, stepZ, z.radius)
    z.pos.x = moved.x
    z.pos.z = moved.z
    z.vel.multiplyScalar(Math.exp(-dt * 5))
    const ground = this.world.terrain.surfaceAt(z.pos.x, z.pos.z)
    if (ground < 0.2) {
      // 水域：退回並轉向
      z.pos.x -= moveX * speed * dt
      z.pos.z -= moveZ * speed * dt
      const safe = this.world.colliders.resolve(z.pos.x, z.pos.z, z.radius)
      z.pos.x = safe.x
      z.pos.z = safe.z
    }
    z.pos.y = ground
    // 面向移動方向或玩家
    const faceX = z.state === 'wander' ? moveX : dx
    const faceZ = z.state === 'wander' ? moveZ : dz
    if (Math.abs(faceX) + Math.abs(faceZ) > 0.01) {
      const want = Math.atan2(faceX, faceZ)
      let diff = want - z.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      z.yaw += clamp(diff, -dt * 6, dt * 6)
    }
    z.root.position.set(z.pos.x, z.pos.y, z.pos.z)
    z.root.rotation.y = z.yaw
    this.animate(z, dt, speed)
  }

  private animate(z: Zombie, dt: number, speed: number): void {
    const def = z.def
    const moving = speed > 0.05
    if (z.anim) {
      // 骨架動畫：待機、慢走、奔跑與揮擊，依實際移動速度調整播放速率。
      if (z.state === 'attack') {
        if (z.attackT > 0.3) z.anim.restart('Attack', 0.12)
        else z.anim.play('Attack', 0.1)
      } else if (z.state === 'stagger') {
        z.anim.play('Idle', 0.12)
      } else if (moving) {
        const run = speed > def.speed * 0.7
        z.anim.play(run ? 'Run' : 'Walk', 0.2, run ? clamp(speed / def.speed, 0.7, 1.4) : clamp(speed / 1.4, 0.6, 1.5))
      } else {
        z.anim.play('Idle', 0.3)
      }
      z.anim.update(dt)
      return
    }
    z.phase += dt * (moving ? 4 + speed * 1.5 : 1.2)
    const s = Math.sin(z.phase)
    const amp = moving ? clamp(speed / 3, 0.25, 1) : 0.08
    const p = z.parts
    if (!p) {
      z.root.position.y = z.pos.y + (moving ? Math.abs(s) * 0.035 : Math.sin(z.phase + z.seed) * 0.012)
      z.root.rotation.x = z.state === 'chase' ? 0.08 : z.state === 'attack' ? -0.12 : z.state === 'stagger' ? -0.25 : 0
      if (z.state === 'stagger') z.root.rotation.z = Math.sin(z.phase * 3) * 0.06
      else z.root.rotation.z *= 0.9
      return
    }
    p.legL.pivot.rotation.x = s * 0.55 * amp
    p.legR.pivot.rotation.x = -s * 0.55 * amp
    let armX = -0.1
    if (z.state === 'chase') armX = -1.35 + s * 0.08
    else if (z.state === 'attack') armX = -1.9 + Math.sin((1 - z.attackT / 0.55) * Math.PI) * 1.6
    else if (z.state === 'stagger') armX = 0.6
    p.armL.pivot.rotation.x = armX + (z.state === 'wander' ? s * 0.35 : 0)
    p.armR.pivot.rotation.x = armX - (z.state === 'wander' ? s * 0.35 : 0)
    p.armL.pivot.rotation.z = 0.12
    p.armR.pivot.rotation.z = -0.12
    p.torso.rotation.x = z.state === 'chase' ? 0.16 : z.state === 'stagger' ? -0.3 : 0.03
    p.head.rotation.z = Math.sin(z.phase * 0.5 + z.seed) * 0.18
    p.head.rotation.x = z.state === 'chase' ? -0.15 : 0
    if (z.state === 'stagger') z.root.rotation.z = Math.sin(z.phase * 3) * 0.06
    else z.root.rotation.z *= 0.9
    void def
  }

  hitTest(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): EnemyHit | null {
    let best: EnemyHit | null = null
    for (const z of this.list) {
      if (z.state === 'dead') continue
      const headC = new THREE.Vector3(z.pos.x, z.pos.y + z.hitHeadY, z.pos.z)
      const bodyC = new THREE.Vector3(z.pos.x, z.pos.y + z.hitBodyY, z.pos.z)
      const th = raySphere(o, d, headC, 0.22 * z.def.scale)
      const tb = raySphere(o, d, bodyC, 0.36 * z.def.scale)
      let t: number | null = null
      let head = false
      if (th !== null && th <= maxDist && (tb === null || th < tb)) {
        t = th
        head = true
      } else if (tb !== null && tb <= maxDist) {
        t = tb
      }
      if (t !== null && (!best || t < best.t)) best = { t, ref: { id: z.id, type: 'zombie' }, head }
    }
    return best
  }

  damage(ref: EnemyRef, amount: number, _point: THREE.Vector3, dir: THREE.Vector3, head: boolean): { killed: boolean; headshot: boolean } {
    const z = this.byId.get(ref.id)
    if (!z || z.state === 'dead') return { killed: false, headshot: head }
    z.hp -= amount
    z.flash = 1
    z.aggro = 8
    z.stagger = head ? 0.5 : clamp(amount / 260, 0.05, 0.4)
    z.vel.addScaledVector(dir, head ? 3.2 : 1.6)
    if (z.state === 'wander') z.state = 'chase'
    if (z.hp <= 0) {
      this.kill(z, head)
      return { killed: true, headshot: head }
    }
    if (Math.random() < 0.35) this.audio.playAt('zombieHurt', z.pos, 16)
    return { killed: false, headshot: head }
  }

  private kill(z: Zombie, headshot: boolean, point?: THREE.Vector3): void {
    z.state = 'dead'
    z.deadT = 0
    z.root.rotation.x = 0
    this.audio.playAt('zombieDie', z.pos, 24)
    this.fx.blood(new THREE.Vector3(z.pos.x, z.pos.y + 1.1 * z.def.scale, z.pos.z), new THREE.Vector3(0, 1, 0), 22)
    if (z.kind === 'bloater') {
      this.explosion(new THREE.Vector3(z.pos.x, z.pos.y + 0.8, z.pos.z), 4.2, 55, { fire: true })
    }
    this.callbacks.onKill(z, headshot)
    void point
  }

  explosion(p: THREE.Vector3, radius: number, damage: number, opts: { fire?: boolean; knock?: number } = {}): void {
    for (const z of this.list) {
      if (z.state === 'dead') continue
      const d = Math.hypot(z.pos.x - p.x, z.pos.y + 1 - p.y, z.pos.z - p.z)
      if (d > radius) continue
      const falloff = 1 - (d / radius) * 0.75
      const dir = new THREE.Vector3(z.pos.x - p.x, 0, z.pos.z - p.z).normalize()
      z.vel.addScaledVector(dir, (opts.knock ?? 6) * falloff)
      if (opts.fire) z.burning = Math.max(z.burning, 4)
      const res = this.damage({ id: z.id, type: 'zombie' }, damage * falloff, z.pos, dir, false)
      void res
    }
    void this.fx
  }

  fireZone(p: THREE.Vector3, radius: number, dps: number, duration: number): void {
    this.fireZones.push({ p: p.clone(), r: radius, dps, t: duration, max: duration })
  }

  private updateFire(dt: number): void {
    this.zoneT -= dt
    for (const f of this.fireZones) {
      f.t -= dt
      if (this.zoneT <= 0) {
        for (let i = 0; i < 6; i += 1) {
          const a = Math.random() * Math.PI * 2
          const r = Math.sqrt(Math.random()) * f.r
          const x = f.p.x + Math.cos(a) * r
          const z = f.p.z + Math.sin(a) * r
          this.fx.fireBurst(new THREE.Vector3(x, this.world.terrain.surfaceAt(x, z) + 0.2, z), 0.35, 2)
        }
      }
      for (const z of this.list) {
        if (z.state === 'dead') continue
        if (Math.hypot(z.pos.x - f.p.x, z.pos.z - f.p.z) < f.r) {
          z.burning = Math.max(z.burning, 0.6)
          z.hp -= f.dps * dt
          if (z.hp <= 0) this.kill(z, false)
        }
      }
    }
    if (this.zoneT <= 0) this.zoneT = 0.18
    this.fireZones = this.fireZones.filter(f => f.t > 0)
  }

  alert(p: THREE.Vector3, radius: number): void {
    for (const z of this.list) {
      if (z.state === 'dead') continue
      if (z.pos.distanceTo(p) < radius) {
        z.aggro = 10
        if (z.state === 'wander') z.state = 'chase'
      }
    }
  }

  nearest(pos: THREE.Vector3, maxDist: number): Zombie | null {
    let best: Zombie | null = null
    let bd = maxDist
    for (const z of this.list) {
      if (z.state === 'dead') continue
      const d = z.pos.distanceTo(pos)
      if (d < bd) {
        bd = d
        best = z
      }
    }
    return best
  }

  clear(): void {
    for (const z of this.list) {
      this.group.remove(z.root)
      z.anim?.dispose()
      for (const material of z.mats) material.dispose()
    }
    this.list = []
    this.byId.clear()
    this.fireZones = []
  }
}
