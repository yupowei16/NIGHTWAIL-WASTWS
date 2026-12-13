/**
 * 統一輸入：鍵盤、滑鼠（指標鎖定）、觸控與遊戲手把都轉換成動作狀態。
 * 遊戲邏輯只讀 `move`、`takeLook()`、`held()/pressed()/consume()`，不直接檢查按鍵。
 */
export type Action =
  | 'fire' | 'ads' | 'jump' | 'reload' | 'sprint' | 'interact' | 'heal' | 'grenade'
  | 'satchel' | 'map' | 'help' | 'pause' | 'confirm' | 'flashlight'
  | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6' | 'slot7' | 'slot8' | 'slot9' | 'slot0' | 'cycle'
export type InputMethod = 'keyboard' | 'gamepad' | 'touch'

const KEY_BINDINGS: Record<Action, string[]> = {
  fire: ['KeyJ'],
  ads: ['KeyK'],
  jump: ['Space'],
  reload: ['KeyR'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  interact: ['KeyE'],
  heal: ['KeyQ'],
  grenade: ['KeyG'],
  satchel: ['Tab', 'KeyI'],
  map: ['KeyM'],
  help: ['KeyH'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  flashlight: ['KeyL'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
  slot6: ['Digit6'], slot7: ['Digit7'], slot8: ['Digit8'], slot9: ['Digit9'], slot0: ['Digit0'],
  cycle: ['KeyF'],
}
const MOUSE_BINDINGS: Record<number, Action> = { 0: 'fire', 2: 'ads' }
const MOVE_KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] }
// 標準手把：RT 射擊、LT 開鏡、A 跳躍、X 換彈、B 互動、L3 奔跑、Start 暫停、RB 切武器。
const PAD_BINDINGS: Partial<Record<Action, number[]>> = {
  fire: [7], ads: [6], jump: [0], reload: [2], interact: [1], sprint: [10], pause: [9], confirm: [0], cycle: [5], grenade: [4], flashlight: [3], satchel: [8],
}

export class Input {
  /** 移動意圖 [-1,1]：x = 右移，y = 前進。 */
  readonly move = { x: 0, y: 0 }
  method: InputMethod = 'keyboard'
  sensitivity = 1
  invertY = false
  /** 選單開啟時設為 false，滑鼠不會觸發射擊。 */
  gameplayMouse = true
  private lookX = 0
  private lookY = 0
  private wheel = 0
  private keys = new Set<string>()
  private mouse = new Set<number>()
  private held_ = new Set<Action>()
  private pressed_ = new Set<Action>()
  private touchMove = { x: 0, y: 0 }
  private touchHeld = new Set<Action>()
  private touchPressed = new Set<Action>()
  private listeners: Array<() => void> = []

  constructor(private readonly canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts)
      this.listeners.push(() => target.removeEventListener(type, fn as EventListener, opts))
    }
    on(window, 'keydown', e => {
      const typing = (e.target as HTMLElement | null)?.matches?.('input, textarea, select')
      if (typing) return
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
      this.method = 'keyboard'
      for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
        if (codes.includes(e.code)) this.pressed_.add(action)
      }
    })
    on(window, 'keyup', e => this.keys.delete(e.code))
    on(window, 'blur', () => {
      this.keys.clear()
      this.mouse.clear()
      this.touchHeld.clear()
    })
    on(window, 'mousedown', e => {
      if (document.pointerLockElement !== canvas || !this.gameplayMouse) return
      this.mouse.add(e.button)
      const a = MOUSE_BINDINGS[e.button]
      if (a) this.pressed_.add(a)
      e.preventDefault()
    })
    on(window, 'mouseup', e => this.mouse.delete(e.button))
    on(window, 'contextmenu', e => {
      if (document.pointerLockElement === canvas) e.preventDefault()
    })
    on(window, 'mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      this.lookX += e.movementX * 0.0022 * this.sensitivity
      this.lookY += e.movementY * 0.0022 * this.sensitivity
    })
    on(window, 'wheel', e => {
      if (document.pointerLockElement !== canvas) return
      this.wheel += Math.sign(e.deltaY)
    }, { passive: true })
  }

  /** 由觸控層呼叫：虛擬搖桿。 */
  setTouchMove(x: number, y: number): void {
    this.touchMove.x = x
    this.touchMove.y = y
    if (x !== 0 || y !== 0) this.method = 'touch'
  }

  /** 由觸控層呼叫：拖曳視角。 */
  addTouchLook(dx: number, dy: number): void {
    this.lookX += dx * 0.004 * this.sensitivity
    this.lookY += dy * 0.004 * this.sensitivity
  }

  /** 觸控按鈕按住／放開（射擊、開鏡、奔跑）。 */
  setTouchButton(a: Action, down: boolean): void {
    if (down) {
      if (!this.touchHeld.has(a)) this.touchPressed.add(a)
      this.touchHeld.add(a)
    } else this.touchHeld.delete(a)
    this.method = 'touch'
  }

  /** 由觸控按鈕呼叫。 */
  touchPress(a: Action): void {
    this.touchPressed.add(a)
    this.touchHeld.add(a)
    window.setTimeout(() => this.touchHeld.delete(a), 120)
    this.method = 'touch'
  }

  /** 請求滑鼠指標鎖定（必須由使用者手勢觸發）。 */
  lockPointer(): void {
    if (document.pointerLockElement !== this.canvas) {
      try {
        const p = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined
        p?.catch?.(() => undefined)
      } catch {
        /* 無指標鎖定環境（例如測試瀏覽器） */
      }
    }
  }

  unlockPointer(): void {
    this.mouse.clear()
    if (document.pointerLockElement) document.exitPointerLock()
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas
  }

  /** 每幀取樣連續輸入，並清空上一幀的邊緣觸發。 */
  update(): void {
    this.held_.clear()
    const k = (codes: string[]) => codes.some(code => this.keys.has(code))
    let x = (k(MOVE_KEYS.right) ? 1 : 0) - (k(MOVE_KEYS.left) ? 1 : 0)
    let y = (k(MOVE_KEYS.up) ? 1 : 0) - (k(MOVE_KEYS.down) ? 1 : 0)
    for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
      if (k(codes)) this.held_.add(action)
    }
    if (this.gameplayMouse) for (const b of this.mouse) if (MOUSE_BINDINGS[b]) this.held_.add(MOUSE_BINDINGS[b])
    for (const a of this.touchHeld) this.held_.add(a)
    for (const a of this.touchPressed) this.pressed_.add(a)
    this.touchPressed.clear()
    const pad = navigator.getGamepads?.().find(p => p && p.connected)
    if (pad) {
      const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v)
      const lx = dead(pad.axes[0] ?? 0)
      const ly = dead(pad.axes[1] ?? 0)
      const rx = dead(pad.axes[2] ?? 0)
      const ry = dead(pad.axes[3] ?? 0)
      if (lx !== 0 || ly !== 0 || rx !== 0 || ry !== 0 || pad.buttons.some(b => b.pressed)) this.method = 'gamepad'
      if (lx !== 0 || ly !== 0) {
        x = lx
        y = -ly
      }
      if (rx !== 0 || ry !== 0) {
        this.lookX += rx * 0.045 * this.sensitivity
        this.lookY += ry * 0.035 * this.sensitivity
      }
      for (const [action, buttons] of Object.entries(PAD_BINDINGS) as [Action, number[]][]) {
        const down = buttons.some(b => pad.buttons[b]?.pressed)
        if (down && !this.held_.has(action)) this.pressed_.add(action)
        if (down) this.held_.add(action)
      }
    }
    const tl = Math.hypot(this.touchMove.x, this.touchMove.y)
    if (tl > 0.05) {
      x = this.touchMove.x
      y = this.touchMove.y
    }
    this.move.x = Math.max(-1, Math.min(1, x))
    this.move.y = Math.max(-1, Math.min(1, y))
    if (this.method !== 'touch') {
      this.touchMove.x = 0
      this.touchMove.y = 0
    }
  }

  /** 取出並清空累積的視角位移（已套用靈敏度與 Y 軸反轉）。 */
  takeLook(): { x: number; y: number } {
    const y = this.invertY ? -this.lookY : this.lookY
    const out = { x: this.lookX, y }
    this.lookX = 0
    this.lookY = 0
    return out
  }

  takeWheel(): number {
    const w = this.wheel
    this.wheel = 0
    return w
  }

  /** 每幀模擬結束後呼叫，清除未被消費的邊緣觸發。 */
  endFrame(): void {
    this.pressed_.clear()
  }

  held(a: Action): boolean {
    return this.held_.has(a)
  }

  pressed(a: Action): boolean {
    return this.pressed_.has(a)
  }

  /** 消費一次邊緣觸發（同一幀內只會回傳 true 一次）。 */
  consume(a: Action): boolean {
    if (!this.pressed_.has(a)) return false
    this.pressed_.delete(a)
    return true
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
  }
}
