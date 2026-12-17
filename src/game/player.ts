import * as THREE from 'three'
import type { Colliders } from './colliders'
import type { Terrain } from './terrain'
import { WORLD } from './terrain'

export type MoveInput = { x: number; y: number }
export type PlayerOpts = { sprint: boolean; jump: boolean; weaponMove: number; canSprint: boolean }

/**
 * 第一人稱玩家：WASD 移動、空白跳躍、Shift 奔跑（消耗體力）、地形速度差異、
 * 坡面與障礙碰撞、生命值與體力。
 */
export class Player {
  readonly pos = new THREE.Vector3()
  readonly vel = new THREE.Vector3()
  readonly radius = 0.42
  hp = 100
  maxHp = 100
  stamina = 100
  maxStamina = 100
  grounded = true
  sprinting = false
  exhausted = false
  dead = false
  speed = 0
  /** 走路搖晃用的落地緩衝。 */
  landDip = 0
  private staminaDelay = 0
  private stepT = 0
  private lastSafe = new THREE.Vector3()
  hurtT = 0
  healT = 0
  onFootstep: (surface: 'grass' | 'stone' | 'water') => void = () => {}
  onJump: () => void = () => {}
  onLand: (impact: number) => void = () => {}
  onHurt: (amount: number) => void = () => {}
  onDeath: () => void = () => {}
  onHeal: () => void = () => {}

  constructor(private readonly terrain: Terrain, private readonly colliders: Colliders) {}

  get eye(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + 1.66 - this.landDip, this.pos.z)
  }

  teleport(x: number, z: number, yaw = 0): void {
    this.pos.set(x, this.terrain.surfaceAt(x, z), z)
    this.vel.set(0, 0, 0)
    this.lastSafe.copy(this.pos)
    this.grounded = true
    this.dead = false
    void yaw
  }

  get hurtRatio(): number {
    return 1 - this.hp / this.maxHp
  }

  update(dt: number, move: MoveInput, yaw: number, opts: PlayerOpts): void {
    this.hurtT = Math.max(0, this.hurtT - dt)
    this.healT = Math.max(0, this.healT - dt)
    this.landDip = Math.max(0, this.landDip - dt * 2.4)
    if (this.dead) {
      this.speed = 0
      return
    }
    const t = this.terrain
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    let wx = -move.y * fx + move.x * fz
    let wz = -move.y * fz - move.x * fx
    const len = Math.hypot(wx, wz)
    if (len > 1) { wx /= len; wz /= len }
    const moving = len > 0.01
    // 地形速度：上坡變慢、沙地略慢、柏油與道路較快。
    const slope = t.isWater(this.pos.x, this.pos.z) ? 0 : t.slopeAt(this.pos.x, this.pos.z)
    const w = t.weightsAt(this.pos.x, this.pos.z)
    const urban = t.urbanAt(this.pos.x, this.pos.z)
    const terrainFactor = (1 - Math.min(0.35, slope * 0.35)) * (1 + urban * 0.08 - w.desert * 0.12 - w.forest * 0.05 + t.trailAt(this.pos.x, this.pos.z) * 0.06)
    const wantSprint = opts.sprint && opts.canSprint && moving && !this.exhausted
    this.sprinting = wantSprint
    const base = wantSprint ? 8.4 : 4.9
    const target = base * terrainFactor * opts.weaponMove
    // 體力
    if (wantSprint) {
      this.stamina = Math.max(0, this.stamina - 16 * dt)
      this.staminaDelay = 0.7
      if (this.stamina <= 0) this.exhausted = true
    } else {
      this.staminaDelay = Math.max(0, this.staminaDelay - dt)
      if (this.staminaDelay === 0) this.stamina = Math.min(this.maxStamina, this.stamina + 21 * dt)
      if (this.exhausted && this.stamina > 28) this.exhausted = false
    }
    // 加速與摩擦
    const accel = this.grounded ? 42 : 12
    const tx = moving ? wx * target : 0
    const tz = moving ? wz * target : 0
    this.vel.x += (tx - this.vel.x) * Math.min(1, accel * dt * 0.5)
    this.vel.z += (tz - this.vel.z) * Math.min(1, accel * dt * 0.5)
    if (opts.jump && this.grounded && this.stamina > 6) {
      this.vel.y = 7.3
      this.grounded = false
      this.stamina = Math.max(0, this.stamina - 8)
      this.staminaDelay = 0.7
      this.onJump()
    }
    this.vel.y -= 24 * dt
    // 水平移動 + 碰撞
    const nx = this.pos.x + this.vel.x * dt
    const nz = this.pos.z + this.vel.z * dt
    let cx = nx
    let cz = nz
    // Treat both the submerged bed and the shoreline waterline as traversable.
    // The terrain height field falls into a steep basin at the lake edge; applying
    // the ordinary uphill slope limit there can trap actors at the water boundary.
    const touchesWaterline = t.heightAt(this.pos.x, this.pos.z) <= WORLD.sea
      || t.heightAt(nx, nz) <= WORLD.sea
    // The lake basin's steep outer shoulder starts above sea level. Include the whole
    // basin transition, otherwise players can be stopped on dry land before reaching water.
    const inLakeApproach = t.lakeDistance(this.pos.x, this.pos.z) <= 160
      || t.lakeDistance(nx, nz) <= 160
    const lakeTraversal = touchesWaterline || inLakeApproach
    const canMove = lakeTraversal ? t.walkable(nx, nz) : t.canStep(this.pos.x, this.pos.z, nx, nz)
    if (canMove) {
      const r = this.colliders.resolve(nx, nz, this.radius)
      cx = r.x
      cz = r.z
      const slopeOk = lakeTraversal || t.isWater(cx, cz) || t.slopeAt(cx, cz) < 1.4 || t.surfaceAt(cx, cz) <= t.surfaceAt(this.pos.x, this.pos.z)
      if (!slopeOk) { cx = this.pos.x; cz = this.pos.z }
    } else {
      // 撞牆：沿著坡面滑動一小步
      cx = this.pos.x
      cz = this.pos.z
      this.vel.x *= 0.2
      this.vel.z *= 0.2
    }
    this.pos.x = cx
    this.pos.z = cz
    this.pos.y += this.vel.y * dt
    const ground = t.surfaceAt(this.pos.x, this.pos.z)
    if (this.pos.y <= ground) {
      if (!this.grounded && this.vel.y < -6) {
        const impact = -this.vel.y
        this.landDip = Math.min(0.16, impact * 0.012)
        this.onLand(impact)
      }
      this.pos.y = ground
      this.vel.y = 0
      this.grounded = true
      this.lastSafe.copy(this.pos)
    } else {
      this.grounded = false
    }
    if (this.pos.y < -6) {
      // 掉出世界：回到最後安全位置
      this.pos.copy(this.lastSafe)
      this.vel.set(0, 0, 0)
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z)
    // 腳步聲
    if (this.grounded && this.speed > 1.2) {
      this.stepT -= dt
      if (this.stepT <= 0) {
        this.stepT = wantSprint ? 0.3 : 0.46
        const surf = t.isWater(this.pos.x, this.pos.z) ? 'water' : urban > 0.4 || t.weightsAt(this.pos.x, this.pos.z).mountain > 0.4 ? 'stone' : 'grass'
        this.onFootstep(surf)
      }
    }
  }

  damage(amount: number): void {
    if (this.dead) return
    this.hp = Math.max(0, this.hp - amount)
    this.hurtT = 0.35
    this.onHurt(amount)
    if (this.hp <= 0) {
      this.dead = true
      this.onDeath()
    }
  }

  heal(amount: number): number {
    const before = this.hp
    this.hp = Math.min(this.maxHp, this.hp + amount)
    const gained = this.hp - before
    if (gained > 0) this.onHeal()
    return gained
  }

  refillStamina(amount: number): void {
    this.stamina = Math.min(this.maxStamina, this.stamina + amount)
    if (this.stamina > 28) this.exhausted = false
  }

  /** 落地在水裡時強制回到岸上（避免卡在湖底）。 */
  rescueFromWater(): void {
    if (!this.terrain.isWater(this.pos.x, this.pos.z)) return
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2
      for (const d of [4, 8, 14, 22]) {
        const x = this.pos.x + Math.cos(a) * d
        const z = this.pos.z + Math.sin(a) * d
        if (!this.terrain.isWater(x, z) && Math.abs(x) < WORLD.half - 20 && Math.abs(z) < WORLD.half - 20) {
          this.teleport(x, z)
          return
        }
      }
    }
  }
}
