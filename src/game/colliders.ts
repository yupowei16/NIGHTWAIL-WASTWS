/**
 * Static obstacles: circular trunks/rocks/poles and oriented rectangular footprints.
 * Spatial hashing keeps character and zombie queries local to nearby cells.
 */
export class Colliders {
  private readonly cell = 8
  private readonly grid = new Map<number, number[]>()
  private readonly boxGrid = new Map<number, number[]>()
  private readonly motionScratch = { x: 0, z: 0, hit: false }
  readonly xs: number[] = []
  readonly zs: number[] = []
  readonly rs: number[] = []
  readonly bxs: number[] = []
  readonly bzs: number[] = []
  readonly bhx: number[] = []
  readonly bhz: number[] = []
  readonly byaw: number[] = []
  readonly boxActive: boolean[] = []

  private key(ix: number, iz: number): number {
    return (ix + 1024) * 8192 + (iz + 1024)
  }

  add(x: number, z: number, r: number): number {
    const id = this.xs.length
    this.xs.push(x)
    this.zs.push(z)
    this.rs.push(r)
    const margin = r + this.cell
    const i0 = Math.floor((x - margin) / this.cell)
    const i1 = Math.floor((x + margin) / this.cell)
    const j0 = Math.floor((z - margin) / this.cell)
    const j1 = Math.floor((z + margin) / this.cell)
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const k = this.key(i, j)
        let list = this.grid.get(k)
        if (!list) this.grid.set(k, (list = []))
        list.push(id)
      }
    }
    return id
  }

  /** Register a box footprint using local half extents and its world-space yaw. */
  addBox(x: number, z: number, hx: number, hz: number, yaw = 0): number {
    const id = this.bxs.length
    this.bxs.push(x)
    this.bzs.push(z)
    this.bhx.push(hx)
    this.bhz.push(hz)
    this.byaw.push(yaw)
    this.boxActive.push(true)
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const ex = Math.abs(c) * hx + Math.abs(s) * hz
    const ez = Math.abs(s) * hx + Math.abs(c) * hz
    const i0 = Math.floor((x - ex - this.cell) / this.cell)
    const i1 = Math.floor((x + ex + this.cell) / this.cell)
    const j0 = Math.floor((z - ez - this.cell) / this.cell)
    const j1 = Math.floor((z + ez + this.cell) / this.cell)
    for (let i = i0; i <= i1; i += 1) {
      for (let j = j0; j <= j1; j += 1) {
        const k = this.key(i, j)
        let list = this.boxGrid.get(k)
        if (!list) this.boxGrid.set(k, (list = []))
        list.push(id)
      }
    }
    return id
  }

  disable(id: number): void {
    this.rs[id] = 0
  }

  enable(id: number, r: number): void {
    this.rs[id] = r
  }

  disableBox(id: number): void {
    this.boxActive[id] = false
  }

  /** Push a circle at (x, z) out of every overlapping obstacle. */
  resolve(x: number, z: number, radius: number, out = { x: 0, z: 0, hit: false }): { x: number; z: number; hit: boolean } {
    out.x = x
    out.z = z
    out.hit = false
    const circleList = this.grid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)))
    if (circleList) {
      for (let pass = 0; pass < 3; pass += 1) {
        for (const id of circleList) {
          const r = this.rs[id] + radius
          if (r <= radius) continue
          const dx = out.x - this.xs[id]
          const dz = out.z - this.zs[id]
          const d2 = dx * dx + dz * dz
          if (d2 >= r * r) continue
          const d = Math.sqrt(d2)
          const angle = id * 2.399963229728653
          const nx = d > 1e-5 ? dx / d : Math.cos(angle)
          const nz = d > 1e-5 ? dz / d : Math.sin(angle)
          out.x = this.xs[id] + nx * (r + 1e-3)
          out.z = this.zs[id] + nz * (r + 1e-3)
          out.hit = true
        }
      }
    }

    for (let pass = 0; pass < 3; pass += 1) {
      const boxes = this.boxGrid.get(this.key(Math.floor(out.x / this.cell), Math.floor(out.z / this.cell)))
      if (!boxes) break
      let changed = false
      for (const id of boxes) {
        if (!this.boxActive[id]) continue
        const cx = this.bxs[id]
        const cz = this.bzs[id]
        const c = Math.cos(this.byaw[id])
        const s = Math.sin(this.byaw[id])
        const dx = out.x - cx
        const dz = out.z - cz
        let lx = c * dx - s * dz
        let lz = s * dx + c * dz
        const hx = this.bhx[id]
        const hz = this.bhz[id]
        const qx = Math.max(-hx, Math.min(hx, lx))
        const qz = Math.max(-hz, Math.min(hz, lz))
        let vx = lx - qx
        let vz = lz - qz
        const d2 = vx * vx + vz * vz
        if (d2 >= radius * radius) continue
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2)
          const push = (radius - d) + 1e-3
          lx += (vx / d) * push
          lz += (vz / d) * push
        } else {
          const px = hx + radius - Math.abs(lx)
          const pz = hz + radius - Math.abs(lz)
          if (px < pz) lx = Math.sign(lx || 1) * (hx + radius + 1e-3)
          else lz = Math.sign(lz || 1) * (hz + radius + 1e-3)
        }
        out.x = cx + c * lx + s * lz
        out.z = cz - s * lx + c * lz
        out.hit = true
        changed = true
      }
      if (!changed) break
    }
    return out
  }

  /** Move a circle through short resolved steps so fast actors cannot tunnel through props. */
  moveCircle(x: number, z: number, dx: number, dz: number, radius: number, out = { x: 0, z: 0, hit: false }): { x: number; z: number; hit: boolean } {
    const distance = Math.hypot(dx, dz)
    const maxStep = Math.max(0.08, Math.min(radius * 0.5, this.cell * 0.25))
    const steps = Math.max(1, Math.ceil(distance / maxStep))
    const stepX = dx / steps
    const stepZ = dz / steps
    let currentX = x
    let currentZ = z
    let hit = false
    for (let i = 0; i < steps; i += 1) {
      const result = this.resolve(currentX + stepX, currentZ + stepZ, radius, this.motionScratch)
      currentX = result.x
      currentZ = result.z
      hit ||= result.hit
    }
    out.x = currentX
    out.z = currentZ
    out.hit = hit
    return out
  }

  /** Is a circle clear of obstacles (used by scatter and zombie spawn placement)? */
  clear(x: number, z: number, radius: number): boolean {
    const key = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))
    const list = this.grid.get(key)
    if (list) {
      for (const id of list) {
        const r = this.rs[id] + radius
        if (r <= radius) continue
        const dx = x - this.xs[id]
        const dz = z - this.zs[id]
        if (dx * dx + dz * dz < r * r) return false
      }
    }
    const boxes = this.boxGrid.get(key)
    if (boxes) {
      for (const id of boxes) {
        if (!this.boxActive[id]) continue
        const c = Math.cos(this.byaw[id])
        const s = Math.sin(this.byaw[id])
        const dx = x - this.bxs[id]
        const dz = z - this.bzs[id]
        const lx = c * dx - s * dz
        const lz = s * dx + c * dz
        const qx = Math.max(-this.bhx[id], Math.min(this.bhx[id], lx))
        const qz = Math.max(-this.bhz[id], Math.min(this.bhz[id], lz))
        const ex = lx - qx
        const ez = lz - qz
        if (ex * ex + ez * ez < radius * radius || (Math.abs(lx) < this.bhx[id] && Math.abs(lz) < this.bhz[id])) return false
      }
    }
    return true
  }

  /** Does a vertical bullet ray at (x,z) hit a wall between y0 and y1? */
  blockedAt(x: number, z: number, y: number, minY: number): boolean {
    if (y < minY) return false
    const boxes = this.boxGrid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)))
    if (!boxes) return false
    for (const id of boxes) {
      if (!this.boxActive[id]) continue
      const dx = x - this.bxs[id]
      const dz = z - this.bzs[id]
      const c = Math.cos(this.byaw[id])
      const s = Math.sin(this.byaw[id])
      const lx = c * dx - s * dz
      const lz = s * dx + c * dz
      if (Math.abs(lx) < this.bhx[id] && Math.abs(lz) < this.bhz[id]) return true
    }
    return false
  }
}

export type CircleObstacle = Readonly<{ x: number; z: number; radius: number }>

/** Separate one circle from nearby circles in the horizontal plane. */
export function resolveCircleAgainstCircles(
  x: number,
  z: number,
  radius: number,
  obstacles: readonly CircleObstacle[],
  out = { x: 0, z: 0, hit: false },
): { x: number; z: number; hit: boolean } {
  out.x = x
  out.z = z
  out.hit = false
  const maxPasses = Math.min(12, Math.max(2, obstacles.length * 2))
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let changed = false
    for (let i = 0; i < obstacles.length; i += 1) {
      const obstacle = obstacles[i]
      const min = radius + obstacle.radius
      const dx = out.x - obstacle.x
      const dz = out.z - obstacle.z
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2)
      const nx = d > 1e-5 ? dx / d : Math.cos(i * 2.399963229728653)
      const nz = d > 1e-5 ? dz / d : Math.sin(i * 2.399963229728653)
      const push = min - d + 1e-3
      out.x += nx * push
      out.z += nz * push
      out.hit = true
      changed = true
    }
    if (!changed) break
  }
  return out
}
