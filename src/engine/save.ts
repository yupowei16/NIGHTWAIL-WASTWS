import type { AmmoId, ItemId, WeaponId } from '../game/data'

export type Quality = 'low' | 'medium' | 'high'

export type SaveData = {
  version: 2
  musicVolume: number
  sfxVolume: number
  muted: boolean
  sensitivity: number
  invertY: boolean
  quality: Quality
  reducedMotion: boolean
  flashlight: boolean
  fov: number
}

export const SAVE_KEY = 'nightwail.settings'
export const PROGRESS_KEY = 'nightwail.progress.v1'

export function defaultSave(): SaveData {
  return {
    version: 2,
    musicVolume: 0.6,
    sfxVolume: 0.85,
    muted: false,
    sensitivity: 1,
    invertY: false,
    quality: 'high',
    reducedMotion: false,
    flashlight: true,
    fov: 74,
  }
}

const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)

/** 解析不可信的存檔字串為有效設定（純函式，可單元測試）。 */
export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  return {
    version: 2,
    musicVolume: clamp01(data.musicVolume, base.musicVolume),
    sfxVolume: clamp01(data.sfxVolume, base.sfxVolume),
    muted: data.muted === true,
    sensitivity: typeof data.sensitivity === 'number' && data.sensitivity >= 0.2 && data.sensitivity <= 3 ? data.sensitivity : base.sensitivity,
    invertY: data.invertY === true,
    quality: data.quality === 'low' || data.quality === 'medium' || data.quality === 'high' ? data.quality : base.quality,
    reducedMotion: data.reducedMotion === true,
    flashlight: data.flashlight !== false,
    fov: typeof data.fov === 'number' && data.fov >= 60 && data.fov <= 95 ? data.fov : base.fov,
  }
}

export class SaveStore {
  data: SaveData

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)
  }

  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // 無痕模式或空間不足：遊戲仍以記憶體設定運作。
    }
  }
}

/** 一局遊戲的進度快照。 */
export type Progress = {
  version: 1
  x: number
  z: number
  yaw: number
  pitch: number
  hp: number
  stamina: number
  money: number
  weapons: WeaponId[]
  equipped: WeaponId
  mag: Partial<Record<WeaponId, number>>
  ammo: Partial<Record<AmmoId, number>>
  items: Partial<Record<ItemId, number>>
  explored: string
  bossDefeated: boolean
  bossHp: number
  kills: number
  headshots: number
  playTime: number
  savedAt: number
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function parseProgress(raw: string | null): Progress | null {
  if (!raw) return null
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!isObj(parsed)) return null
    data = parsed
  } catch {
    return null
  }
  if (data.version !== 1) return null
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f)
  const weapons = Array.isArray(data.weapons) ? data.weapons.filter((w): w is WeaponId => typeof w === 'string') : ['pistol']
  return {
    version: 1,
    x: num(data.x, 96),
    z: num(data.z, -96),
    yaw: num(data.yaw, 0),
    pitch: num(data.pitch, 0),
    hp: Math.min(100, Math.max(1, num(data.hp, 100))),
    stamina: Math.min(100, Math.max(0, num(data.stamina, 100))),
    money: Math.max(0, num(data.money, 900)),
    weapons: (weapons.length ? weapons : ['pistol']) as WeaponId[],
    equipped: typeof data.equipped === 'string' ? (data.equipped as WeaponId) : 'pistol',
    mag: isObj(data.mag) ? (data.mag as Partial<Record<WeaponId, number>>) : {},
    ammo: isObj(data.ammo) ? (data.ammo as Partial<Record<AmmoId, number>>) : {},
    items: isObj(data.items) ? (data.items as Partial<Record<ItemId, number>>) : {},
    explored: typeof data.explored === 'string' ? data.explored : '',
    bossDefeated: data.bossDefeated === true,
    bossHp: Math.max(0, num(data.bossHp, 4200)),
    kills: Math.max(0, num(data.kills, 0)),
    headshots: Math.max(0, num(data.headshots, 0)),
    playTime: Math.max(0, num(data.playTime, 0)),
    savedAt: num(data.savedAt, Date.now()),
  }
}

/** 進度存檔：自動存檔與「繼續遊戲」。 */
export class ProgressStore {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {}

  load(): Progress | null {
    try {
      return parseProgress(this.storage?.getItem(PROGRESS_KEY) ?? null)
    } catch {
      return null
    }
  }

  save(p: Progress): void {
    try {
      this.storage?.setItem(PROGRESS_KEY, JSON.stringify(p))
    } catch {
      // 儲存空間不足時靜默失敗，遊戲照常運作。
    }
  }

  clear(): void {
    try {
      this.storage?.removeItem(PROGRESS_KEY)
    } catch {
      // ignore
    }
  }
}
