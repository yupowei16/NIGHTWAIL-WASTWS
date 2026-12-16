import { describe, expect, it } from 'vitest'
import { BOSS_ARENA, CITY, POI, REGION_NAMES, Terrain, WORLD } from '../src/game/terrain'
import { AMMO_CAP, AMMO_ORDER, AMMO_PRICE, BOSS, ITEMS, WEAPONS, WEAPON_ORDER, ZOMBIES } from '../src/game/data'
import { bigMapTransform, mapArrowRotation, projectBigMapPoint } from '../src/game/map'

const t = new Terrain()

describe('地形高度場', () => {
  it('覆蓋整張地圖且數值有限', () => {
    expect(t.heights.length).toBe(t.N * t.N)
    for (let i = 0; i < t.heights.length; i += 97) expect(Number.isFinite(t.heights[i])).toBe(true)
  })

  it('出生點是可站立的地面', () => {
    const h = t.heightAt(POI.spawn.x, POI.spawn.z)
    expect(h).toBeGreaterThan(WORLD.sea + 0.4)
    expect(t.walkable(POI.spawn.x, POI.spawn.z)).toBe(true)
  })

  it('各地標落在預期的生物群系', () => {
    expect(t.regionAt(POI.forest.x, POI.forest.z)).toBe('forest')
    expect(t.regionAt(POI.desert.x, POI.desert.z)).toBe('desert')
    expect(t.regionAt(POI.lake.x, POI.lake.z)).toBe('lake')
    expect(t.regionAt(POI.mountain.x, POI.mountain.z)).toBe('mountain')
    expect(t.regionAt(POI.city.x, POI.city.z)).toBe('city')
  })

  it('城市被整平到固定高度', () => {
    const h = t.heightAt(POI.city.x, POI.city.z)
    expect(Math.abs(h - CITY.y)).toBeLessThan(1)
    expect(t.urbanAt(POI.city.x, POI.city.z)).toBeGreaterThan(0.9)
  })

  it('地圖邊界是無法翻越的岩壁', () => {
    expect(t.heightAt(WORLD.half - 2, 0)).toBeGreaterThan(30)
    expect(t.heightAt(-(WORLD.half - 2), 0)).toBeGreaterThan(30)
  })

  it('湖面可步行，且水面移動使用固定海平面高度', () => {
    const x = POI.lake.x + 30
    const z = POI.lake.z
    expect(t.isWater(x, z)).toBe(true)
    expect(t.walkable(x, z)).toBe(true)
    expect(t.canStep(x, z, x + 1, z)).toBe(true)
    expect(t.surfaceAt(x, z)).toBe(WORLD.sea)
  })

  it('Boss 競技場地面平坦', () => {
    const a = t.heightAt(BOSS_ARENA.x, BOSS_ARENA.z)
    const b = t.heightAt(BOSS_ARENA.x + BOSS_ARENA.radius * 0.6, BOSS_ARENA.z)
    expect(Math.abs(a - b)).toBeLessThan(4)
  })

  it('每個群系都有中文名稱', () => {
    for (const name of Object.values(REGION_NAMES)) expect(name.length).toBeGreaterThan(0)
  })
})

describe('地圖玩家箭頭方向', () => {
  const arrowVector = (yaw: number): [number, number] => {
    const angle = mapArrowRotation(yaw)
    return [Math.sin(angle), -Math.cos(angle)]
  }

  it('yaw=0 朝北（世界 -Z），地圖箭頭朝上', () => {
    expect(arrowVector(0)[0]).toBeCloseTo(0)
    expect(arrowVector(0)[1]).toBeCloseTo(-1)
  })

  it('yaw=π/2 朝西，地圖箭頭朝左', () => {
    expect(arrowVector(Math.PI / 2)[0]).toBeCloseTo(-1)
    expect(arrowVector(Math.PI / 2)[1]).toBeCloseTo(0)
  })

  it('yaw=−π/2 朝東，地圖箭頭朝右', () => {
    expect(arrowVector(-Math.PI / 2)[0]).toBeCloseTo(1)
    expect(arrowVector(-Math.PI / 2)[1]).toBeCloseTo(0)
  })

  it('大地圖底圖填滿世界範圍，玩家與地標共用同一投影', () => {
    const transform = bigMapTransform(800, 600, 70, -20)
    const player = projectBigMapPoint(70, -20, transform)
    const northWest = projectBigMapPoint(-WORLD.half, -WORLD.half, transform)
    const southEast = projectBigMapPoint(WORLD.half, WORLD.half, transform)

    expect(player.x).toBeCloseTo(400)
    expect(player.y).toBeCloseTo(300)
    expect(northWest.x).toBeCloseTo(transform.worldX)
    expect(northWest.y).toBeCloseTo(transform.worldY)
    expect(southEast.x - northWest.x).toBeCloseTo(transform.worldSize)
    expect(southEast.y - northWest.y).toBeCloseTo(transform.worldSize)
    expect(transform.worldSize).toBeCloseTo(600)
  })
})

describe('武器與殭屍資料表', () => {
  it('十種武器欄位完整且順序一致', () => {
    expect(WEAPON_ORDER.length).toBe(10)
    for (const id of WEAPON_ORDER) {
      const w = WEAPONS[id]
      expect(w.name.length).toBeGreaterThan(0)
      expect(w.damage).toBeGreaterThan(0)
      expect(w.range).toBeGreaterThan(0)
      expect(w.price).toBeGreaterThanOrEqual(0)
      if (w.price > 0) expect(w.sell).toBeLessThan(w.price)
    }
  })

  it('核彈是最昂貴的一次性武器', () => {
    const nuke = WEAPONS.nuke
    const others = WEAPON_ORDER.filter(id => id !== 'nuke')
    expect(nuke.price).toBeGreaterThan(WEAPONS.minigun.price * 3)
    expect(nuke.price).toBeGreaterThan(WEAPONS.rpg.price * 3)
    expect(others.length).toBe(9)
    expect(ITEMS.nuke.max).toBe(1)
  })

  it('彈藥都有價格、容量與名稱', () => {
    expect(AMMO_ORDER.length).toBe(6)
    for (const id of AMMO_ORDER) {
      expect(AMMO_PRICE[id]).toBeGreaterThan(0)
      expect(AMMO_CAP[id]).toBeGreaterThan(0)
    }
  })

  it('四種殭屍各有血量與速度差異', () => {
    const types = Object.values(ZOMBIES)
    expect(types.length).toBeGreaterThanOrEqual(4)
    const hps = new Set(types.map(z => z.hp))
    expect(hps.size).toBeGreaterThan(1)
    for (const z of types) expect(z.speed).toBeGreaterThan(0)
  })

  it('Boss 血量遠高於普通殭屍', () => {
    const walker = ZOMBIES.walker
    expect(BOSS.hp).toBeGreaterThan(walker.hp * 20)
  })
})
