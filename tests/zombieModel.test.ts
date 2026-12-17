import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { mergeZombieMeshes, ZombieAnimator } from '../src/game/zombieModel'

describe('zombie animation root alignment', () => {
  it('strips root locomotion transforms while preserving limb animation', () => {
    const actor = new THREE.Group()
    const armature = new THREE.Group()
    const rootBone = new THREE.Bone()
    rootBone.name = 'DEF-root'
    rootBone.position.set(0, 1, 0)
    const pelvis = new THREE.Bone()
    pelvis.name = 'DEF-pelvis'
    rootBone.add(pelvis)
    armature.add(rootBone)
    actor.add(armature)

    const clip = new THREE.AnimationClip('Run', 1, [
      new THREE.VectorKeyframeTrack('DEF-root.position', [0, 1], [0, 1, 0, 0, 1, 4]),
      new THREE.QuaternionKeyframeTrack('DEF-root.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.7071, 0, 0.7071]),
      new THREE.VectorKeyframeTrack('DEF-root.scale', [0, 1], [1, 1, 1, 2, 2, 2]),
      new THREE.VectorKeyframeTrack('DEF-pelvis.position', [0, 1], [0, 0, 0, 0, 0.2, 0]),
    ])

    const animator = new ZombieAnimator(actor, [clip])
    animator.play('Run')
    animator.update(0.5)

    expect(rootBone.position.z).toBeCloseTo(0)
    expect(rootBone.scale.x).toBeCloseTo(1)
    expect(pelvis.position.y).toBeCloseTo(0.1)
    expect(clip.tracks).toHaveLength(4)
    animator.dispose()
  })

  it('keeps original skinned meshes when weighted bones have incompatible bind transforms', () => {
    const root = new THREE.Group()
    const rootBone = new THREE.Bone()
    const childBone = new THREE.Bone()
    rootBone.name = 'DEF-root'
    childBone.name = 'DEF-child'
    rootBone.add(childBone)
    root.add(rootBone)

    const identity = new THREE.Matrix4()
    const shifted = new THREE.Matrix4().makeTranslation(2, 0, 0)
    const canonical = new THREE.Skeleton([rootBone, childBone], [identity.clone(), identity.clone()])
    const incompatible = new THREE.Skeleton([rootBone, childBone], [identity.clone(), shifted])
    const material = new THREE.MeshStandardMaterial()
    const makeMesh = (skeleton: THREE.Skeleton) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4))
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0], 4))
      const mesh = new THREE.SkinnedMesh(geometry, material)
      mesh.bind(skeleton, new THREE.Matrix4())
      return mesh
    }
    const first = makeMesh(canonical)
    const second = makeMesh(incompatible)
    root.add(first, second)

    const result = mergeZombieMeshes(root)
    const preserved: THREE.SkinnedMesh[] = []
    result.traverse(object => { if ((object as THREE.SkinnedMesh).isSkinnedMesh) preserved.push(object as THREE.SkinnedMesh) })

    expect(result).toBe(root)
    expect(result.userData.mergeSkipped).toBe('weighted bones use incompatible bind transforms')
    expect(preserved).toHaveLength(2)
  })
})
