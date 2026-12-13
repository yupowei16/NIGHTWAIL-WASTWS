// 夜嚎荒原煙霧測試：先 `pnpm build` 產生 dist/，再用 vite preview 起站。
// 以無頭 Chromium 走一遍繁中流程（標題→新遊戲→移動→背包→地圖→商店→暫停→手機版），
// 任何主控台錯誤都會讓測試失敗，截圖輸出到 ./shots/。
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: false })
let browser
const guard = setTimeout(() => fail('逾時'), 260_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}

async function fail(msg) {
  console.error(`smoke: 失敗 — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('預覽伺服器沒有啟動')
}

async function openGame(context, errors) {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url)
  await page.waitForSelector('#ui[data-screen="title"]', { timeout: 40_000 })
  await page.waitForTimeout(800)
  return page
}

const state = page => page.evaluate(() => {
  const { game } = window.__game
  const p = game.player.pos
  return { mode: game.mode, screen: window.__game.ui.screen, pos: { x: p.x, y: p.y, z: p.z }, hp: game.player.hp, money: game.inv.money }
})

try {
  await waitForServer()
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/bin/chromium',
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  }).catch(() => chromium.launch())
  const errors = []

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-TW' })
  const page = await openGame(ctx, errors)
  const lang = await page.evaluate(() => document.documentElement.lang)
  if (lang !== 'zh-Hant') throw new Error(`頁面語言應為 zh-Hant，實際為 ${lang}`)
  const titleText = await page.evaluate(() => document.querySelector('.title')?.textContent ?? '')
  if (!titleText.includes('夜嚎荒原')) throw new Error('標題沒有顯示「夜嚎荒原」')
  await page.screenshot({ path: `${out}/01-title.png` })

  await page.click('[data-act="new"]')
  await page.waitForSelector('#ui[data-screen="hud"]')
  const before = await state(page)
  if (before.mode !== 'playing') throw new Error(`應為 playing，實際 ${before.mode}`)

  await page.mouse.click(640, 360)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1500)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(500)
  const after = await state(page)
  const moved = Math.hypot(after.pos.x - before.pos.x, after.pos.z - before.pos.z)
  if (moved < 0.8) throw new Error(`玩家幾乎沒有移動（${moved.toFixed(2)} m）`)
  console.log(`smoke: 移動 ${moved.toFixed(1)} m，金錢 $${after.money}`)

  await page.keyboard.press('Tab')
  await page.waitForSelector('#ui[data-screen="inventory"]')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/02-inventory.png` })
  await page.keyboard.press('Tab')
  await page.waitForSelector('#ui[data-screen="hud"]')

  await page.keyboard.press('KeyM')
  await page.waitForSelector('#ui[data-screen="map"]')
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/03-map.png` })
  await page.keyboard.press('KeyM')
  await page.waitForSelector('#ui[data-screen="hud"]')

  await page.evaluate(() => {
    const g = window.__game.game
    const s = g.world.shops[0].def
    g.player.teleport(s.x, s.z + 2)
  })
  await page.waitForTimeout(600)
  await page.keyboard.press('KeyE')
  await page.waitForSelector('#ui[data-screen="shop"]')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/04-shop.png` })
  await page.keyboard.press('KeyE')
  await page.waitForSelector('#ui[data-screen="hud"]')

  await page.keyboard.press('Escape')
  await page.waitForSelector('#ui[data-screen="pause"]')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/05-pause.png` })
  await ctx.close()

  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-TW' })
  const phonePage = await openGame(phone, errors)
  await phonePage.tap('[data-act="new"]')
  await phonePage.waitForSelector('#ui[data-screen="hud"]')
  await phonePage.waitForTimeout(1500)
  await phonePage.screenshot({ path: `${out}/07-phone-hud.png` })
  await phone.close()

  if (errors.length) throw new Error(`主控台錯誤：\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: 通過 — 截圖在 ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
