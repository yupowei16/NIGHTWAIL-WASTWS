import { describe, expect, it } from 'vitest'
import { Colliders, resolveCircleAgainstCircles } from '../src/game/colliders'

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
