import * as THREE from 'three'
import { World } from './world'
import { Player } from './player'
import { FpsCamera } from './camera'
import { Fx } from './fx'
import { Weapons, type CombatTargets, type EnemyRef } from './weapons'
import { Zombies, type Zombie } from './zombies'
import { Boss } from './boss'
import { LootField, type LootKind } from './loot'
import { Shops } from './shop'
import { Weather } from './weather'
import { GameMap } from './map'
import { AMMO_NAMES, BOSS, ITEMS, START_MONEY, WEAPONS, WEAPON_ORDER, ZOMBIES, type AmmoId, type ItemId, type WeaponId } from './data'
import { addAmmo, addItem, itemCount, newInv, removeItem, type Inv } from './state'
import { BOSS_ARENA, POI, WORLD } from './terrain'
import type { Renderer } from '../engine/renderer'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import { ProgressStore, SaveStore, type Progress } from '../engine/save'
import type { DeathStats, HudState, TitleStats, Ui } from '../ui/ui'
import { clamp } from './noise'

export type Mode = 'title' | 'playing' | 'paused' | 'inventory' | 'shop' | 'map' | 'dead'

const AUTOSAVE = 30

/**
 * 遊戲主控：串起世界、玩家、武器、殭屍、Boss、商店、天氣與介面。
 * 沒有主線；玩家自由探索、戰鬥、交易，進度以 localStorage 自動保存。
 */
export class Game {
  readonly world = new World()
  readonly fx = new Fx()
  readonly player: Player
  readonly cam = new FpsCamera()
  readonly inv: Inv = newInv()
  readonly weapons: Weapons
  readonly zombies: Zombies
  readonly boss: Boss
  readonly loot: LootField
  readonly shops = new Shops()
  readonly weather: Weather
  readonly map: GameMap
  readonly save = new SaveStore()
  private readonly progressStore = new ProgressStore()
  mode: Mode = 'title'
  readonly stats = { kills: 0, headshots: 0, seconds: 0, moneyEarned: 0 }
  clockMin = 90
  private autosaveT = AUTOSAVE
  private bossRewarded = false
  private flashlight: THREE.SpotLight
  private flashlightOn = true
  private shopNear: { id: 'city' | 'lake' | 'desert'; name: string; x: number; z: number; sub: string } | null = null
  private shopOpen: 'city' | 'lake' | 'desert' | null = null
  private musicT = 0
  private started = false
  private targets: CombatTargets

  constructor(private readonly renderer: Renderer, private readonly input: Input, private readonly audio: Audio, private readonly ui: Ui) {
    this.player = new Player(this.world.terrain, this.world.colliders)
    this.fx.reducedMotion = this.save.data.reducedMotion
    this.world.scene.add(this.fx.group)
    this.world.scene.add(this.cam.camera)
    this.map = new GameMap(this.world.terrain)
    this.zombies = new Zombies(this.world, this.fx, this.audio, this.player, {
      onPlayerHit: (amount, from) => this.hurtPlayer(amount, from),
      onKill: (z, head) => this.onZombieKill(z, head),
    })
    this.boss = new Boss(this.world, this.fx, this.audio, {
      onPlayerHit: (amount, from) => this.hurtPlayer(amount, from),
      onSummon: n => this.summon(n),
      onDefeated: () => this.onBossDefeated(),
      onRoar: () => this.zombies.alert(this.boss.pos, 60),
    })
    this.targets = {
      hitTest: (o, d, max) => this.hitTest(o, d, max),
      damage: (ref, amount, point, dir, head) => this.applyDamage(ref, amount, point, dir, head),
      explosion: (p, r, dmg, opts) => this.explode(p, r, dmg, opts),
      fireZone: (p, r, dps, dur) => this.zombies.fireZone(p, r, dps, dur),
      alert: (p, r) => this.zombies.alert(p, r),
    }
    this.weapons = new Weapons(this.cam.camera, this.world, this.fx, this.targets, this.audio, this.inv)
    this.weapons.onKill = head => {
      if (head) this.stats.headshots += 1
    }
    this.weapons.onShoot = () => {
      this.zombies.alert(this.player.pos, 45)
      this.cam.addRecoil(0.012, (Math.random() - 0.5) * 0.006)
    }
    this.loot = new LootField(this.world, this.fx, this.audio)
    this.weather = new Weather(this.world, this.audio)
    this.weather.onFlash = v => this.ui.setFlash(v)
    this.flashlight = new THREE.SpotLight('#ffe6c0', 26, 44, 0.6, 0.55, 1.5)
    this.flashlight.position.set(0.12, -0.08, 0.1)
    this.flashlight.target.position.set(0, 0, -1)
    this.flashlight.layers.set(0)
    this.cam.camera.add(this.flashlight, this.flashlight.target)
    this.cam.camera.layers.enable(2)
    this.world.onBarrelBlast = (p, inst) => {
      this.fx.explosion(p, 4)
      this.audio.playAt('explode', p, 60)
      this.zombies.explosion(p, 5.5, 90, { fire: true })
      this.cam.shake(0.6)
      void inst
    }
    this.bindUi()
    this.player.onHurt = () => {
      this.ui.setDamage(0.55)
      this.cam.shake(0.35)
    }
    this.player.onDeath = () => this.die()
    this.player.onJump = () => this.audio.play('step', 0.6)
    this.player.onFootstep = surface => this.audio.play(surface === 'stone' ? 'stepStone' : 'step', 0.7)
    this.player.onHeal = () => this.audio.play('heal')
  }

  // ─── 載入 ──────────────────────────────────────────────────────────────────
  async load(report: (f: number, label: string) => void): Promise<void> {
    report(0.1, 'Raising the terrain and Broken Spine Range…')
    await frame()
    this.world.build()
    report(0.55, 'Lighting the streets and the arena…')
    await frame()
    this.zombies.spawnAt(POI.spawn.x + 14, POI.spawn.z - 12, 'walker')
    this.zombies.spawnAt(POI.spawn.x - 18, POI.spawn.z + 6, 'walker')
    this.loot.sprinkle(new THREE.Vector3(POI.spawn.x, 0, POI.spawn.z), 40, 14)
    for (const spot of this.world.lootSpots) this.loot.sprinkle(spot, 18, 5)
    this.player.teleport(POI.spawn.x, POI.spawn.z, Math.PI * 0.75)
    report(0.85, 'Bringing the rain into the night…')
    await frame()
    this.ui.setTitleStats(this.titleStats())
    report(1, 'Ready')
  }

  titleStats(): TitleStats {
    const p = this.progressStore.load()
    return { hasSave: !!p, money: p?.money ?? 0, kills: p?.kills ?? 0, explored: p ? 0.02 : 0, savedAt: p?.savedAt ?? 0 }
  }

  private bindUi(): void {
    this.ui.setHooks({
      startNew: () => this.startNew(),
      continueGame: () => this.continueGame(),
      resume: () => this.resume(),
      restart: () => this.startNew(),
      toTitle: () => this.toTitle(),
      close: () => this.closeScreen(),
      useItem: id => this.useItem(id),
      dropItem: id => this.dropItem(id),
      equip: id => this.equipWeapon(id),
      sellWeapon: id => this.sellWeapon(id),
      buyWeapon: id => this.buyWeapon(id),
      buyAmmo: id => this.buyAmmo(id),
      buyItem: id => this.buyItem(id),
      sellItem: id => this.sellItem(id),
      setSetting: (k, v) => this.setSetting(k, v),
    })
    this.ui.syncSettings(this.save.data)
  }

  // ─── 流程 ──────────────────────────────────────────────────────────────────
  startNew(): void {
    this.progressStore.clear()
    this.inv.money = START_MONEY
    this.inv.weapons = ['pistol']
    this.inv.equipped = 'pistol'
    for (const w of WEAPON_ORDER) this.inv.mag[w] = w === 'pistol' ? 15 : 0
    this.inv.ammo = { pistol: 72, rifle: 0, shotgun: 0, sniper: 0, rocket: 0, minigun: 0 }
    this.inv.items = { bandage: 3, medkit: 1, grenade: 2 }
    this.player.maxHp = 100
    this.player.hp = 100
    this.player.stamina = 100
    this.player.dead = false
    this.stats.kills = 0
    this.stats.headshots = 0
    this.stats.seconds = 0
    this.stats.moneyEarned = 0
    this.clockMin = 90
    this.bossRewarded = false
    this.boss.reset()
    this.zombies.clear()
    this.loot.clear()
    this.map.reset()
    this.weapons.clear()
    this.weapons.equip('pistol', true)
    this.player.teleport(POI.spawn.x, POI.spawn.z, 2.28)
    this.cam.yaw = 2.28
    this.cam.pitch = 0
    this.shops.refreshAll()
    this.loot.sprinkle(new THREE.Vector3(POI.spawn.x, 0, POI.spawn.z), 40, 12)
    this.beginPlay()
  }

  continueGame(): void {
    const p = this.progressStore.load()
    if (!p) {
      this.startNew()
      return
    }
    this.applyProgress(p)
    this.beginPlay()
    this.ui.toast('Your last night awaits.', 'info')
  }

  private applyProgress(p: Progress): void {
    this.inv.money = p.money
    this.inv.weapons = p.weapons.filter(w => WEAPON_ORDER.includes(w))
    if (!this.inv.weapons.includes('pistol')) this.inv.weapons.unshift('pistol')
    this.inv.equipped = this.inv.weapons.includes(p.equipped) ? p.equipped : this.inv.weapons[0]
    for (const w of WEAPON_ORDER) this.inv.mag[w] = p.mag[w] ?? 0
    this.inv.ammo = { pistol: 0, rifle: 0, shotgun: 0, sniper: 0, rocket: 0, minigun: 0, ...p.ammo }
    this.inv.items = { ...p.items }
    this.player.hp = clamp(p.hp, 1, 100)
    this.player.stamina = clamp(p.stamina, 0, 100)
    this.player.dead = false
    this.stats.kills = p.kills
    this.stats.headshots = p.headshots
    this.stats.seconds = p.playTime
    this.clockMin = 90
    this.map.restore(p.explored)
    this.boss.restore(p.bossDefeated, p.bossHp)
    this.bossRewarded = p.bossDefeated
    this.player.teleport(p.x, p.z, p.yaw)
    this.cam.yaw = p.yaw
    this.cam.pitch = p.pitch
    this.weapons.equip(this.inv.equipped, true)
    this.zombies.clear()
    this.loot.clear()
    this.loot.sprinkle(this.player.pos, 30, 8)
  }

  private beginPlay(): void {
    this.mode = 'playing'
    this.started = true
    this.autosaveT = AUTOSAVE
    this.ui.setScreen('hud')
    this.ui.prompt(null)
    this.input.gameplayMouse = true
    this.input.lockPointer()
    this.audio.onTitle = false
    this.audio.startMusic()
    this.audio.unlock()
    this.applySettings()
    this.flashlightOn = this.save.data.flashlight
    this.flashlight.visible = this.flashlightOn
    this.saveProgress(true)
    this.ui.toast('Nightwail Wastes: No missions. Just survive.', 'info')
  }

  pause(): void {
    if (this.mode !== 'playing') return
    this.mode = 'paused'
    this.ui.setScreen('pause')
    this.input.unlockPointer()
    this.input.gameplayMouse = false
    this.saveProgress()
  }

  resume(): void {
    if (this.mode === 'paused' || this.mode === 'inventory' || this.mode === 'shop' || this.mode === 'map') {
      this.mode = 'playing'
      this.ui.setScreen('hud')
      this.input.gameplayMouse = true
      this.input.lockPointer()
    }
  }

  toTitle(): void {
    this.saveProgress()
    this.mode = 'title'
    this.input.unlockPointer()
    this.input.gameplayMouse = false
    this.ui.setTitleStats(this.titleStats())
    this.ui.setScreen('title')
    this.audio.onTitle = true
    this.audio.stopMusic()
  }

  die(): void {
    if (this.mode === 'dead') return
    this.mode = 'dead'
    this.player.dead = true
    this.audio.play('lose')
    this.audio.stopMusic()
    this.input.unlockPointer()
    this.input.gameplayMouse = false
    const stats: DeathStats = {
      kills: this.stats.kills,
      headshots: this.stats.headshots,
      money: this.inv.money,
      seconds: this.stats.seconds,
      explored: this.map.progress(),
      boss: this.boss.defeated,
    }
    this.saveProgress()
    this.ui.showDeath(stats)
  }

  closeScreen(): void {
    if (this.mode === 'inventory' || this.mode === 'shop' || this.mode === 'map') this.resume()
  }

  // ─── 每步模擬 ──────────────────────────────────────────────────────────────
  step(dt: number): void {
    this.ui.frame(dt)
    if (this.mode === 'title') {
      this.cam.update(dt, { x: Math.sin(performance.now() * 0.00006) * 0.0005, y: 0 }, new THREE.Vector3(POI.spawn.x, this.world.terrain.surfaceAt(POI.spawn.x, POI.spawn.z) + 1.7, POI.spawn.z), {
        speed: 0, sprinting: false, ads: 0, fov: this.save.data.fov, aspect: aspect(), grounded: true, zoom: 1,
      })
      this.weather.update(dt, this.player.pos, this.cam.camera)
      this.world.update(dt, this.cam.camera.position)
      this.fx.update(dt, this.renderer.gl.getPixelRatio())
      this.input.takeLook()
      return
    }
    if (this.mode === 'dead') {
      this.zombies.update(dt, this.player.pos)
      this.world.update(dt, this.cam.camera.position)
      this.fx.update(dt, this.renderer.gl.getPixelRatio())
      this.input.takeLook()
      return
    }
    if (this.mode !== 'playing') {
      this.input.takeLook()
      if (this.mode === 'inventory' || this.mode === 'shop' || this.mode === 'map') {
        if (this.input.consume('pause') || this.input.consume('satchel') || this.input.consume('map') || (this.mode === 'shop' && this.input.consume('interact'))) this.closeScreen()
      } else if (this.mode === 'paused') {
        if (this.input.consume('pause')) this.resume()
      }
      return
    }
    this.handleKeys()
    const look = this.input.takeLook()
    const adsHeld = this.input.held('ads')
    const sprint = this.input.held('sprint')
    const wdef = WEAPONS[this.weapons.current]
    this.player.update(dt, this.input.move, this.cam.yaw, {
      sprint,
      jump: this.input.held('jump'),
      weaponMove: wdef.move,
      canSprint: !adsHeld,
    })
    this.zombies.night = 0.75 + 0.25 * this.weather.intensity
    this.zombies.update(dt, this.player.pos)
    this.zombies.resolvePlayerCollision(this.player)
    const eye = new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.66 - this.player.landDip, this.player.pos.z)
    const ads = this.weapons.adsFactor({ ads: adsHeld }, true)
    this.cam.update(dt, look, eye, {
      speed: this.player.speed,
      sprinting: this.player.sprinting,
      ads,
      fov: this.save.data.fov,
      aspect: aspect(),
      grounded: this.player.grounded,
      zoom: wdef.zoom,
    })
    this.weapons.update(dt, {
      eye,
      yaw: this.cam.yaw,
      pitch: this.cam.pitch,
      speed: this.player.speed,
      grounded: this.player.grounded,
      canAct: true,
      camera: this.cam.camera,
      dt,
    }, {
      fire: this.input.held('fire'),
      firePressed: this.input.consume('fire'),
      ads: adsHeld,
      reload: this.input.consume('reload'),
      look,
    })
    this.boss.update(dt, this.player.pos)
    this.loot.update(dt, this.player.pos, (kind, amount) => this.pickup(kind, amount))
    this.weather.update(dt, this.player.pos, this.cam.camera)
    this.world.update(dt, this.cam.camera.position)
    this.fx.update(dt, this.renderer.gl.getPixelRatio())
    this.map.tickMark(dt, this.player.pos.x, this.player.pos.z)
    this.stats.seconds += dt
    this.clockMin += dt / 6
    if (this.shops.tick(dt)) {
      this.ui.toast('The outposts have restocked.', 'info')
      if (this.shopOpen) this.syncShop()
    }
    this.autosaveT -= dt
    if (this.autosaveT <= 0) {
      this.autosaveT = AUTOSAVE
      this.saveProgress()
    }
    this.updateInteraction()
    this.updateMusic(dt)
    this.audio.setListener(eye)
    this.audio.setLowHealth(this.player.hp < 30 ? 1 - this.player.hp / 30 : 0)
    this.flashlight.visible = this.flashlightOn
    this.ui.hud(this.hudState())
  }

  private handleKeys(): void {
    if (this.input.consume('pause')) {
      this.pause()
      return
    }
    if (this.input.consume('satchel')) {
      this.mode = 'inventory'
      this.input.gameplayMouse = false
      this.input.unlockPointer()
      this.ui.openInventory(this.inv)
      return
    }
    if (this.input.consume('map')) {
      this.mode = 'map'
      this.input.gameplayMouse = false
      this.input.unlockPointer()
      this.ui.openMap()
      return
    }
    if (this.input.consume('flashlight')) {
      this.flashlightOn = !this.flashlightOn
      this.save.update({ flashlight: this.flashlightOn })
      this.audio.play('click')
    }
    if (this.input.consume('heal')) this.quickHeal()
    if (this.input.consume('grenade')) this.quickThrow()
    const slots = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9', 'slot0'] as const
    for (let i = 0; i < slots.length; i += 1) {
      if (this.input.consume(slots[i])) this.weapons.equipSlot(i === 9 ? 0 : i + 1)
    }
    const wheel = this.input.takeWheel()
    if (wheel !== 0) this.weapons.nextWeapon(wheel > 0 ? 1 : -1)
    if (this.input.consume('cycle')) this.weapons.nextWeapon(1)
    if (this.input.consume('interact')) this.interact()
    void this.started
  }

  private updateInteraction(): void {
    let near: typeof this.shopNear = null
    for (const s of this.world.shops) {
      if (Math.hypot(s.def.x - this.player.pos.x, s.def.z - this.player.pos.z) < 5) near = { id: s.def.id, name: s.def.name, x: s.def.x, z: s.def.z, sub: s.def.sub }
    }
    this.shopNear = near
    if (near) this.ui.prompt(`Press E to enter ${near.name}`)
    else if (this.loot.countNear(this.player.pos, 4) > 0) this.ui.prompt('Move closer to collect supplies')
    else if (this.boss.active && !this.boss.defeated && Math.hypot(this.boss.pos.x - this.player.pos.x, this.boss.pos.z - this.player.pos.z) < 60) this.ui.prompt('The Warden has awakened — defeat it for a massive reward')
    else this.ui.prompt(null)
  }

  private interact(): void {
    if (!this.shopNear) return
    const id = this.shopNear.id
    this.shopOpen = id
    this.mode = 'shop'
    this.input.gameplayMouse = false
    this.input.unlockPointer()
    const def = this.world.shops.find(s => s.def.id === id)!.def
    this.ui.openShop({ id, name: def.name, sub: def.sub, stock: this.shops.list(id), inv: this.inv, restock: this.shops.restockIn })
    this.audio.play('uiOpen')
  }

  private syncShop(): void {
    if (!this.shopOpen) return
    const def = this.world.shops.find(s => s.def.id === this.shopOpen)!.def
    this.ui.updateShop({ id: this.shopOpen, name: def.name, sub: def.sub, stock: this.shops.list(this.shopOpen), inv: this.inv, restock: this.shops.restockIn })
  }

  private updateMusic(dt: number): void {
    this.musicT -= dt
    if (this.musicT > 0) return
    this.musicT = 1
    const z = this.zombies.nearest(this.player.pos, 30)
    this.audio.intensity = this.boss.active && !this.boss.defeated ? 2 : z ? 1 : 0
    this.audio.region = this.world.terrain.regionAt(this.player.pos.x, this.player.pos.z) === 'forest' ? 'highlands' : this.world.terrain.regionAt(this.player.pos.x, this.player.pos.z) === 'city' ? 'coast' : 'caldera'
  }

  private hudState(): HudState {
    const d = WEAPONS[this.weapons.current]
    const weather = this.weather.intensity > 0.85 ? 'STORM · THUNDER' : this.weather.intensity > 0.5 ? 'HEAVY RAIN' : 'DRIZZLE'
    const slots = WEAPON_ORDER.map(w => ({ slot: WEAPONS[w].slot, name: WEAPONS[w].name, owned: this.inv.weapons.includes(w), active: this.weapons.current === w }))
    const hh = Math.floor((this.clockMin % 1440) / 60)
    const mm = Math.floor(this.clockMin % 60)
    return {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      stamina: this.player.stamina,
      maxStamina: this.player.maxStamina,
      money: this.inv.money,
      weapon: d.name,
      ammo: this.weapons.ammoText(),
      ammoName: d.kind === 'throw' ? 'THROWABLE' : d.kind === 'melee' ? 'MELEE' : AMMO_NAMES[d.ammo as AmmoId],
      slots,
      region: this.world.regionNameAt(this.player.pos.x, this.player.pos.z),
      clock: `${hh < 4 ? 'NIGHT' : 'PRE-DAWN'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      weather,
      boss: this.boss.active && !this.boss.defeated ? { name: `${BOSS.name}`, ratio: this.boss.hpRatio } : null,
      reload: this.weapons.reloadLeft > 0 ? this.weapons.reloadProgress : 0,
      sprinting: this.player.sprinting,
      exhausted: this.player.exhausted,
      kills: this.stats.kills,
      progress: this.map.progress(),
    }
  }

  // ─── 戰鬥 ──────────────────────────────────────────────────────────────────
  private hitTest(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    const z = this.zombies.hitTest(o, d, max)
    const b = this.boss.hitTest(o, d, max)
    if (z && b) return z.t < b.t ? z : b
    return z ?? b
  }

  private applyDamage(ref: EnemyRef, amount: number, point: THREE.Vector3, dir: THREE.Vector3, head: boolean) {
    if (ref.type === 'boss') return this.boss.damage(ref, amount, point, dir, head)
    return this.zombies.damage(ref, amount, point, dir, head)
  }

  private explode(p: THREE.Vector3, radius: number, damage: number, opts?: { fire?: boolean; knock?: number }): void {
    this.zombies.explosion(p, radius, damage, opts)
    if (this.boss.active && !this.boss.defeated) {
      const d = this.boss.pos.distanceTo(p)
      if (d < radius + 2) this.boss.damage({ id: -1, type: 'boss' }, damage * (1 - Math.min(1, d / (radius + 2))), p, new THREE.Vector3(0, 0, 0), false)
    }
    this.fx.shake(radius / 20)
    this.cam.shake(Math.min(1.2, radius / 12))
  }

  private hurtPlayer(amount: number, from: THREE.Vector3): void {
    if (this.mode !== 'playing') return
    this.player.damage(amount)
    this.cam.shake(0.45)
    this.audio.play('hurt')
    const away = new THREE.Vector3(this.player.pos.x - from.x, 0, this.player.pos.z - from.z).normalize()
    this.player.vel.addScaledVector(away, 3)
    if (this.player.hp <= 0) this.die()
  }

  private onZombieKill(z: Zombie, head: boolean): void {
    this.stats.kills += 1
    if (head) this.stats.headshots += 1
    const def = ZOMBIES[z.kind]
    const money = Math.round(def.money[0] + Math.random() * (def.money[1] - def.money[0]))
    this.loot.spawn('money', z.pos, money)
    const roll = Math.random()
    if (roll < 0.26) this.loot.spawn(this.loot.randomAmmo(), z.pos, 0)
    else if (roll < 0.38) this.loot.spawn(Math.random() < 0.6 ? 'bandage' : 'medkit', z.pos, 1)
    else if (roll < 0.45) this.loot.spawn(Math.random() < 0.5 ? 'grenade' : 'molotov', z.pos, 1)
    else if (roll < 0.6) this.loot.spawn(this.loot.randomResource(), z.pos, 1)
    if (head) this.ui.toast('HEADSHOT', 'good')
  }

  private summon(n: number): void {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const r = 6 + Math.random() * 6
      const x = this.boss.pos.x + Math.cos(a) * r
      const z = this.boss.pos.z + Math.sin(a) * r
      this.zombies.spawnAt(x, z, Math.random() < 0.5 ? 'runner' : 'walker')
    }
    this.ui.toast('The Warden has summoned a horde.', 'bad')
  }

  private onBossDefeated(): void {
    if (this.bossRewarded) return
    this.bossRewarded = true
    this.inv.money += BOSS.money
    this.stats.moneyEarned += BOSS.money
    addItem(this.inv, 'medkit', 2)
    addItem(this.inv, 'grenade', 3)
    addItem(this.inv, 'nuke', 1)
    addAmmo(this.inv, 'rifle', 180)
    addAmmo(this.inv, 'sniper', 24)
    addAmmo(this.inv, 'rocket', 4)
    this.loot.spawn('nuke', this.boss.pos, 1)
    this.audio.play('win')
    this.ui.toast(`The Warden is defeated! +$${BOSS.money} and rare ordnance secured.`, 'good')
    this.cam.shake(1)
    this.saveProgress()
  }

  // ─── 拾取與道具 ────────────────────────────────────────────────────────────
  private pickup(kind: LootKind, amount: number): void {
    if (kind === 'money') {
      this.inv.money += amount
      this.stats.moneyEarned += amount
      this.ui.toast(`+$${amount}`, 'good')
      return
    }
    const ammoIds: AmmoId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'rocket', 'minigun']
    if (ammoIds.includes(kind as AmmoId)) {
      const a = kind as AmmoId
      const n = a === 'rocket' ? 1 : a === 'sniper' ? 4 : a === 'shotgun' ? 8 : a === 'minigun' ? 60 : 24
      const added = addAmmo(this.inv, a, n)
      if (added > 0) this.ui.toast(`${AMMO_NAMES[a]} +${added}`, 'good')
      return
    }
    const id = kind as ItemId
    if (ITEMS[id]) {
      const added = addItem(this.inv, id, amount || 1)
      if (added > 0) this.ui.toast(`Collected ${ITEMS[id].name}${added > 1 ? ` ×${added}` : ''}`, 'good')
      else this.ui.toast('Inventory full.', 'bad')
    }
  }

  private quickHeal(): void {
    const need = this.player.maxHp - this.player.hp
    if (need <= 0) return
    const choice: ItemId | null = itemCount(this.inv, 'medkit') > 0 && need > 40 ? 'medkit' : itemCount(this.inv, 'bandage') > 0 ? 'bandage' : itemCount(this.inv, 'medkit') > 0 ? 'medkit' : null
    if (!choice) {
      this.ui.toast('No healing supplies available.', 'bad')
      this.audio.play('error')
      return
    }
    this.useItem(choice)
  }

  private quickThrow(): void {
    if (itemCount(this.inv, 'grenade') <= 0) {
      this.ui.toast('No grenades available.', 'bad')
      this.audio.play('error')
      return
    }
    if (!this.inv.weapons.includes('grenade')) this.inv.weapons.push('grenade')
    this.weapons.equip('grenade', true)
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.camera.quaternion)
    const eye = new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.6, this.player.pos.z)
    if (!removeItem(this.inv, 'grenade', 1)) return
    this.weapons.projectiles.spawn('grenade', eye.clone().addScaledVector(dir, 0.7), dir, WEAPONS.grenade.damage, WEAPONS.grenade.blast)
    this.audio.play('throw')
    this.weapons.equip(this.inv.equipped === 'grenade' ? 'pistol' : this.inv.equipped, true)
  }

  private useItem(id: ItemId): void {
    const it = ITEMS[id]
    if (itemCount(this.inv, id) <= 0) return
    if (it.use === 'heal') {
      if (this.player.hp >= this.player.maxHp) {
        this.ui.toast('Health is already full.', 'info')
        return
      }
      removeItem(this.inv, id, 1)
      const healed = this.player.heal(it.amount ?? 25)
      this.ui.toast(`Used ${it.name}. Restored ${Math.round(healed)} health.`, 'good')
      this.audio.play('heal')
    } else if (it.use === 'stamina') {
      removeItem(this.inv, id, 1)
      this.player.refillStamina(100)
      this.player.exhausted = false
      this.ui.toast('Energy restored. Stamina full.', 'good')
      this.audio.play('heal')
    } else if (it.throwable) {
      this.equipWeapon(id as WeaponId)
    }
    if (this.mode === 'inventory') this.ui.openInventory(this.inv)
  }

  private dropItem(id: ItemId): void {
    if (itemCount(this.inv, id) <= 0) return
    removeItem(this.inv, id, 1)
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.camera.quaternion)
    const p = this.player.pos.clone().addScaledVector(dir, 1.2)
    this.loot.spawn(id, p, 1, 400)
    this.ui.toast(`Dropped ${ITEMS[id].name}`, 'info')
    this.ui.openInventory(this.inv)
  }

  private equipWeapon(id: WeaponId): void {
    if (id === 'grenade' || id === 'molotov' || id === 'nuke') {
      if (!this.inv.weapons.includes(id)) this.inv.weapons.push(id)
    }
    if (!this.inv.weapons.includes(id)) return
    this.weapons.equip(id)
    this.audio.play('click')
    if (this.mode === 'inventory') this.ui.openInventory(this.inv)
  }

  // ─── 商店交易 ──────────────────────────────────────────────────────────────
  private buyWeapon(id: WeaponId): void {
    const r = this.shops.buyWeapon(this.inv, id)
    this.tradeResult(r)
  }

  private buyAmmo(id: AmmoId): void {
    this.tradeResult(this.shops.buyAmmo(this.inv, id))
  }

  private buyItem(id: ItemId): void {
    this.tradeResult(this.shops.buyItem(this.inv, id))
  }

  private sellWeapon(id: WeaponId): void {
    const r = this.shops.sellWeapon(this.inv, id)
    if (r.ok && !this.inv.weapons.includes(this.weapons.current)) this.weapons.equip(this.inv.equipped)
    this.tradeResult(r)
  }

  private sellItem(id: ItemId): void {
    this.tradeResult(this.shops.sellItem(this.inv, id))
  }

  private tradeResult(r: { ok: boolean; msg: string }): void {
    this.ui.toast(r.msg, r.ok ? 'good' : 'bad')
    this.audio.play(r.ok ? 'buy' : 'error')
    this.syncShop()
    this.saveProgress()
  }

  // ─── 設定與存檔 ────────────────────────────────────────────────────────────
  private setSetting<K extends keyof import('../engine/save').SaveData>(k: K, v: import('../engine/save').SaveData[K]): void {
    this.save.update({ [k]: v } as never)
    this.applySettings()
    this.ui.syncSettings(this.save.data)
  }

  applySettings(): void {
    const s = this.save.data
    this.audio.setVolumes(s.musicVolume, s.sfxVolume, s.muted)
    this.input.sensitivity = s.sensitivity
    this.input.invertY = s.invertY
    this.fx.reducedMotion = s.reducedMotion
    this.cam.reducedMotion = s.reducedMotion
    this.renderer.applyQuality(s.quality)
    this.flashlightOn = s.flashlight
  }

  saveProgress(silent = false): void {
    if (this.mode === 'title') return
    const p: Progress = {
      version: 1,
      x: this.player.pos.x,
      z: this.player.pos.z,
      yaw: this.cam.yaw,
      pitch: this.cam.pitch,
      hp: this.player.hp,
      stamina: this.player.stamina,
      money: this.inv.money,
      weapons: this.inv.weapons.slice(),
      equipped: this.inv.equipped,
      mag: { ...this.inv.mag },
      ammo: { ...this.inv.ammo },
      items: { ...this.inv.items },
      explored: this.map.serialize(),
      bossDefeated: this.boss.defeated,
      bossHp: this.boss.hp,
      kills: this.stats.kills,
      headshots: this.stats.headshots,
      playTime: this.stats.seconds,
      savedAt: Date.now(),
    }
    this.progressStore.save(p)
    this.ui.setTitleStats(this.titleStats())
    if (!silent) {
      this.ui.setSaveTag('GAME SAVED')
      this.audio.play('save')
    }
  }

  // ─── 繪製 ──────────────────────────────────────────────────────────────────
  render(dt: number): void {
    this.renderer.render(this.world.scene, this.cam.camera, { scene: this.weapons.vmScene, camera: this.weapons.vmCamera })
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'inventory' || this.mode === 'shop') {
      const ctx = this.ui.minimap.getContext('2d')
      if (ctx) {
        const zombies = this.zombies.list.filter(z => z.state !== 'dead' && z.pos.distanceToSquared(this.player.pos) < 170 * 170).map(z => ({ x: z.pos.x, z: z.pos.z }))
        this.map.drawMini(ctx, 176, this.player.pos.x, this.player.pos.z, this.cam.yaw, zombies, this.world.landmarks, !this.boss.defeated)
      }
    }
    if (this.mode === 'map') {
      const c = this.ui.mapCanvas
      const ctx = c.getContext('2d')
      if (ctx) {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const w = c.width / dpr
        const h = c.height / dpr
        const zombies = this.zombies.list.filter(z => z.state !== 'dead').map(z => ({ x: z.pos.x, z: z.pos.z }))
        this.map.drawBig(ctx, w, h, this.player.pos.x, this.player.pos.z, this.cam.yaw, this.world.landmarks, !this.boss.defeated, zombies)
      }
    }
    void dt
  }

  /** 測試與除錯用：玩家所在區域名稱。 */
  regionName(): string {
    return this.world.regionNameAt(this.player.pos.x, this.player.pos.z)
  }

  get worldHalf(): number {
    return WORLD.half
  }

  get arena(): { x: number; z: number } {
    return { x: BOSS_ARENA.x, z: BOSS_ARENA.z }
  }
}

function aspect(): number {
  return Math.max(0.4, window.innerWidth / Math.max(1, window.innerHeight))
}

function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

export { clamp }
