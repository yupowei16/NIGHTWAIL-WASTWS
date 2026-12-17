import { describe, expect, it } from 'vitest'
import { Colliders } from '../src/game/colliders'
import { Player } from '../src/game/player'
import { POI, Terrain, WORLD } from '../src/game/terrain'

describe('player movement on water', () => {
  it('walks across the lake surface without falling below the waterline', () => {
    const terrain = new Terrain()
    const player = new Player(terrain, new Colliders())
    const startX = POI.lake.x + 30
    const startZ = POI.lake.z
    player.teleport(startX, startZ)

    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(true)
    for (let i = 0; i < 60; i += 1) {
      player.update(1 / 60, { x: 0, y: 1 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
    }

    expect(player.pos.z).toBeLessThan(startZ - 2)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(true)
  })

  it('can walk from the lake surface across the shoreline without getting trapped by the basin slope', () => {
    const terrain = new Terrain()
    const player = new Player(terrain, new Colliders())
    player.teleport(POI.lake.x + 60, POI.lake.z)

    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(true)
    for (let i = 0; i < 1200; i += 1) {
      player.update(1 / 60, { x: 1, y: 0 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
    }

    expect(player.pos.x).toBeGreaterThan(POI.lake.x + 100)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
  })
})
