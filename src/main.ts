import './styles/main.css'
import { Renderer } from './engine/renderer'
import { Input } from './engine/input'
import { Audio } from './engine/audio'
import { SaveStore } from './engine/save'
import { Ui } from './ui/ui'
import { TouchControls } from './ui/touch'
import { Game } from './game/game'

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement
  const uiRoot = document.getElementById('ui') as HTMLElement
  const save = new SaveStore()
  const ui = new Ui(uiRoot)
  const input = new Input(canvas)
  const audio = new Audio()
  const renderer = new Renderer(canvas, save.data.quality)
  const game = new Game(renderer, input, audio, ui)
  new TouchControls(uiRoot, input, () => game.mode === 'playing')
  ui.syncSettings(save.data)
  ui.setScreen('boot')
  ui.setBootProgress(0.02, 'IGNITING THE NIGHT…')

  await game.load((f, label) => ui.setBootProgress(f, label))
  game.applySettings()
  ui.setTitleStats(game.titleStats())
  ui.setScreen('title')

  let last = performance.now()
  const frame = (now: number): void => {
    requestAnimationFrame(frame)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    input.update()
    let left = dt
    let guard = 0
    while (left > 1e-4 && guard < 8) {
      const s = Math.min(1 / 60, left)
      try {
        game.step(s)
      } catch (err) {
        console.error('[game] step', err)
      }
      left -= s
      guard += 1
    }
    input.endFrame()
    try {
      game.render(dt)
    } catch (err) {
      console.error('[game] render', err)
    }
  }
  requestAnimationFrame(frame)

  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && game.mode === 'playing' && input.method !== 'touch') {
      window.setTimeout(() => {
        if (!document.pointerLockElement && game.mode === 'playing') game.pause()
      }, 200)
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.pause()
  })
  canvas.addEventListener('click', () => {
    if (game.mode === 'playing' && !input.locked) input.lockPointer()
  })
  window.addEventListener('beforeunload', () => {
    if (game.mode !== 'title') game.saveProgress(true)
  })
  const firstGesture = (): void => {
    audio.unlock()
    audio.onTitle = game.mode === 'title'
    audio.startMusic()
  }
  window.addEventListener('pointerdown', firstGesture, { once: true })
  window.addEventListener('keydown', firstGesture, { once: true })

  // 測試與除錯用的唯讀入口（smoke 測試會檢查這裡的狀態）。
  ;(window as unknown as { __game: unknown }).__game = { game, ui, input, save }
}

boot().catch(err => {
  console.error(err)
  const msg = String((err as Error)?.stack ?? err)
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">${msg}</pre>`)
})
