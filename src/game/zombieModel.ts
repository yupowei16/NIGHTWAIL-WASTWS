import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type AnyAttribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

function toFloat(attr: AnyAttribute): Float32Array {
  const out = new Float32Array(attr.count * attr.itemSize)
  for (let i = 0; i < attr.count; i += 1) for (let j = 0; j < attr.itemSize; j += 1) out[i * attr.itemSize + j] = attr.getComponent(i, j)
  return out
}

/**
 * 殭屍 GLB 由三百多片獨立網格組成，而且每片都有自己的反向綁定矩陣（同一副骨頭、不同的
 * 綁定姿勢）。逐片繪製會產生數千個 draw call，因此先把每片網格的頂點換算到第一副骨架的
 * 綁定空間（依各頂點主要影響的骨頭），再依材質合併成十幾個網格。骨架與動畫保持原樣。
 */
export function mergeZombieMeshes(root: THREE.Object3D): THREE.Object3D {
  const skinned: THREE.SkinnedMesh[] = []
  root.traverse(o => {
    const s = o as THREE.SkinnedMesh
    if (s.isSkinnedMesh) skinned.push(s)
  })
  if (skinned.length <= 1) return root

  const skeleton = skinned[0].skeleton
  const bindMatrix = skinned[0].bindMatrix.clone()
  const canonIndex = new Map<THREE.Bone, number>()
  skeleton.bones.forEach((bone, i) => canonIndex.set(bone, i))

  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
  for (const m of skinned) {
    const src = m.geometry
    const pos = src.getAttribute('position')
    const nor = src.getAttribute('normal')
    const uv = src.getAttribute('uv')
    const si = src.getAttribute('skinIndex')
    const sw = src.getAttribute('skinWeight')
    if (!pos || !si || !sw) continue
    const count = pos.count
    const P = toFloat(pos)
    const N = nor ? toFloat(nor) : null
    const UV = uv ? toFloat(uv) : new Float32Array(count * 2)
    const I = si.array
    const W = toFloat(sw)
    // 這片網格的骨架 → 統一骨架索引，並記下每根骨頭的綁定矩陣差異。
    const skin = m.skeleton
    const local: number[] = []
    const fix: (THREE.Matrix4 | null)[] = []
    for (let i = 0; i < skin.bones.length; i += 1) {
      const ci = canonIndex.get(skin.bones[i])
      local[i] = ci ?? 0
      if (ci === undefined) { fix[i] = null; continue }
      fix[i] = new THREE.Matrix4().copy(skeleton.boneInverses[ci]).invert().multiply(skin.boneInverses[i])
    }
    const outPos = new Float32Array(count * 3)
    const outNor = new Float32Array(count * 3)
    const outUv = new Float32Array(count * 2)
    const outIdx = new Float32Array(count * 4)
    const outW = new Float32Array(count * 4)
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (let i = 0; i < count; i += 1) {
      let best = 0
      let bw = -1
      for (let j = 0; j < 4; j += 1) {
        const w = W[i * 4 + j]
        if (w > bw) { bw = w; best = j }
      }
      const srcBone = I[i * 4 + best]
      const M = fix[srcBone]
      v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
      if (M) v.applyMatrix4(M)
      outPos[i * 3] = v.x; outPos[i * 3 + 1] = v.y; outPos[i * 3 + 2] = v.z
      if (N) {
        n.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2])
        if (M) n.transformDirection(M)
        outNor[i * 3] = n.x; outNor[i * 3 + 1] = n.y; outNor[i * 3 + 2] = n.z
      }
      outUv[i * 2] = UV[i * 2]; outUv[i * 2 + 1] = UV[i * 2 + 1]
      for (let j = 0; j < 4; j += 1) {
        outIdx[i * 4 + j] = local[I[i * 4 + j]] ?? 0
        outW[i * 4 + j] = W[i * 4 + j]
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(outPos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(outNor, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(outUv, 2))
    g.setAttribute('skinIndex', new THREE.BufferAttribute(outIdx, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(outW, 4))
    if (src.index) g.setIndex(src.index.clone())
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
    const list = byMaterial.get(mat) ?? []
    list.push(g)
    byMaterial.set(mat, list)
  }

  const merged: THREE.SkinnedMesh[] = []
  for (const [mat, geoms] of byMaterial) {
    const geo = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false)
    if (!geo) continue
    if (geoms.length > 1) for (const g of geoms) g.dispose()
    const mesh = new THREE.SkinnedMesh(geo, mat)
    mesh.name = `zombie-${mat.name || 'part'}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.bind(skeleton, bindMatrix)
    merged.push(mesh)
  }
  if (!merged.length) return root

  for (const m of skinned) m.removeFromParent()
  for (const m of merged) root.add(m)
  root.userData.merged = merged.length
  return root
}

/** 單一殭屍的動畫控制器：在 Idle／Walk／Run／Attack 之間交叉淡入。 */
export class ZombieAnimator {
  private readonly mixer: THREE.AnimationMixer
  private readonly actions: Record<string, THREE.AnimationAction> = {}
  private current = ''

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip)
      action.enabled = true
      if (clip.name === 'Attack') {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      this.actions[clip.name] = action
    }
  }

  get ready(): boolean {
    return Object.keys(this.actions).length > 0
  }

  /** 依移動速度與戰鬥狀態選擇動畫；attack 為一次性揮擊。 */
  play(name: string, fade = 0.25, speed = 1): void {
    const next = this.actions[name]
    if (!next) return
    next.timeScale = speed
    if (this.current === name) return
    const prev = this.actions[this.current]
    next.reset().setEffectiveWeight(1).play()
    if (prev) prev.crossFadeTo(next, fade, false)
    this.current = name
  }

  /** 重新播放一次性動作（例如每次攻擊）。 */
  restart(name: string, fade = 0.15): void {
    const next = this.actions[name]
    if (!next) return
    const prev = this.actions[this.current]
    next.reset().setEffectiveWeight(1).play()
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false)
    this.current = name
  }

  /** 受擊／倒地時凍結姿勢，避免繼續播放跑步。 */
  pause(): void {
    this.mixer.timeScale = 0
  }

  resume(): void {
    this.mixer.timeScale = 1
  }

  update(dt: number): void {
    this.mixer.update(dt)
  }

  dispose(): void {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.mixer.getRoot()!)
  }
}
