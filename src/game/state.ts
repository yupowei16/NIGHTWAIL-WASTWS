import { AMMO_CAP, AMMO_ORDER, ITEMS, ITEM_ORDER, START_AMMO, START_ITEMS, START_MONEY, WEAPONS, WEAPON_ORDER, type AmmoId, type ItemId, type WeaponId } from './data'

/** 玩家可保存的進度：金錢、裝備、彈藥、背包、位置與探索紀錄。 */
export type Inv = {
  money: number
  weapons: WeaponId[]
  equipped: WeaponId
  mag: Record<WeaponId, number>
  ammo: Record<AmmoId, number>
  items: Partial<Record<ItemId, number>>
}

export function newInv(): Inv {
  const mag = {} as Record<WeaponId, number>
  for (const id of WEAPON_ORDER) mag[id] = id === 'pistol' ? 15 : 0
  return {
    money: START_MONEY,
    weapons: ['pistol'],
    equipped: 'pistol',
    mag,
    ammo: { ...START_AMMO },
    items: { ...START_ITEMS },
  }
}

export function itemCount(inv: Inv, id: ItemId): number {
  return inv.items[id] ?? 0
}

export function addItem(inv: Inv, id: ItemId, n: number): number {
  const max = ITEMS[id].max
  const before = itemCount(inv, id)
  const after = Math.min(max, before + n)
  inv.items[id] = after
  return after - before
}

export function removeItem(inv: Inv, id: ItemId, n = 1): boolean {
  const have = itemCount(inv, id)
  if (have < n) return false
  inv.items[id] = have - n
  return true
}

export function addAmmo(inv: Inv, id: AmmoId, n: number): number {
  const before = inv.ammo[id] ?? 0
  const after = Math.min(AMMO_CAP[id], before + n)
  inv.ammo[id] = after
  return after - before
}

export function addWeapon(inv: Inv, id: WeaponId): boolean {
  if (inv.weapons.includes(id)) return false
  inv.weapons.push(id)
  inv.weapons.sort((a, b) => WEAPON_ORDER.indexOf(a) - WEAPON_ORDER.indexOf(b))
  const ammo = WEAPONS[id].ammo
  inv.mag[id] = ammo ? Math.min(WEAPONS[id].mag, inv.ammo[ammo] ?? 0) : 0
  if (ammo && inv.mag[id] > 0) inv.ammo[ammo] -= inv.mag[id]
  return true
}

export function sellValue(_inv: Inv, id: WeaponId): number {
  return WEAPONS[id].sell
}

export function ownedWeapons(inv: Inv): WeaponId[] {
  return inv.weapons.slice().sort((a, b) => WEAPONS[a].slot - WEAPONS[b].slot)
}

export function sellableItems(inv: Inv): { id: ItemId; n: number; value: number }[] {
  return ITEM_ORDER.filter(id => ITEMS[id].price === 0 && itemCount(inv, id) > 0).map(id => ({ id, n: itemCount(inv, id), value: ITEMS[id].sell }))
}

export function ammoSummary(inv: Inv): { id: AmmoId; n: number }[] {
  return AMMO_ORDER.map(id => ({ id, n: inv.ammo[id] ?? 0 }))
}
