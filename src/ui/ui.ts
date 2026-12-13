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

const fmt = (n: number) => n.toLocaleString('zh-TW')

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
        btn.textContent = muted ? '音效：開' : '音效：關'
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
      info.innerHTML = `上次的夜晚：金錢 <b>$${fmt(stats.money)}</b> · 擊殺 <b>${fmt(stats.kills)}</b> · 探索 <b>${Math.round(stats.explored * 100)}%</b><br><span class="muted">${d.toLocaleString('zh-TW')}</span>`
    } else {
      info.innerHTML = '還沒有存檔。踏進荒原，讓雨聲蓋過你的腳步。'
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
    this.q('.chip.kills').textContent = `擊殺 ${fmt(d.kills)}`
    this.q('.chip.explore').textContent = `探索 ${Math.round(d.progress * 100)}%`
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
      mute.textContent = s.muted ? '音效：關' : '音效：開'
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
        <div class="row-side"><em>${w.kind === 'melee' ? '近戰' : w.kind === 'throw' ? '投擲' : `${inv.mag[id] ?? 0} / ${w.mag}`}</em>
        <button class="btn small" data-act="equip" data-id="${id}" ${active ? 'disabled' : ''}>${active ? '使用中' : '裝備'}</button></div>
      </div>`
    }).join('')
    const items = (Object.keys(inv.items) as ItemId[]).filter(id => itemCount(inv, id) > 0 && !ITEMS[id].throwable).map(id => {
      const it = ITEMS[id]
      return `<div class="card"><b>${it.name}</b><span>${it.desc}</span><em>×${itemCount(inv, id)}</em>
        <div class="card-actions">${it.use ? `<button class="btn small" data-act="use" data-id="${id}">使用</button>` : ''}
        <button class="btn small ghost" data-act="drop" data-id="${id}">丟棄</button></div></div>`
    }).join('')
    const throwables = (['grenade', 'molotov', 'nuke'] as ItemId[]).filter(id => itemCount(inv, id) > 0).map(id =>
      `<div class="card"><b>${ITEMS[id].name}</b><span>${ITEMS[id].desc}</span><em>×${itemCount(inv, id)}</em>
        <div class="card-actions"><button class="btn small" data-act="equip" data-id="${id}">裝備</button>
        <button class="btn small ghost" data-act="drop" data-id="${id}">丟棄</button></div></div>`).join('')
    const ammo = (Object.keys(inv.ammo) as AmmoId[]).filter(a => (inv.ammo[a] ?? 0) > 0).map(a => `<div class="ammo-row"><span>${AMMO_NAMES[a]}</span><b>${fmt(inv.ammo[a] ?? 0)}</b></div>`).join('')
    const resources = (['scrap', 'cloth', 'chem', 'electronics', 'fuel'] as ItemId[]).filter(id => itemCount(inv, id) > 0).map(id => `<span class="pill">${ITEMS[id].name} ×${itemCount(inv, id)}</span>`).join('')
    this.q('.inv-weapons').innerHTML = weapons || '<p class="muted">沒有武器。去商店買一把。</p>'
    this.q('.inv-items').innerHTML = items || '<p class="muted">沒有可用的補給品。</p>'
    this.q('.inv-throw').innerHTML = throwables
    this.q('.inv-ammo').innerHTML = ammo || '<p class="muted">沒有彈藥。</p>'
    this.q('.inv-res').innerHTML = resources || '<p class="muted">沒有材料。</p>'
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
    this.q('.shop-restock').textContent = `補貨 ${Math.ceil(v.restock)} 秒`
    this.root.querySelectorAll<HTMLElement>('[data-act="shopTab"]').forEach(el => el.classList.toggle('on', el.dataset.id === this.shopTab))
    const items = v.stock.filter(s => s.kind === this.shopTab)
    const rows = items.map(s => {
      const owned = s.kind === 'weapon' && v.inv.weapons.includes(s.id as WeaponId)
      const name = s.kind === 'weapon' ? WEAPONS[s.id as WeaponId].name : s.kind === 'ammo' ? AMMO_NAMES[s.id as AmmoId] : ITEMS[s.id as ItemId].name
      const desc = s.kind === 'weapon' ? WEAPONS[s.id as WeaponId].desc : s.kind === 'ammo' ? `一包 ${AMMO_PACK[s.id as AmmoId]} 發` : ITEMS[s.id as ItemId].desc
      const stock = s.kind === 'weapon' ? (s.qty > 0 ? '有貨' : '售完') : s.kind === 'item' ? `庫存 ${s.qty}` : '充足'
      const act = s.kind === 'weapon' ? 'buyw' : s.kind === 'ammo' ? 'buya' : 'buyi'
      const price = s.price
      return `<div class="row">
        <div class="row-main"><b>${name}${s.discount > 0 ? '<span class="tag">特價</span>' : ''}</b><span>${desc}</span></div>
        <div class="row-side"><em>$${fmt(price)}</em><small>${stock}</small>
        <button class="btn small" data-act="${act}" data-id="${s.id}" ${owned || s.qty <= 0 ? 'disabled' : ''}>${owned ? '已擁有' : '購買'}</button></div>
      </div>`
    }).join('')
    this.q('.shop-list').innerHTML = rows || '<p class="muted">這批貨賣完了，等下一批。</p>'
    const sellW = v.inv.weapons.map(id => `<div class="row"><div class="row-main"><b>${WEAPONS[id].name}</b><span>${WEAPONS[id].desc}</span></div>
      <div class="row-side"><em>+$${fmt(WEAPONS[id].sell)}</em><button class="btn small ghost" data-act="sellw" data-id="${id}">賣出</button></div></div>`).join('')
    const sellI = (Object.keys(v.inv.items) as ItemId[]).filter(id => itemCount(v.inv, id) > 0 && ITEMS[id].sell > 0 && !ITEMS[id].throwable && !ITEMS[id].use).map(id =>
      `<div class="row"><div class="row-main"><b>${ITEMS[id].name}</b><span>${ITEMS[id].desc}</span></div>
      <div class="row-side"><em>+$${fmt(ITEMS[id].sell)}</em><small>×${itemCount(v.inv, id)}</small><button class="btn small ghost" data-act="selli" data-id="${id}">賣出</button></div></div>`).join('')
    this.q('.shop-sell').innerHTML = sellW + sellI || '<p class="muted">沒有可賣的東西。</p>'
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
      <div><span>存活時間</span><b>${mins} 分 ${secs} 秒</b></div>
      <div><span>擊殺</span><b>${fmt(s.kills)}</b></div>
      <div><span>爆頭</span><b>${fmt(s.headshots)}</b></div>
      <div><span>金錢</span><b>$${fmt(s.money)}</b></div>
      <div><span>探索</span><b>${Math.round(s.explored * 100)}%</b></div>
      <div><span>守夜者</span><b>${s.boss ? '已擊敗' : '仍在競技場'}</b></div>`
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
      <div class="region-name">灰燼城</div>
      <div class="clock">深夜 01:30</div>
      <div class="weather">暴雨</div>
    </div>
    <div class="mini-wrap">
      <canvas class="minimap"></canvas>
      <div class="compass">北</div>
    </div>
  </div>
  <div class="hud-left">
    <div class="money">$ <span class="money-val">900</span></div>
    <div class="savetag">已自動存檔</div>
    <div class="chips">
      <span class="chip sprint">奔跑</span>
      <span class="chip tired">疲勞</span>
      <span class="chip kills">擊殺 0</span>
      <span class="chip explore">探索 0%</span>
    </div>
  </div>
  <div class="vitals">
    <div class="bar hp"><i></i><span class="hp-text">100</span></div>
    <div class="bar st"><i></i><span class="st-text">100</span></div>
  </div>
  <div class="weapon">
    <div class="w-name">灰鴉手槍</div>
    <div class="w-ammo-row"><span class="w-ammo">15 / 72</span><small class="w-ammo-name">手槍彈</small></div>
    <div class="slots"></div>
    <div class="reload-bar"><i></i></div>
  </div>
  <div class="crosshair"><i></i><i></i><i></i><i></i><b></b></div>
  <div class="hitmarker">✕</div>
  <div class="bossbar"><div class="boss-name">守夜者</div><div class="boss-track"><i></i></div></div>
  <div class="prompt">按 E 互動</div>
  <div class="toasts"></div>
  <div class="vignette"></div>
  <div class="lightning"></div>
  <div class="touch">
    <div class="touch-stick"><i></i></div>
    <div class="touch-look"></div>
    <button class="tbtn fire" data-touch="fire">射擊</button>
    <button class="tbtn ads" data-touch="ads">瞄準</button>
    <button class="tbtn jump" data-touch="jump">跳</button>
    <button class="tbtn reload" data-touch="reload">換彈</button>
    <button class="tbtn interact" data-touch="interact">互動</button>
    <button class="tbtn bag" data-touch="satchel">背包</button>
  </div>
</div>

<div class="screen boot">
  <img class="boot-icon" src="./favicon.png" alt="夜嚎荒原" />
  <div class="boot-title">夜嚎荒原</div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-text">正在點亮夜色…</div>
</div>

<div class="screen title">
  <div class="title-fog"></div>
  <div class="title-panel">
    <div class="eyebrow">NIGHTWAIL WASTES</div>
    <h1>夜嚎荒原</h1>
    <p class="tagline">太陽再也沒有升起。暴雨、灰燼與嚎叫填滿整座荒原。<br>沒有任務，沒有結局——只有你願意走多遠。</p>
    <div class="title-actions">
      <button class="btn big" data-act="continue">繼續遊戲</button>
      <button class="btn big ghost" data-act="new">新的夜晚</button>
      <button class="btn big ghost" data-act="settings">設定</button>
    </div>
    <div class="title-save"></div>
    <div class="hint">WASD 移動 · 滑鼠瞄準 · 左鍵射擊 · 右鍵開鏡 · R 換彈 · Shift 奔跑 · 空白跳躍<br>E 互動 · Tab 背包 · M 地圖 · G 手榴彈 · Q 快速治療 · L 手電筒 · Esc 暫停</div>
    <div class="settings-panel">
      <div class="set-row"><label>音樂</label><input type="range" min="0" max="1" step="0.01" data-set="musicVolume" /><output data-out="musicVolume">60%</output></div>
      <div class="set-row"><label>音效</label><input type="range" min="0" max="1" step="0.01" data-set="sfxVolume" /><output data-out="sfxVolume">85%</output></div>
      <div class="set-row"><label>靈敏度</label><input type="range" min="0.3" max="2.5" step="0.05" data-set="sensitivity" /><output data-out="sensitivity">1.00</output></div>
      <div class="set-row"><label>畫質</label><div class="seg">
        <button class="btn small" data-act="quality" data-id="low">低</button>
        <button class="btn small" data-act="quality" data-id="medium">中</button>
        <button class="btn small" data-act="quality" data-id="high">高</button>
      </div></div>
      <div class="set-row"><label>反向 Y 軸</label><input type="checkbox" data-check="invertY" /></div>
      <div class="set-row"><label>降低震動</label><input type="checkbox" data-check="reducedMotion" /></div>
      <div class="set-row"><label>預設開手電筒</label><input type="checkbox" data-check="flashlight" /></div>
      <div class="set-row"><label>音效開關</label><button class="btn small" data-act="mute" data-muted="0">音效：開</button></div>
    </div>
  </div>
</div>

<div class="screen pause">
  <div class="panel">
    <h2>暫停</h2>
    <p class="muted">雨還在下。殭屍不會等你。</p>
    <div class="panel-actions">
      <button class="btn big" data-act="resume">繼續</button>
      <button class="btn big ghost" data-act="close">背包</button>
      <button class="btn big ghost" data-act="settings">設定</button>
      <button class="btn big ghost" data-act="title">儲存並回標題</button>
    </div>
    <div class="settings-panel"></div>
  </div>
</div>

<div class="screen inventory">
  <div class="panel wide">
    <div class="panel-head"><h2>背包</h2><div class="money">$ <span class="inv-money">0</span></div><button class="btn small ghost" data-act="close">關閉 (Tab)</button></div>
    <div class="inv-grid">
      <section><h3>武器</h3><div class="inv-weapons"></div></section>
      <section><h3>投擲物</h3><div class="inv-throw"></div><h3>彈藥</h3><div class="inv-ammo"></div></section>
      <section><h3>補給品</h3><div class="inv-items"></div><h3>材料</h3><div class="inv-res"></div></section>
    </div>
  </div>
</div>

<div class="screen shop">
  <div class="panel wide">
    <div class="panel-head">
      <div><h2 class="shop-name">軍需站</h2><p class="muted shop-sub"></p></div>
      <div class="money">$ <span class="shop-money">0</span></div>
      <div class="shop-meta"><span class="shop-restock"></span><button class="btn small ghost" data-act="close">離開 (E)</button></div>
    </div>
    <div class="shop-body">
      <section class="shop-buy">
        <div class="tabs">
          <button class="btn small" data-act="shopTab" data-id="weapon">武器</button>
          <button class="btn small" data-act="shopTab" data-id="ammo">彈藥</button>
          <button class="btn small" data-act="shopTab" data-id="item">道具</button>
        </div>
        <div class="shop-list"></div>
      </section>
      <section class="shop-sell-wrap"><h3>賣出</h3><div class="shop-sell"></div></section>
    </div>
  </div>
</div>

<div class="screen map">
  <div class="panel map-panel">
    <div class="panel-head"><h2>荒原地圖</h2><button class="btn small ghost" data-act="close">關閉 (M)</button></div>
    <canvas class="map-canvas"></canvas>
    <p class="muted">探索過的區域會亮起。紅色圓圈是沉沒競技場——守夜者的地盤。</p>
  </div>
</div>

<div class="screen death">
  <div class="panel">
    <div class="eyebrow">YOU DIED</div>
    <h2>你倒下了</h2>
    <p class="muted">雨水沖淡了血跡。荒原記得每一個聲音。</p>
    <div class="death-stats"></div>
    <div class="panel-actions">
      <button class="btn big" data-act="restart">再來一夜</button>
      <button class="btn big ghost" data-act="title">回到標題</button>
    </div>
  </div>
</div>
`
