/** 夜嚎荒原的全部資料表：武器、彈藥、道具、殭屍與商店規則。玩家可見文字皆為繁體中文。 */

export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'machete' | 'rpg' | 'minigun' | 'grenade' | 'molotov' | 'nuke'
export type WeaponKind = 'hitscan' | 'melee' | 'rocket' | 'throw'
export type AmmoId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'rocket' | 'minigun'
export type ItemId = 'medkit' | 'bandage' | 'energy' | 'grenade' | 'molotov' | 'nuke' | 'scrap' | 'cloth' | 'chem' | 'electronics' | 'fuel'

export type WeaponDef = {
  id: WeaponId
  name: string
  kind: WeaponKind
  /** 每發傷害（散彈為每顆彈丸）。 */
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
    id: 'pistol', name: '灰鴉手槍', kind: 'hitscan', damage: 26, pellets: 1, rpm: 330, mag: 15, reload: 1.45, range: 90,
    spread: 0.012, adsSpread: 0.35, headMult: 2.4, knock: 1.2, blast: 0, auto: false, zoom: 1, ammo: 'pistol',
    price: 0, sell: 180, move: 1, slot: 1, desc: '可靠的老夥伴。射速中庸，爆頭傷害高，彈藥隨處可得。',
  },
  rifle: {
    id: 'rifle', name: '夜嚎步槍', kind: 'hitscan', damage: 32, pellets: 1, rpm: 620, mag: 30, reload: 2.1, range: 150,
    spread: 0.02, adsSpread: 0.3, headMult: 2.0, knock: 1.6, blast: 0, auto: true, zoom: 1.25, ammo: 'rifle',
    price: 1600, sell: 800, move: 0.96, slot: 2, desc: '全自動中距離主力。連射時後座力會把準心往上帶。',
  },
  shotgun: {
    id: 'shotgun', name: '碎骨散彈槍', kind: 'hitscan', damage: 15, pellets: 9, rpm: 78, mag: 6, reload: 2.9, range: 34,
    spread: 0.11, adsSpread: 0.72, headMult: 1.6, knock: 5.5, blast: 0, auto: false, zoom: 1, ammo: 'shotgun',
    price: 2100, sell: 1000, move: 0.95, slot: 3, desc: '近距離清場之王。一發九顆彈丸，能把殭屍轟得倒退。',
  },
  sniper: {
    id: 'sniper', name: '長夜狙擊槍', kind: 'hitscan', damage: 190, pellets: 1, rpm: 48, mag: 5, reload: 3.1, range: 420,
    spread: 0.003, adsSpread: 0.05, headMult: 3.2, knock: 4, blast: 0, auto: false, zoom: 4.2, ammo: 'sniper',
    price: 3600, sell: 1700, move: 0.86, slot: 4, desc: '瞄準鏡可望穿整片荒原。拉栓慢，但一槍多半能解決。',
  },
  machete: {
    id: 'machete', name: '開山刀', kind: 'melee', damage: 62, pellets: 1, rpm: 105, mag: Infinity, reload: 0, range: 2.6,
    spread: 0, adsSpread: 1, headMult: 1.8, knock: 3.5, blast: 0, auto: false, zoom: 1, ammo: null,
    price: 650, sell: 300, move: 1.08, slot: 5, desc: '無聲、無限彈藥。揮砍範圍寬，適合省彈藥的夜行者。',
  },
  rpg: {
    id: 'rpg', name: '雷鳴火箭筒', kind: 'rocket', damage: 240, pellets: 1, rpm: 42, mag: 1, reload: 3.6, range: 260,
    spread: 0.004, adsSpread: 0.5, headMult: 1, knock: 14, blast: 6.5, auto: false, zoom: 1.4, ammo: 'rocket',
    price: 5200, sell: 2400, move: 0.82, slot: 6, desc: '火箭直擊 240 傷害，爆炸半徑 6.5 公尺，能把樹木與岩石掀飛。',
  },
  minigun: {
    id: 'minigun', name: '審判加特林', kind: 'hitscan', damage: 17, pellets: 1, rpm: 1250, mag: 150, reload: 5.2, range: 120,
    spread: 0.035, adsSpread: 0.55, headMult: 1.5, knock: 0.7, blast: 0, auto: true, zoom: 1, ammo: 'minigun',
    price: 7200, sell: 3400, move: 0.7, slot: 7, desc: '彈幕覆蓋整條街。重量讓移動變慢，但殭屍潮會瞬間解體。',
  },
  grenade: {
    id: 'grenade', name: '破片手榴彈', kind: 'throw', damage: 180, pellets: 1, rpm: 55, mag: 1, reload: 0.9, range: 34,
    spread: 0, adsSpread: 1, headMult: 1, knock: 10, blast: 5.2, auto: false, zoom: 1, ammo: null,
    price: 260, sell: 120, move: 1.05, slot: 8, desc: '投擲後 2 秒引爆，爆炸半徑 5.2 公尺。可炸開成群的殭屍。',
  },
  molotov: {
    id: 'molotov', name: '燃燒瓶', kind: 'throw', damage: 40, pellets: 1, rpm: 45, mag: 1, reload: 0.9, range: 28,
    spread: 0, adsSpread: 1, headMult: 1, knock: 2, blast: 4.4, auto: false, zoom: 1, ammo: null,
    price: 340, sell: 150, move: 1.05, slot: 9, desc: '砸碎後留下燃燒地面，持續燒灼範圍內的殭屍。',
  },
  nuke: {
    id: 'nuke', name: '戰術核彈', kind: 'throw', damage: 2600, pellets: 1, rpm: 20, mag: 1, reload: 1.6, range: 40,
    spread: 0, adsSpread: 1, headMult: 1, knock: 30, blast: 34, auto: false, zoom: 1, ammo: null,
    price: 26000, sell: 12000, move: 0.9, slot: 0, desc: '一次性戰略武器。爆炸半徑 34 公尺，足以抹平整條街，也足以驚動整座城。',
  },
}

export const AMMO_ORDER: AmmoId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'rocket', 'minigun']
export const AMMO_NAMES: Record<AmmoId, string> = {
  pistol: '手槍彈', rifle: '步槍彈', shotgun: '散彈', sniper: '狙擊彈', rocket: '火箭彈', minigun: '加特林彈',
}
export const AMMO_PRICE: Record<AmmoId, number> = { pistol: 18, rifle: 30, shotgun: 26, sniper: 55, rocket: 240, minigun: 65 }
export const AMMO_PACK: Record<AmmoId, number> = { pistol: 24, rifle: 60, shotgun: 16, sniper: 8, rocket: 2, minigun: 200 }
export const AMMO_CAP: Record<AmmoId, number> = { pistol: 300, rifle: 600, shotgun: 160, sniper: 80, rocket: 12, minigun: 1200 }

export type ItemDef = { id: ItemId; name: string; desc: string; price: number; sell: number; max: number; use?: 'heal' | 'stamina'; amount?: number; throwable?: WeaponId }

export const ITEMS: Record<ItemId, ItemDef> = {
  medkit: { id: 'medkit', name: '急救包', desc: '立即恢復 65 點生命。', price: 420, sell: 180, max: 6, use: 'heal', amount: 65 },
  bandage: { id: 'bandage', name: '繃帶', desc: '快速包紮，恢復 25 點生命。', price: 140, sell: 60, max: 12, use: 'heal', amount: 25 },
  energy: { id: 'energy', name: '能量飲料', desc: '立刻補滿體力，短時間內不會疲勞。', price: 220, sell: 90, max: 6, use: 'stamina', amount: 100 },
  grenade: { id: 'grenade', name: '破片手榴彈', desc: '投擲式爆炸物。', price: 260, sell: 120, max: 8, throwable: 'grenade' },
  molotov: { id: 'molotov', name: '燃燒瓶', desc: '留下持續燃燒的火海。', price: 340, sell: 150, max: 6, throwable: 'molotov' },
  nuke: { id: 'nuke', name: '戰術核彈', desc: '一次性戰略武器，威力驚人。', price: 26000, sell: 12000, max: 1, throwable: 'nuke' },
  scrap: { id: 'scrap', name: '廢鐵', desc: '城區常見的回收材料。', price: 0, sell: 18, max: 99 },
  cloth: { id: 'cloth', name: '布料', desc: '可縫製繃帶的碎布。', price: 0, sell: 12, max: 99 },
  chem: { id: 'chem', name: '化學品', desc: '藥品與燃燒瓶的原料。', price: 0, sell: 30, max: 99 },
  electronics: { id: 'electronics', name: '電子零件', desc: '黑市搶著要的軍規零件。', price: 0, sell: 45, max: 99 },
  fuel: { id: 'fuel', name: '燃油', desc: '可燃、可賣，也能聞到危險。', price: 0, sell: 22, max: 99 },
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
  walker: { kind: 'walker', name: '遊蕩者', hp: 110, speed: 2.4, damage: 13, attackRange: 1.9, attackCd: 1.15, scale: 1, skin: '#8a9080', shirt: '#3a3f3a', pants: '#2a2d33', eye: '#ffd24a', money: [6, 16], weight: 1, desc: '最常見的殭屍，步履蹣跚但成群出現。' },
  runner: { kind: 'runner', name: '疾行者', hp: 72, speed: 5.4, damage: 9, attackRange: 1.7, attackCd: 0.8, scale: 0.92, skin: '#9a9a86', shirt: '#5a2a2a', pants: '#2a2a2a', eye: '#ff6a3a', money: [8, 20], weight: 0.55, desc: '瘦削而快速，會從側面撲上來。' },
  brute: { kind: 'brute', name: '巨屍', hp: 420, speed: 1.7, damage: 30, attackRange: 2.6, attackCd: 1.6, scale: 1.38, skin: '#7a7a6a', shirt: '#2f3532', pants: '#1e2220', eye: '#ff4a2a', money: [30, 60], weight: 0.16, desc: '腐爛的巨漢，一巴掌就能把人打飛。' },
  bloater: { kind: 'bloater', name: '爆裂者', hp: 150, speed: 2.1, damage: 18, attackRange: 2.0, attackCd: 1.4, scale: 1.1, skin: '#7a8a4a', shirt: '#4a5a2a', pants: '#3a3a2a', eye: '#aaff4a', money: [18, 34], weight: 0.2, desc: '鼓脹的綠色軀體，死亡時會爆炸並濺出酸液。' },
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
  name: '沉沒競技場的守夜者',
  title: '競技場霸主',
  hp: 4200,
  speed: 3.4,
  damage: 38,
  money: 4200,
  desc: '被夜色浸透的巨型屍王。震地會掀出衝擊波，衝撞能撞飛整排路障，瀕死時會召喚屍群。',
}

export const START_MONEY = 900
export const START_AMMO: Record<AmmoId, number> = { pistol: 72, rifle: 0, shotgun: 0, sniper: 0, rocket: 0, minigun: 0 }
export const START_ITEMS: Partial<Record<ItemId, number>> = { bandage: 3, medkit: 1, grenade: 2 }
