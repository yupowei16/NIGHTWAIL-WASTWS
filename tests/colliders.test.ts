import { describe, expect, it } from 'vitest'
import { Colliders, resolveCircleAgainstCircles } from '../src/game/colliders'
import { findSafeZombieSpawnPosition } from '../src/game/zombies'

describe('oriented prop colliders', () => {
  it('uses a rotated footprint rather than its oversized axis-aligned bounds', () => {
    const colliders = new Colliders()
    colliders.addBox(0, 0, 2, 0.2, Math.PI / 4)

    // This point is inside the enclosing AABB but well outside the rotated box.
    expect(colliders.clear(1.3, 1.3, 0.1)).toBe(true)
    expect(colliders.resolve(1, -1, 0.2).hit).toBe(true)
  })

  it('removes a disabled box from movement and clearance checks', () => {
    const colliders = new Colliders()
    const id = colliders.addBox(0, 0, 2, 0.5, Math.PI / 6)
    expect(colliders.clear(0, 0, 0.2)).toBe(false)
    colliders.disableBox(id)
    expect(colliders.clear(0, 0, 0.2)).toBe(true)
    expect(colliders.resolve(0, 0, 0.2).hit).toBe(false)
  })

  it('sweeps a fast moving zombie circle so it cannot tunnel through a narrow barrier', () => {
    const colliders = new Colliders()
    colliders.addBox(0, 0, 0.12, 3)

    const moved = colliders.moveCircle(-3, 0, 6, 0, 0.4)

    expect(moved.hit).toBe(true)
    expect(moved.x).toBeLessThan(0)
    expect(Math.abs(moved.x)).toBeGreaterThanOrEqual(0.12 + 0.4)
    expect(colliders.clear(moved.x, moved.z, 0.4)).toBe(true)
  })

  it('pushes a circle out when it starts exactly at the center of a round prop', () => {
    const colliders = new Colliders()
    colliders.add(0, 0, 1)

    const moved = colliders.resolve(0, 0, 0.4)

    expect(moved.hit).toBe(true)
    expect(colliders.clear(moved.x, moved.z, 0.4)).toBe(true)
  })

  it('relocates a zombie spawn away from an occupied prop footprint', () => {
    const colliders = new Colliders()
    colliders.addBox(0, 0, 2, 2)

    const spawn = findSafeZombieSpawnPosition(0, 0, 0.5, (x, z) => colliders.clear(x, z, 0.5), 6)

    expect(spawn).not.toBeNull()
    expect(colliders.clear(spawn!.x, spawn!.z, 0.5)).toBe(true)
  })
})

describe('actor circle separation', () => {
  it('pushes the player circle outside an overlapping zombie circle', () => {
    const result = resolveCircleAgainstCircles(0.2, 0, 0.42, [{ x: 0, z: 0, radius: 0.38 }])
    expect(result.hit).toBe(true)
    expect(Math.hypot(result.x, result.z)).toBeGreaterThanOrEqual(0.42 + 0.38)
  })

  it('leaves an already separated player and zombie unchanged', () => {
    const result = resolveCircleAgainstCircles(2, 0, 0.42, [{ x: 0, z: 0, radius: 0.38 }])
    expect(result.hit).toBe(false)
    expect(result.x).toBe(2)
    expect(result.z).toBe(0)
  })
})
