import * as THREE from 'three'
import { BOSS_ARENA, CITY, POI, REGION_NAMES, Terrain, WORLD, type RegionId } from './terrain'
import { WORLD_UNIFORMS, asphaltMaterial, heightTexture, sidewalkMaterial, skyMaterial, terrainMaterial, waterMaterial, windify } from './materials'
import { Colliders } from './colliders'
import { rng, clamp, smoothstep } from './noise'
import * as P from './props'
import * as X from './propsExtra'
import type { Fx } from './fx'
import { assets } from '../engine/assets'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { assetUrl, HOUSE_PARTS } from '../engine/modelPaths'

export type ShopDef = { id: 'city' | 'lake' | 'desert'; name: string; sub: string; x: number; z: number; accent: string; yaw: number }
export type Landmark = { id: string; name: string; x: number; z: number; kind: 'shop' | 'boss' | 'special' | 'poi' }

export const SHOPS: ShopDef[] = [
  { id: 'city', name: 'Ashfall Quartermaster', sub: 'CITY DISTRICT · AMMO & HEAVY WEAPONS', x: POI.shopCity.x, z: POI.shopCity.z, accent: '#ffb347', yaw: Math.PI * 0.85 },
  { id: 'lake', name: 'Lakeside Outpost', sub: 'MIRROR LAKE · MEDICAL & PARTS', x: POI.shopLake.x, z: POI.shopLake.z, accent: '#63d2c0', yaw: -Math.PI * 0.2 },
  { id: 'desert', name: 'Bone Sands Black Market', sub: 'BONE SANDS · RARE ORDNANCE', x: POI.shopDesert.x, z: POI.shopDesert.z, accent: '#c07bff', yaw: Math.PI * 0.15 },
]

export const LANDMARKS: Landmark[] = [
  ...SHOPS.map(s => ({ id: s.id, name: s.name, x: s.x, z: s.z, kind: 'shop' as const })),
  { id: 'boss', name: 'Sunken Arena', x: BOSS_ARENA.x, z: BOSS_ARENA.z, kind: 'boss' },
  { id: 'tower', name: 'Mist Hills Lookout', x: POI.tower.x, z: POI.tower.z, kind: 'special' },
  { id: 'dish', name: 'Broken Spine Relay', x: -6, z: -196, kind: 'special' },
  { id: 'ribs', name: 'Colossus Bones', x: POI.desert.x - 14, z: POI.desert.z + 10, kind: 'special' },
  { id: 'gas', name: 'Abandoned Fuel Stop', x: 120, z: 92, kind: 'special' },
  { id: 'lake', name: 'Mirror Lake', x: POI.lake.x, z: POI.lake.z, kind: 'poi' },
  { id: 'city', name: 'Ashfall City', x: POI.city.x, z: POI.city.z, kind: 'poi' },
]

type PropKind =
  | 'pine' | 'stump' | 'jungle' | 'fern' | 'bush' | 'grass' | 'reed' | 'rock' | 'snowRock' | 'deadTree' | 'acacia'
  | 'cactus' | 'pebbles' | 'ribcage' | 'barrel' | 'crate' | 'sandbags' | 'fence' | 'barrier' | 'car' | 'container' | 'ruinWall'
  | 'ruinColumn' | 'tent' | 'sign' | 'lamp' | 'satellite' | 'bus' | 'watchtower' | 'gasCanopy'

type Collider = { r: number } | { hx: number; hz: number }

type ColliderRef = { shape: 'circle'; id: number; disabled?: boolean } | { shape: 'box'; id: number; disabled?: boolean }

type Def = {
  geo: THREE.BufferGeometry[]
  mat: THREE.Material
  glow?: THREE.BufferGeometry[]
  collider?: (s: number) => Collider | null
  /** 0 = static, 1 = light enough to launch, 2 = fragile (breaks apart) */
  loose?: 0 | 1 | 2
  wind?: number
  shoot?: boolean
}

type Placement = { x: number; y: number; z: number; yaw: number; scale: number; collider?: ColliderRef }

type Instance = {
  kind: PropKind
  mesh: THREE.InstancedMesh
  index: number
  base: THREE.Matrix4
  pos: THREE.Vector3
  quat: THREE.Quaternion
  scale: number
  loose: 0 | 1 | 2
  state: 0 | 1 | 2 // static, flying, broken
  collider?: ColliderRef
  vel: THREE.Vector3
  ang: THREE.Vector3
  age: number
  r: number
  h: number
}

export type HitInfo = { point: THREE.Vector3; normal: THREE.Vector3; dist: number; kind: 'terrain' | 'prop' | 'wall'; instance?: Instance }

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const _e = new THREE.Euler()
const _c = new THREE.Color()

/** 各生物群系的植被／道具定義。 */
function defs(): Record<PropKind, Def> {
  const foliage = () => windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), 0.16, 9, 0.02)
  const foliageLow = () => windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), 0.28, 1.6, 0.05)
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 })
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 })
  const concrete = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 })
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.55 })
  const grassCols = ['#3c4a2a', '#4a5a32', '#55663a']
  return {
    pine: { geo: [0, 1, 2].map(i => X.pineTree(11 + i * 7)), mat: foliage(), collider: s => ({ r: 0.5 * s }), shoot: true },
    stump: { geo: [0, 1].map(i => X.stump(31 + i)), mat: wood, collider: () => ({ r: 0.6 }), loose: 2, shoot: true },
    jungle: { geo: [0, 1, 2].map(i => P.jungleTree(71 + i * 13)), mat: foliage(), collider: s => ({ r: 0.7 * s }), shoot: true },
    fern: { geo: [0, 1, 2].map(i => P.fern(101 + i)), mat: foliageLow() },
    bush: { geo: [0, 1, 2].map(i => P.bush(131 + i * 5, grassCols)), mat: foliageLow(), loose: 2 },
    grass: { geo: [0, 1, 2, 3].map(i => P.grassTuft(151 + i * 3, 0.75, '#3a4a2a', '#66743e', 6)), mat: foliageLow() },
    reed: { geo: [0, 1].map(i => P.reeds(171 + i)), mat: foliageLow(), loose: 2 },
    pebbles: { geo: [0, 1, 2].map(i => X.pebbleCluster(601 + i * 7)), mat: rock },
    rock: { geo: [0, 1, 2].map(i => P.boulder(191 + i * 9, '#5a5c5e', '#7a7c7e', '#33363a')), mat: rock, collider: s => ({ r: 1.0 * s }), loose: 2, shoot: true },
    snowRock: { geo: [0, 1].map(i => X.snowRock(211 + i * 5)), mat: rock, collider: s => ({ r: 1.2 * s }), shoot: true },
    deadTree: { geo: [0, 1].map(i => P.deadTree(231 + i)), mat: wood, collider: () => ({ r: 0.35 }), loose: 1, shoot: true },
    acacia: { geo: [0, 1].map(i => P.acacia(251 + i)), mat: foliage(), collider: s => ({ r: 0.45 * s }), shoot: true },
    cactus: { geo: [0, 1, 2].map(i => X.cactus(271 + i * 3)), mat: foliageLow(), collider: () => ({ r: 0.45 }), loose: 2, shoot: true },
    ribcage: { geo: [X.ribCage(291)], mat: wood, collider: () => ({ r: 2.6 }), shoot: true },
    barrel: { geo: [X.barrel(311)], mat: metal, collider: () => ({ r: 0.5 }), loose: 1, shoot: true },
    crate: { geo: [X.crate(331)], mat: wood, collider: () => ({ hx: 0.65, hz: 0.65 }), loose: 2, shoot: true },
    sandbags: { geo: [X.sandbags(351)], mat: concrete, collider: () => ({ hx: 1.6, hz: 0.5 }) },
    fence: { geo: [X.chainFence(371)], mat: metal, collider: () => ({ hx: 2.0, hz: 0.12 }) },
    barrier: { geo: [X.jerseyBarrier(391)], mat: concrete, collider: () => ({ hx: 1.1, hz: 0.45 }), loose: 1 },
    car: { geo: [X.carWreck(411), X.carWreck(412), X.carWreck(413)], mat: metal, collider: () => ({ hx: 2.2, hz: 1.0 }), shoot: true },
    container: { geo: [X.container(431, '#7a3a2e'), X.container(432, '#2e4a6a'), X.container(433, '#3a5a3a')], mat: metal, collider: () => ({ hx: 3.0, hz: 1.2 }) },
    ruinWall: { geo: [P.ruinWall(451), P.ruinWall(452)], mat: concrete, collider: () => ({ hx: 3.0, hz: 0.5 }), shoot: true },
    ruinColumn: { geo: [P.ruinColumn(471, false), P.ruinColumn(472, true), P.ruinColumn(473, true)], mat: concrete, collider: () => ({ r: 0.9 }), shoot: true },
    tent: { geo: [X.tent(0), X.tent(1), X.tent(2)], mat: wood, collider: () => ({ hx: 1.8, hz: 1.3 }), loose: 2 },
    sign: { geo: [X.roadSign(491).body], mat: metal, collider: () => ({ r: 0.2 }), loose: 2, shoot: true },
    lamp: { geo: [X.streetLamp(511).body], glow: [X.streetLamp(511).glow], mat: metal, collider: () => ({ r: 0.25 }), loose: 2 },
    satellite: { geo: [X.satelliteDish(531).body], glow: [X.satelliteDish(531).glow], mat: metal, collider: () => ({ r: 0.6 }) },
    bus: { geo: [X.busWreck(551)], mat: metal, collider: () => ({ hx: 5.1, hz: 1.4 }) },
    watchtower: { geo: [X.watchtower(571).body], glow: [X.watchtower(571).glow], mat: wood, collider: () => ({ hx: 4.0, hz: 4.0 }) },
    gasCanopy: { geo: [X.gasCanopy(591).body], glow: [X.gasCanopy(591).glow], mat: concrete, collider: () => ({ hx: 6.1, hz: 4.1 }) },
  }
}

export class World {
  readonly scene = new THREE.Scene()
  readonly terrain = new Terrain()
  readonly colliders = new Colliders()
  readonly group = new THREE.Group()
  readonly propsGroup = new THREE.Group()
  readonly buildingsGroup = new THREE.Group()
  readonly shops: { def: ShopDef; mesh: THREE.Group; pos: THREE.Vector3 }[] = []
  readonly lootSpots: THREE.Vector3[] = []
  readonly landmarks = LANDMARKS
  private readonly defs = defs()
  private readonly placements = new Map<PropKind, Placement[]>()
  private readonly registeredPlacements = new WeakSet<Placement>()
  private readonly instances: Instance[] = []
  private readonly vegMeshes = new Map<PropKind, THREE.InstancedMesh[]>()
  private readonly active = new Set<Instance>()
  private readonly shootGrid = new Map<number, Instance[]>()
  private readonly terrainMesh: THREE.Mesh
  private readonly water: THREE.Mesh
  private readonly sky: THREE.Mesh
  private readonly lamps: THREE.PointLight[] = []
  private readonly lampPos: THREE.Vector3[] = []
  private time = 0
  readonly hemi: THREE.HemisphereLight
  readonly moon: THREE.DirectionalLight
  /** 被炸開的油箱等，交給遊戲層處理連鎖爆炸。 */
  onBarrelBlast: (p: THREE.Vector3, instance: Instance) => void = () => {}

  constructor() {
    this.scene.fog = new THREE.FogExp2(0x0c161d, 0.0056)
    this.scene.add(this.group, this.propsGroup, this.buildingsGroup)
    this.hemi = new THREE.HemisphereLight(0x7d97b5, 0x161b20, 2.05)
    this.moon = new THREE.DirectionalLight(0xbcd4ee, 2.1)
    this.moon.position.set(-120, 190, -150)
    this.moon.castShadow = true
    this.moon.shadow.mapSize.set(2048, 2048)
    this.moon.shadow.camera.near = 10
    this.moon.shadow.camera.far = 520
    const s = 120
    this.moon.shadow.camera.left = -s
    this.moon.shadow.camera.right = s
    this.moon.shadow.camera.top = s
    this.moon.shadow.camera.bottom = -s
    this.moon.shadow.bias = -0.002
    this.moon.shadow.normalBias = 2.2
    this.scene.add(this.hemi, this.moon, this.moon.target)

    this.terrainMesh = this.buildTerrain()
    this.group.add(this.terrainMesh)
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.half * 2, WORLD.half * 2), waterMaterial(heightTexture(this.terrain), WORLD.sea, { shallow: '#24403c', mid: '#132a30', deep: '#081418' }))
    this.water.rotation.x = -Math.PI / 2
    this.water.position.y = WORLD.sea
    this.water.renderOrder = 2
    this.group.add(this.water)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 16), skyMaterial())
    this.sky.frustumCulled = false
    this.group.add(this.sky)
  }

  get cityCenter(): THREE.Vector3 {
    return new THREE.Vector3(POI.city.x, CITY.y, POI.city.z)
  }

  // ─── 地形網格 ─────────────────────────────────────────────────────────────

  private buildTerrain(): THREE.Mesh {
    const t = this.terrain
    const N = t.N
    const geo = new THREE.PlaneGeometry(WORLD.half * 2, WORLD.half * 2, WORLD.res, WORLD.res)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = t.heightAt(x, z)
      pos.setY(i, h)
      const w = t.weightsAt(x, z)
      const slope = t.slopeAt(x, z)
      const trail = t.trailAt(x, z)
      const urban = t.urbanAt(x, z)
      this.terrainColor(x, z, h, slope, w, trail, urban, _c)
      colors[i * 3] = _c.r
      colors[i * 3 + 1] = _c.g
      colors[i * 3 + 2] = _c.b
    }
    pos.needsUpdate = true
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, terrainMaterial())
    mesh.receiveShadow = true
    mesh.name = 'terrain'
    void N
    return mesh
  }

  private terrainColor(x: number, z: number, h: number, slope: number, w: Record<RegionId, number>, trail: number, urban: number, out: THREE.Color): void {
    const n = Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.5 + Math.sin(x * 0.07 + z * 0.11) * 0.5
    const c = new THREE.Color('#3c4a2e')
    const grass = new THREE.Color('#4b5b35').lerp(new THREE.Color('#5e6a3f'), n * 0.5 + 0.5)
    const forest = new THREE.Color('#26351f').lerp(new THREE.Color('#33462a'), n * 0.5 + 0.5)
    const hills = new THREE.Color('#39462d')
    const desert = new THREE.Color('#7e6d4c').lerp(new THREE.Color('#95815a'), n * 0.5 + 0.5)
    const rock = new THREE.Color('#54575b').lerp(new THREE.Color('#6b6e72'), n * 0.5 + 0.5)
    const snow = new THREE.Color('#c8d2d8')
    const city = new THREE.Color('#34373a')
    const sand = new THREE.Color('#5c5844')
    c.copy(grass)
    c.lerp(forest, w.forest)
    c.lerp(hills, w.hills * 0.8)
    c.lerp(desert, Math.min(1, w.desert * 1.3))
    const rocky = clamp(w.mountain * 1.2 + smoothstep(0.55, 1.1, slope) * 0.8, 0, 1)
    c.lerp(rock, rocky)
    if (h > 46) c.lerp(snow, smoothstep(46, 66, h) * (1 - slope * 0.35))
    c.lerp(city, urban * 0.92)
    c.lerp(sand, smoothstep(1.4, 0.1, h) * 0.7)
    if (trail > 0) c.lerp(new THREE.Color('#4d4030'), trail * (1 - urban) * 0.85)
    // 草叢與苔蘚的細微色斑
    c.multiplyScalar(0.9 + n * 0.08)
    out.copy(c)
  }

  // ─── 建立世界 ─────────────────────────────────────────────────────────────

  build(): void {
    this.scatterWild()
    this.registerPlacementColliders()
    this.buildCity()
    this.registerPlacementColliders()
    this.buildLandmarks()
    this.registerPlacementColliders()
    this.buildCabins()
    this.registerPlacementColliders()
    this.buildInstances()
    this.upgradeTrees()
    this.buildGrass()
    this.buildLampLights()
    this.collectLootSpots()
  }

  /** 草原與丘陵上的雜草：一次繪製上萬叢，靠風場擺動。 */
  private buildGrass(): void {
    const r = rng(31337)
    const t = this.terrain
    const geo = X.grassTuft(7)
    const mat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }), 0.5, 0.55, 0.03)
    const max = 15000
    const mesh = new THREE.InstancedMesh(geo, mat, max)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    const p = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const tint = new THREE.Color()
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
    let n = 0
    const step = 2.9
    for (let gz = -WORLD.half + 6; gz < WORLD.half - 6 && n < max; gz += step) {
      for (let gx = -WORLD.half + 6; gx < WORLD.half - 6 && n < max; gx += step) {
        const x = gx + (r() - 0.5) * step * 1.9
        const z = gz + (r() - 0.5) * step * 1.9
        const h = t.heightAt(x, z)
        if (h < 0.7) continue
        const slope = t.slopeAt(x, z)
        if (slope > 0.8) continue
        const w = t.weightsAt(x, z)
        if (w.city > 0.2 || w.desert > 0.3) continue
        if (w.mountain > 0.6 && h > 34) continue
        if (t.urbanAt(x, z) > 0.15) continue
        if (t.trailAt(x, z) > 0.35) continue
        const sc = (0.75 + r() * 0.85) * (w.forest > 0.35 ? 1.25 : 1)
        p.set(x, h - 0.03, z)
        q.setFromAxisAngle(up, r() * Math.PI * 2)
        s.set(sc, sc * (0.8 + r() * 0.5), sc)
        m.compose(p, q, s)
        mesh.setMatrixAt(n, m)
        tint.setHSL(0.2 + r() * 0.07, 0.26 + r() * 0.2, 0.4 + r() * 0.17)
        mesh.setColorAt(n, tint)
        n += 1
      }
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.receiveShadow = false
    mesh.castShadow = false
    mesh.frustumCulled = false
    mesh.name = 'grass'
    this.group.add(mesh)
  }

  private add(kind: PropKind, x: number, z: number, yaw: number, scale = 1, y?: number): void {
    let list = this.placements.get(kind)
    if (!list) this.placements.set(kind, (list = []))
    list.push({ x, y: y ?? this.terrain.surfaceAt(x, z), z, yaw, scale })
  }

  /** Register each prop footprint once, including props added after wild scattering. */
  private registerPlacementColliders(): void {
    for (const [kind, list] of this.placements) {
      const collider = this.defs[kind]?.collider
      if (!collider) continue
      for (const p of list) {
        if (this.registeredPlacements.has(p)) continue
        this.registeredPlacements.add(p)
        const shape = collider(p.scale)
        if (!shape) continue
        if ('r' in shape) p.collider = { shape: 'circle', id: this.colliders.add(p.x, p.z, shape.r) }
        else p.collider = { shape: 'box', id: this.colliders.addBox(p.x, p.z, shape.hx, shape.hz, p.yaw) }
      }
    }
  }

  /** 依生物群系權重撒出植被與道具。 */
  private scatterWild(): void {
    const r = rng(90210)
    const t = this.terrain
    const step = 4.2
    for (let gz = -WORLD.half + 12; gz < WORLD.half - 12; gz += step) {
      for (let gx = -WORLD.half + 12; gx < WORLD.half - 12; gx += step) {
        const x = gx + (r() - 0.5) * step * 1.6
        const z = gz + (r() - 0.5) * step * 1.6
        const h = t.heightAt(x, z)
        if (h < 0.5) continue
        const slope = t.slopeAt(x, z)
        if (slope > 1.15) continue
        const w = t.weightsAt(x, z)
        if (w.city > 0.35) continue
        if (Math.hypot(x - POI.spawn.x, z - POI.spawn.z) < 16) continue
        if (t.bossDistance(x, z) < 34) continue
        if (this.nearShop(x, z, 12)) continue
        if (!this.colliders.clear(x, z, 0.6)) continue
        const k = r()
        // 樹木
        if (w.forest > 0.25 && k < 0.34 * w.forest + 0.06) {
          this.add('pine', x, z, r() * Math.PI * 2, 0.85 + r() * 0.6)
          continue
        }
        if (w.hills > 0.4 && k < 0.1) {
          this.add(r() > 0.5 ? 'pine' : 'jungle', x, z, r() * Math.PI * 2, 0.8 + r() * 0.5)
          continue
        }
        if (w.desert > 0.45 && k < 0.05) {
          this.add('acacia', x, z, r() * Math.PI * 2, 0.8 + r() * 0.4)
          continue
        }
        // 岩石
        if (k > 0.62 && k < 0.66) {
          this.add(w.mountain > 0.4 && h > 30 ? 'snowRock' : 'rock', x, z, r() * Math.PI * 2, 0.6 + r() * 1.5)
          continue
        }
        // 碎石堆
        if (k > 0.66 && k < 0.7) { this.add('pebbles', x, z, r() * Math.PI * 2, 0.7 + r() * 0.9); continue }
        // 沙漠仙人掌
        if (w.desert > 0.4 && k > 0.7 && k < 0.735) {
          this.add('cactus', x, z, r() * Math.PI * 2, 0.8 + r() * 0.6)
          continue
        }
        // 灌木與蕨類
        if (k > 0.5 && k < 0.55) { this.add('bush', x, z, r() * Math.PI * 2, 0.7 + r() * 0.6); continue }
        if (w.forest > 0.3 && k > 0.55 && k < 0.585) { this.add('fern', x, z, r() * Math.PI * 2, 0.8 + r() * 0.6); continue }
        if (k > 0.585 && k < 0.595) { this.add('deadTree', x, z, r() * Math.PI * 2, 0.8 + r() * 0.5); continue }
        // 草叢（最密）
        if (w.desert < 0.5 && k > 0.2 && k < 0.5 && r() < 0.55) { this.add('grass', x, z, r() * Math.PI * 2, 0.8 + r() * 0.7); continue }
        // 湖岸蘆葦
        if (h < 2.2 && h > 0.4 && r() < 0.4) this.add('reed', x, z, r() * Math.PI * 2, 0.8 + r() * 0.6)
      }
    }
  }

  private nearShop(x: number, z: number, d: number): boolean {
    return SHOPS.some(s => Math.hypot(x - s.x, z - s.z) < d)
  }

  // ─── 灰燼城 ───────────────────────────────────────────────────────────────

  private buildCity(): void {
    const r = rng(777)
    const road = 9
    const half = CITY.half
    const blocks = 6
    const span = (half * 2 - road * (blocks + 1)) / blocks
    const y0 = CITY.y
    // 鋪面：柏油與人行道
    const asphalt = asphaltMaterial()
    const concreteMat = sidewalkMaterial()
    const paint = new THREE.MeshBasicMaterial({ color: '#b9b07a' })
    const pad = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 8, 0.4, half * 2 + 8), asphalt)
    pad.position.set(POI.city.x, y0 - 0.18, POI.city.z)
    pad.receiveShadow = true
    this.group.add(pad)
    // 每個街區外圍一圈人行道（柏油留在道路與街區內部）
    const walkW = 2.6
    const walkGeo = new THREE.BoxGeometry(span, 0.24, walkW)
    const walkGeoV = new THREE.BoxGeometry(walkW, 0.24, span - walkW * 2)
    for (let bi = 0; bi < blocks; bi += 1) {
      for (let bj = 0; bj < blocks; bj += 1) {
        const cx = POI.city.x - half + road + span / 2 + bi * (span + road)
        const cz = POI.city.z - half + road + span / 2 + bj * (span + road)
        for (const dz of [-1, 1]) {
          const walk = new THREE.Mesh(walkGeo, concreteMat)
          walk.position.set(cx, y0 + 0.03, cz + dz * (span / 2 - walkW / 2))
          walk.receiveShadow = true
          this.group.add(walk)
        }
        for (const dx of [-1, 1]) {
          const walk = new THREE.Mesh(walkGeoV, concreteMat)
          walk.position.set(cx + dx * (span / 2 - walkW / 2), y0 + 0.03, cz)
          walk.receiveShadow = true
          this.group.add(walk)
        }
      }
    }
    // 道路中線
    for (let i = 0; i < 26; i += 1) {
      const off = -half + road * (i % 13 + 0.5) + span * (i % 13)
      if (Math.abs(off) > half) continue
      const dash1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.04, 0.32), paint)
      dash1.position.set(POI.city.x + off, y0 + 0.16, POI.city.z)
      const dash2 = dash1.clone()
      dash2.position.set(POI.city.x, y0 + 0.16, POI.city.z + off)
      dash2.rotation.y = Math.PI / 2
      this.group.add(dash1, dash2)
    }
    // 建築：每格 1 棟，部分格子留作空地
    const variants = [X.buildingApartment, X.buildingTower, X.buildingWarehouse, X.buildingShophouse]
    const perVariant: Placement[][] = variants.map(() => [])
    for (let bi = 0; bi < blocks; bi += 1) {
      for (let bj = 0; bj < blocks; bj += 1) {
        const cx = POI.city.x - half + road + span / 2 + bi * (span + road)
        const cz = POI.city.z - half + road + span / 2 + bj * (span + road)
        const roll = r()
        if (roll < 0.16) { this.cityLotProps(cx, cz, span, r); continue }
        const vi = roll < 0.5 ? 0 : roll < 0.7 ? 1 : roll < 0.86 ? 2 : 3
        const v = variants[vi]
        const yaw = Math.floor(r() * 4) * (Math.PI / 2)
        const scale = vi === 2 ? 0.9 : 0.92 + r() * 0.16
        const p = { x: cx, y: y0, z: cz, yaw, scale }
        perVariant[vi].push(p)
        const c = v(1)
        const bb = c.body.boundingBox ?? (c.body.computeBoundingBox(), c.body.boundingBox!)
        const hw = Math.max(bb.max.x, -bb.min.x) * scale
        const hd = Math.max(bb.max.z, -bb.min.z) * scale
        const swap = Math.abs(Math.sin(yaw)) > 0.5
        this.colliders.addBox(cx, cz, swap ? hd : hw, swap ? hw : hd)
        // 街道道具
        if (r() < 0.75) this.add('lamp', cx + (swap ? hd : hw) + 2.2, cz, yaw)
        if (r() < 0.5) this.add('barrel', cx + (r() - 0.5) * span * 0.8, cz + span * 0.45, r() * 6)
        if (r() < 0.4) this.add('crate', cx + (r() - 0.5) * span * 0.8, cz - span * 0.45, r() * 6)
        if (r() < 0.3) this.add('sandbags', cx + (r() - 0.5) * span * 0.8, cz + span * 0.3, r() * 6)
        if (r() < 0.25) this.add('fence', cx + (r() - 0.5) * span * 0.9, cz + span * 0.5, yaw + Math.PI / 2)
        if (r() < 0.22) this.add('car', cx + (r() - 0.5) * span * 0.6, cz + span * 0.62, yaw + Math.PI / 2)
      }
    }
    variants.forEach((v, vi) => {
      const list = perVariant[vi]
      if (!list.length) return
      const parts = v(vi === 3 ? 3 : 7)
      const body = new THREE.InstancedMesh(parts.body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.08 }), list.length)
      const glow = new THREE.InstancedMesh(parts.glow, new THREE.MeshBasicMaterial({ vertexColors: true }), list.length)
      body.castShadow = true
      body.receiveShadow = true
      list.forEach((p, i) => {
        _m.compose(_v.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(0, p.yaw, 0)), _v2.setScalar(p.scale))
        body.setMatrixAt(i, _m)
        glow.setMatrixAt(i, _m)
      })
      body.instanceMatrix.needsUpdate = true
      glow.instanceMatrix.needsUpdate = true
      this.buildingsGroup.add(body, glow)
    })
    // 城市邊緣的圍牆缺口：路障與貨櫃
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2
      const rad = half + 4
      const x = POI.city.x + Math.cos(a) * rad
      const z = POI.city.z + Math.sin(a) * rad
      if (r() < 0.5) this.add('container', x, z, -a + Math.PI / 2, 1)
      else this.add('barrier', x, z, -a + Math.PI / 2)
    }
    this.add('bus', POI.city.x - 24, POI.city.z + 20, 0.4)
  }

  private cityLotProps(cx: number, cz: number, span: number, r: () => number): void {
    this.add('container', cx - span * 0.2, cz, r() * Math.PI)
    this.add('car', cx + span * 0.15, cz + span * 0.2, r() * Math.PI)
    for (let i = 0; i < 3; i += 1) this.add(r() > 0.5 ? 'barrel' : 'crate', cx + (r() - 0.5) * span * 0.7, cz + (r() - 0.5) * span * 0.7, r() * 6)
    this.add('tent', cx + span * 0.25, cz - span * 0.25, r() * 6)
    this.add('sandbags', cx - span * 0.3, cz + span * 0.3, r() * 6)
  }

  // ─── 地標與商店 ───────────────────────────────────────────────────────────

  private buildLandmarks(): void {
    for (const s of SHOPS) {
      const parts = X.shopKiosk(s.id === 'city' ? 1 : s.id === 'lake' ? 2 : 3, s.accent)
      const g = new THREE.Group()
      const body = new THREE.Mesh(parts.body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }))
      body.castShadow = true
      body.receiveShadow = true
      const glow = new THREE.Mesh(parts.glow, new THREE.MeshBasicMaterial({ vertexColors: true }))
      g.add(body, glow)
      const y = this.terrain.heightAt(s.x, s.z)
      g.position.set(s.x, y, s.z)
      g.rotation.y = s.yaw
      this.group.add(g)
      const light = new THREE.PointLight(s.accent, 22, 22, 2)
      light.position.set(s.x + Math.sin(s.yaw) * 4.5, y + 3.4, s.z + Math.cos(s.yaw) * 4.5)
      this.group.add(light)
      this.colliders.addBox(s.x, s.z, 3.6, 2.6, s.yaw)
      this.shops.push({ def: s, mesh: g, pos: new THREE.Vector3(s.x, y, s.z) })
      this.lootSpots.push(new THREE.Vector3(s.x + Math.cos(s.yaw) * 7, y, s.z - Math.sin(s.yaw) * 7))
    }
    // 競技場：環形殘牆與火盆
    const a = BOSS_ARENA
    for (let i = 0; i < 14; i += 1) {
      const ang = (i / 14) * Math.PI * 2
      const rad = a.radius + 2.5
      const x = a.x + Math.cos(ang) * rad
      const z = a.z + Math.sin(ang) * rad
      if (i % 3 === 0) this.add('ruinColumn', x, z, ang, 1)
      else this.add('ruinWall', x, z, ang + Math.PI / 2, 1)
    }
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6.2, 1.4, 8), new THREE.MeshStandardMaterial({ color: '#3e3b36', roughness: 0.9 }))
    altar.position.set(a.x, a.y + 0.6, a.z)
    altar.receiveShadow = true
    this.group.add(altar)
    this.colliders.add(a.x, a.z, 5.4)
    // 火盆
    for (let i = 0; i < 4; i += 1) {
      const ang = Math.PI / 4 + (i / 4) * Math.PI * 2
      const x = a.x + Math.cos(ang) * (a.radius - 4)
      const z = a.z + Math.sin(ang) * (a.radius - 4)
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.9, 8), new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.9, metalness: 0.4 }))
      bowl.position.set(x, a.y + 1.6, z)
      this.group.add(bowl)
      this.colliders.add(x, z, 0.9)
      const l = new THREE.PointLight('#ff8a3a', 14, 18, 2)
      l.position.set(x, a.y + 2.6, z)
      this.group.add(l)
      this.braziers.push(new THREE.Vector3(x, a.y + 2.0, z))
    }
    // 特殊地點
    this.add('watchtower', POI.tower.x, POI.tower.z, 0.6)
    this.add('satellite', -6, -196, 0.9)
    this.add('ribcage', POI.desert.x - 14, POI.desert.z + 10, 0.7, 1)
    this.add('gasCanopy', 120, 92, 0.4)
    this.add('bus', -60, 120, 1.2)
    this.add('tent', POI.spawn.x + 6, POI.spawn.z + 4, 0.4)
    this.add('crate', POI.spawn.x + 4.5, POI.spawn.z + 2.5, 0.3)
    this.add('barrel', POI.spawn.x + 5.5, POI.spawn.z + 0.8, 0.2)
    this.add('sandbags', POI.spawn.x + 3, POI.spawn.z - 5, 0.1)
    this.registerPlacementColliders()
    // 沿著道路散布廢車與路障，讓旅途有掩體
    const r = rng(5150)
    for (let i = 0; i < 70; i += 1) {
      const ang = r() * Math.PI * 2
      const dist = 30 + r() * 230
      const x = POI.spawn.x + Math.cos(ang) * dist
      const z = POI.spawn.z + Math.sin(ang) * dist
      if (Math.abs(x) > WORLD.half - 30 || Math.abs(z) > WORLD.half - 30) continue
      if (this.terrain.heightAt(x, z) < 0.8 || this.terrain.slopeAt(x, z) > 0.7) continue
      if (!this.colliders.clear(x, z, 2.5)) continue
      const k = r()
      if (k < 0.34) this.add('car', x, z, r() * Math.PI)
      else if (k < 0.55) this.add('barrier', x, z, r() * Math.PI)
      else if (k < 0.7) this.add('sandbags', x, z, r() * Math.PI)
      else if (k < 0.85) this.add('crate', x, z, r() * Math.PI)
      else this.add('tent', x, z, r() * Math.PI)
    }
  }

  readonly braziers: THREE.Vector3[] = []

  // ─── 建立 InstancedMesh ───────────────────────────────────────────────────

  private buildInstances(): void {
    for (const [kind, list] of this.placements) {
      const def = this.defs[kind]
      if (!def) continue
      const byVariant = def.geo.map(() => [] as Placement[])
      list.forEach((p, i) => byVariant[i % def.geo.length].push(p))
      byVariant.forEach((items, vi) => {
        if (!items.length) return
        const geo = def.geo[vi]
        geo.computeBoundingBox()
        const bb = geo.boundingBox!
        const mesh = new THREE.InstancedMesh(geo, def.mat, items.length)
        mesh.castShadow = kind !== 'grass' && kind !== 'fern' && kind !== 'reed'
        mesh.receiveShadow = true
        if (def.glow) {
          const gm = new THREE.InstancedMesh(def.glow[vi % def.glow.length], new THREE.MeshBasicMaterial({ vertexColors: true }), items.length)
          gm.frustumCulled = true
          this.propsGroup.add(gm)
          ;(mesh.userData.glow as THREE.InstancedMesh | undefined) ?? void 0
          mesh.userData.glowMesh = gm
        }
        items.forEach((p, i) => {
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.yaw, 0))
          _m.compose(_v.set(p.x, p.y, p.z), q, _v2.setScalar(p.scale))
          mesh.setMatrixAt(i, _m)
          const gm = mesh.userData.glowMesh as THREE.InstancedMesh | undefined
          gm?.setMatrixAt(i, _m)
          if (def.loose || def.shoot) {
            const inst: Instance = {
              kind, mesh, index: i, base: _m.clone(), pos: new THREE.Vector3(p.x, p.y, p.z), quat: q, scale: p.scale,
              loose: def.loose ?? 0, state: 0, collider: p.collider, vel: new THREE.Vector3(), ang: new THREE.Vector3(), age: 0,
              r: Math.max(0.6, Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z) * p.scale * 0.6),
              h: Math.max(1.2, (bb.max.y - bb.min.y) * p.scale),
            }
            this.instances.push(inst)
            if (def.shoot) {
              const key = (Math.floor(p.x / 10) + 1024) * 4096 + (Math.floor(p.z / 10) + 1024)
              let arr = this.shootGrid.get(key)
              if (!arr) this.shootGrid.set(key, (arr = []))
              arr.push(inst)
            }
          }
        })
        mesh.instanceMatrix.needsUpdate = true
        const gm = mesh.userData.glowMesh as THREE.InstancedMesh | undefined
        if (gm) gm.instanceMatrix.needsUpdate = true
        this.propsGroup.add(mesh)
        if (kind === 'pine' || kind === 'deadTree') {
          let arr = this.vegMeshes.get(kind)
          if (!arr) this.vegMeshes.set(kind, (arr = []))
          arr.push(mesh)
        }
      })
    }
  }

  /** 以素材庫的低多邊形樹木 GLB 取代程序化松樹，實例矩陣與碰撞資料保持不變。 */
  private upgradeTrees(): void {
    const sources: Partial<Record<PropKind, string>> = {
      pine: assetUrl('/models/env/CommonTree_1.glb'),
      deadTree: assetUrl('/models/env/DeadTree_1.glb'),
    }
    for (const [kind, url] of Object.entries(sources) as [PropKind, string][]) {
      assets.onUrlReady<GLTF>(url, gltf => {
        gltf.scene.updateMatrixWorld(true)
        const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }[] = []
        gltf.scene.traverse(o => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          // 幾何保持原樣（含 meshopt 量化），只把節點變換烘進副本，讓原點落在樹根。
          const g = m.geometry.clone()
          g.applyMatrix4(m.matrixWorld)
          g.computeBoundingBox()
          g.translate(0, -(g.boundingBox?.min.y ?? 0), 0)
          g.computeBoundingBox()
          g.computeBoundingSphere()
          parts.push({ geo: g, mat: m.material })
        })
        if (!parts.length) return
        for (const mesh of this.vegMeshes.get(kind) ?? []) {
          const extras: THREE.InstancedMesh[] = []
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, mesh.count)
            im.castShadow = mesh.castShadow
            im.receiveShadow = mesh.receiveShadow
            for (let i = 0; i < mesh.count; i += 1) {
              mesh.getMatrixAt(i, _m)
              im.setMatrixAt(i, _m)
            }
            im.instanceMatrix.needsUpdate = true
            this.propsGroup.add(im)
            extras.push(im)
          }
          mesh.visible = false
          mesh.userData.extras = extras
        }
      })
    }
  }

  private buildLampLights(): void {
    // 每盞街燈在地面投一圈暖光（貼圖加色，成本低），再加上幾盞真正的點光源。
    const lampsAll = this.placements.get('lamp') ?? []
    if (lampsAll.length) {
      const cv = document.createElement('canvas')
      cv.width = cv.height = 128
      const cx = cv.getContext('2d')!
      const g = cx.createRadialGradient(64, 64, 4, 64, 64, 64)
      g.addColorStop(0, 'rgba(255,214,150,0.55)')
      g.addColorStop(0.45, 'rgba(255,190,120,0.22)')
      g.addColorStop(1, 'rgba(255,170,90,0)')
      cx.fillStyle = g
      cx.fillRect(0, 0, 128, 128)
      const tex = new THREE.CanvasTexture(cv)
      const geo = new THREE.PlaneGeometry(10, 10)
      geo.rotateX(-Math.PI / 2)
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }), lampsAll.length)
      const m = new THREE.Matrix4()
      lampsAll.forEach((p, i) => {
        // 燈頭在模型 +x 方向 2 公尺處
        const hx = p.x + Math.cos(p.yaw) * 2
        const hz = p.z - Math.sin(p.yaw) * 2
        m.makeTranslation(hx, this.terrain.surfaceAt(hx, hz) + 0.08, hz)
        mesh.setMatrixAt(i, m)
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.renderOrder = 3
      this.group.add(mesh)
    }
    const r = rng(31337)
    const spots: THREE.Vector3[] = []
    const lamps = this.placements.get('lamp') ?? []
    for (let i = 0; i < 6 && lamps.length; i += 1) spots.push(new THREE.Vector3(lamps[Math.floor(r() * lamps.length)].x, CITY.y + 7, lamps[Math.floor(r() * lamps.length)].z))
    for (const p of spots) {
      const l = new THREE.PointLight('#ffd9a0', 26, 30, 2)
      l.position.copy(p)
      this.group.add(l)
      this.lamps.push(l)
      this.lampPos.push(p)
    }
  }

  private collectLootSpots(): void {
    const r = rng(6060)
    for (let i = 0; i < 90; i += 1) {
      const ang = r() * Math.PI * 2
      const dist = 20 + r() * 280
      const x = POI.spawn.x + Math.cos(ang) * dist
      const z = POI.spawn.z + Math.sin(ang) * dist
      if (Math.abs(x) > WORLD.half - 20 || Math.abs(z) > WORLD.half - 20) continue
      if (this.terrain.isWater(x, z) || this.terrain.slopeAt(x, z) > 0.8) continue
      if (!this.colliders.clear(x, z, 1.2)) continue
      this.lootSpots.push(new THREE.Vector3(x, this.terrain.surfaceAt(x, z), z))
    }
    for (const l of this.landmarks) this.lootSpots.push(new THREE.Vector3(l.x + 6, this.terrain.surfaceAt(l.x + 6, l.z + 4), l.z + 4))
  }

  /** 同步主 InstancedMesh 與 GLB 樹木部件（樹幹、樹葉）的實例矩陣。 */
  private setInstMatrix(inst: Instance, m: THREE.Matrix4): void {
    inst.mesh.setMatrixAt(inst.index, m)
    inst.mesh.instanceMatrix.needsUpdate = true
    const extras = inst.mesh.userData.extras as THREE.InstancedMesh[] | undefined
    if (!extras) return
    for (const e of extras) {
      e.setMatrixAt(inst.index, m)
      e.instanceMatrix.needsUpdate = true
    }
  }

  /**
   * 以素材庫的房屋模組（2m 牆、窗、門、地板）在出生地與湖畔附近組成 6×6m 小屋。
   * 碰撞盒先登記，模型載入後再補上視覺，載入期間玩法不受影響。
   */
  private buildCabins(): void {
    const spots: { x: number; z: number; yaw: number }[] = []
    const tries: [number, number][] = [
      [POI.spawn.x + 16, POI.spawn.z - 10], [POI.spawn.x - 18, POI.spawn.z + 14],
      [POI.lake.x + 14, POI.lake.z + 16], [POI.city.x - 20, POI.city.z + 12],
    ]
    for (const [tx, tz] of tries) {
      let best: { x: number; z: number } | null = null
      for (let i = 0; i < 40 && !best; i += 1) {
        const a = i * 2.4
        const r = 6 + i * 0.8
        const x = tx + Math.cos(a) * r
        const z = tz + Math.sin(a) * r
        if (this.terrain.isWater(x, z) || this.terrain.slopeAt(x, z) > 0.18) continue
        if (!this.colliders.clear(x, z, 4.5)) continue
        best = { x, z }
      }
      if (!best) continue
      this.colliders.addBox(best.x, best.z, 3.1, 3.1)
      spots.push({ x: best.x, z: best.z, yaw: Math.random() * Math.PI * 2 })
    }
    if (!spots.length) return
    const loaded = new Map<string, THREE.Object3D>()
    const parts: [string, string][] = [['wall', HOUSE_PARTS.wall], ['window', HOUSE_PARTS.window], ['door', HOUSE_PARTS.door], ['floor', HOUSE_PARTS.floor]]
    let ready = 0
    for (const [key, url] of parts) {
      assets.onUrlReady<GLTF>(url, gltf => {
        loaded.set(key, gltf.scene)
        ready += 1
        if (ready === parts.length) this.assembleCabins(spots, loaded)
      })
    }
  }

  private assembleCabins(spots: { x: number; z: number; yaw: number }[], parts: Map<string, THREE.Object3D>): void {
    const roofMat = new THREE.MeshStandardMaterial({ color: '#4a3a2e', roughness: 0.9 })
    for (const spot of spots) {
      const g = new THREE.Group()
      g.position.set(spot.x, this.terrain.surfaceAt(spot.x, spot.z), spot.z)
      g.rotation.y = spot.yaw
      const put = (key: string, x: number, y: number, z: number, rotY = 0, mat?: THREE.Material) => {
        const src = parts.get(key)
        if (!src) return
        const c = src.clone(true)
        c.position.set(x, y, z)
        c.rotation.y = rotY
        if (mat) c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.material = mat })
        c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
        g.add(c)
      }
      // 地板 3×3
      for (const fx of [-2, 0, 2]) for (const fz of [-2, 0, 2]) put('floor', fx, 0, fz)
      // 前後牆（沿 X 軸），前牆中央是門
      for (const wx of [-2, 2]) { put('wall', wx, 0, -3); put('wall', wx, 0, 3) }
      put('window', 0, 0, -3)
      put('door', 0, 0, -3)
      put('wall', 0, 0, 3)
      // 左右牆（旋轉 90 度）
      for (const wz of [-2, 0, 2]) { put('wall', -3, 0, wz, Math.PI / 2); put('wall', 3, 0, wz, Math.PI / 2) }
      // 平頂：地板模組當屋頂板，染成深色
      for (const fx of [-2, 0, 2]) for (const fz of [-2, 0, 2]) put('floor', fx, 2.62, fz, 0, roofMat)
      this.buildingsGroup.add(g)
    }
  }

  // ─── 每幀更新 ─────────────────────────────────────────────────────────────

  update(dt: number, camera: THREE.Vector3): void {
    this.time += dt
    WORLD_UNIFORMS.uTime.value = this.time
    this.sky.position.copy(camera)
    // 飛起的道具：簡單彈道 + 旋轉，落地後停住或碎裂。
    for (const inst of [...this.active]) {
      inst.age += dt
      inst.vel.y -= 22 * dt
      inst.pos.addScaledVector(inst.vel, dt)
      const ground = this.terrain.surfaceAt(inst.pos.x, inst.pos.z) + 0.2
      if (inst.pos.y <= ground) {
        inst.pos.y = ground
        if (inst.vel.y < -6) { inst.vel.y *= -0.32; inst.vel.x *= 0.6; inst.vel.z *= 0.6 } else { inst.vel.set(0, 0, 0) }
        inst.ang.multiplyScalar(0.6)
      }
      _e.set(inst.ang.x * inst.age, inst.ang.y * inst.age, inst.ang.z * inst.age)
      inst.quat.setFromEuler(_e)
      _m.compose(inst.pos, inst.quat, _v.setScalar(inst.scale))
      this.setInstMatrix(inst, _m)
      if (inst.age > 9) {
        this.active.delete(inst)
        inst.vel.set(0, 0, 0)
      }
    }
    // 火焰餘燼
    if (this.braziers.length && Math.random() < 0.35) {
      const b = this.braziers[Math.floor(Math.random() * this.braziers.length)]
      this.fxHook?.embers(b.x, b.y, b.z, 2, 0.6)
    }
    // 街燈在玩家靠近時稍微提亮
    for (let i = 0; i < this.lamps.length; i += 1) {
      const d = this.lampPos[i].distanceTo(camera)
      this.lamps[i].intensity = d < 90 ? 26 : 6
    }
  }

  /** 由遊戲層注入，避免 World 直接依賴 Fx。 */
  fxHook?: Fx

  // ─── 互動：爆炸、射線 ─────────────────────────────────────────────────────

  /** 爆炸：掀飛附近道具、擊碎脆弱物件、引爆油桶。 */
  explode(point: THREE.Vector3, radius: number, power = 1): void {
    const r2 = radius * radius
    for (const inst of this.instances) {
      if (inst.state !== 0) continue
      const d2 = inst.pos.distanceToSquared(point)
      if (d2 > r2) continue
      const d = Math.sqrt(d2)
      const k = 1 - d / radius
      if (inst.kind === 'barrel') {
        this.onBarrelBlast(inst.pos.clone(), inst)
        this.kill(inst)
        continue
      }
      if (inst.loose === 2 && k > 0.25) { this.kill(inst); continue }
      const dir = _v.copy(inst.pos).sub(point)
      dir.y = Math.abs(dir.y) + 0.8
      dir.normalize()
      this.disableInstanceCollider(inst)
      inst.state = 1
      inst.vel.copy(dir).multiplyScalar((6 + 14 * k) * power)
      inst.ang.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5)
      inst.age = 0
      this.active.add(inst)
    }
  }

  private kill(inst: Instance): void {
    this.disableInstanceCollider(inst)
    inst.state = 2
    _m.makeScale(0, 0, 0)
    this.setInstMatrix(inst, _m)
    this.active.delete(inst)
  }

  private disableInstanceCollider(inst: Instance): void {
    const collider = inst.collider
    if (!collider || collider.disabled) return
    if (collider.shape === 'circle') this.colliders.disable(collider.id)
    else this.colliders.disableBox(collider.id)
    collider.disabled = true
  }

  /** 從射線命中找出最近的可擊中物件（殭屍由呼叫方另行測試）。 */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): HitInfo | null {
    // 1) 地形：沿射線步進取樣
    let best = maxDist
    let terrainHit = false
    let prevY = origin.y
    const step = 0.9
    for (let d = 1.2; d < maxDist; d += step) {
      _v.copy(origin).addScaledVector(dir, d)
      const h = this.terrain.heightAt(_v.x, _v.z)
      if (_v.y <= h) {
        // 二分法細化
        let a = d - step
        let b = d
        for (let i = 0; i < 6; i += 1) {
          const mid = (a + b) / 2
          _v.copy(origin).addScaledVector(dir, mid)
          if (_v.y <= this.terrain.heightAt(_v.x, _v.z)) b = mid
          else a = mid
        }
        best = b
        terrainHit = true
        break
      }
      prevY = _v.y
    }
    void prevY
    let hit: HitInfo | null = null
    if (terrainHit) {
      _v.copy(origin).addScaledVector(dir, best)
      const n = this.terrain.normalAt(_v.x, _v.z)
      hit = { point: _v.clone(), normal: new THREE.Vector3(n.x, n.y, n.z), dist: best, kind: 'terrain' }
    }
    // 2) 道具（以圓柱近似）
    const check = (inst: Instance) => {
      if (inst.state !== 0) return
      const t = rayCylinder(origin, dir, inst.pos, inst.r, inst.h)
      if (t !== null && t < best) {
        best = t
        _v.copy(origin).addScaledVector(dir, t)
        hit = { point: _v.clone(), normal: _v2.copy(origin).sub(inst.pos).setY(0).normalize().negate().clone(), dist: t, kind: 'prop', instance: inst }
      }
    }
    const visited = new Set<Instance>()
    for (let d = 0; d < Math.min(best, maxDist); d += 6) {
      _v.copy(origin).addScaledVector(dir, d)
      const key = (Math.floor(_v.x / 10) + 1024) * 4096 + (Math.floor(_v.z / 10) + 1024)
      const arr = this.shootGrid.get(key)
      if (!arr) continue
      for (const inst of arr) {
        if (visited.has(inst)) continue
        visited.add(inst)
        check(inst)
      }
    }
    // 3) 建築牆體（軸對齊盒，高度 40m）
    const boxT = this.rayBoxes(origin, dir, Math.min(best, maxDist))
    if (boxT !== null && boxT.t < best) {
      hit = { point: boxT.point, normal: boxT.normal, dist: boxT.t, kind: 'wall' }
    }
    return hit
  }

  private rayBoxes(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { t: number; point: THREE.Vector3; normal: THREE.Vector3 } | null {
    let best: { t: number; point: THREE.Vector3; normal: THREE.Vector3 } | null = null
    const c = this.colliders
    const visited = new Set<number>()
    for (let d = 0; d < maxDist; d += 5) {
      _v.copy(origin).addScaledVector(dir, d)
      const key = (Math.floor(_v.x / 8) + 1024) * 8192 + (Math.floor(_v.z / 8) + 1024)
      const arr = (c as unknown as { boxGrid: Map<number, number[]> }).boxGrid?.get(key)
      if (!arr) continue
      for (const id of arr) {
        if (visited.has(id)) continue
        visited.add(id)
        if (!c.boxActive[id]) continue
        const hx = c.bhx[id]
        const hz = c.bhz[id]
        const yaw = c.byaw[id]
        const co = Math.cos(yaw)
        const si = Math.sin(yaw)
        const rx = origin.x - c.bxs[id]
        const rz = origin.z - c.bzs[id]
        const localOrigin = new THREE.Vector3(co * rx - si * rz, origin.y, si * rx + co * rz)
        const localDir = new THREE.Vector3(co * dir.x - si * dir.z, dir.y, si * dir.x + co * dir.z)
        const t = rayAabb(localOrigin, localDir, 0, 0, 0, hx, 60, hz)
        if (t !== null && t < maxDist && (!best || t < best.t)) {
          const lp = localOrigin.clone().addScaledVector(localDir, t)
          let nx = Math.abs(lp.x) > hx - 0.05 ? Math.sign(lp.x) : 0
          let nz = Math.abs(lp.z) > hz - 0.05 ? Math.sign(lp.z) : 0
          if (Math.abs(nx) + Math.abs(nz) === 0) nx = 1
          const p = origin.clone().addScaledVector(dir, t)
          const n = new THREE.Vector3(co * nx + si * nz, 0, -si * nx + co * nz)
          best = { t, point: p, normal: n }
        }
      }
    }
    return best
  }

  /** 區域名稱（HUD 顯示用）。 */
  regionNameAt(x: number, z: number): string {
    if (this.terrain.urbanAt(x, z) > 0.4) return REGION_NAMES.city
    return REGION_NAMES[this.terrain.regionAt(x, z)]
  }

  /** 殭屍生成密度（依區域與距離）：城市最高、沙漠最低。 */
  zombieDensityAt(x: number, z: number): number {
    const w = this.terrain.weightsAt(x, z)
    return clamp(0.25 + w.city * 1.6 + w.forest * 0.75 + w.grass * 0.55 + w.hills * 0.5 + w.mountain * 0.4 + w.desert * 0.45, 0, 1.6)
  }
}

function rayCylinder(origin: THREE.Vector3, dir: THREE.Vector3, base: THREE.Vector3, radius: number, height: number): number | null {
  // 2D circle intersection, then height check.
  const ox = origin.x - base.x
  const oz = origin.z - base.z
  const a = dir.x * dir.x + dir.z * dir.z
  if (a < 1e-6) return null
  const b = 2 * (ox * dir.x + oz * dir.z)
  const c = ox * ox + oz * oz - radius * radius
  const disc = b * b - 4 * a * c
  if (disc < 0) return null
  const sq = Math.sqrt(disc)
  let t = (-b - sq) / (2 * a)
  if (t < 0) t = (-b + sq) / (2 * a)
  if (t < 0) return null
  const y = origin.y + dir.y * t
  if (y < base.y - 0.2 || y > base.y + height) return null
  return t
}

function rayAabb(o: THREE.Vector3, d: THREE.Vector3, cx: number, y0: number, cz: number, hx: number, h: number, hz: number): number | null {
  let tmin = 0
  let tmax = 1e9
  const lo = [cx - hx, y0, cz - hz]
  const hi = [cx + hx, y0 + h, cz + hz]
  const oo = [o.x, o.y, o.z]
  const dd = [d.x, d.y, d.z]
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(dd[i]) < 1e-8) {
      if (oo[i] < lo[i] || oo[i] > hi[i]) return null
      continue
    }
    const inv = 1 / dd[i]
    let t1 = (lo[i] - oo[i]) * inv
    let t2 = (hi[i] - oo[i]) * inv
    if (t1 > t2) [t1, t2] = [t2, t1]
    tmin = Math.max(tmin, t1)
    tmax = Math.min(tmax, t2)
    if (tmin > tmax) return null
  }
  return tmin > 0 ? tmin : null
}

export { rayCylinder, rayAabb }
export type { Instance, PropKind }
