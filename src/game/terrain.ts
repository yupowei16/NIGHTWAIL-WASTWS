import { Noise2, clamp, lerp, smoothstep } from './noise'

/**
 * 夜嚎荒原的地形：一張確定性的高度場。玩家、殭屍、道具、雨水與相機都取樣同一份網格，
 * 因此畫面與碰撞永遠一致。純資料（不含 three.js 物件），可在 Node 中單元測試。
 *
 * 座標：+x 東、+z 南、+y 上。
 *   西北＝黑松林、正北＝斷脊山脈、東北＝灰燼城（廢城）、中央＝月鏡湖、
 *   西南＝霧丘、南＝荒草原、東南＝白骨沙海。
 */
export type RegionId = 'forest' | 'grass' | 'lake' | 'hills' | 'mountain' | 'city' | 'desert'
export type Vec2 = { x: number; z: number }

export const WORLD = {
  half: 340,
  res: 340,
  sea: 0,
  /** Max climbable rise per metre (≈45°). Steeper ground is a wall. */
  maxSlope: 1.0,
  wade: -0.9,
} as const

export const POI = {
  spawn: { x: 70, z: -20 },
  city: { x: 150, z: -150 },
  shopCity: { x: 118, z: -118 },
  shopLake: { x: 34, z: 18 },
  shopDesert: { x: 168, z: 128 },
  lake: { x: 0, z: 40 },
  forest: { x: -172, z: -124 },
  desert: { x: 186, z: 142 },
  hills: { x: -226, z: 58 },
  mountain: { x: -36, z: -226 },
  bossArena: { x: -74, z: -196 },
  tower: { x: -150, z: 168 },
} satisfies Record<string, Vec2>

export const REGION_NAMES: Record<RegionId, string> = {
  forest: 'Blackpine Forest',
  grass: 'Ashen Grasslands',
  lake: 'Mirror Lake',
  hills: 'The Mist Hills',
  mountain: 'Broken Spine Range',
  city: 'Ashfall City',
  desert: 'Bone Sands',
}

export const CITY = {
  /** Half-size of the flattened urban pad. */
  half: 92,
  /** Ground level of the concrete pad. */
  y: 8,
  /** Blocks per side. */
  blocks: 6,
  road: 12,
} as const

export const BOSS_ARENA = { x: POI.bossArena.x, z: POI.bossArena.z, radius: 30, y: 0 }

type PathNode = [number, number, number | null]
/** 可行走的路線（道路／山道）。null 的高度由地形取樣。 */
export const PATHS: PathNode[][] = [
  // 出生點 → 城門
  [[96, -96, null], [108, -112, null], [118, -118, null], [132, -132, null], [146, -140, null]],
  // 城西門 → 湖畔補給站
  [[62, -150, null], [30, -120, null], [10, -70, null], [26, -20, null], [34, 18, null]],
  // 補給站 → 荒草原 → 白骨沙海黑市
  [[34, 18, null], [40, 80, null], [70, 112, null], [120, 122, null], [168, 128, null]],
  // 湖西 → 霧丘 → 瞭望塔
  [[-40, 40, null], [-110, 44, null], [-170, 50, null], [-150, 168, null]],
  // 出生點 → 山脈隘口 → 廢棄競技場
  [[96, -96, null], [40, -60, null], [0, -110, null], [-40, -150, null], [-74, -196, null]],
]

export class Terrain {
  readonly N = WORLD.res + 1
  readonly step = (WORLD.half * 2) / WORLD.res
  readonly heights: Float32Array
  /** 0..1 urban membership（給鋪面、建築與重生規則用）。 */
  readonly urban: Float32Array
  /** 0..1 trail wear from the flattened paths. */
  readonly trail: Float32Array
  readonly flats: { x: number; z: number; y: number; r: number }[] = []
  private readonly n = new Noise2(20261213)
  private readonly n2 = new Noise2(4242)

  constructor() {
    const N = this.N
    this.heights = new Float32Array(N * N)
    this.urban = new Float32Array(N * N)
    this.trail = new Float32Array(N * N)
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const x = -WORLD.half + i * this.step
        const z = -WORLD.half + j * this.step
        const [h, u] = this.raw(x, z)
        this.heights[j * N + i] = h
        this.urban[j * N + i] = u
      }
    }
    // Flat pads: the urban pad, the shop clearings and the boss arena.
    const pads: { x: number; z: number; r: number; y: number; square?: boolean }[] = [
      { x: POI.city.x, z: POI.city.z, r: CITY.half + 26, y: CITY.y, square: true },
      { x: POI.shopCity.x, z: POI.shopCity.z, r: 16, y: this.heightAt(POI.shopCity.x, POI.shopCity.z) },
      { x: POI.shopLake.x, z: POI.shopLake.z, r: 16, y: this.heightAt(POI.shopLake.x, POI.shopLake.z) },
      { x: POI.shopDesert.x, z: POI.shopDesert.z, r: 16, y: this.heightAt(POI.shopDesert.x, POI.shopDesert.z) },
      { x: POI.spawn.x, z: POI.spawn.z, r: 14, y: this.heightAt(POI.spawn.x, POI.spawn.z) },
    ]
    for (const p of pads) {
      this.flats.push({ x: p.x, z: p.z, y: p.y, r: p.r })
      this.blend((x, z) => {
        const dx = Math.abs(x - p.x)
        const dz = Math.abs(z - p.z)
        const d = p.square ? Math.max(dx, dz) : Math.hypot(x - p.x, z - p.z)
        const w = 1 - smoothstep(p.r, p.r + 18, d)
        return { w, y: p.y + this.n2.get(x / 30, z / 30) * 0.2 * smoothstep(0, p.r, d) }
      })
    }
    // Boss arena: a sunken ruined ring of stone.
    const by = this.heightAt(BOSS_ARENA.x, BOSS_ARENA.z) + 0.4
    BOSS_ARENA.y = by
    this.flats.push({ x: BOSS_ARENA.x, z: BOSS_ARENA.z, y: by, r: BOSS_ARENA.radius })
    this.blend((x, z) => {
      const d = Math.hypot(x - BOSS_ARENA.x, z - BOSS_ARENA.z)
      const w = 1 - smoothstep(BOSS_ARENA.radius, BOSS_ARENA.radius + 10, d)
      return { w, y: by + this.n2.get(x / 20, z / 20) * 0.15 }
    })
    this.carvePaths()
  }

  private raw(x: number, z: number): [number, number] {
    const n = this.n
    const n2 = this.n2
    // Rolling base: gentle hills everywhere, broken up so no two areas look alike.
    let h = 3.2 + (n.fbm(x / 150, z / 150, 4) * 0.5 + 0.5) * 6 + n.ridge(x / 70, z / 70, 2) * 1.6

    // ── 斷脊山脈：north ridged cone with snowy shoulders.
    const dm = Math.hypot(x - POI.mountain.x, (z - POI.mountain.z) * 0.82)
    if (dm < 235) {
      const t = clamp(1 - dm / 235, 0, 1)
      const ridges = n.ridge(Math.atan2(z - POI.mountain.z, x - POI.mountain.x) * 5.5, dm / 34, 3) * 12 * t
      const peak = 86 * Math.pow(t, 2.3) + ridges + n.fbm(x / 50, z / 50, 3) * 4
      const k = 10
      const w = clamp(0.5 + (peak - h) / (2 * k), 0, 1)
      h = lerp(h, peak + 2, w) + k * w * (1 - w) * 0.4
    }

    // ── 霧丘：soft stacked mounds to the west.
    const dh = Math.hypot((x - POI.hills.x) * 0.85, z - POI.hills.z)
    if (dh < 190) {
      const t = 1 - smoothstep(20, 190, dh)
      h += 14 * Math.pow(t, 1.6) + n2.fbm(x / 40, z / 40, 3) * 5 * t
    }

    // ── 月鏡湖：a deep basin with an island, ringed by reeds.
    const dl = Math.hypot((x - POI.lake.x) * 1.05, z - POI.lake.z)
    if (dl < 150) {
      const t = 1 - smoothstep(30, 150, dl)
      const bed = -9 + n.fbm(x / 34, z / 34, 3) * 2.5
      const island = 6.5 * (1 - smoothstep(0, 26, Math.hypot(x - POI.lake.x + 8, z - POI.lake.z - 6)))
      h = lerp(h, bed, t * t) + island * t
    }

    // ── 白骨沙海：south-east dune sea (long asymmetric ridges).
    const dd = Math.hypot((x - POI.desert.x) * 0.9, (z - POI.desert.z) * 1.05)
    if (dd < 210) {
      const t = 1 - smoothstep(60, 210, dd)
      const dune = Math.pow(Math.abs(Math.sin(x / 26 + z / 41 + n.get(x / 60, z / 60) * 2.2)), 1.6) * 7
      h = lerp(h, 5 + dune + n2.fbm(x / 30, z / 30, 2) * 2.2, t)
    }

    // ── 黑松林：raised forested shelf with soft clearings.
    const df = Math.hypot((x - POI.forest.x) * 0.95, (z - POI.forest.z) * 0.9)
    if (df < 200) {
      const t = 1 - smoothstep(40, 200, df)
      h += t * (7 + n2.fbm(x / 45, z / 45, 3) * 5)
    }

    // ── 灰燼城：a flat concrete pad cut into the hills.
    const cdx = Math.max(Math.abs(x - POI.city.x), Math.abs(z - POI.city.z))
    const urban = 1 - smoothstep(CITY.half, CITY.half + 30, cdx)
    if (urban > 0) h = lerp(h, CITY.y + n2.get(x / 26, z / 26) * 0.25, urban)

    // Border rim: a wall of rock so nobody walks off the map.
    const edge = Math.max(Math.abs(x), Math.abs(z))
    if (edge > WORLD.half - 46) h += Math.pow((edge - (WORLD.half - 46)) / 46, 2) * 46
    return [h, urban]
  }

  private blend(fn: (x: number, z: number) => { w: number; y: number }): void {
    const N = this.N
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const x = -WORLD.half + i * this.step
        const z = -WORLD.half + j * this.step
        const { w, y } = fn(x, z)
        if (w <= 0) continue
        const k = j * N + i
        this.heights[k] = lerp(this.heights[k], y, w)
      }
    }
  }

  private carvePaths(): void {
    const resolve = (path: PathNode[]) => {
      const nodes = path.map(([x, z, y], i) => ({ x, z, y: y ?? (i === 0 || i === path.length - 1 ? this.heightAt(x, z) : NaN) }))
      const dist = [0]
      for (let i = 1; i < nodes.length; i += 1) dist.push(dist[i - 1] + Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z))
      for (let i = 1; i < nodes.length - 1; i += 1) {
        if (!Number.isNaN(nodes[i].y)) continue
        let a = i - 1
        let b = i + 1
        while (Number.isNaN(nodes[b].y)) b += 1
        nodes[i].y = lerp(nodes[a].y, nodes[b].y, (dist[i] - dist[a]) / (dist[b] - dist[a]))
        a = i
      }
      return nodes
    }
    const N = this.N
    for (const raw of PATHS) {
      const path = resolve(raw)
      for (let s = 0; s < path.length - 1; s += 1) {
        const a = path[s]
        const b = path[s + 1]
        const minX = Math.min(a.x, b.x) - 20
        const maxX = Math.max(a.x, b.x) + 20
        const minZ = Math.min(a.z, b.z) - 20
        const maxZ = Math.max(a.z, b.z) + 20
        const i0 = Math.max(0, Math.floor((minX + WORLD.half) / this.step))
        const i1 = Math.min(N - 1, Math.ceil((maxX + WORLD.half) / this.step))
        const j0 = Math.max(0, Math.floor((minZ + WORLD.half) / this.step))
        const j1 = Math.min(N - 1, Math.ceil((maxZ + WORLD.half) / this.step))
        const dx = b.x - a.x
        const dz = b.z - a.z
        const len2 = dx * dx + dz * dz
        for (let j = j0; j <= j1; j += 1) {
          for (let i = i0; i <= i1; i += 1) {
            const x = -WORLD.half + i * this.step
            const z = -WORLD.half + j * this.step
            const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1)
            const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t))
            const w = 1 - smoothstep(4.5, 12, d)
            if (w <= 0) continue
            const k = j * N + i
            const y = lerp(a.y, b.y, t)
            this.heights[k] = lerp(this.heights[k], y, w)
            this.trail[k] = Math.max(this.trail[k], 1 - smoothstep(1.4, 3.8, d + this.n2.get(x / 5, z / 5) * 1.2))
          }
        }
      }
    }
  }

  // ─── queries ─────────────────────────────────────────────────────────────

  private gridAt(arr: Float32Array, x: number, z: number): number {
    const N = this.N
    const gx = clamp((x + WORLD.half) / this.step, 0, N - 1.001)
    const gz = clamp((z + WORLD.half) / this.step, 0, N - 1.001)
    const i = Math.floor(gx)
    const j = Math.floor(gz)
    const fx = gx - i
    const fz = gz - j
    const k = j * N + i
    const a = arr[k]
    const b = arr[k + 1]
    const c = arr[k + N]
    const d = arr[k + N + 1]
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz)
  }

  heightAt(x: number, z: number): number {
    return this.gridAt(this.heights, x, z)
  }

  urbanAt(x: number, z: number): number {
    return this.gridAt(this.urban, x, z)
  }

  trailAt(x: number, z: number): number {
    return this.gridAt(this.trail, x, z)
  }

  /** Ground surface, never below the water surface (for props, camera and decals). */
  surfaceAt(x: number, z: number): number {
    return Math.max(this.heightAt(x, z), WORLD.sea)
  }

  normalAt(x: number, z: number, out = { x: 0, y: 1, z: 0 }): { x: number; y: number; z: number } {
    const e = this.step
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z)
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e)
    const len = Math.hypot(hx, 2 * e, hz)
    out.x = -hx / len
    out.y = (2 * e) / len
    out.z = -hz / len
    return out
  }

  slopeAt(x: number, z: number): number {
    const e = this.step
    const hx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e)
    const hz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e)
    return Math.hypot(hx, hz)
  }

  isWater(x: number, z: number): boolean {
    return this.heightAt(x, z) < WORLD.sea + WORLD.wade
  }

  lakeDistance(x: number, z: number): number {
    return Math.hypot(x - POI.lake.x, z - POI.lake.z)
  }

  mountainDistance(x: number, z: number): number {
    return Math.hypot(x - POI.mountain.x, z - POI.mountain.z)
  }

  cityDistance(x: number, z: number): number {
    return Math.max(Math.abs(x - POI.city.x), Math.abs(z - POI.city.z))
  }

  desertDistance(x: number, z: number): number {
    return Math.hypot((x - POI.desert.x) * 0.9, (z - POI.desert.z) * 1.05)
  }

  forestDistance(x: number, z: number): number {
    return Math.hypot((x - POI.forest.x) * 0.95, (z - POI.forest.z) * 0.9)
  }

  bossDistance(x: number, z: number): number {
    return Math.hypot(x - BOSS_ARENA.x, z - BOSS_ARENA.z)
  }

  /** Region blend weights for fog, ground colour, prop choice and zombie density. */
  weightsAt(x: number, z: number): Record<RegionId, number> {
    const city = smoothstep(CITY.half + 30, CITY.half - 20, this.cityDistance(x, z))
    const mountain = smoothstep(215, 90, this.mountainDistance(x, z))
    const forest = smoothstep(200, 70, this.forestDistance(x, z))
    const desert = smoothstep(205, 80, this.desertDistance(x, z))
    const lake = smoothstep(150, 60, this.lakeDistance(x, z))
    const hills = smoothstep(190, 70, Math.hypot((x - POI.hills.x) * 0.85, z - POI.hills.z))
    const raw: Record<RegionId, number> = { city, mountain, forest, desert, lake, hills, grass: 0.55 }
    const keys = Object.keys(raw) as RegionId[]
    const total = keys.reduce((s, k) => s + raw[k], 0)
    const out = {} as Record<RegionId, number>
    for (const k of keys) out[k] = raw[k] / Math.max(1, total)
    return out
  }

  regionAt(x: number, z: number): RegionId {
    const w = this.weightsAt(x, z)
    if (this.isWater(x, z)) return 'lake'
    let best: RegionId = 'grass'
    let bv = -1
    for (const k of Object.keys(w) as RegionId[]) if (k !== 'lake' && w[k] > bv) { bv = w[k]; best = k }
    return best
  }

  /** True when a character standing at (x, z) is on valid footing. */
  walkable(x: number, z: number): boolean {
    if (Math.abs(x) > WORLD.half - 10 || Math.abs(z) > WORLD.half - 10) return false
    if (this.isWater(x, z)) return false
    return true
  }

  /** Can a character step from a to b (short step)? Uphill steeper than maxSlope is a wall. */
  canStep(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.walkable(bx, bz)) return false
    const d = Math.hypot(bx - ax, bz - az)
    if (d < 1e-5) return true
    const rise = this.heightAt(bx, bz) - this.heightAt(ax, az)
    if (rise <= 0) return true
    const lx = ax + ((bx - ax) / d) * 0.9
    const lz = az + ((bz - az) / d) * 0.9
    const riseAhead = this.heightAt(lx, lz) - this.heightAt(ax, az)
    return riseAhead / 0.9 <= WORLD.maxSlope && rise / d <= WORLD.maxSlope * 1.4
  }
}
