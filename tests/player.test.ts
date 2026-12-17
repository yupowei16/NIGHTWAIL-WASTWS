import { describe, expect, it } from 'vitest'
import { Colliders } from '../src/game/colliders'
import { Player } from '../src/game/player'
import { POI, Terrain, WORLD } from '../src/game/terrain'
import { World } from '../src/game/world'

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

  it('can walk from shore through the deep lake basin and reach the opposite side', () => {
    const terrain = new Terrain()
    const player = new Player(terrain, new Colliders())
    player.teleport(POI.lake.x + 84, POI.lake.z)

    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(false)
    let supportedWaterSteps = 0
    let unsupportedWaterSteps = 0
    for (let i = 0; i < 2400; i += 1) {
      player.update(1 / 60, { x: -1, y: 0 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
      if (terrain.isWater(player.pos.x, player.pos.z)) {
        supportedWaterSteps += 1
        if (player.pos.y < WORLD.sea || !player.grounded) unsupportedWaterSteps += 1
      }
    }

    expect(supportedWaterSteps).toBeGreaterThan(1800)
    expect(unsupportedWaterSteps).toBe(0)
    expect(player.pos.x).toBeLessThan(POI.lake.x - 100)
    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(true)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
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

  it('can enter the lake from dry land instead of getting blocked by the outer basin slope', () => {
    const terrain = new Terrain()
    const player = new Player(terrain, new Colliders())
    player.teleport(POI.lake.x + 120, POI.lake.z)

    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(false)
    for (let i = 0; i < 1200; i += 1) {
      player.update(1 / 60, { x: -1, y: 0 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
    }

    expect(player.pos.x).toBeLessThan(POI.lake.x + 60)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
  })

  it('can enter from the steep northeast shoreline before reaching the waterline', () => {
    const terrain = new Terrain()
    const player = new Player(terrain, new Colliders())
    player.teleport(POI.lake.x + 120, POI.lake.z - 70)

    expect(terrain.isWater(player.pos.x, player.pos.z)).toBe(false)
    for (let i = 0; i < 1200; i += 1) {
      player.update(1 / 60, { x: -1, y: 0 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
    }

    expect(player.pos.x).toBeLessThan(POI.lake.x + 60)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
  })

  it('can enter the lake with the actual world obstacle colliders installed', () => {
    const world = new World()
    const previousDocument = globalThis.document
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => ({
            createRadialGradient: () => ({ addColorStop: () => {} }),
            fillRect: () => {},
          }),
        }),
      },
    })
    try {
      world.build()
    } finally {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: previousDocument })
    }
    const player = new Player(world.terrain, world.colliders)
    player.teleport(POI.lake.x + 120, POI.lake.z)

    for (let i = 0; i < 1200; i += 1) {
      player.update(1 / 60, { x: -1, y: 0 }, 0, { sprint: false, jump: false, weaponMove: 1, canSprint: false })
    }

    expect(player.pos.x).toBeLessThan(POI.lake.x + 60)
    expect(player.pos.y).toBeGreaterThanOrEqual(WORLD.sea)
    expect(player.grounded).toBe(true)
  })
})
