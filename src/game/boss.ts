import * as THREE from 'three'
import { BOSS } from './data'
import { BOSS_ARENA } from './terrain'
import type { Fx } from './fx'
import type { World } from './world'
import type { Audio } from '../engine/audio'
import type { EnemyHit, EnemyRef } from './weapons'
import { clamp } from './noise'

export type BossState = 'dormant' | 'chase' | 'slam' | 'charge' | 'summon' | 'stagger' | 'dead'

type Hooks = {
  onPlayerHit: (amount: number, from: THREE.Vector3, knock: number) => void
  onSummon: (n: number) => void
  onDefeated: () => void
  onRoar: () => void
}

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 12, 9),
  cone: new THREE.ConeGeometry(1, 1, 6),
}

function m(geo: THREE.BufferGeometry, mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.scale.set(sx, sy, sz)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}

/** 競技場 Boss「守夜者」：震地衝擊波、衝撞、召喚屍群。 */
export class Boss {
  readonly root = new THREE.Group()
  active = false
  defeated = false
  hp = BOSS.hp
  maxHp = BOSS.hp
  state: BossState = 'dormant'
  readonly pos = new THREE.Vector3()
  private yaw = 0
  private timer = 0
  private cooldown = 2
  private summonCd = 16
  private roarCd = 6
  private flash = 0
  private deadT = 0
  private phase = 0
  private vel = new THREE.Vector3()
  private parts: { torso: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group }
  private mats: THREE.MeshStandardMaterial[] = []
  private hooks: Hooks

  constructor(private readonly world: World, private readonly fx: Fx, private readonly audio: Audio, hooks: Hooks) {
    this.hooks = hooks
    const built = this.build()
    this.root.add(built.body)
    this.root.position.set(BOSS_ARENA.x, this.world.terrain.surfaceAt(BOSS_ARENA.x, BOSS_ARENA.z), BOSS_ARENA.z)
    this.pos.copy(this.root.position)
    this.parts = built.parts
    this.mats = built.mats
    this.world.scene.add(this.root)
  }

  private build(): { body: THREE.Group; parts: Boss['parts']; mats: THREE.MeshStandardMaterial[] } {
    const skin = new THREE.MeshStandardMaterial({ color: '#5e6656', roughness: 0.9 })
    const cloth = new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 1 })
    const bone = new THREE.MeshStandardMaterial({ color: '#cfc6ae', roughness: 0.7 })
    const iron = new THREE.MeshStandardMaterial({ color: '#4a4e52', metalness: 0.8, roughness: 0.45 })
    const eye = new THREE.MeshStandardMaterial({ color: '#200800', emissive: '#ff5a1a', emissiveIntensity: 4 })
    const mats = [skin, cloth, bone, iron]
    const body = new THREE.Group()
    const torso = new THREE.Group()
    torso.position.y = 2.5
    torso.add(m(G.box, skin, 1.7, 1.5, 1.0, 0, 0, 0))
    torso.add(m(G.box, cloth, 1.5, 0.9, 0.95, 0, -0.9, 0))
    // 肋骨與胸骨
    for (let i = 0; i < 3; i += 1) torso.add(m(G.box, bone, 1.1 - i * 0.1, 0.07, 0.1, 0, 0.35 - i * 0.24, -0.52))
    torso.add(m(G.box, bone, 0.08, 0.8, 0.08, 0, 0, -0.56))
    // 肩甲與尖刺
    for (const s of [-1, 1]) {
      torso.add(m(G.sphere, iron, 0.55, 0.42, 0.55, s * 0.95, 0.55, 0))
      const spike = m(G.cone, bone, 0.14, 0.7, 0.14, s * 1.05, 0.95, 0)
      spike.rotation.z = s * 0.35
      torso.add(spike)
    }
    // 垂掛的破布
    for (let i = 0; i < 5; i += 1) {
      const rag = m(G.box, cloth, 0.18, 0.9 + Math.random() * 0.5, 0.05, -0.8 + i * 0.4, -1.4, 0.35)
      rag.rotation.z = (Math.random() - 0.5) * 0.2
      torso.add(rag)
    }
    const head = new THREE.Group()
    head.position.set(0, 1.05, -0.05)
    head.add(m(G.box, skin, 0.75, 0.75, 0.7, 0, 0, 0))
    head.add(m(G.box, skin, 0.6, 0.2, 0.2, 0, -0.28, -0.36))
    head.add(m(G.box, eye, 0.12, 0.06, 0.04, -0.18, 0.08, -0.36))
    head.add(m(G.box, eye, 0.12, 0.06, 0.04, 0.18, 0.08, -0.36))
    // 頭上的鐵冠
    head.add(m(G.box, iron, 0.85, 0.12, 0.8, 0, 0.42, 0))
    for (let i = 0; i < 5; i += 1) {
      const sp = m(G.cone, iron, 0.06, 0.3, 0.06, -0.32 + i * 0.16, 0.6, -0.2)
      head.add(sp)
    }
    torso.add(head)
    body.add(torso)

    const makeArm = (s: number) => {
      const g = new THREE.Group()
      g.position.set(s * 1.05, 3.0, 0)
      g.add(m(G.box, skin, 0.45, 1.1, 0.45, 0, -0.55, 0))
      g.add(m(G.box, skin, 0.4, 1.0, 0.4, 0, -1.5, -0.05))
      const fist = m(G.sphere, skin, 0.36, 0.32, 0.36, 0, -2.05, -0.1)
      g.add(fist)
      g.add(m(G.box, iron, 0.5, 0.18, 0.5, 0, -1.98, -0.1))
      body.add(g)
      return g
    }
    const makeLeg = (s: number) => {
      const g = new THREE.Group()
      g.position.set(s * 0.42, 1.75, 0)
      g.add(m(G.box, cloth, 0.55, 1.0, 0.55, 0, -0.5, 0))
      g.add(m(G.box, skin, 0.45, 0.8, 0.45, 0, -1.35, 0.02))
      g.add(m(G.box, iron, 0.6, 0.2, 0.8, 0, -1.75, -0.1))
      body.add(g)
      return g
    }
    const parts = { torso, head, armL: makeArm(-1), armR: makeArm(1), legL: makeLeg(-1), legR: makeLeg(1) }
    body.traverse(o => {
      if (o instanceof THREE.Mesh) o.castShadow = true
    })
    return { body, parts, mats }
  }

  get alive(): boolean {
    return !this.defeated
  }

  get hpRatio(): number {
    return clamp(this.hp / this.maxHp, 0, 1)
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    if (this.defeated) {
      this.deadT += dt
      this.root.rotation.x = Math.min(Math.PI / 2.1, this.root.rotation.x + dt * 1.6)
      if (this.deadT > 4) this.root.position.y -= dt * 0.4
      if (this.deadT > 9) this.root.visible = false
      return
    }
    this.flash = Math.max(0, this.flash - dt * 4)
    for (const mat of this.mats) mat.emissive.setRGB(this.flash * 0.9, this.flash * 0.25, this.flash * 0.15)
    const dx = playerPos.x - this.pos.x
    const dz = playerPos.z - this.pos.z
    const dist = Math.hypot(dx, dz)
    if (!this.active) {
      // 沉睡：玩家靠近或受到攻擊才甦醒
      if (dist < 30) this.awaken()
      this.animate(dt, 0)
      return
    }
    this.cooldown -= dt
    this.summonCd -= dt
    this.roarCd -= dt
    if (this.roarCd <= 0) {
      this.roarCd = 11 + Math.random() * 5
      this.audio.play('bossRoar')
      this.hooks.onRoar()
      this.fx.shockwave(this.pos.x, this.pos.y + 4, this.pos.z, 10, '#ff6a3a')
    }
    if (this.summonCd <= 0 && this.hp < this.maxHp * 0.75) {
      this.summonCd = 24
      this.state = 'summon'
      this.timer = 1.4
      this.hooks.onSummon(4)
      this.audio.play('bossRoar')
    }
    if (this.state === 'chase') {
      if (dist < 9 && this.cooldown <= 0) {
        this.state = 'slam'
        this.timer = 0.9
        this.cooldown = 4.2
        this.audio.play('bossSlam')
      } else if (dist > 10 && dist < 32 && this.cooldown <= 0.6 && Math.random() < dt * 0.5) {
        this.state = 'charge'
        this.timer = 1.25
        this.cooldown = 5.5
        this.audio.play('bossRoar')
      }
      const l = Math.max(0.001, dist)
      const spd = BOSS.speed * (this.hp < this.maxHp * 0.4 ? 1.25 : 1)
      this.vel.x += (dx / l) * spd * dt * 3
      this.vel.z += (dz / l) * spd * dt * 3
      this.vel.multiplyScalar(Math.exp(-dt * 2.4))
    } else if (this.state === 'charge') {
      this.timer -= dt
      const l = Math.max(0.001, dist)
      const spd = this.hp < this.maxHp * 0.4 ? 20 : 16
      this.vel.x = (dx / l) * spd
      this.vel.z = (dz / l) * spd
      if (dist < 4.2 && this.timer > 0.15) {
        this.hooks.onPlayerHit(BOSS.damage * 1.3, this.pos, 18)
        this.timer = 0
      }
      if (this.timer <= 0) this.state = 'chase'
    } else if (this.state === 'slam') {
      this.timer -= dt
      this.vel.multiplyScalar(Math.exp(-dt * 8))
      if (this.timer <= 0) {
        this.slam(playerPos)
        this.state = 'chase'
      }
    } else if (this.state === 'summon') {
      this.timer -= dt
      this.vel.multiplyScalar(Math.exp(-dt * 6))
      if (this.timer <= 0) this.state = 'chase'
    } else if (this.state === 'stagger') {
      this.timer -= dt
      this.vel.multiplyScalar(Math.exp(-dt * 6))
      if (this.timer <= 0) this.state = 'chase'
    }
    this.pos.x += this.vel.x * dt
    this.pos.z += this.vel.z * dt
    const resolved = this.world.colliders.resolve(this.pos.x, this.pos.z, 1.7)
    this.pos.x = resolved.x
    this.pos.z = resolved.z
    this.pos.y = this.world.terrain.surfaceAt(this.pos.x, this.pos.z)
    this.root.position.copy(this.pos)
    if (dist > 0.1) {
      const want = Math.atan2(dx, dz)
      let diff = want - this.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      this.yaw += clamp(diff, -dt * 2.6, dt * 2.6)
    }
    this.root.rotation.y = this.yaw
    this.animate(dt, dist)
  }

  private slam(playerPos: THREE.Vector3): void {
    const at = new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z)
    this.fx.shockwave(at.x, at.y, at.z, 13, '#ffb070')
    this.fx.dustPuff(at.x, at.y, at.z, 26, '#9a9080', 3, 1.4)
    this.fx.impactFlash(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), '#ffd0a0', 6, 0.2)
    const d = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z)
    if (d < 13) this.hooks.onPlayerHit(BOSS.damage * (1 - d / 16), this.pos, 14)
    this.audio.play('bossSlam')
  }

  private awaken(): void {
    this.active = true
    this.state = 'chase'
    this.audio.play('bossRoar')
    this.hooks.onRoar()
    this.fx.shockwave(this.pos.x, this.pos.y + 3, this.pos.z, 16, '#ff5a2a')
  }

  private animate(dt: number, dist: number): void {
    const p = this.parts
    const speed = Math.hypot(this.vel.x, this.vel.z)
    this.phase += dt * (2 + speed * 0.35)
    const s = Math.sin(this.phase)
    const moving = speed > 0.4
    p.legL.rotation.x = moving ? s * 0.42 : 0
    p.legR.rotation.x = moving ? -s * 0.42 : 0
    let arm = -0.15
    if (this.state === 'slam') arm = -2.4 + Math.sin((1 - this.timer / 0.9) * Math.PI) * 0.4
    else if (this.state === 'summon') arm = -2.6
    else if (this.state === 'charge') arm = -0.9
    else if (this.state === 'chase') arm = -0.4 + s * 0.25
    p.armL.rotation.x = arm
    p.armR.rotation.x = arm
    p.armL.rotation.z = 0.25
    p.armR.rotation.z = -0.25
    p.torso.rotation.x = this.state === 'charge' ? 0.35 : this.state === 'slam' ? 0.25 : 0.08
    p.torso.position.y = 2.5 + Math.abs(s) * (moving ? 0.12 : 0.03)
    p.head.rotation.x = this.state === 'slam' ? 0.2 : -0.1
    void dist
  }

  hitTest(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): EnemyHit | null {
    if (this.defeated || !this.root.visible) return null
    const head = new THREE.Vector3(this.pos.x, this.pos.y + 3.9, this.pos.z)
    const body = new THREE.Vector3(this.pos.x, this.pos.y + 2.3, this.pos.z)
    const th = raySphere(o, d, head, 0.55)
    const tb = raySphere(o, d, body, 1.35)
    let t: number | null = null
    let isHead = false
    if (th !== null && th <= maxDist && (tb === null || th < tb)) {
      t = th
      isHead = true
    } else if (tb !== null && tb <= maxDist) t = tb
    if (t === null) return null
    return { t, ref: { id: -1, type: 'boss' }, head: isHead }
  }

  damage(_ref: EnemyRef, amount: number, _point: THREE.Vector3, dir: THREE.Vector3, head: boolean): { killed: boolean; headshot: boolean } {
    if (this.defeated) return { killed: false, headshot: head }
    if (!this.active) this.awaken()
    const mult = head ? 1.6 : 1
    this.hp -= amount * mult
    this.flash = 1
    if (this.state !== 'slam') {
      this.state = 'stagger'
      this.timer = head ? 0.32 : 0.16
    }
    this.vel.addScaledVector(dir, 0.6)
    if (this.hp <= 0) {
      this.hp = 0
      this.die()
      return { killed: true, headshot: head }
    }
    return { killed: false, headshot: head }
  }

  private die(): void {
    this.defeated = true
    this.state = 'dead'
    this.deadT = 0
    this.audio.play('bossDie')
    this.fx.blood(new THREE.Vector3(this.pos.x, this.pos.y + 2.5, this.pos.z), new THREE.Vector3(0, 1, 0), 40)
    this.fx.shockwave(this.pos.x, this.pos.y + 2, this.pos.z, 20, '#ff5a2a')
    this.hooks.onDefeated()
  }

  /** 存檔還原：已擊敗則隱藏。 */
  restore(defeated: boolean, hp: number): void {
    this.defeated = defeated
    this.hp = defeated ? 0 : clamp(hp, 1, this.maxHp)
    if (defeated) {
      this.root.visible = false
      this.active = false
    }
  }

  reset(): void {
    this.defeated = false
    this.hp = this.maxHp
    this.active = false
    this.state = 'dormant'
    this.root.visible = true
    this.root.rotation.set(0, this.root.rotation.y, 0)
    this.pos.set(BOSS_ARENA.x, this.world.terrain.surfaceAt(BOSS_ARENA.x, BOSS_ARENA.z), BOSS_ARENA.z)
    this.root.position.copy(this.pos)
  }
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
