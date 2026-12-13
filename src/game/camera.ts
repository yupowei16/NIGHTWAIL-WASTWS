import * as THREE from 'three'

/** 垂直視野轉為適合目前長寬比的值；直式螢幕保留水平視野，避免左右看不見。 */
export function effectiveFov(fov: number, aspect: number): number {
  if (aspect >= 1) return fov
  const h = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * aspect)
  return (h * 180) / Math.PI
}

/**
 * 第一人稱相機：滑鼠／搖桿視角、後座力回復、走路搖晃、受擊震動與瞄準縮放。
 */
export class FpsCamera {
  readonly camera: THREE.PerspectiveCamera
  yaw = 0
  pitch = 0
  /** 後座力造成的額外俯仰／偏航，會自動回復。 */
  recoilPitch = 0
  recoilYaw = 0
  private bobT = 0
  private bobAmp = 0
  shakeAmp = 0
  private shakeT = 0
  /** 0 = 腰射，1 = 完全開鏡。 */
  ads = 0
  sprintBlend = 0
  private roll = 0
  reducedMotion = false

  constructor() {
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.06, 1400)
    this.camera.rotation.order = 'YXZ'
  }

  get position(): THREE.Vector3 {
    return this.camera.position
  }

  addRecoil(pitch: number, yaw: number): void {
    this.recoilPitch += pitch
    this.recoilYaw += yaw
  }

  shake(amount: number): void {
    if (this.reducedMotion) amount *= 0.35
    this.shakeAmp = Math.min(1.2, Math.max(this.shakeAmp, amount))
    this.shakeT = 0
  }

  /**
   * @param look  滑鼠位移（弧度）
   * @param eye   眼睛在世界中的位置
   * @param opts  移動狀態，用於搖晃與 FOV
   */
  update(dt: number, look: { x: number; y: number }, eye: THREE.Vector3, opts: { speed: number; sprinting: boolean; ads: number; fov: number; aspect: number; grounded: boolean; zoom?: number }): void {
    this.yaw -= look.x
    this.pitch = THREE.MathUtils.clamp(this.pitch - look.y, -1.45, 1.45)
    // 後座力回復
    const back = Math.min(1, dt * 9)
    this.recoilPitch -= this.recoilPitch * back
    this.recoilYaw -= this.recoilYaw * back
    this.ads += (opts.ads - this.ads) * Math.min(1, dt * 12)
    this.sprintBlend += ((opts.sprinting ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 6)
    // 走路搖晃
    const moving = opts.speed > 0.4 && opts.grounded
    this.bobAmp += ((moving ? Math.min(1, opts.speed / 7) : 0) - this.bobAmp) * Math.min(1, dt * 8)
    this.bobT += dt * (6.5 + opts.speed * 0.55)
    const bob = this.bobAmp * (1 - this.ads * 0.7)
    const bx = Math.cos(this.bobT) * 0.035 * bob
    const by = Math.abs(Math.sin(this.bobT)) * 0.05 * bob
    // 震動
    this.shakeT += dt
    const s = this.shakeAmp * Math.exp(-this.shakeT * 5)
    const sx = Math.sin(this.shakeT * 61) * s * 0.06
    const sy = Math.sin(this.shakeT * 47 + 1.3) * s * 0.06
    this.roll += ((Math.cos(this.bobT * 0.5) * 0.006 * bob) - this.roll) * Math.min(1, dt * 6)
    this.camera.position.set(eye.x + bx * 0.6, eye.y + by, eye.z)
    this.camera.rotation.set(this.pitch + this.recoilPitch + sy, this.yaw + this.recoilYaw + sx, this.roll + (opts.sprinting ? 0.012 : 0))
    const zoom = Math.max(1, opts.zoom ?? 1)
    const zoomFov = zoom > 1 ? opts.fov / (1 + this.ads * (zoom - 1) * 0.92) : opts.fov - this.ads * opts.fov * 0.08
    const fov = zoomFov + this.sprintBlend * 4
    const target = effectiveFov(fov, opts.aspect)
    if (Math.abs(this.camera.fov - target) > 0.01) {
      this.camera.fov = target
      this.camera.updateProjectionMatrix()
    }
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 2.5)
  }
}
