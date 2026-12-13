/** Nightwail Wastes gameplay data: weapons, ammo, items, enemies, and shop rules. */

export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'machete' | 'rpg' | 'minigun' | 'grenade' | 'molotov' | 'nuke'
export type WeaponKind = 'hitscan' | 'melee' | 'rocket' | 'throw'
export type AmmoId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'rocket' | 'minigun'
export type ItemId = 'medkit' | 'bandage' | 'energy' | 'grenade' | 'molotov' | 'nuke' | 'scrap' | 'cloth' | 'chem' | 'electronics' | 'fuel'

export type WeaponDef = {
  id: WeaponId
  name: string
  kind: WeaponKind
  /** 每發傷害（Shotgun Shells為每顆彈丸）。 */
  damage: number
  pellets: number
  /** 每秒發射數。 */
  rpm: number
  mag: number
  reload: number
  range: number
  /** 彈道散布（弧度）。 */
  spread: number
  /** 開鏡或瞄準時的散布倍率。 */
  adsSpread: number
  headMult: number
  knock: number
  /** 爆炸半徑（公尺，0 = 無）。 */
  blast: number
  auto: boolean
  zoom: number
  ammo: AmmoId | null
  price: number
  sell: number
  /** 持槍時的移動速度倍率。 */
  move: number
  desc: string
  slot: number
}

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'machete', 'rpg', 'minigun', 'grenade', 'molotov', 'nuke']

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: 'pistol', name: 'Rook Pistol', kind: 'hitscan', damage: 26, pellets: 1, rpm: 330, mag: 15, reload: 1.45, range: 90,
    spread: 0.012, adsSpread: 0.35, headMult: 2.4, knock: 1.2, blast: 0, auto: false, zoom: 1, ammo: 'pistol',
    price: 0, sell: 180, move: 1, slot: 1, desc: 'A dependable sidearm with a steady rate of fire, high headshot damage, and plentiful ammo.',
  },
  rifle: {
    id: 'rifle', name: 'Nightwail Rifle', kind: 'hitscan', damage: 32, pellets: 1, rpm: 620, mag: 30, reload: 2.1, range: 150,
    spread: 0.02, adsSpread: 0.3, headMult: 2.0, knock: 1.6, blast: 0, auto: true, zoom: 1.25, ammo: 'rifle',
    price: 1600, sell: 800, move: 0.96, slot: 2, desc: 'A full-auto workhorse for mid-range fights. Sustained fire climbs with recoil.',
  },
  shotgun: {
    id: 'shotgun', name: 'Bonebreaker Shotgun', kind: 'hitscan', damage: 15, pellets: 9, rpm: 78, mag: 6, reload: 2.9, range: 34,
    spread: 0.11, adsSpread: 0.72, headMult: 1.6, knock: 5.5, blast: 0, auto: false, zoom: 1, ammo: 'shotgun',
    price: 2100, sell: 1000, move: 0.95, slot: 3, desc: 'Devastating up close. Each blast fires nine pellets and knocks the dead back.',
  },
  sniper: {
    id: 'sniper', name: 'Longnight Marksman Rifle', kind: 'hitscan', damage: 190, pellets: 1, rpm: 48, mag: 5, reload: 3.1, range: 420,
    spread: 0.003, adsSpread: 0.05, headMult: 3.2, knock: 4, blast: 0, auto: false, zoom: 4.2, ammo: 'sniper',
    price: 3600, sell: 1700, move: 0.86, slot: 4, desc: 'Its scope can reach across the wastes. Slow to cycle, but usually lethal in one shot.',
  },
  machete: {
    id: 'machete', name: 'Trail Machete', kind: 'melee', damage: 62, pellets: 1, rpm: 105, mag: Infinity, reload: 0, range: 2.6,
    spread: 0, adsSpread: 1, headMult: 1.8, knock: 3.5, blast: 0, auto: false, zoom: 1, ammo: null,
    price: 650, sell: 300, move: 1.08, slot: 5, desc: 'Silent and inexhaustible, with a broad swing for survivors saving their ammo.',
  },
  rpg: {
    id: 'rpg', name: 'Thunderhead Rocket Launcher', kind: 'rocket', damage: 240, pellets: 1, rpm: 42, mag: 1, reload: 3.6, range: 260,
    spread: 0.004, adsSpread: 0.5, headMult: 1, knock: 14, blast: 6.5, auto: false, zoom: 1.4, ammo: 'rocket',
    price: 5200, sell: 2400, move: 0.82, slot: 6, desc: 'Deals 240 direct damage with a 6.5 m blast radius. Can hurl trees and rocks aside.',
  },
  minigun: {
    id: 'minigun', name: 'Judgment Minigun', kind: 'hitscan', damage: 17, pellets: 1, rpm: 1250, mag: 150, reload: 5.2, range: 120,
    spread: 0.035, adsSpread: 0.55, headMult: 1.5, knock: 0.7, blast: 0, auto: true, zoom: 1, ammo: 'minigun',
    price: 7200, sell: 3400, move: 0.7, slot: 7, desc: 'Fills the street with lead. Its weight slows you down, but hordes vanish fast.',
  },
  grenade: {
    id: 'grenade', name: 'Fragmentation Grenade', kind: 'throw', damage: 180, pellets: 1, rpm: 55, mag: 1, reload: 0.9, range: 34,
    spread: 0, adsSpread: 1, headMult: 1, knock: 10, blast: 5.2, auto: false, zoom: 1, ammo: null,
    price: 260, sell: 120, move: 1.05, slot: 8, desc: 'Detonates 2 seconds after impact with a 5.2 m blast radius. Clears clustered infected.',
  },
  molotov: {
    id: 'molotov', name: 'Molotov Cocktail', kind: 'throw', damage: 40, pellets: 1, rpm: 45, mag: 1, reload: 0.9, range: 28,
    spread: 0, adsSpread: 1, headMult: 1, knock: 2, blast: 4.4, auto: false, zoom: 1, ammo: null,
    price: 340, sell: 150, move: 1.05, slot: 9, desc: 'Shatters into a burning pool that scorches infected caught inside.',
  },
  nuke: {
    id: 'nuke', name: 'Tactical Nuke', kind: 'throw', damage: 2600, pellets: 1, rpm: 20, mag: 1, reload: 1.6, range: 40,
    spread: 0, adsSpread: 1, headMult: 1, knock: 30, blast: 34, auto: false, zoom: 1, ammo: null,
    price: 26000, sell: 12000, move: 0.9, slot: 0, desc: 'A one-use strategic weapon. Its 34 m blast can level a street—and wake the whole city.',
  },
}

export const AMMO_ORDER: AmmoId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'rocket', 'minigun']
export const AMMO_NAMES: Record<AmmoId, string> = {
  pistol: 'Pistol Rounds', rifle: 'Rifle Rounds', shotgun: 'Shotgun Shells', sniper: 'Sniper Rounds', rocket: 'Rockets', minigun: 'Minigun Rounds',
}
export const AMMO_PRICE: Record<AmmoId, number> = { pistol: 18, rifle: 30, shotgun: 26, sniper: 55, rocket: 240, minigun: 65 }
export const AMMO_PACK: Record<AmmoId, number> = { pistol: 24, rifle: 60, shotgun: 16, sniper: 8, rocket: 2, minigun: 200 }
export const AMMO_CAP: Record<AmmoId, number> = { pistol: 300, rifle: 600, shotgun: 160, sniper: 80, rocket: 12, minigun: 1200 }

export type ItemDef = { id: ItemId; name: string; desc: string; price: number; sell: number; max: number; use?: 'heal' | 'stamina'; amount?: number; throwable?: WeaponId }

export const ITEMS: Record<ItemId, ItemDef> = {
  medkit: { id: 'medkit', name: 'Medkit', desc: 'Restores 65 health immediately.', price: 420, sell: 180, max: 6, use: 'heal', amount: 65 },
  bandage: { id: 'bandage', name: 'Bandage', desc: 'A quick wrap that restores 25 health.', price: 140, sell: 60, max: 12, use: 'heal', amount: 25 },
  energy: { id: 'energy', name: 'Energy Drink', desc: 'Fully restores stamina and prevents exhaustion for a short time.', price: 220, sell: 90, max: 6, use: 'stamina', amount: 100 },
  grenade: { id: 'grenade', name: 'Fragmentation Grenade', desc: 'A throwable explosive.', price: 260, sell: 120, max: 8, throwable: 'grenade' },
  molotov: { id: 'molotov', name: 'Molotov Cocktail', desc: 'Leaves a lingering field of fire.', price: 340, sell: 150, max: 6, throwable: 'molotov' },
  nuke: { id: 'nuke', name: 'Tactical Nuke', desc: 'A one-use strategic weapon of catastrophic power.', price: 26000, sell: 12000, max: 1, throwable: 'nuke' },
  scrap: { id: 'scrap', name: 'Scrap', desc: 'Common salvage found throughout the city.', price: 0, sell: 18, max: 99 },
  cloth: { id: 'cloth', name: 'Cloth', desc: 'Ragged fabric that can be made into bandages.', price: 0, sell: 12, max: 99 },
  chem: { id: 'chem', name: 'Chemicals', desc: 'Ingredients for medicine and Molotov cocktails.', price: 0, sell: 30, max: 99 },
  electronics: { id: 'electronics', name: 'Electronics', desc: 'Military-grade components prized on the black market.', price: 0, sell: 45, max: 99 },
  fuel: { id: 'fuel', name: 'Fuel', desc: 'Flammable, valuable—and always a warning sign.', price: 0, sell: 22, max: 99 },
}

export const ITEM_ORDER: ItemId[] = ['medkit', 'bandage', 'energy', 'grenade', 'molotov', 'nuke', 'scrap', 'cloth', 'chem', 'electronics', 'fuel']

export type ZombieKind = 'walker' | 'runner' | 'brute' | 'bloater'
export type ZombieDef = {
  kind: ZombieKind
  name: string
  hp: number
  speed: number
  damage: number
  attackRange: number
  attackCd: number
  scale: number
  skin: string
  shirt: string
  pants: string
  eye: string
  /** 金錢與資源掉落。 */
  money: [number, number]
  /** 生成權重（依區域調整）。 */
  weight: number
  desc: string
}

export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  walker: { kind: 'walker', name: 'Drifter', hp: 110, speed: 2.4, damage: 13, attackRange: 1.9, attackCd: 1.15, scale: 1, skin: '#8a9080', shirt: '#3a3f3a', pants: '#2a2d33', eye: '#ffd24a', money: [6, 16], weight: 1, desc: 'The most common infected. Slow alone, dangerous in numbers.' },
  runner: { kind: 'runner', name: 'Runner', hp: 72, speed: 5.4, damage: 9, attackRange: 1.7, attackCd: 0.8, scale: 0.92, skin: '#9a9a86', shirt: '#5a2a2a', pants: '#2a2a2a', eye: '#ff6a3a', money: [8, 20], weight: 0.55, desc: 'Lean and fast. They will try to flank you.' },
  brute: { kind: 'brute', name: 'Brute', hp: 420, speed: 1.7, damage: 30, attackRange: 2.6, attackCd: 1.6, scale: 1.38, skin: '#7a7a6a', shirt: '#2f3532', pants: '#1e2220', eye: '#ff4a2a', money: [30, 60], weight: 0.16, desc: 'A rotting giant whose blows can send you flying.' },
  bloater: { kind: 'bloater', name: 'Bloater', hp: 150, speed: 2.1, damage: 18, attackRange: 2.0, attackCd: 1.4, scale: 1.1, skin: '#7a8a4a', shirt: '#4a5a2a', pants: '#3a3a2a', eye: '#aaff4a', money: [18, 34], weight: 0.2, desc: 'Its swollen green body bursts into acid when killed.' },
}

export type BossDef = {
  name: string
  title: string
  hp: number
  speed: number
  damage: number
  money: number
  desc: string
}

export const BOSS: BossDef = {
  name: 'The Warden of the Sunken Arena',
  title: 'Arena Overlord',
  hp: 4200,
  speed: 3.4,
  damage: 38,
  money: 4200,
  desc: 'A colossal revenant steeped in darkness. Its ground slam sends out shockwaves, its charge clears barricades, and it summons a horde when near death.',
}

export const START_MONEY = 2000
export const START_AMMO: Record<AmmoId, number> = { pistol: 72, rifle: 0, shotgun: 0, sniper: 0, rocket: 0, minigun: 0 }
export const START_ITEMS: Partial<Record<ItemId, number>> = { bandage: 3, medkit: 1, grenade: 2 }
