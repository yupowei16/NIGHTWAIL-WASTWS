import { describe, expect, it } from 'vitest'
import { newInv, addAmmo, addItem, addWeapon, itemCount, removeItem } from '../src/game/state'
import { Shops } from '../src/game/shop'
import { parseProgress, parseSave, defaultSave } from '../src/engine/save'
import { AMMO_CAP, AMMO_PACK, ITEMS, START_MONEY, WEAPONS } from '../src/game/data'

describe('背包與資源上限', () => {
  it('新背包有手槍、金錢與起始彈藥', () => {
    const inv = newInv()
    expect(inv.money).toBe(START_MONEY)
    expect(inv.money).toBe(2000)
    expect(inv.weapons).toEqual(['pistol'])
    expect(inv.mag.pistol).toBeGreaterThan(0)
  })

  it('彈藥不會超過容量上限', () => {
    const inv = newInv()
    const before = inv.ammo.rifle
    addAmmo(inv, 'rifle', 9999)
    expect(inv.ammo.rifle).toBe(AMMO_CAP.rifle)
    expect(inv.ammo.rifle).toBeGreaterThanOrEqual(before)
  })

  it('道具遵守最大堆疊且不能超量扣除', () => {
    const inv = newInv()
    addItem(inv, 'bandage', 999)
    expect(itemCount(inv, 'bandage')).toBe(ITEMS.bandage.max)
    expect(removeItem(inv, 'bandage', 999)).toBe(false)
    expect(itemCount(inv, 'bandage')).toBe(ITEMS.bandage.max)
    expect(removeItem(inv, 'bandage', 2)).toBe(true)
  })

  it('重複取得同一把武器會失敗', () => {
    const inv = newInv()
    expect(addWeapon(inv, 'rifle')).toBe(true)
    expect(addWeapon(inv, 'rifle')).toBe(false)
    expect(inv.weapons).toContain('rifle')
  })
})

describe('商店交易', () => {
  it('三家商店都有隨機庫存', () => {
    const shops = new Shops()
    for (const id of ['city', 'lake', 'desert'] as const) {
      const list = shops.list(id)
      expect(list.length).toBeGreaterThan(3)
      for (const s of list) expect(s.price).toBeGreaterThan(0)
    }
  })

  it('買彈藥會扣款並增加彈藥', () => {
    const shops = new Shops()
    const inv = newInv()
    inv.money = 5000
    const stock = shops.list('city').find(s => s.kind === 'ammo')!
    const before = inv.ammo[stock.id as 'pistol']
    const r = shops.buyAmmo(inv, stock.id as 'pistol')
    expect(r.ok).toBe(true)
    expect(inv.money).toBe(5000 - stock.price)
    expect(inv.ammo[stock.id as 'pistol']).toBe(before + AMMO_PACK[stock.id as 'pistol'])
  })

  it('金錢不足時交易失敗且不變動', () => {
    const shops = new Shops()
    const inv = newInv()
    inv.money = 0
    const stock = shops.list('city')[0]
    const r = stock.kind === 'weapon'
      ? shops.buyWeapon(inv, stock.id as 'rifle')
      : stock.kind === 'ammo'
        ? shops.buyAmmo(inv, stock.id as 'pistol')
        : shops.buyItem(inv, stock.id as 'bandage')
    expect(r.ok).toBe(false)
    expect(inv.money).toBe(0)
  })

  it('賣出武器可拿回金錢', () => {
    const shops = new Shops()
    const inv = newInv()
    addWeapon(inv, 'rifle')
    const money = inv.money
    const r = shops.sellWeapon(inv, 'rifle')
    expect(r.ok).toBe(true)
    expect(inv.money).toBe(money + WEAPONS.rifle.sell)
    expect(inv.weapons).not.toContain('rifle')
  })
})

describe('存檔解析', () => {
  it('損壞的存檔回傳 null 或預設值', () => {
    expect(parseProgress(null)).toBeNull()
    expect(parseProgress('not json')).toBeNull()
    expect(parseProgress('{"version":99}')).toBeNull()
    const s = parseSave('garbage')
    expect(s.quality).toBe(defaultSave().quality)
  })

  it('合法進度會夾住血量與金錢', () => {
    const p = parseProgress(JSON.stringify({ version: 1, hp: 999, money: -50, x: 12, z: 34, weapons: ['pistol', 'rifle'] }))!
    expect(p.hp).toBe(100)
    expect(p.money).toBe(0)
    expect(p.x).toBe(12)
    expect(p.weapons).toContain('rifle')
  })

  it('缺少武器時至少保留手槍', () => {
    const p = parseProgress(JSON.stringify({ version: 1, weapons: [] }))!
    expect(p.weapons).toEqual(['pistol'])
  })
})
