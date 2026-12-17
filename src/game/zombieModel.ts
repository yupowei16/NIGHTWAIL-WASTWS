import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type AnyAttribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

function toFloat(attr: AnyAttribute): Float32Array {
  const out = new Float32Array(attr.count * attr.itemSize)
  for (let i = 0; i < attr.count; i += 1) for (let j = 0; j < attr.itemSize; j += 1) out[i * attr.itemSize + j] = attr.getComponent(i, j)
  return out
}

/**
 * Merge the many skinned pieces only when each piece has one exact bind-space correction shared
 * by every bone that actually weights its vertices. If that cannot be proven, keep the original
 * GLB hierarchy: approximating a four-bone skin with its dominant bone makes the animated mesh
 * drift or tear away from the actor root.
 */
export function mergeZombieMeshes(root: THREE.Object3D): THREE.Object3D {
  const skinned: THREE.SkinnedMesh[] = []
  root.traverse(o => {
    const s = o as THREE.SkinnedMesh
    if (s.isSkinnedMesh) skinned.push(s)
  })
  if (skinned.length <= 1) return root

  root.updateMatrixWorld(true)
  const canonical = skinned[0]
  const skeleton = canonical.skeleton
  const bindMatrix = canonical.bindMatrix.clone()
  const canonicalBindInverse = bindMatrix.clone().invert()
  const rootWorldInverse = root.matrixWorld.clone().invert()
  const canonicalLocal = rootWorldInverse.multiply(canonical.matrixWorld)
  const canonIndex = new Map<THREE.Bone, number>()
  skeleton.bones.forEach((bone, i) => canonIndex.set(bone, i))

  const bindInfo = new Map<THREE.SkinnedMesh, { boneIndices: number[]; correction: THREE.Matrix4 }>()
  for (const m of skinned) {
    const skinIndex = m.geometry.getAttribute('skinIndex')
    const skinWeight = m.geometry.getAttribute('skinWeight')
    if (!skinIndex || !skinWeight || m.skeleton.bones.length !== skeleton.bones.length) {
      root.userData.mergeSkipped = 'missing skin attributes or mismatched skeleton'
      return root
    }
    const skin = m.skeleton
    const boneIndices: number[] = []
    const correctionByBone: (THREE.Matrix4 | undefined)[] = []
    for (let i = 0; i < skin.bones.length; i += 1) {
      const canonicalIndex = canonIndex.get(skin.bones[i])
      if (canonicalIndex === undefined || !skin.boneInverses[i] || !skeleton.boneInverses[canonicalIndex]) {
        root.userData.mergeSkipped = 'skeleton bones cannot be mapped exactly'
        return root
      }
      boneIndices[i] = canonicalIndex
      correctionByBone[i] = canonicalBindInverse.clone()
        .multiply(skeleton.boneInverses[canonicalIndex].clone().invert())
        .multiply(skin.boneInverses[i])
        .multiply(m.bindMatrix)
    }

    const indices = skinIndex.array
    const weights = toFloat(skinWeight)
    const usedBones = new Set<number>()
    for (let vertex = 0; vertex < skinIndex.count; vertex += 1) {
      for (let j = 0; j < 4; j += 1) {
        if (weights[vertex * 4 + j] > 1e-6) usedBones.add(Number(indices[vertex * 4 + j]))
      }
    }
    let correction: THREE.Matrix4 | undefined
    for (const boneIndex of usedBones) {
      const candidate = correctionByBone[boneIndex]
      if (!candidate) {
        root.userData.mergeSkipped = 'weighted bone has no compatible bind transform'
        return root
      }
      if (!correction) correction = candidate
      else if (candidate.elements.some((value, i) => Math.abs(value - correction!.elements[i]) > 1e-4)) {
        root.userData.mergeSkipped = 'weighted bones use incompatible bind transforms'
        return root
      }
    }
    if (!correction) {
      root.userData.mergeSkipped = 'skinned mesh has no weighted bones'
      return root
    }
    bindInfo.set(m, { boneIndices, correction })
  }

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
    const info = bindInfo.get(m)!
    const outPos = new Float32Array(count * 3)
    const outNor = new Float32Array(count * 3)
    const outUv = new Float32Array(count * 2)
    const outIdx = new Float32Array(count * 4)
    const outW = new Float32Array(count * 4)
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(info.correction)
    for (let i = 0; i < count; i += 1) {
      v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
      v.applyMatrix4(info.correction)
      outPos[i * 3] = v.x; outPos[i * 3 + 1] = v.y; outPos[i * 3 + 2] = v.z
      if (N) {
        n.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2])
        n.applyMatrix3(normalMatrix).normalize()
        outNor[i * 3] = n.x; outNor[i * 3 + 1] = n.y; outNor[i * 3 + 2] = n.z
      }
      outUv[i * 2] = UV[i * 2]; outUv[i * 2 + 1] = UV[i * 2 + 1]
      for (let j = 0; j < 4; j += 1) {
        outIdx[i * 4 + j] = info.boneIndices[Number(I[i * 4 + j])] ?? 0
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
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(canonicalLocal)
    mesh.matrixWorldNeedsUpdate = true
    mesh.bind(skeleton, bindMatrix)
    merged.push(mesh)
  }
  if (!merged.length) return root

  for (const m of skinned) m.removeFromParent()
  for (const m of merged) root.add(m)
  root.updateMatrixWorld(true)
  root.userData.merged = merged.length
  return root
}

const ROOT_TRANSFORM_PROPERTIES = new Set(['position', 'quaternion', 'rotation', 'scale'])

/**
 * The GLB locomotion clips contain translation/turning keys on the skeleton's top bone.
 * Gameplay already moves and yaws the actor root, so keep those clips in place to prevent
 * the rendered body from drifting away from its collider and hit target.
 */
function inPlaceClip(root: THREE.Object3D, clip: THREE.AnimationClip): THREE.AnimationClip {
  const rootBones = new Set<string>()
  root.traverse(object => {
    const bone = object as THREE.Bone
    if (bone.isBone && !(bone.parent as THREE.Bone | null)?.isBone) rootBones.add(bone.name)
  })
  if (!rootBones.size) return clip

  const result = clip.clone()
  result.tracks = result.tracks.filter(track => {
    const separator = track.name.lastIndexOf('.')
    if (separator < 0) return true
    const nodePath = track.name.slice(0, separator)
    const nodeName = nodePath.split('/').pop() ?? nodePath
    const property = track.name.slice(separator + 1).split(/[.[\\]]/)[0]
    return !(rootBones.has(nodeName) && ROOT_TRANSFORM_PROPERTIES.has(property))
  })
  return result
}

/** 單一殭屍的動畫控制器：在 Idle／Walk／Run／Attack 之間交叉淡入。 */
export class ZombieAnimator {
  private readonly mixer: THREE.AnimationMixer
  private readonly actions: Record<string, THREE.AnimationAction> = {}
  private current = ''

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of clips) {
      const action = this.mixer.clipAction(inPlaceClip(root, clip))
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
