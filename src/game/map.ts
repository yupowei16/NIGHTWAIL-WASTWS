import type { Terrain } from './terrain'
import { WORLD, POI, BOSS_ARENA } from './terrain'
import type { Landmark } from './world'

const SIZE = 256
const GRID = 128

/** 玩家地圖箭頭的旋轉：北向上底圖下，yaw=0 朝北（世界 -Z）。 */
export function mapArrowRotation(yaw: number): number {
  return -yaw
}

export type BigMapTransform = Readonly<{
  scale: number
  offsetX: number
  offsetY: number
  worldX: number
  worldY: number
  worldSize: number
}>

/** One world-to-screen transform shared by terrain, fog, borders and map markers. */
export function bigMapTransform(w: number, h: number, px: number, pz: number): BigMapTransform {
  const span = WORLD.half * 2
  const scale = Math.min(w, h) / span
  const offsetX = w / 2 - px * scale
  const offsetY = h / 2 - pz * scale
  return {
    scale,
    offsetX,
    offsetY,
    worldX: offsetX - WORLD.half * scale,
    worldY: offsetY - WORLD.half * scale,
    worldSize: span * scale,
  }
}

export function projectBigMapPoint(x: number, z: number, transform: BigMapTransform): { x: number; y: number } {
  return { x: x * transform.scale + transform.offsetX, y: z * transform.scale + transform.offsetY }
}

/** 世界地圖：預先烘焙地形色圖、探索迷霧、小地圖與大地圖繪製。 */
export class GameMap {
  readonly base: HTMLCanvasElement
  private explored = new Uint8Array(GRID * GRID)
  private fog: HTMLCanvasElement
  private markT = 0

  constructor(private readonly terrain: Terrain) {
    this.base = document.createElement('canvas')
    this.base.width = SIZE
    this.base.height = SIZE
    this.fog = document.createElement('canvas')
    this.fog.width = GRID
    this.fog.height = GRID
    this.bake()
  }

  private bake(): void {
    const ctx = this.base.getContext('2d')!
    const img = ctx.createImageData(SIZE, SIZE)
    const span = WORLD.half * 2
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const wx = -WORLD.half + (x / SIZE) * span
        const wz = -WORLD.half + (y / SIZE) * span
        const h = this.terrain.heightAt(wx, wz)
        const reg = this.terrain.regionAt(wx, wz)
        const urban = this.terrain.urbanAt(wx, wz)
        let r = 30, g = 42, b = 34
        if (h < WORLD.sea) {
          r = 16; g = 34; b = 52
        } else if (urban > 0.35) {
          const road = Math.abs(((wx + POI.city.x) % 18 + 18) % 18 - 9) < 2.4 || Math.abs(((wz + POI.city.z) % 18 + 18) % 18 - 9) < 2.4
          if (road) {
            r = 52; g = 54; b = 56
          } else {
            r = 36 + Math.min(20, h * 2); g = 38 + Math.min(20, h * 2); b = 40 + Math.min(20, h * 2)
          }
        } else if (reg === 'desert') {
          r = 96; g = 82; b = 56
        } else if (reg === 'mountain') {
          const snow = h > 46
          r = snow ? 120 : 64; g = snow ? 126 : 64; b = snow ? 132 : 70
        } else if (reg === 'hills') {
          r = 46; g = 52; b = 36
        } else if (reg === 'forest') {
          r = 24; g = 42; b = 26
        } else if (reg === 'lake') {
          r = h < WORLD.sea ? 16 : 30; g = h < WORLD.sea ? 34 : 48; b = h < WORLD.sea ? 52 : 40
        } else {
          r = 40; g = 54; b = 34
        }
        const shade = Math.max(0.55, Math.min(1.35, 0.85 + (h - 8) / 90))
        const i = (y * SIZE + x) * 4
        img.data[i] = Math.min(255, r * shade)
        img.data[i + 1] = Math.min(255, g * shade)
        img.data[i + 2] = Math.min(255, b * shade)
        img.data[i + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    // 競技場標記
    const ax = ((BOSS_ARENA.x + WORLD.half) / (WORLD.half * 2)) * SIZE
    const ay = ((BOSS_ARENA.z + WORLD.half) / (WORLD.half * 2)) * SIZE
    ctx.strokeStyle = 'rgba(180,70,50,0.85)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(ax, ay, (BOSS_ARENA.radius / (WORLD.half * 2)) * SIZE, 0, Math.PI * 2)
    ctx.stroke()
  }

  markExplored(x: number, z: number, radius = 26): void {
    const cell = (WORLD.half * 2) / GRID
    const cx = Math.floor((x + WORLD.half) / cell)
    const cz = Math.floor((z + WORLD.half) / cell)
    const r = Math.ceil(radius / cell)
    for (let dz = -r; dz <= r; dz += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dz * dz > r * r) continue
        const gx = cx + dx
        const gz = cz + dz
        if (gx < 0 || gz < 0 || gx >= GRID || gz >= GRID) continue
        if (this.explored[gz * GRID + gx] === 1) continue
        this.explored[gz * GRID + gx] = 1
      }
    }
  }

  exploredAt(x: number, z: number): boolean {
    const cell = (WORLD.half * 2) / GRID
    const gx = Math.floor((x + WORLD.half) / cell)
    const gz = Math.floor((z + WORLD.half) / cell)
    if (gx < 0 || gz < 0 || gx >= GRID || gz >= GRID) return false
    return this.explored[gz * GRID + gx] === 1
  }

  progress(): number {
    let n = 0
    for (let i = 0; i < this.explored.length; i += 1) n += this.explored[i]
    return n / this.explored.length
  }

  /** 圓形小地圖（北向上，玩家箭頭旋轉）。 */
  drawMini(ctx: CanvasRenderingContext2D, size: number, px: number, pz: number, yaw: number, zombies: { x: number; z: number }[], landmarks: Landmark[], bossAlive: boolean): void {
    const span = WORLD.half * 2
    const view = 170 // 顯示半徑（公尺）
    const scale = size / (view * 2)
    ctx.clearRect(0, 0, size, size)
    ctx.save()
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#0a0d12'
    ctx.fillRect(0, 0, size, size)
    const sx = ((px - view + WORLD.half) / span) * SIZE
    const sy = ((pz - view + WORLD.half) / span) * SIZE
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.base, sx, sy, (view * 2 / span) * SIZE, (view * 2 / span) * SIZE, 0, 0, size, size)
    // 探索迷霧
    ctx.globalAlpha = 0.72
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.fog, (sx / SIZE) * GRID, (sy / SIZE) * GRID, (view * 2 / span) * GRID, (view * 2 / span) * GRID, 0, 0, size, size)
    ctx.globalAlpha = 1
    const toMap = (wx: number, wz: number) => [((wx - px) * scale + size / 2), ((wz - pz) * scale + size / 2)] as const
    // 地標
    for (const l of landmarks) {
      const [x, y] = toMap(l.x, l.z)
      if (x < 0 || y < 0 || x > size || y > size) continue
      if (!this.exploredAt(l.x, l.z) && l.kind !== 'shop') continue
      ctx.fillStyle = l.kind === 'boss' ? '#d0503a' : l.kind === 'shop' ? '#e8c060' : '#7ac8e8'
      ctx.beginPath()
      ctx.arc(x, y, l.kind === 'boss' ? 4.5 : 3, 0, Math.PI * 2)
      ctx.fill()
    }
    if (bossAlive) {
      const [x, y] = toMap(BOSS_ARENA.x, BOSS_ARENA.z)
      ctx.strokeStyle = '#d0503a'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (const z of zombies) {
      const [x, y] = toMap(z.x, z.z)
      if (x < 0 || y < 0 || x > size || y > size) continue
      ctx.fillStyle = 'rgba(230,70,50,0.9)'
      ctx.fillRect(x - 1.6, y - 1.6, 3.2, 3.2)
    }
    // 玩家箭頭
    ctx.save()
    ctx.translate(size / 2, size / 2)
    ctx.rotate(mapArrowRotation(yaw))
    ctx.fillStyle = '#e8f4ff'
    ctx.beginPath()
    ctx.moveTo(0, -8)
    ctx.lineTo(5.5, 6)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5.5, 6)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    ctx.restore()
    ctx.strokeStyle = 'rgba(180,210,230,0.5)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2)
    ctx.stroke()
    // 北向標記
    ctx.fillStyle = '#cfe0ee'
    ctx.font = 'bold 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('N', size / 2, 14)
  }

  /** 全幅大地圖：顯示已探索區域、地標與玩家位置。 */
  drawBig(ctx: CanvasRenderingContext2D, w: number, h: number, px: number, pz: number, yaw: number, landmarks: Landmark[], bossAlive: boolean, zombies: { x: number; z: number }[]): void {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#07090d'
    ctx.fillRect(0, 0, w, h)
    const transform = bigMapTransform(w, h, px, pz)
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.base, transform.worldX, transform.worldY, transform.worldSize, transform.worldSize)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.fog, transform.worldX, transform.worldY, transform.worldSize, transform.worldSize)
    ctx.imageSmoothingEnabled = true
    // 世界邊界
    ctx.strokeStyle = 'rgba(120,150,170,0.35)'
    ctx.lineWidth = 2
    ctx.strokeRect(transform.worldX, transform.worldY, transform.worldSize, transform.worldSize)
    ctx.textAlign = 'center'
    for (const l of landmarks) {
      const { x, y } = projectBigMapPoint(l.x, l.z, transform)
      if (!this.exploredAt(l.x, l.z) && l.kind !== 'shop') continue
      const color = l.kind === 'boss' ? '#e05a3a' : l.kind === 'shop' ? '#f0c860' : '#8ad0f0'
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, l.kind === 'boss' ? 6 : 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = '12px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(230,240,250,0.9)'
      ctx.fillText(l.name, x, y - 9)
    }
    if (bossAlive) {
      const { x, y } = projectBigMapPoint(BOSS_ARENA.x, BOSS_ARENA.z, transform)
      ctx.strokeStyle = '#e05a3a'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, BOSS_ARENA.radius * transform.scale, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (const z of zombies) {
      const { x, y } = projectBigMapPoint(z.x, z.z, transform)
      if (!this.exploredAt(z.x, z.z)) continue
      ctx.fillStyle = 'rgba(230,70,50,0.85)'
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
    }
    const { x, y } = projectBigMapPoint(px, pz, transform)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(mapArrowRotation(yaw))
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(0, -10)
    ctx.lineTo(7, 8)
    ctx.lineTo(0, 4)
    ctx.lineTo(-7, 8)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    // 圖例
    ctx.textAlign = 'left'
    ctx.font = '12px system-ui, sans-serif'
    ctx.fillStyle = '#f0c860'
    ctx.fillText('● Outpost', 16, h - 44)
    ctx.fillStyle = '#8ad0f0'
    ctx.fillText('● Landmark', 16, h - 26)
    ctx.fillStyle = '#e05a3a'
    ctx.fillText('● Boss', 16, h - 8)
    ctx.fillStyle = 'rgba(230,240,250,0.75)'
    ctx.textAlign = 'right'
    ctx.fillText(`EXPLORED ${Math.round(this.progress() * 100)}%`, w - 16, h - 8)
  }

  /** 每 0.4 秒標記一次探索範圍（避免每幀寫入）。 */
  tickMark(dt: number, x: number, z: number): void {
    this.markT -= dt
    if (this.markT <= 0) {
      this.markT = 0.4
      this.markExplored(x, z, 30)
    }
  }

  reset(): void {
    this.explored.fill(0)
  }

  serialize(): string {
    let out = ''
    for (let i = 0; i < this.explored.length; i += 8) {
      let byte = 0
      for (let b = 0; b < 8; b += 1) byte |= (this.explored[i + b] ?? 0) << b
      out += byte.toString(16).padStart(2, '0')
    }
    return out
  }

  restore(hex: string): void {
    if (!hex || hex.length < this.explored.length / 4) return
    for (let i = 0; i < this.explored.length; i += 8) {
      const byte = parseInt(hex.slice((i / 8) * 2, (i / 8) * 2 + 2), 16) || 0
      for (let b = 0; b < 8; b += 1) this.explored[i + b] = (byte >> b) & 1
    }
  }
}
