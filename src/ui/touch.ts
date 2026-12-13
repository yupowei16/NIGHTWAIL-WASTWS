import type { Input } from '../engine/input'

/**
 * 行動裝置觸控：左半浮動搖桿移動、右半拖曳視角、右側射擊／瞄準／跳躍／換彈／互動／背包按鈕。
 * 第一次觸控時自動顯示（`body.has-touch`），桌面玩家完全看不到。
 */
export class TouchControls {
  private stickId: number | null = null
  private lookId: number | null = null
  private origin = { x: 0, y: 0 }
  private last = { x: 0, y: 0 }
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement
  private readonly look: HTMLElement

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
    const layer = root.querySelector<HTMLElement>('.touch')!
    this.stick = layer.querySelector<HTMLElement>('.touch-stick')!
    this.knob = this.stick.querySelector('i')!
    this.look = layer.querySelector<HTMLElement>('.touch-look')!
    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches) enable()
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') enable()
    }, { capture: true })

    const radius = () => Math.min(54, Math.max(38, Math.min(window.innerWidth, window.innerHeight) * 0.12))

    this.stick.addEventListener('pointerdown', e => {
      if (!this.active()) return
      e.preventDefault()
      this.stickId = e.pointerId
      this.stick.setPointerCapture(e.pointerId)
      this.origin = { x: e.clientX, y: e.clientY }
      this.stick.classList.add('active')
      const r = this.stick.getBoundingClientRect()
      this.stick.style.left = `${e.clientX - r.width / 2}px`
      this.stick.style.top = `${e.clientY - r.height / 2}px`
      this.stick.style.bottom = 'auto'
      this.input.method = 'touch'
    })
    this.stick.addEventListener('pointermove', e => {
      if (this.stickId !== e.pointerId) return
      const dx = e.clientX - this.origin.x
      const dy = e.clientY - this.origin.y
      const r = radius()
      const len = Math.hypot(dx, dy)
      const k = len > r ? r / len : 1
      this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
      this.input.setTouchMove((dx * k) / r, (-dy * k) / r)
    })
    const endStick = (e: PointerEvent) => {
      if (this.stickId !== e.pointerId) return
      this.stickId = null
      this.knob.style.transform = ''
      this.stick.classList.remove('active')
      this.input.setTouchMove(0, 0)
    }
    this.stick.addEventListener('pointerup', endStick)
    this.stick.addEventListener('pointercancel', endStick)

    this.look.addEventListener('pointerdown', e => {
      if (!this.active()) return
      e.preventDefault()
      this.lookId = e.pointerId
      this.look.setPointerCapture(e.pointerId)
      this.last = { x: e.clientX, y: e.clientY }
      this.input.method = 'touch'
    })
    this.look.addEventListener('pointermove', e => {
      if (this.lookId !== e.pointerId) return
      const dx = e.clientX - this.last.x
      const dy = e.clientY - this.last.y
      this.last = { x: e.clientX, y: e.clientY }
      this.input.addTouchLook(dx, dy)
    })
    const endLook = (e: PointerEvent) => {
      if (this.lookId === e.pointerId) this.lookId = null
    }
    this.look.addEventListener('pointerup', endLook)
    this.look.addEventListener('pointercancel', endLook)

    layer.querySelectorAll<HTMLElement>('[data-touch]').forEach(btn => {
      const action = btn.dataset.touch as 'fire' | 'ads' | 'jump' | 'reload' | 'interact' | 'satchel'
      const hold = action === 'fire' || action === 'ads'
      const down = (e: PointerEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (!this.active()) return
        btn.classList.add('down')
        if (hold) this.input.setTouchButton(action, true)
        else this.input.touchPress(action)
      }
      const up = (e: PointerEvent) => {
        e.preventDefault()
        btn.classList.remove('down')
        if (hold) this.input.setTouchButton(action, false)
      }
      btn.addEventListener('pointerdown', down)
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
      btn.addEventListener('pointerleave', up)
    })
  }
}
