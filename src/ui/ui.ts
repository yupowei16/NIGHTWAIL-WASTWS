import { AMMO_NAMES, AMMO_PACK, ITEMS, WEAPONS, type AmmoId, type ItemId, type WeaponId } from '../game/data'
import type { Inv } from '../game/state'
import { itemCount, ownedWeapons } from '../game/state'
import type { Stock } from '../game/shop'
import type { Quality, SaveData } from '../engine/save'

export type Screen = 'boot' | 'title' | 'hud' | 'pause' | 'inventory' | 'shop' | 'map' | 'death' | 'help'

export type HudState = {
  hp: number
  maxHp: number
  stamina: number
  maxStamina: number
  money: number
  weapon: string
  ammo: string
  ammoName: string
  slots: { slot: number; name: string; owned: boolean; active: boolean }[]
  region: string
  clock: string
  weather: string
  boss: { name: string; ratio: number } | null
  reload: number
  sprinting: boolean
  exhausted: boolean
  kills: number
  progress: number
}

export type ShopView = {
  id: 'city' | 'lake' | 'desert'
  name: string
  sub: string
  stock: Stock[]
  inv: Inv
  restock: number
}

export type TitleStats = {
  hasSave: boolean
  money: number
  kills: number
  explored: number
  savedAt: number
}

export type DeathStats = {
  kills: number
  headshots: number
  money: number
  seconds: number
  explored: number
  boss: boolean
}

export type UiHooks = {
  startNew(): void
  continueGame(): void
  resume(): void
  restart(): void
  toTitle(): void
  close(): void
  useItem(id: ItemId): void
  dropItem(id: ItemId): void
  equip(id: WeaponId): void
  sellWeapon(id: WeaponId): void
  buyWeapon(id: WeaponId): void
  buyAmmo(id: AmmoId): void
  buyItem(id: ItemId): void
  sellItem(id: ItemId): void
  setSetting<K extends keyof SaveData>(k: K, v: SaveData[K]): void
}

const fmt = (n: number) => n.toLocaleString('en-US')

function esc(s: string): string {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
}

/**
 * 全部 DOM 介面：標題、HUD、背包、商店、地圖、暫停、死亡與設定。
 * 遊戲只透過 hooks 接收操作，介面本身不持有遊戲邏輯。
 */
export class Ui {
  readonly root: HTMLElement
  readonly minimap: HTMLCanvasElement
  readonly mapCanvas: HTMLCanvasElement
  screen: Screen = 'boot'
  private hooks?: UiHooks
  private inv?: Inv
  private shop?: ShopView
  private settingsOpen = false
  private shopTab: 'weapon' | 'ammo' | 'item' = 'weapon'
  private toastList: { el: HTMLElement; t: number }[] = []
  private lastHud = ''
  private saveT = 0
  private damageT = 0

  constructor(container: HTMLElement) {
    this.root = container
    this.root.innerHTML = TEMPLATE
    this.minimap = this.q<HTMLCanvasElement>('.minimap')
    this.mapCanvas = this.q<HTMLCanvasElement>('.map-canvas')
    this.minimap.width = 176
    this.minimap.height = 176
    this.bind()
  }

  setHooks(h: UiHooks): void {
    this.hooks = h
  }

  private q<T extends HTMLElement>(sel: string): T {
    return this.root.querySelector(sel) as T
  }

  private bind(): void {
    this.root.addEventListener('click', e => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
      if (!el || !this.hooks) return
      const act = el.dataset.act!
      const id = el.dataset.id ?? ''
      this.click()
      if (act === 'new') this.hooks.startNew()
      else if (act === 'continue') this.hooks.continueGame()
      else if (act === 'resume') this.hooks.resume()
      else if (act === 'restart') this.hooks.restart()
      else if (act === 'title') this.hooks.toTitle()
      else if (act === 'close') this.hooks.close()
      else if (act === 'settings') this.toggleSettings()
      else if (act === 'shopTab') {
        this.shopTab = id as 'weapon' | 'ammo' | 'item'
        this.renderShop()
      } else if (act === 'equip') this.hooks.equip(id as WeaponId)
      else if (act === 'use') this.hooks.useItem(id as ItemId)
      else if (act === 'drop') this.hooks.dropItem(id as ItemId)
      else if (act === 'buyw') this.hooks.buyWeapon(id as WeaponId)
      else if (act === 'buya') this.hooks.buyAmmo(id as AmmoId)
      else if (act === 'buyi') this.hooks.buyItem(id as ItemId)
      else if (act === 'sellw') this.hooks.sellWeapon(id as WeaponId)
      else if (act === 'selli') this.hooks.sellItem(id as ItemId)
      else if (act === 'quality') this.hooks.setSetting('quality', id as Quality)
      else if (act === 'mute') {
        const btn = el
        const muted = btn.dataset.muted === '1'
        btn.dataset.muted = muted ? '0' : '1'
        btn.textContent = muted ? 'Sound: On' : 'Sound: Off'
        this.hooks.setSetting('muted', !muted)
      }
    })
    this.root.addEventListener('input', e => {
      const el = e.target as HTMLInputElement
      const key = el.dataset.set as keyof SaveData | undefined
      if (!key || !this.hooks) return
      if (key === 'musicVolume' || key === 'sfxVolume' || key === 'sensitivity') {
        const v = Number(el.value)
        this.hooks.setSetting(key, v as SaveData[typeof key])
        const label = el.parentElement?.querySelector('output')
        if (label) label.textContent = key === 'sensitivity' ? v.toFixed(2) : `${Math.round(v * 100)}%`
      }
    })
    this.root.addEventListener('change', e => {
      const el = e.target as HTMLInputElement
      if (el.dataset.check === 'invertY' && this.hooks) this.hooks.setSetting('invertY', el.checked)
      if (el.dataset.check === 'reducedMotion' && this.hooks) this.hooks.setSetting('reducedMotion', el.checked)
      if (el.dataset.check === 'flashlight' && this.hooks) this.hooks.setSetting('flashlight', el.checked)
    })
  }

  private click(): void {
    // 介面點擊音由遊戲層負責，此處留白避免重複播放。
  }

  setScreen(s: Screen): void {
    this.screen = s
    this.root.dataset.screen = s
    if (s !== 'title') this.settingsOpen = false
    this.root.querySelectorAll('.settings-panel').forEach(p => p.classList.toggle('open', this.settingsOpen))
  }

  setTitleStats(stats: TitleStats): void {
    const cont = this.q<HTMLButtonElement>('[data-act="continue"]')
    cont.disabled = !stats.hasSave
    cont.classList.toggle('dim', !stats.hasSave)
    const info = this.q('.title-save')
    if (stats.hasSave) {
      const d = new Date(stats.savedAt)
      info.innerHTML = `LAST RUN · CASH <b>$${fmt(stats.money)}</b> · KILLS <b>${fmt(stats.kills)}</b> · EXPLORED <b>${Math.round(stats.explored * 100)}%</b><br><span class="muted">${d.toLocaleString('en-US')}</span>`
    } else {
      info.innerHTML = 'NO SAVE DATA. Step into the wastes and let the rain swallow your footsteps.'
    }
  }

  /** 每幀更新 HUD；僅在內容變動時寫入 DOM，避免版面重排。 */
  hud(d: HudState): void {
    const hpPct = Math.max(0, Math.min(100, (d.hp / d.maxHp) * 100))
    const stPct = Math.max(0, Math.min(100, (d.stamina / d.maxStamina) * 100))
    const key = `${Math.round(hpPct)}|${Math.round(stPct)}|${d.money}|${d.weapon}|${d.ammo}|${d.slots.map(s => (s.owned ? 1 : 0) + (s.active ? 'a' : '')).join('')}|${d.region}|${d.clock}|${d.boss?.ratio ?? -1}|${Math.round(d.reload * 20)}|${d.exhausted}|${d.progress}`
    if (key === this.lastHud) return
    this.lastHud = key
    const hp = this.q('.bar.hp i')
    hp.style.width = `${hpPct}%`
    hp.parentElement!.classList.toggle('low', hpPct < 30)
    this.q('.bar.st i').style.width = `${stPct}%`
    this.q('.bar.st').classList.toggle('tired', d.exhausted)
    this.q('.hp-text').textContent = `${Math.ceil(d.hp)}`
    this.q('.st-text').textContent = `${Math.ceil(d.stamina)}`
    this.q('.money-val').textContent = fmt(d.money)
    this.q('.w-name').textContent = d.weapon
    this.q('.w-ammo').textContent = d.ammo
    this.q('.w-ammo-name').textContent = d.ammoName
    this.q('.region-name').textContent = d.region
    this.q('.clock').textContent = d.clock
    this.q('.weather').textContent = d.weather
    this.q('.slots').innerHTML = d.slots.map(s => `<span class="slot${s.owned ? ' owned' : ''}${s.active ? ' active' : ''}">${s.slot === 0 ? '0' : s.slot}<em>${esc(s.name.slice(0, 2))}</em></span>`).join('')
    const reload = this.q('.reload-bar')
    reload.style.opacity = d.reload > 0 && d.reload < 1 ? '1' : '0'
    reload.querySelector('i')!.style.width = `${Math.round(d.reload * 100)}%`
    const boss = this.q('.bossbar')
    if (d.boss) {
      boss.classList.add('show')
      boss.querySelector('.boss-name')!.textContent = d.boss.name
      boss.querySelector('i')!.style.width = `${Math.max(0, d.boss.ratio * 100)}%`
    } else boss.classList.remove('show')
    this.q('.chip.sprint').classList.toggle('on', d.sprinting)
    this.q('.chip.tired').classList.toggle('on', d.exhausted)
    this.q('.chip.kills').textContent = `KILLS ${fmt(d.kills)}`
    this.q('.chip.explore').textContent = `EXPLORED ${Math.round(d.progress * 100)}%`
  }

  prompt(text: string | null): void {
    const el = this.q('.prompt')
    if (!text) {
      el.classList.remove('show')
      return
    }
    el.textContent = text
    el.classList.add('show')
  }

  hitmark(): void {
    const el = this.q('.hitmarker')
    el.classList.remove('pop')
    void el.offsetWidth
    el.classList.add('pop')
  }

  setDamage(v: number): void {
    this.damageT = Math.max(this.damageT, v)
    this.q('.vignette').style.opacity = String(Math.min(1, this.damageT))
  }

  setFlash(v: number): void {
    this.q('.lightning').style.opacity = String(Math.min(0.85, v * 0.7))
  }

  setSaveTag(text: string): void {
    this.saveT = 2.6
    const el = this.q('.savetag')
    el.textContent = text
    el.classList.add('show')
  }

  toast(msg: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
    const list = this.q('.toasts')
    const el = document.createElement('div')
    el.className = `toast ${kind}`
    el.textContent = msg
    list.appendChild(el)
    this.toastList.push({ el, t: 3.4 })
    while (this.toastList.length > 5) {
      const old = this.toastList.shift()
      old?.el.remove()
    }
  }

  frame(dt: number): void {
    if (this.damageT > 0) {
      this.damageT = Math.max(0, this.damageT - dt * 1.6)
      this.q('.vignette').style.opacity = String(Math.min(1, this.damageT))
    }
    if (this.saveT > 0) {
      this.saveT -= dt
      if (this.saveT <= 0) this.q('.savetag').classList.remove('show')
    }
    for (let i = this.toastList.length - 1; i >= 0; i -= 1) {
      const t = this.toastList[i]
      t.t -= dt
      t.el.style.opacity = String(Math.min(1, t.t))
      if (t.t <= 0) {
        t.el.remove()
        this.toastList.splice(i, 1)
      }
    }
  }

  // ─── 標題與設定 ────────────────────────────────────────────────────────────
  private toggleSettings(): void {
    this.settingsOpen = !this.settingsOpen
    this.root.querySelectorAll('.settings-panel').forEach(p => p.classList.toggle('open', this.settingsOpen))
  }

  syncSettings(s: SaveData): void {
    const set = (sel: string, v: string) => {
      const el = this.q<HTMLInputElement>(sel)
      if (el) el.value = v
    }
    set('[data-set="musicVolume"]', String(s.musicVolume))
    set('[data-set="sfxVolume"]', String(s.sfxVolume))
    set('[data-set="sensitivity"]', String(s.sensitivity))
    this.root.querySelectorAll<HTMLElement>('[data-act="quality"]').forEach(el => el.classList.toggle('on', el.dataset.id === s.quality))
    const inv = this.q<HTMLInputElement>('[data-check="invertY"]')
    if (inv) inv.checked = s.invertY
    const rm = this.q<HTMLInputElement>('[data-check="reducedMotion"]')
    if (rm) rm.checked = s.reducedMotion
    const fl = this.q<HTMLInputElement>('[data-check="flashlight"]')
    if (fl) fl.checked = s.flashlight
    const mute = this.q<HTMLElement>('[data-act="mute"]')
    if (mute) {
      mute.dataset.muted = s.muted ? '1' : '0'
      mute.textContent = s.muted ? 'Sound: Off' : 'Sound: On'
    }
    this.root.querySelectorAll('output[data-out]').forEach(o => {
      const k = o.getAttribute('data-out')!
      if (k === 'musicVolume') o.textContent = `${Math.round(s.musicVolume * 100)}%`
      if (k === 'sfxVolume') o.textContent = `${Math.round(s.sfxVolume * 100)}%`
      if (k === 'sensitivity') o.textContent = s.sensitivity.toFixed(2)
    })
  }

  // ─── 背包 ──────────────────────────────────────────────────────────────────
  openInventory(inv: Inv): void {
    this.inv = inv
    this.renderInventory()
    this.setScreen('inventory')
  }

  refresh(): void {
    if (this.screen === 'inventory') this.renderInventory()
    else if (this.screen === 'shop') this.renderShop()
  }

  private renderInventory(): void {
    const inv = this.inv
    if (!inv) return
    const weapons = ownedWeapons(inv).map(id => {
      const w = WEAPONS[id]
      const active = inv.equipped === id
      return `<div class="row${active ? ' active' : ''}">
        <div class="row-main"><b>${w.name}</b><span>${w.desc}</span></div>
        <div class="row-side"><em>${w.kind === 'melee' ? 'MELEE' : w.kind === 'throw' ? 'THROWABLE' : `${inv.mag[id] ?? 0} / ${w.mag}`}</em>
        <button class="btn small" data-act="equip" data-id="${id}" ${active ? 'disabled' : ''}>${active ? 'EQUIPPED' : 'EQUIP'}</button></div>
      </div>`
    }).join('')
    const items = (Object.keys(inv.items) as ItemId[]).filter(id => itemCount(inv, id) > 0 && !ITEMS[id].throwable).map(id => {
      const it = ITEMS[id]
      return `<div class="card"><b>${it.name}</b><span>${it.desc}</span><em>×${itemCount(inv, id)}</em>
        <div class="card-actions">${it.use ? `<button class="btn small" data-act="use" data-id="${id}">USE</button>` : ''}
        <button class="btn small ghost" data-act="drop" data-id="${id}">DROP</button></div></div>`
    }).join('')
    const throwables = (['grenade', 'molotov', 'nuke'] as ItemId[]).filter(id => itemCount(inv, id) > 0).map(id =>
      `<div class="card"><b>${ITEMS[id].name}</b><span>${ITEMS[id].desc}</span><em>×${itemCount(inv, id)}</em>
        <div class="card-actions"><button class="btn small" data-act="equip" data-id="${id}">EQUIP</button>
        <button class="btn small ghost" data-act="drop" data-id="${id}">DROP</button></div></div>`).join('')
    const ammo = (Object.keys(inv.ammo) as AmmoId[]).filter(a => (inv.ammo[a] ?? 0) > 0).map(a => `<div class="ammo-row"><span>${AMMO_NAMES[a]}</span><b>${fmt(inv.ammo[a] ?? 0)}</b></div>`).join('')
    const resources = (['scrap', 'cloth', 'chem', 'electronics', 'fuel'] as ItemId[]).filter(id => itemCount(inv, id) > 0).map(id => `<span class="pill">${ITEMS[id].name} ×${itemCount(inv, id)}</span>`).join('')
    this.q('.inv-weapons').innerHTML = weapons || '<p class="muted">No weapons yet. Visit an outpost to gear up.</p>'
    this.q('.inv-items').innerHTML = items || '<p class="muted">No usable supplies.</p>'
    this.q('.inv-throw').innerHTML = throwables
    this.q('.inv-ammo').innerHTML = ammo || '<p class="muted">No ammunition.</p>'
    this.q('.inv-res').innerHTML = resources || '<p class="muted">No salvage materials.</p>'
    this.q('.inv-money').textContent = fmt(inv.money)
  }

  // ─── 商店 ──────────────────────────────────────────────────────────────────
  openShop(view: ShopView): void {
    this.shop = view
    this.renderShop()
    this.setScreen('shop')
  }

  updateShop(view: ShopView): void {
    this.shop = view
    if (this.screen === 'shop') this.renderShop()
  }

  private renderShop(): void {
    const v = this.shop
    if (!v) return
    this.q('.shop-name').textContent = v.name
    this.q('.shop-sub').textContent = v.sub
    this.q('.shop-money').textContent = fmt(v.inv.money)
    this.q('.shop-restock').textContent = `RESTOCK IN ${Math.ceil(v.restock)}s`
    this.root.querySelectorAll<HTMLElement>('[data-act="shopTab"]').forEach(el => el.classList.toggle('on', el.dataset.id === this.shopTab))
    const items = v.stock.filter(s => s.kind === this.shopTab)
    const rows = items.map(s => {
      const owned = s.kind === 'weapon' && v.inv.weapons.includes(s.id as WeaponId)
      const name = s.kind === 'weapon' ? WEAPONS[s.id as WeaponId].name : s.kind === 'ammo' ? AMMO_NAMES[s.id as AmmoId] : ITEMS[s.id as ItemId].name
      const desc = s.kind === 'weapon' ? WEAPONS[s.id as WeaponId].desc : s.kind === 'ammo' ? `PACK OF ${AMMO_PACK[s.id as AmmoId]}` : ITEMS[s.id as ItemId].desc
      const stock = s.kind === 'weapon' ? (s.qty > 0 ? 'IN STOCK' : 'SOLD OUT') : s.kind === 'item' ? `STOCK ${s.qty}` : 'PLENTIFUL'
      const act = s.kind === 'weapon' ? 'buyw' : s.kind === 'ammo' ? 'buya' : 'buyi'
      const price = s.price
      return `<div class="row">
        <div class="row-main"><b>${name}${s.discount > 0 ? '<span class="tag">SALE</span>' : ''}</b><span>${desc}</span></div>
        <div class="row-side"><em>$${fmt(price)}</em><small>${stock}</small>
        <button class="btn small" data-act="${act}" data-id="${s.id}" ${owned || s.qty <= 0 ? 'disabled' : ''}>${owned ? 'OWNED' : 'BUY'}</button></div>
      </div>`
    }).join('')
    this.q('.shop-list').innerHTML = rows || '<p class="muted">Shipment cleared. Check back later.</p>'
    const sellW = v.inv.weapons.map(id => `<div class="row"><div class="row-main"><b>${WEAPONS[id].name}</b><span>${WEAPONS[id].desc}</span></div>
      <div class="row-side"><em>+$${fmt(WEAPONS[id].sell)}</em><button class="btn small ghost" data-act="sellw" data-id="${id}">SELL</button></div></div>`).join('')
    const sellI = (Object.keys(v.inv.items) as ItemId[]).filter(id => itemCount(v.inv, id) > 0 && ITEMS[id].sell > 0 && !ITEMS[id].throwable && !ITEMS[id].use).map(id =>
      `<div class="row"><div class="row-main"><b>${ITEMS[id].name}</b><span>${ITEMS[id].desc}</span></div>
      <div class="row-side"><em>+$${fmt(ITEMS[id].sell)}</em><small>×${itemCount(v.inv, id)}</small><button class="btn small ghost" data-act="selli" data-id="${id}">SELL</button></div></div>`).join('')
    this.q('.shop-sell').innerHTML = sellW + sellI || '<p class="muted">Nothing to sell.</p>'
  }

  // ─── 地圖與死亡 ────────────────────────────────────────────────────────────
  openMap(): void {
    this.setScreen('map')
    this.resizeMap()
  }

  resizeMap(): void {
    const c = this.mapCanvas
    const r = Math.min(window.innerWidth * 0.78, window.innerHeight * 0.76)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.style.width = `${r}px`
    c.style.height = `${r}px`
    c.width = Math.round(r * dpr)
    c.height = Math.round(r * dpr)
    const ctx = c.getContext('2d')
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  showDeath(s: DeathStats): void {
    const mins = Math.floor(s.seconds / 60)
    const secs = Math.floor(s.seconds % 60)
    this.q('.death-stats').innerHTML = `
      <div><span>TIME SURVIVED</span><b>${mins}m ${secs}s</b></div>
      <div><span>KILLS</span><b>${fmt(s.kills)}</b></div>
      <div><span>HEADSHOTS</span><b>${fmt(s.headshots)}</b></div>
      <div><span>CASH</span><b>$${fmt(s.money)}</b></div>
      <div><span>EXPLORED</span><b>${Math.round(s.explored * 100)}%</b></div>
      <div><span>THE WARDEN</span><b>${s.boss ? 'DEFEATED' : 'STILL IN THE ARENA'}</b></div>`
    this.setScreen('death')
  }

  setBootProgress(p: number, text: string): void {
    this.q('.boot-bar i').style.width = `${Math.round(p * 100)}%`
    this.q('.boot-text').textContent = text
  }

  setPromptVisible(v: boolean): void {
    this.root.classList.toggle('hide-hud', !v)
  }
}

const TEMPLATE = `
<div class="hud">
  <div class="hud-top">
    <div class="loc">
      <div class="region-name">ASHFALL CITY</div>
      <div class="clock">NIGHT 01:30</div>
      <div class="weather">HEAVY RAIN</div>
    </div>
    <div class="mini-wrap">
      <canvas class="minimap"></canvas>
      <div class="compass">N</div>
    </div>
  </div>
  <div class="hud-left">
    <div class="money">$ <span class="money-val">2,000</span></div>
    <div class="savetag">GAME SAVED</div>
    <div class="chips">
      <span class="chip sprint">SPRINT</span>
      <span class="chip tired">EXHAUSTED</span>
      <span class="chip kills">KILLS 0</span>
      <span class="chip explore">EXPLORED 0%</span>
    </div>
  </div>
  <div class="vitals">
    <div class="bar hp"><i></i><span class="hp-text">100</span></div>
    <div class="bar st"><i></i><span class="st-text">100</span></div>
  </div>
  <div class="weapon">
    <div class="w-name">ROOK PISTOL</div>
    <div class="w-ammo-row"><span class="w-ammo">15 / 72</span><small class="w-ammo-name">PISTOL ROUNDS</small></div>
    <div class="slots"></div>
    <div class="reload-bar"><i></i></div>
  </div>
  <div class="crosshair"><i></i><i></i><i></i><i></i><b></b></div>
  <div class="hitmarker">✕</div>
  <div class="bossbar"><div class="boss-name">THE WARDEN</div><div class="boss-track"><i></i></div></div>
  <div class="prompt">PRESS E TO INTERACT</div>
  <div class="toasts"></div>
  <div class="vignette"></div>
  <div class="lightning"></div>
  <div class="touch">
    <div class="touch-stick"><i></i></div>
    <div class="touch-look"></div>
    <button class="tbtn fire" data-touch="fire">FIRE</button>
    <button class="tbtn ads" data-touch="ads">AIM</button>
    <button class="tbtn jump" data-touch="jump">JUMP</button>
    <button class="tbtn reload" data-touch="reload">RELOAD</button>
    <button class="tbtn interact" data-touch="interact">USE</button>
    <button class="tbtn bag" data-touch="satchel">BAG</button>
  </div>
</div>

<div class="screen boot">
  <img class="boot-icon" src="./favicon.png" alt="Nightwail Wastes" />
  <div class="boot-title">NIGHTWAIL WASTES</div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-text">IGNITING THE NIGHT…</div>
</div>

<div class="screen title">
  <div class="title-fog"></div>
  <div class="title-panel">
    <div class="eyebrow">NIGHTWAIL WASTES</div>
    <h1>NIGHTWAIL<br>WASTES</h1>
    <p class="tagline">The sun never rose again. Rain, ash, and howls swallowed the wastes.<br>No missions. No end. Only how far you are willing to go.</p>
    <div class="title-actions">
      <button class="btn big" data-act="continue">CONTINUE</button>
      <button class="btn big ghost" data-act="new">BEGIN A NEW NIGHT</button>
      <button class="btn big ghost" data-act="settings">SETTINGS</button>
    </div>
    <div class="title-save"></div>
    <div class="hint">WASD MOVE · MOUSE LOOK · LMB FIRE · RMB AIM · R RELOAD · SHIFT SPRINT · SPACE JUMP<br>E INTERACT · TAB INVENTORY · M MAP · G GRENADE · Q QUICK HEAL · L FLASHLIGHT · ESC PAUSE</div>
    <div class="settings-panel">
      <div class="set-row"><label>MUSIC</label><input type="range" min="0" max="1" step="0.01" data-set="musicVolume" /><output data-out="musicVolume">60%</output></div>
      <div class="set-row"><label>SFX</label><input type="range" min="0" max="1" step="0.01" data-set="sfxVolume" /><output data-out="sfxVolume">85%</output></div>
      <div class="set-row"><label>SENSITIVITY</label><input type="range" min="0.3" max="2.5" step="0.05" data-set="sensitivity" /><output data-out="sensitivity">1.00</output></div>
      <div class="set-row"><label>QUALITY</label><div class="seg">
        <button class="btn small" data-act="quality" data-id="low">LOW</button>
        <button class="btn small" data-act="quality" data-id="medium">MEDIUM</button>
        <button class="btn small" data-act="quality" data-id="high">HIGH</button>
      </div></div>
      <div class="set-row"><label>INVERT Y-AXIS</label><input type="checkbox" data-check="invertY" /></div>
      <div class="set-row"><label>REDUCED MOTION</label><input type="checkbox" data-check="reducedMotion" /></div>
      <div class="set-row"><label>FLASHLIGHT ON BY DEFAULT</label><input type="checkbox" data-check="flashlight" /></div>
      <div class="set-row"><label>SOUND</label><button class="btn small" data-act="mute" data-muted="0">Sound: On</button></div>
    </div>
  </div>
</div>

<div class="screen pause">
  <div class="panel">
    <h2>PAUSED</h2>
    <p class="muted">The rain keeps falling. The infected never wait.</p>
    <div class="panel-actions">
      <button class="btn big" data-act="resume">RESUME</button>
      <button class="btn big ghost" data-act="close">INVENTORY</button>
      <button class="btn big ghost" data-act="settings">SETTINGS</button>
      <button class="btn big ghost" data-act="title">SAVE & RETURN TO TITLE</button>
    </div>
    <div class="settings-panel"></div>
  </div>
</div>

<div class="screen inventory">
  <div class="panel wide">
    <div class="panel-head"><h2>INVENTORY</h2><div class="money">$ <span class="inv-money">0</span></div><button class="btn small ghost" data-act="close">CLOSE (TAB)</button></div>
    <div class="inv-grid">
      <section><h3>WEAPONS</h3><div class="inv-weapons"></div></section>
      <section><h3>THROWABLES</h3><div class="inv-throw"></div><h3>AMMUNITION</h3><div class="inv-ammo"></div></section>
      <section><h3>SUPPLIES</h3><div class="inv-items"></div><h3>SALVAGE</h3><div class="inv-res"></div></section>
    </div>
  </div>
</div>

<div class="screen shop">
  <div class="panel wide">
    <div class="panel-head">
      <div><h2 class="shop-name">ASHFALL QUARTERMASTER</h2><p class="muted shop-sub"></p></div>
      <div class="money">$ <span class="shop-money">0</span></div>
      <div class="shop-meta"><span class="shop-restock"></span><button class="btn small ghost" data-act="close">LEAVE (E)</button></div>
    </div>
    <div class="shop-body">
      <section class="shop-buy">
        <div class="tabs">
          <button class="btn small" data-act="shopTab" data-id="weapon">WEAPONS</button>
          <button class="btn small" data-act="shopTab" data-id="ammo">AMMO</button>
          <button class="btn small" data-act="shopTab" data-id="item">SUPPLIES</button>
        </div>
        <div class="shop-list"></div>
      </section>
      <section class="shop-sell-wrap"><h3>SELL</h3><div class="shop-sell"></div></section>
    </div>
  </div>
</div>

<div class="screen map">
  <div class="panel map-panel">
    <div class="panel-head"><h2>WASTELAND MAP</h2><button class="btn small ghost" data-act="close">CLOSE (M)</button></div>
    <canvas class="map-canvas"></canvas>
    <p class="muted">Explored areas are revealed. The red circle marks the Sunken Arena — the Warden's territory.</p>
  </div>
</div>

<div class="screen death">
  <div class="panel">
    <div class="eyebrow">YOU DIED</div>
    <h2>YOU FELL</h2>
    <p class="muted">The rain washes away the blood. The wastes remember every sound.</p>
    <div class="death-stats"></div>
    <div class="panel-actions">
      <button class="btn big" data-act="restart">TRY AGAIN</button>
      <button class="btn big ghost" data-act="title">RETURN TO TITLE</button>
    </div>
  </div>
</div>
`
