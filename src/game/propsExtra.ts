import * as THREE from 'three'
import { part, merge, blob, type ColorFn } from './props'
import { rng, clamp } from './noise'

/**
 * 夜嚎荒原專屬的程序化道具：松樹、廢城建築、街燈、車骸、貨櫃、沙袋、仙人掌……
 * 每個建構器回傳一個合併後的 BufferGeometry（position/normal/color），可作為單一
 * InstancedMesh 的來源；發光部件（窗戶、燈頭、霓虹）另回傳一份發光幾何。
 */

const col = (hex: string) => new THREE.Color(hex)
const mix = (a: string, b: string, t: number) => col(a).lerp(col(b), Math.min(1, Math.max(0, t)))

/** 磚牆／混凝土表面的細微斑駁，讓大面積牆體不至於死板。 */
const weather = (base: string, dark: string, seed: number): ColorFn => {
  const r = rng(seed)
  const spots = Array.from({ length: 26 }, () => r())
  return (p, n) => {
    const k = spots[Math.abs(Math.floor(p.x * 1.7 + p.y * 2.3 + p.z * 1.3)) % spots.length]
    const grime = Math.max(0, 1 - (p.y % 6) / 3) * 0.25
    return mix(base, dark, k * 0.35 + grime + (n.y > 0.7 ? 0.18 : 0))
  }
}

// ─── 黑松林 ───────────────────────────────────────────────────────────────

/** 黑松：鋸齒狀層疊針葉、帶苔的樹幹，頂端覆雪。 */
export function pineTree(seed: number, scale = 1): THREE.BufferGeometry {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  const H = (11 + r() * 6) * scale
  parts.push(part(new THREE.CylinderGeometry(0.22 * scale, 0.55 * scale, H * 0.62, 7), (p) => mix('#2b2119', '#4a382a', p.y / (H * 0.6)), [0, H * 0.31, 0]))
  const tiers = 6
  const greens = ['#1b3a2a', '#22482f', '#2c5638', '#1f4230']
  for (let i = 0; i < tiers; i += 1) {
    const t = i / (tiers - 1)
    const y = H * (0.3 + t * 0.66)
    const rad = (3.0 - t * 2.3) * scale * (0.85 + r() * 0.3)
    const h = (3.4 - t * 1.4) * scale
    const cone = new THREE.ConeGeometry(rad, h, 9, 1)
    const pos = cone.getAttribute('position')
    for (let k = 0; k < pos.count; k += 1) {
      const jx = (r() - 0.5) * 0.35 * rad
      const jz = (r() - 0.5) * 0.35 * rad
      pos.setXYZ(k, pos.getX(k) + jx, pos.getY(k) + (r() - 0.5) * 0.15 * h, pos.getZ(k) + jz)
    }
    cone.computeVertexNormals()
    const base = greens[i % greens.length]
    // 依針葉層內的相對高度著色：底部深綠，僅最上緣薄薄一層積雪。
    parts.push(part(cone, (p) => {
      const t = clamp((p.y - (y - h / 2)) / h, 0, 1)
      const green = mix('#13241b', base, 0.35 + t * 0.55)
      return t > 0.9 ? mix(green.getStyle(), '#9db1b3', (t - 0.9) / 0.1 * 0.4) : green
    }, [0, y, 0], [0, r() * 3, 0]))
  }
  // 裸露樹根
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + r()
    parts.push(part(new THREE.CylinderGeometry(0.06 * scale, 0.18 * scale, 1.6 * scale, 5), '#3a2c22', [Math.cos(a) * 0.5 * scale, 0.25, Math.sin(a) * 0.5 * scale], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]))
  }
  return merge(parts)
}

/** 斷木樁與倒木：森林中的可掩蔽小物件。 */
export function stump(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  return merge([
    part(new THREE.CylinderGeometry(0.55, 0.75, 1.2 + r(), 9), (p, n) => mix('#3b2a1e', '#6b5136', n.y > 0.5 ? 0.8 : p.y * 0.4), [0, 0.6, 0]),
    part(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 9), '#8a6a45', [0, 1.2 + r(), 0]),
  ])
}

// ─── 灰燼城 ───────────────────────────────────────────────────────────────

export type BuildingParts = { body: THREE.BufferGeometry; glow: THREE.BufferGeometry }

const windowMat = (seed: number, warm: boolean): ColorFn => {
  const r = rng(seed)
  const lit = r() > 0.35
  const c = warm ? '#ffca7a' : '#9fd8ff'
  return () => (lit ? col(c) : mix('#0d1114', '#1a2328', r()))
}

/** 共用立面：外牆、樓板腰線、窗框與發光窗。 */
function facade(w: number, d: number, floors: number, floorH: number, seed: number, wall: string, wallDark: string, warm: boolean): BuildingParts {
  const r = rng(seed)
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  const H = floors * floorH
  const wt = weather(wall, wallDark, seed)
  body.push(part(new THREE.BoxGeometry(w, H, d), wt, [0, H / 2, 0]))
  // 樓板腰線
  for (let f = 1; f < floors; f += 1) {
    body.push(part(new THREE.BoxGeometry(w + 0.5, 0.28, d + 0.5), mix(wall, '#0e1012', 0.45), [0, f * floorH, 0]))
  }
  // 屋頂女兒牆
  body.push(part(new THREE.BoxGeometry(w + 0.6, 1.0, d + 0.6), mix(wallDark, '#111416', 0.5), [0, H + 0.5, 0]))
  body.push(part(new THREE.BoxGeometry(w - 1.2, 0.1, d - 1.2), '#141618', [0, H + 0.2, 0]))
  const cols = Math.max(2, Math.floor(w / 3.2))
  const rows = Math.max(1, Math.floor(d / 3.6))
  const winW = 1.1
  const winH = 1.6
  const face = (cx: number, cz: number, yaw: number, count: number) => {
    for (let f = 0; f < floors; f += 1) {
      for (let i = 0; i < count; i += 1) {
        const t = (i + 0.5) / count - 0.5
        const along = t * (yaw % Math.PI === 0 ? w : d) * 0.92
        const y = f * floorH + floorH * 0.55
        const nx = Math.sin(yaw)
        const nz = Math.cos(yaw)
        const x = cx + Math.cos(yaw) * along + nx * 0.06
        const z = cz + Math.sin(yaw) * along + nz * 0.06
        // 凹入的窗洞
        body.push(part(new THREE.BoxGeometry(winW + 0.5, winH + 0.5, 0.4), '#0b0d0f', [x, y, z], [0, -yaw, 0]))
        // 窗面推到窗洞外緣，否則會被深色窗洞方塊擋住
        glow.push(part(new THREE.BoxGeometry(winW, winH, 0.08), windowMat(seed + f * 31 + i + count * 7, warm), [x + nx * 0.17, y, z + nz * 0.17], [0, -yaw, 0]))
        // 窗台
        body.push(part(new THREE.BoxGeometry(winW + 0.7, 0.16, 0.6), mix(wall, '#0d0f11', 0.35), [x, y - winH / 2 - 0.2, z], [0, -yaw, 0]))
        if (r() > 0.82) body.push(part(new THREE.BoxGeometry(1.0, 0.35, 0.7), '#2a2d30', [x + 0.2, y - winH / 2 - 0.5, z], [0, -yaw, 0]))
      }
    }
  }
  face(0, d / 2, 0, cols)
  face(0, -d / 2, Math.PI, cols)
  face(w / 2, 0, Math.PI / 2, rows)
  face(-w / 2, 0, -Math.PI / 2, rows)
  return { body: merge(body), glow: merge(glow) }
}

/** 公寓（含陽台、逃生梯、水塔與空調機）。 */
export function buildingApartment(seed: number): BuildingParts {
  const r = rng(seed)
  const w = 12 + Math.floor(r() * 3) * 2
  const d = 12
  const floors = 4 + Math.floor(r() * 3)
  const floorH = 3.3
  const f = facade(w, d, floors, floorH, seed, '#5b5a55', '#2e2f2c', true)
  const body = [f.body]
  const glow = [f.glow]
  const H = floors * floorH
  // 陽台
  for (let fl = 1; fl < floors; fl += 1) {
    for (const side of [-1, 1]) {
      if (r() > 0.55) continue
      const y = fl * floorH + 0.1
      body.push(part(new THREE.BoxGeometry(4.2, 0.22, 1.6), '#3d3f40', [side * (w * 0.22), y, d / 2 + 0.8]))
      body.push(part(new THREE.BoxGeometry(4.2, 0.9, 0.08), '#2a2c2e', [side * (w * 0.22), y + 0.55, d / 2 + 1.58]))
      body.push(part(new THREE.BoxGeometry(0.08, 0.9, 1.6), '#2a2c2e', [side * (w * 0.22) + 2.06, y + 0.55, d / 2 + 0.8]))
    }
  }
  // 逃生梯
  const fx = -w / 2 - 0.6
  for (let fl = 0; fl < floors; fl += 1) {
    const y = fl * floorH + 0.4
    body.push(part(new THREE.BoxGeometry(1.4, 0.12, 2.6), '#2b2d2f', [fx, y, 0]))
    body.push(part(new THREE.BoxGeometry(0.06, 1.0, 2.6), '#242628', [fx - 0.7, y + 0.55, 0]))
    if (fl < floors - 1) body.push(part(new THREE.BoxGeometry(0.16, floorH * 1.35, 0.16), '#242628', [fx, y + floorH * 0.5, 1.1], [0.5, 0, 0]))
  }
  // 屋頂水塔與空調
  body.push(part(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 12), (_p, n) => mix('#4a443c', '#6d6456', n.y * 0.5), [w * 0.25, H + 1.6, -d * 0.2]))
  for (const [x, z] of [[-w * 0.25, d * 0.2], [w * 0.1, d * 0.25], [-w * 0.1, -d * 0.3]]) body.push(part(new THREE.BoxGeometry(1.8, 0.9, 1.2), '#3a3d40', [x, H + 0.9, z]))
  // 招牌
  body.push(part(new THREE.BoxGeometry(3.2, 1.1, 0.2), '#1c1f22', [0, 3.4, d / 2 + 0.35]))
  glow.push(part(new THREE.BoxGeometry(2.8, 0.7, 0.1), '#ff5d6c', [0, 3.4, d / 2 + 0.48]))
  return { body: merge(body), glow: merge(glow) }
}

/** 辦公塔：玻璃帷幕與頂部天線。 */
export function buildingTower(seed: number): BuildingParts {
  const r = rng(seed)
  const w = 14
  const d = 14
  const floors = 9 + Math.floor(r() * 4)
  const floorH = 3.5
  const f = facade(w, d, floors, floorH, seed, '#3e4750', '#171c20', false)
  const body = [f.body]
  const glow = [f.glow]
  const H = floors * floorH
  // 垂直玻璃肋
  for (let i = 0; i < 6; i += 1) {
    const x = -w / 2 + (i + 0.5) * (w / 6)
    glow.push(part(new THREE.BoxGeometry(0.35, H * 0.96, 0.12), '#7fc8ff', [x, H / 2, d / 2 + 0.08]))
    glow.push(part(new THREE.BoxGeometry(0.35, H * 0.96, 0.12), '#7fc8ff', [-x, H / 2, -d / 2 - 0.08]))
  }
  // 頂部機房與天線
  body.push(part(new THREE.BoxGeometry(w * 0.55, 4, d * 0.55), '#2a2f34', [0, H + 2, 0]))
  body.push(part(new THREE.CylinderGeometry(0.12, 0.2, 9, 6), '#6a7076', [w * 0.2, H + 8.5, 0]))
  glow.push(part(new THREE.SphereGeometry(0.3, 8, 6), '#ff3b30', [w * 0.2, H + 13.1, 0]))
  return { body: merge(body), glow: merge(glow) }
}

/** 倉庫：鐵皮外牆、鐵捲門、通風扇與貨櫃門。 */
export function buildingWarehouse(seed: number): BuildingParts {
  const w = 24
  const d = 15
  const H = 9
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.BoxGeometry(w, H, d), weather('#5a6166', '#2c3236', seed), [0, H / 2, 0]))
  // 屋頂斜板
  body.push(part(new THREE.BoxGeometry(w + 1, 0.5, d / 2 + 1), '#2f3538', [0, H + 0.8, d / 4], [-0.12, 0, 0]))
  body.push(part(new THREE.BoxGeometry(w + 1, 0.5, d / 2 + 1), '#2f3538', [0, H + 0.8, -d / 4], [0.12, 0, 0]))
  // 波紋牆板
  for (let i = 0; i < 14; i += 1) {
    const x = -w / 2 + (i + 0.5) * (w / 14)
    body.push(part(new THREE.BoxGeometry(0.22, H - 1, 0.14), '#4a5155', [x, H / 2, d / 2 + 0.05]))
  }
  // 鐵捲門
  body.push(part(new THREE.BoxGeometry(7, 5.4, 0.3), '#22282b', [0, 2.7, d / 2 + 0.12]))
  for (let i = 0; i < 9; i += 1) body.push(part(new THREE.BoxGeometry(7, 0.12, 0.36), '#3c4448', [0, 0.6 + i * 0.6, d / 2 + 0.14]))
  glow.push(part(new THREE.BoxGeometry(1.4, 0.25, 0.1), '#ffe1a0', [0, 5.9, d / 2 + 0.2]))
  // 通風扇
  for (let i = 0; i < 3; i += 1) body.push(part(new THREE.CylinderGeometry(0.7, 0.7, 0.4, 10), '#1b1f21', [-6 + i * 6, H - 1.4, d / 2 + 0.3], [Math.PI / 2, 0, 0]))
  // 側面塗鴉板
  glow.push(part(new THREE.BoxGeometry(0.1, 2.2, 6), '#7a4dff', [-w / 2 - 0.06, 3.2, 0]))
  return { body: merge(body), glow: merge(glow) }
}

/** 街屋／店面：騎樓、遮雨棚與霓虹招牌。 */
export function buildingShophouse(seed: number): BuildingParts {
  const w = 9
  const d = 10
  const floors = 3
  const floorH = 3.4
  const f = facade(w, d, floors, floorH, seed, '#6a5a4a', '#2f2822', true)
  const body = [f.body]
  const glow = [f.glow]
  // 遮雨棚
  body.push(part(new THREE.BoxGeometry(w * 0.9, 0.18, 2.2), '#3a2c24', [0, 3.1, d / 2 + 1.0], [0.18, 0, 0]))
  for (let i = 0; i < 5; i += 1) body.push(part(new THREE.BoxGeometry(w * 0.9, 0.5, 0.06), ['#7a2f2f', '#2f5a4a', '#7a6a2f'][i % 3], [0, 2.9, d / 2 + 0.2 + i * 0.45]))
  // 霓虹
  glow.push(part(new THREE.BoxGeometry(0.16, 4.2, 0.16), '#ff3aa8', [w / 2 + 0.1, 5.4, d / 2 + 0.1]))
  glow.push(part(new THREE.BoxGeometry(4.2, 0.16, 0.16), '#ff3aa8', [w / 2 - 2.0, 7.5, d / 2 + 0.1]))
  glow.push(part(new THREE.BoxGeometry(5.0, 0.8, 0.12), '#ffe08a', [0, 3.9, d / 2 + 0.12]))
  return { body: merge(body), glow: merge(glow) }
}

/** 補給站／黑市攤位：三個商店共用的造型（依色系區分）。 */
export function shopKiosk(seed: number, accent: string): BuildingParts {
  const r = rng(seed)
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.BoxGeometry(7, 3.2, 5), weather('#4a4d4f', '#24282a', seed), [0, 1.6, 0]))
  body.push(part(new THREE.BoxGeometry(7.6, 0.3, 5.6), '#22282b', [0, 3.3, 0]))
  // 櫃台
  body.push(part(new THREE.BoxGeometry(6.2, 1.1, 0.8), '#3b3228', [0, 0.55, 2.7]))
  body.push(part(new THREE.BoxGeometry(6.4, 0.12, 1.0), '#7a6a4a', [0, 1.15, 2.7]))
  // 遮陽棚
  for (let i = 0; i < 7; i += 1) body.push(part(new THREE.BoxGeometry(0.98, 0.12, 3.2), i % 2 ? '#d8d2c4' : accent, [-3 + i, 3.9, 3.6], [0.1, 0, 0]))
  for (const x of [-3.2, 3.2]) body.push(part(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 6), '#5a5d60', [x, 1.8, 5.0]))
  // 霓虹招牌
  glow.push(part(new THREE.BoxGeometry(6.2, 0.9, 0.14), accent, [0, 3.55, 2.52]))
  glow.push(part(new THREE.BoxGeometry(0.14, 0.7, 3.6), accent, [-3.56, 2.6, 0]))
  glow.push(part(new THREE.BoxGeometry(0.14, 0.7, 3.6), accent, [3.56, 2.6, 0]))
  // 貨架上的商品箱
  for (let i = 0; i < 4; i += 1) body.push(part(new THREE.BoxGeometry(0.9, 0.7 + r() * 0.4, 0.9), ['#7a5a32', '#4a5a6a', '#6a3a32', '#3a5a3a'][i], [-2.2 + i * 1.5, 1.6, -1.4]))
  return { body: merge(body), glow: merge(glow) }
}

/** 街燈：彎臂燈桿，燈頭發光（暖白）。 */
export function streetLamp(seed: number): BuildingParts {
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.CylinderGeometry(0.12, 0.2, 7.4, 7), '#2c3033', [0, 3.7, 0]))
  body.push(part(new THREE.BoxGeometry(2.2, 0.14, 0.14), '#2c3033', [1.0, 7.35, 0]))
  body.push(part(new THREE.BoxGeometry(0.9, 0.22, 0.5), '#3a3f42', [2.0, 7.2, 0]))
  glow.push(part(new THREE.BoxGeometry(0.75, 0.08, 0.38), '#ffe2b0', [2.0, 7.06, 0]))
  body.push(part(new THREE.CylinderGeometry(0.34, 0.42, 0.5, 8), '#25292b', [0, 0.25, 0]))
  void seed
  return { body: merge(body), glow: merge(glow) }
}

/** 廢棄轎車：鏽蝕車身、破窗、塌陷輪胎。 */
export function carWreck(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const paint = ['#6a2a26', '#2a3a5a', '#4a4a42', '#5a5a30', '#2f4a3a'][Math.floor(r() * 5)]
  const rust = weather(paint, '#4a3426', seed)
  const parts: THREE.BufferGeometry[] = []
  parts.push(part(new THREE.BoxGeometry(4.3, 0.85, 1.9), rust, [0, 0.72, 0]))
  parts.push(part(new THREE.BoxGeometry(2.4, 0.75, 1.75), rust, [-0.2, 1.45, 0], [0, 0, 0.02]))
  parts.push(part(new THREE.BoxGeometry(2.3, 0.55, 1.62), '#0d1418', [-0.2, 1.42, 0], [0, 0, 0.02]))
  // 引擎蓋與行李廂
  parts.push(part(new THREE.BoxGeometry(1.3, 0.2, 1.86), rust, [1.45, 1.12, 0]))
  parts.push(part(new THREE.BoxGeometry(0.9, 0.2, 1.86), rust, [-1.75, 1.1, 0]))
  // 輪子
  for (const [x, z] of [[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]]) {
    parts.push(part(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10), '#141414', [x, r() > 0.6 ? 0.2 : 0.36, z], [Math.PI / 2, 0, 0]))
    parts.push(part(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8), '#3a3a3a', [x, 0.36, z], [Math.PI / 2, 0, 0]))
  }
  // 車燈
  parts.push(part(new THREE.BoxGeometry(0.08, 0.22, 0.42), '#8a8f7a', [2.16, 0.9, 0.6]))
  parts.push(part(new THREE.BoxGeometry(0.08, 0.22, 0.42), '#8a8f7a', [2.16, 0.9, -0.6]))
  parts.push(part(new THREE.BoxGeometry(0.08, 0.18, 0.4), '#5a1a1a', [-2.16, 0.9, 0.6]))
  return merge(parts)
}

/** 貨櫃：波紋鋼板與雙開門。 */
export function container(seed: number, color: string): THREE.BufferGeometry {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  const L = 6
  const H = 2.6
  const W = 2.4
  parts.push(part(new THREE.BoxGeometry(L, H, W), weather(color, '#1e1e1e', seed), [0, H / 2, 0]))
  for (let i = 0; i < 18; i += 1) {
    const x = -L / 2 + (i + 0.5) * (L / 18)
    parts.push(part(new THREE.BoxGeometry(0.12, H - 0.3, 0.1), mix(color, '#000000', 0.35), [x, H / 2, W / 2 + 0.02]))
    parts.push(part(new THREE.BoxGeometry(0.12, H - 0.3, 0.1), mix(color, '#000000', 0.35), [x, H / 2, -W / 2 - 0.02]))
  }
  parts.push(part(new THREE.BoxGeometry(0.14, H - 0.2, W - 0.2), mix(color, '#000000', 0.4), [L / 2 + 0.04, H / 2, 0]))
  for (const z of [-0.6, 0.6]) parts.push(part(new THREE.BoxGeometry(0.1, 0.5, 0.08), '#9a9a8a', [L / 2 + 0.12, H * 0.55, z]))
  void r
  return merge(parts)
}

/** 油桶：紅／黃／藍三色，可燃。 */
export function barrel(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const c = ['#8a2a22', '#8a7a22', '#2a4a7a', '#3a5a32'][Math.floor(r() * 4)]
  const parts: THREE.BufferGeometry[] = []
  parts.push(part(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 12), weather(c, '#2a2a2a', seed), [0, 0.58, 0]))
  for (const y of [0.25, 0.9]) parts.push(part(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), mix(c, '#000000', 0.4), [0, y, 0]))
  parts.push(part(new THREE.CylinderGeometry(0.43, 0.43, 0.06, 12), '#1c1c1c', [0, 1.16, 0]))
  parts.push(part(new THREE.BoxGeometry(0.3, 0.28, 0.05), '#d8d2b0', [0, 0.72, 0.42]))
  return merge(parts)
}

/** 木箱：板條與鐵釘。 */
export function crate(seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  parts.push(part(new THREE.BoxGeometry(1.2, 1.2, 1.2), weather('#6a4e30', '#2a1f14', seed), [0, 0.6, 0]))
  for (const y of [0.12, 0.6, 1.08]) {
    parts.push(part(new THREE.BoxGeometry(1.26, 0.12, 1.26), '#4a3520', [0, y, 0]))
  }
  for (const s of [-1, 1]) {
    parts.push(part(new THREE.BoxGeometry(0.12, 1.24, 1.26), '#4a3520', [s * 0.6, 0.6, 0]))
    parts.push(part(new THREE.BoxGeometry(1.26, 1.24, 0.12), '#4a3520', [0, 0.6, s * 0.6]))
  }
  parts.push(part(new THREE.BoxGeometry(1.28, 0.14, 0.14), '#8a8a7a', [0, 0.6, 0.63], [0, 0, 0.6]))
  return merge(parts)
}

/** 沙袋牆：交錯堆疊的沙袋，作為掩蔽。 */
export function sandbags(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  const rows = 4
  for (let row = 0; row < rows; row += 1) {
    const n = 5 - Math.floor(row / 2)
    for (let i = 0; i < n; i += 1) {
      const x = (i - (n - 1) / 2) * 0.62 + (row % 2 ? 0.2 : 0)
      parts.push(part(new THREE.SphereGeometry(0.42, 6, 4), (_p, nn) => mix('#6a6248', '#a89a78', nn.y * 0.6 + r() * 0.2), [x, 0.22 + row * 0.36, (r() - 0.5) * 0.1], [0, r(), 0], [1, 0.55, 0.62]))
    }
  }
  return merge(parts)
}

/** 鐵絲網圍籬。 */
export function chainFence(seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const L = 4
  for (const x of [-L / 2, L / 2]) parts.push(part(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), '#4a4e50', [x, 1.2, 0]))
  for (let i = 0; i < 12; i += 1) {
    parts.push(part(new THREE.BoxGeometry(L, 0.03, 0.03), '#5a5e60', [0, 0.3 + i * 0.18, 0]))
    parts.push(part(new THREE.BoxGeometry(0.03, 2.2, 0.03), '#5a5e60', [-L / 2 + (i + 0.5) * (L / 12), 1.2, 0]))
  }
  void seed
  return merge(parts)
}

/** 水泥護欄。 */
export function jerseyBarrier(seed: number): THREE.BufferGeometry {
  return merge([
    part(new THREE.BoxGeometry(2.2, 0.45, 0.9), weather('#8a867c', '#3a3832', seed), [0, 0.22, 0]),
    part(new THREE.BoxGeometry(2.2, 0.55, 0.45), '#7a766c', [0, 0.72, 0]),
  ])
}

/** 廢棄公車：可進入的掩體與地標。 */
export function busWreck(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const body = weather('#3a5a6a', '#1e2a2a', seed)
  const parts: THREE.BufferGeometry[] = []
  parts.push(part(new THREE.BoxGeometry(10, 2.6, 2.6), body, [0, 1.7, 0]))
  parts.push(part(new THREE.BoxGeometry(10.2, 0.3, 2.7), '#22303a', [0, 3.1, 0]))
  for (let i = 0; i < 6; i += 1) {
    parts.push(part(new THREE.BoxGeometry(1.3, 0.9, 0.08), '#0c1418', [-4 + i * 1.6, 2.2, 1.32]))
    parts.push(part(new THREE.BoxGeometry(1.3, 0.9, 0.08), '#0c1418', [-4 + i * 1.6, 2.2, -1.32]))
  }
  for (const [x, z] of [[3.6, 1.3], [3.6, -1.3], [-3.6, 1.3], [-3.6, -1.3]]) parts.push(part(new THREE.CylinderGeometry(0.5, 0.5, 0.32, 10), '#121212', [x, 0.5, z], [Math.PI / 2, 0, 0]))
  parts.push(part(new THREE.BoxGeometry(0.08, 1.0, 2.2), '#8a9a8a', [5.05, 2.0, 0]))
  void r
  return merge(parts)
}

/** 瞭望塔（霧丘地標）：木架與探照燈。 */
export function watchtower(seed: number): BuildingParts {
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  const legs = 4.5
  for (const [x, z] of [[-legs, -legs], [legs, -legs], [-legs, legs], [legs, legs]]) {
    body.push(part(new THREE.CylinderGeometry(0.18, 0.24, 9, 6), '#4a3a28', [x * 0.8, 4.5, z * 0.8], [z * 0.02, 0, -x * 0.02]))
  }
  for (let y = 2; y < 9; y += 2.4) {
    body.push(part(new THREE.BoxGeometry(legs * 1.7, 0.12, 0.12), '#3a2e20', [0, y, legs * 0.72]))
    body.push(part(new THREE.BoxGeometry(legs * 1.7, 0.12, 0.12), '#3a2e20', [0, y, -legs * 0.72]))
  }
  body.push(part(new THREE.BoxGeometry(6, 0.3, 6), '#4a3a28', [0, 9, 0]))
  body.push(part(new THREE.BoxGeometry(3.4, 2.2, 3.4), weather('#5a4a34', '#2a2016', seed), [0, 10.3, 0]))
  body.push(part(new THREE.ConeGeometry(3.2, 1.4, 4), '#2a2420', [0, 12.1, 0], [0, Math.PI / 4, 0]))
  glow.push(part(new THREE.BoxGeometry(0.5, 0.5, 0.5), '#ffe6a8', [0, 10.6, 1.8]))
  return { body: merge(body), glow: merge(glow) }
}

// ─── 白骨沙海 ─────────────────────────────────────────────────────────────

/** 柱狀仙人掌。 */
export function cactus(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  const H = 2.6 + r() * 2.2
  const green = (_p: THREE.Vector3, n: THREE.Vector3) => mix('#2f4a2a', '#6a8a4a', 0.4 + n.y * 0.4)
  parts.push(part(new THREE.CylinderGeometry(0.28, 0.34, H, 8), green, [0, H / 2, 0]))
  const arms = 1 + Math.floor(r() * 3)
  for (let i = 0; i < arms; i += 1) {
    const side = i % 2 ? 1 : -1
    const y = H * (0.35 + r() * 0.35)
    const len = 0.8 + r() * 0.9
    parts.push(part(new THREE.CylinderGeometry(0.18, 0.2, len, 7), green, [side * len * 0.5, y, 0], [0, 0, Math.PI / 2]))
    parts.push(part(new THREE.CylinderGeometry(0.18, 0.18, len * 0.9, 7), green, [side * len, y + len * 0.4, 0]))
  }
  for (let i = 0; i < 5; i += 1) {
    const a = r() * Math.PI * 2
    parts.push(part(new THREE.ConeGeometry(0.05, 0.16, 4), '#c8c0a0', [Math.cos(a) * 0.3, 0.5 + r() * H, Math.sin(a) * 0.3]))
  }
  return merge(parts)
}

/** 風化骨骸：沙海中的巨型肋骨架。 */
export function ribCage(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const bone = (_p: THREE.Vector3, n: THREE.Vector3) => mix('#7d7460', '#b8ad8e', 0.35 + n.y * 0.45)
  const parts: THREE.BufferGeometry[] = []
  // 巨獸遺骸：半埋沙中的脊梁與肋骨，尺度收斂、骨質偏灰褐
  parts.push(part(new THREE.CylinderGeometry(0.3, 0.36, 13, 7), bone, [0, 0.4, 0], [Math.PI / 2, 0, 0]))
  for (let i = 0; i < 9; i += 1) {
    const z = i * 1.3 - 5.2
    const size = 2.2 + Math.sin((i / 8) * Math.PI) * 1.5
    for (const side of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.5, z), new THREE.Vector3(side * size, size * 0.75, z + 0.3), new THREE.Vector3(side * size * 0.55, -0.2, z + 0.9))
      parts.push(part(new THREE.TubeGeometry(curve, 7, 0.11 - i * 0.004, 5), bone))
    }
  }
  parts.push(part(blob(1.1, 1, 0.18, seed), bone, [0, 0.6, -7.2], [0.15, 0, 0], [0.9, 0.8, 1.3]))
  void r
  return merge(parts)
}

/** 廢棄加油站雨棚（沙海補給點附近的地標）。 */
export function gasCanopy(seed: number): BuildingParts {
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.BoxGeometry(12, 0.6, 8), weather('#6a5a48', '#2a2420', seed), [0, 5.2, 0]))
  body.push(part(new THREE.BoxGeometry(12.2, 0.3, 8.2), '#8a3a2a', [0, 5.6, 0]))
  for (const [x, z] of [[-4.5, -2.6], [4.5, -2.6], [-4.5, 2.6], [4.5, 2.6]]) body.push(part(new THREE.BoxGeometry(0.5, 5, 0.5), '#4a443c', [x, 2.5, z]))
  body.push(part(new THREE.BoxGeometry(1.6, 1.8, 0.9), '#3a3f42', [-3, 0.9, 0]))
  glow.push(part(new THREE.BoxGeometry(1.2, 0.5, 0.1), '#ff9a3a', [-3, 1.3, 0.48]))
  return { body: merge(body), glow: merge(glow) }
}

/** 道路警示牌（「禁止通行」）。 */
export function roadSign(seed: number): BuildingParts {
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), '#5a5e60', [0, 1.3, 0]))
  body.push(part(new THREE.BoxGeometry(1.4, 1.0, 0.08), '#c8b03a', [0, 2.3, 0]))
  body.push(part(new THREE.BoxGeometry(1.2, 0.12, 0.1), '#1a1a1a', [0, 2.3, 0.05], [0, 0, 0.7]))
  glow.push(part(new THREE.SphereGeometry(0.08, 6, 4), '#ff3a2a', [0, 2.85, 0.08]))
  void seed
  return { body: merge(body), glow: merge(glow) }
}

/** 廢棄帳篷（生存者留下的避難所）。 */
export function tent(seed: number): THREE.BufferGeometry {
  const c = ['#3a5a3a', '#6a4a2a', '#4a3a5a'][seed % 3]
  const parts: THREE.BufferGeometry[] = []
  const ridge = new THREE.CylinderGeometry(0.02, 0.02, 3.4, 4)
  parts.push(part(ridge, '#8a8a7a', [0, 1.6, 0], [0, 0, Math.PI / 2]))
  const slope = (side: number) => part(new THREE.BoxGeometry(3.4, 0.06, 2.6), weather(c, '#1e241e', seed), [side * 0.78, 1.0, 0], [0, 0, side * 0.85])
  parts.push(slope(-1), slope(1))
  parts.push(part(new THREE.BoxGeometry(3.4, 0.05, 1.8), '#2a2a24', [0, 0.03, 0]))
  return merge(parts)
}

/** 雪岩：山脈上的覆雪巨石。 */
export function snowRock(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const g = blob(1, 1, 0.32, seed, true)
  return merge([part(g, (_p, n) => mix('#3a3a3e', '#dfe6ea', Math.max(0, n.y - 0.15) * 1.3), [0, 0.5, 0], [0, r() * 3, 0], [1.4 + r(), 1.1 + r() * 0.6, 1.4 + r()])])
}

/** 廢棄衛星天線（特殊地點的獎勵標記）。 */
export function satelliteDish(seed: number): BuildingParts {
  const body: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  body.push(part(new THREE.CylinderGeometry(0.3, 0.45, 3, 8), '#4a4e50', [0, 1.5, 0]))
  const dish = new THREE.SphereGeometry(2.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42)
  body.push(part(dish, (_p, n) => mix('#5a5e60', '#9aa0a4', n.y * 0.5), [0, 3.6, 0], [-1.1, 0, 0]))
  body.push(part(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 5), '#7a7e80', [0, 3.9, 0.9], [1.1, 0, 0]))
  glow.push(part(new THREE.SphereGeometry(0.14, 6, 4), '#6affb0', [0, 5.0, 1.8]))
  void seed
  return { body: merge(body), glow: merge(glow) }
}

// ─── 地面植被 ──────────────────────────────────────────────────────────────

/** 地面碎石堆：草原與路邊的近景細節。 */
export function pebbleCluster(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i += 1) {
    const a = r() * Math.PI * 2
    const d = r() * 0.7
    const sz = 0.07 + r() * 0.16
    const g = new THREE.IcosahedronGeometry(sz, 0)
    const p = g.getAttribute('position')
    for (let k = 0; k < p.count; k += 1) {
      p.setXYZ(k, p.getX(k) * (0.8 + r() * 0.5), p.getY(k) * 0.6, p.getZ(k) * (0.8 + r() * 0.5))
    }
    g.computeVertexNormals()
    parts.push(part(g, mix('#45463f', '#71726a', r() * 0.7), [Math.cos(a) * d, sz * 0.25, Math.sin(a) * d], [0, r() * 6, 0]))
  }
  return merge(parts)
}

/** 一簇雜草：數片斜出的細長葉片，讓草原在近距離有細節。 */
export function grassTuft(seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const pos: number[] = []
  const nrm: number[] = []
  const clr: number[] = []
  const idx: number[] = []
  const root = col('#2b3820')
  const blades = 7
  let v = 0
  for (let i = 0; i < blades; i += 1) {
    const a = (i / blades) * Math.PI * 2 + r() * 0.9
    const h = 0.3 + r() * 0.45
    const w = 0.05 + r() * 0.025
    const lean = 0.22 + r() * 0.4
    const tip = mix('#75854a', '#c2b874', r() * 0.6)
    const ox = Math.cos(a) * 0.05
    const oz = Math.sin(a) * 0.05
    const dx = Math.cos(a) * lean * h
    const dz = Math.sin(a) * lean * h
    const px = Math.cos(a + Math.PI / 2) * w
    const pz = Math.sin(a + Math.PI / 2) * w
    // 三層四邊形，越上面越窄，頂端收成尖
    const rows = [0, 0.55, 0.85, 1]
    for (let k = 0; k < rows.length; k += 1) {
      const t = rows[k]
      const taper = 1 - t * 0.92
      const bx = ox + dx * t
      const bz = oz + dz * t
      pos.push(bx - px * taper, h * t, bz - pz * taper)
      pos.push(bx + px * taper, h * t, bz + pz * taper)
      // 葉片法線略朝上：模擬整叢草受天空漫射光的效果，避免近景一片死黑
      const nx = Math.cos(a) * 0.45
      const nz = Math.sin(a) * 0.45
      const nl = Math.hypot(nx, 1, nz)
      nrm.push(nx / nl, 1 / nl, nz / nl, nx / nl, 1 / nl, nz / nl)
      const c = root.clone().lerp(tip, Math.min(1, t * 1.15))
      clr.push(c.r, c.g, c.b, c.r, c.g, c.b)
    }
    for (let k = 0; k < rows.length - 1; k += 1) {
      const b = v + k * 2
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
    }
    v += rows.length * 2
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3))
  geo.setIndex(idx)
  return geo
}

