import { AMMO_NAMES, AMMO_PACK, AMMO_PRICE, ITEMS, WEAPONS, WEAPON_ORDER, type AmmoId, type ItemId, type WeaponId } from './data'
import type { Inv } from './state'
import { addAmmo, addItem, addWeapon, itemCount, removeItem } from './state'

export type ShopId = 'city' | 'lake' | 'desert'
export type StockKind = 'weapon' | 'ammo' | 'item'
export type Stock = { kind: StockKind; id: WeaponId | AmmoId | ItemId; price: number; qty: number; discount: number }

export type TradeResult = { ok: boolean; msg: string; spent?: number }

const WEAPON_POOL: Record<ShopId, WeaponId[]> = {
  city: ['rifle', 'shotgun', 'sniper', 'machete', 'rpg', 'minigun', 'grenade', 'molotov'],
  lake: ['rifle', 'shotgun', 'machete', 'sniper', 'grenade'],
  desert: ['rifle', 'shotgun', 'sniper', 'rpg', 'minigun', 'molotov', 'grenade', 'nuke'],
}

const ITEM_POOL: Record<ShopId, ItemId[]> = {
  city: ['medkit', 'bandage', 'energy', 'grenade', 'molotov', 'nuke'],
  lake: ['medkit', 'bandage', 'energy', 'molotov'],
  desert: ['medkit', 'energy', 'grenade', 'molotov', 'nuke'],
}

const AMMO_POOL: Record<ShopId, AmmoId[]> = {
  city: ['pistol', 'rifle', 'shotgun', 'sniper', 'minigun', 'rocket'],
  lake: ['pistol', 'rifle', 'shotgun', 'sniper'],
  desert: ['rifle', 'shotgun', 'sniper', 'rocket', 'minigun'],
}

function pick<T>(arr: T[], n: number): T[] {
  const copy = arr.slice()
  const out: T[] = []
  while (out.length < n && copy.length > 0) out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0])
  return out
}

/** 商店：隨機庫存、定時補貨、買賣與金錢驗證。 */
export class Shops {
  readonly stock = new Map<ShopId, Stock[]>()
  restockIn = 75
  private gen = 0

  constructor() {
    this.refreshAll()
  }

  get generation(): number {
    return this.gen
  }

  refreshAll(): void {
    for (const id of ['city', 'lake', 'desert'] as ShopId[]) this.refresh(id)
    this.restockIn = 75
  }

  refresh(shop: ShopId): void {
    const list: Stock[] = []
    for (const w of pick(WEAPON_POOL[shop], shop === 'city' ? 5 : 4)) {
      if (w === 'nuke') {
        list.push({ kind: 'weapon', id: w, price: WEAPONS[w].price, qty: 1, discount: 0 })
        continue
      }
      list.push({ kind: 'weapon', id: w, price: Math.round(WEAPONS[w].price * (0.95 + Math.random() * 0.2)), qty: 1, discount: 0 })
    }
    for (const a of AMMO_POOL[shop]) {
      const price = Math.max(1, Math.round(AMMO_PRICE[a] * (0.9 + Math.random() * 0.25)))
      list.push({ kind: 'ammo', id: a, price, qty: 999, discount: 0 })
    }
    for (const it of pick(ITEM_POOL[shop], 5)) {
      const price = Math.max(1, Math.round(ITEMS[it].price * (0.9 + Math.random() * 0.25)))
      list.push({ kind: 'item', id: it, price, qty: it === 'nuke' ? 1 : 6, discount: 0 })
    }
    // 每日特價
    const idx = Math.floor(Math.random() * list.length)
    if (list[idx]) {
      list[idx].discount = 0.3
      list[idx].price = Math.round(list[idx].price * 0.7)
    }
    this.stock.set(shop, list)
    this.gen += 1
  }

  tick(dt: number): boolean {
    this.restockIn -= dt
    if (this.restockIn <= 0) {
      this.refreshAll()
      return true
    }
    return false
  }

  buyWeapon(inv: Inv, id: WeaponId): TradeResult {
    const s = this.find(id)
    if (!s || s.kind !== 'weapon') return { ok: false, msg: '這間店沒有這把武器。' }
    if (s.qty <= 0) return { ok: false, msg: '已售完，等下一批貨。' }
    if (inv.weapons.includes(id)) return { ok: false, msg: '你已經擁有這把武器了。' }
    if (inv.money < s.price) return { ok: false, msg: `金錢不足，還差 $${s.price - inv.money}。` }
    inv.money -= s.price
    s.qty -= 1
    addWeapon(inv, id)
    return { ok: true, msg: `購買 ${WEAPONS[id].name}，花費 $${s.price}。`, spent: s.price }
  }

  buyAmmo(inv: Inv, id: AmmoId, packs = 1): TradeResult {
    const s = this.find(id)
    if (!s || s.kind !== 'ammo') return { ok: false, msg: '這間店沒有這種彈藥。' }
    const price = s.price * packs
    if (inv.money < price) return { ok: false, msg: `金錢不足，還差 $${price - inv.money}。` }
    const n = AMMO_PACK[id] * packs
    inv.money -= price
    const added = addAmmo(inv, id, n)
    if (added <= 0) {
      inv.money += price
      return { ok: false, msg: '彈藥已達上限。' }
    }
    return { ok: true, msg: `購買 ${AMMO_NAMES[id]} ×${added}，花費 $${price}。`, spent: price }
  }

  buyItem(inv: Inv, id: ItemId, n = 1): TradeResult {
    const s = this.find(id)
    if (!s || s.kind !== 'item') return { ok: false, msg: '這間店沒有這個物品。' }
    const price = s.price * n
    if (inv.money < price) return { ok: false, msg: `金錢不足，還差 $${price - inv.money}。` }
    if (s.qty < n) return { ok: false, msg: '庫存不夠。' }
    const added = addItem(inv, id, n)
    if (added <= 0) return { ok: false, msg: '背包已滿。' }
    inv.money -= s.price * added
    s.qty -= added
    return { ok: true, msg: `購買 ${ITEMS[id].name} ×${added}，花費 $${s.price * added}。`, spent: s.price * added }
  }

  sellWeapon(inv: Inv, id: WeaponId): TradeResult {
    if (!inv.weapons.includes(id)) return { ok: false, msg: '你沒有這把武器。' }
    if (id === 'pistol' && inv.weapons.length === 1) return { ok: false, msg: '至少得留一把武器防身。' }
    const price = WEAPONS[id].sell
    inv.weapons = inv.weapons.filter(w => w !== id)
    inv.mag[id] = 0
    if (inv.equipped === id) inv.equipped = inv.weapons[0] ?? 'pistol'
    inv.money += price
    return { ok: true, msg: `賣出 ${WEAPONS[id].name}，獲得 $${price}。`, spent: -price }
  }

  sellItem(inv: Inv, id: ItemId, n = 1): TradeResult {
    if (itemCount(inv, id) < n) return { ok: false, msg: '數量不足。' }
    if (!removeItem(inv, id, n)) return { ok: false, msg: '數量不足。' }
    const price = ITEMS[id].sell * n
    inv.money += price
    return { ok: true, msg: `賣出 ${ITEMS[id].name} ×${n}，獲得 $${price}。`, spent: -price }
  }

  find(id: WeaponId | AmmoId | ItemId): Stock | undefined {
    for (const list of this.stock.values()) {
      const s = list.find(v => v.id === id)
      if (s) return s
    }
    return undefined
  }

  list(shop: ShopId): Stock[] {
    return this.stock.get(shop) ?? []
  }

  /** 商店收購價（賣給玩家以外的回收價）。 */
  sellPriceOfWeapon(id: WeaponId): number {
    return WEAPONS[id].sell
  }
}

export const SHOP_IDS: ShopId[] = ['city', 'lake', 'desert']
export { WEAPON_ORDER }
