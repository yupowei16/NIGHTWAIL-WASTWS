/**
 * 靜態障礙：圓形（樹幹、石頭、燈桿）與軸對齊矩形（建築、貨櫃、車輛）。
 * 以空間雜湊索引，角色與殭屍只查詢所在格，成本與物件總數無關。
 */
export class Colliders {
  private readonly cell = 8
  private readonly grid = new Map<number, number[]>()
  private readonly boxGrid = new Map<number, number[]>()
  readonly xs: number[] = []
  readonly zs: number[] = []
  readonly rs: number[] = []
  readonly bxs: number[] = []
  readonly bzs: number[] = []
  readonly bhx: number[] = []
  readonly bhz: number[] = []

  private key(ix: number, iz: number): number {
    return (ix + 1024) * 8192 + (iz + 1024)
  }

  add(x: number, z: number, r: number): number {
    const id = this.xs.length
    this.xs.push(x)
    this.zs.push(z)
    this.rs.push(r)
    const m = r + 3
    const i0 = Math.floor((x - m) / this.cell)
    const i1 = Math.floor((x + m) / this.cell)
    const j0 = Math.floor((z - m) / this.cell)
    const j1 = Math.floor((z + m) / this.cell)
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

  /** Register an axis-aligned box footprint (half extents). */
  addBox(x: number, z: number, hx: number, hz: number): number {
    const id = this.bxs.length
    this.bxs.push(x)
    this.bzs.push(z)
    this.bhx.push(hx)
    this.bhz.push(hz)
    const i0 = Math.floor((x - hx - 2) / this.cell)
    const i1 = Math.floor((x + hx + 2) / this.cell)
    const j0 = Math.floor((z - hz - 2) / this.cell)
    const j1 = Math.floor((z + hz + 2) / this.cell)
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

  /** Push a circle at (x, z) out of every overlapping obstacle. Returns the corrected point. */
  resolve(x: number, z: number, radius: number, out = { x: 0, z: 0, hit: false }): { x: number; z: number; hit: boolean } {
    out.x = x
    out.z = z
    out.hit = false
    const key = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))
    const list = this.grid.get(key)
    if (list) {
      for (let pass = 0; pass < 2; pass += 1) {
        for (const id of list) {
          const r = this.rs[id] + radius
          if (r <= radius) continue
          const dx = out.x - this.xs[id]
          const dz = out.z - this.zs[id]
          const d2 = dx * dx + dz * dz
          if (d2 >= r * r) continue
          const d = Math.sqrt(d2) || 1e-4
          out.x = this.xs[id] + (dx / d) * r
          out.z = this.zs[id] + (dz / d) * r
          out.hit = true
        }
      }
    }
    const boxes = this.boxGrid.get(this.key(Math.floor(out.x / this.cell), Math.floor(out.z / this.cell)))
    if (boxes) {
      for (let pass = 0; pass < 2; pass += 1) {
        for (const id of boxes) {
          const cx = this.bxs[id]
          const cz = this.bzs[id]
          const hx = this.bhx[id] + radius
          const hz = this.bhz[id] + radius
          const dx = out.x - cx
          const dz = out.z - cz
          if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue
          // Push out along the shallowest axis.
          const px = hx - Math.abs(dx)
          const pz = hz - Math.abs(dz)
          if (px < pz) out.x = cx + Math.sign(dx || 1) * hx
          else out.z = cz + Math.sign(dz || 1) * hz
          out.hit = true
        }
      }
    }
    return out
  }

  /** Is the point clear of obstacles (used by scatter and spawn placement)? */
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
        if (Math.abs(x - this.bxs[id]) < this.bhx[id] + radius && Math.abs(z - this.bzs[id]) < this.bhz[id] + radius) return false
      }
    }
    return true
  }

  /** Does a vertical bullet ray at (x,z) hit a wall between y0 and y1? Used for line of sight. */
  blockedAt(x: number, z: number, y: number, minY: number): boolean {
    if (y < minY) return false
    const boxes = this.boxGrid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)))
    if (!boxes) return false
    for (const id of boxes) if (Math.abs(x - this.bxs[id]) < this.bhx[id] && Math.abs(z - this.bzs[id]) < this.bhz[id]) return true
    return false
  }
}
