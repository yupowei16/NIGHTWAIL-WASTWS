// Nightwail Wastes smoke test: run `pnpm build` first, then start Vite preview.
// Chromium checks title, gameplay, movement, inventory, map, shop, pause and mobile HUD.
// Any console error fails the test; screenshots are written to ./shots/.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--config', 'scripts/manus-game-assets/vite.config.mjs', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: false })
let browser
let failed = false
const guard = setTimeout(() => fail('Timed out'), 260_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}

async function fail(msg) {
  if (failed) return
  failed = true
  console.error(`smoke: failed — ${msg}`)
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
  throw new Error('Preview server did not start')
}

async function waitForScreen(page, expected, timeout = 40_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const screen = await page.evaluate(() => document.querySelector('#ui')?.getAttribute('data-screen') ?? '')
    if (screen === expected) return
    await page.waitForTimeout(100)
  }
  throw new Error(`Expected screen "${expected}", received "${await page.evaluate(() => document.querySelector('#ui')?.getAttribute('data-screen') ?? 'missing')}"`)
}

async function openGame(context, errors) {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await waitForScreen(page, 'title')
  await page.waitForTimeout(800)
  return page
}

const state = page => page.evaluate(() => {
  const { game } = window.__game
  const p = game.player.pos
  return { mode: game.mode, screen: window.__game.ui.screen, pos: { x: p.x, y: p.y, z: p.z }, hp: game.player.hp, money: game.inv.money }
})

async function assertEnglish(page, screen) {
  const text = await page.locator('#ui').innerText()
  if (/[\u3400-\u9fff]/u.test(text)) throw new Error(`${screen} contains non-English CJK text`)
}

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
  if (lang !== 'en') throw new Error(`Expected page language "en", received "${lang}"`)
  const titleText = await page.evaluate(() => document.querySelector('.title')?.textContent ?? '')
  if (!titleText.includes('NIGHTWAIL')) throw new Error('English game title is missing')
  await assertEnglish(page, 'Title screen')
  await page.screenshot({ path: `${out}/01-title.png` })

  const startButton = await page.locator('[data-act="new"]').boundingBox()
  if (!startButton) throw new Error('Start button is not visible')
  await page.mouse.click(startButton.x + startButton.width / 2, startButton.y + startButton.height / 2)
  await waitForScreen(page, 'hud')
  await assertEnglish(page, 'HUD')
  const before = await state(page)
  if (before.mode !== 'playing') throw new Error(`Expected playing mode, received ${before.mode}`)
  if (before.money !== 2000) throw new Error(`A new game should start with $2,000, received $${before.money}`)

  await page.mouse.click(640, 360)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1500)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(500)
  const after = await state(page)
  const moved = Math.hypot(after.pos.x - before.pos.x, after.pos.z - before.pos.z)
  if (moved < 0.2) throw new Error(`Movement input did not move the player (${moved.toFixed(2)} m)`)
  console.log(`smoke: moved ${moved.toFixed(1)} m, money $${after.money}`)

  await page.keyboard.press('Tab')
  await waitForScreen(page, 'inventory')
  await assertEnglish(page, 'Inventory')
  await page.waitForTimeout(300)
  await page.keyboard.press('Tab')
  await waitForScreen(page, 'hud')

  await page.keyboard.press('KeyM')
  await waitForScreen(page, 'map')
  await assertEnglish(page, 'Map')
  await page.waitForTimeout(500)
  await page.keyboard.press('KeyM')
  await waitForScreen(page, 'hud')

  await page.evaluate(() => {
    const g = window.__game.game
    const s = g.world.shops[0].def
    g.player.teleport(s.x, s.z + 2)
  })
  await page.waitForTimeout(600)
  await page.keyboard.press('KeyE')
  await waitForScreen(page, 'shop')
  await assertEnglish(page, 'Shop')
  await page.waitForTimeout(400)
  await page.keyboard.press('KeyE')
  await waitForScreen(page, 'hud')

  await page.keyboard.press('Escape')
  await waitForScreen(page, 'pause')
  await assertEnglish(page, 'Pause screen')
  await page.waitForTimeout(300)
  await ctx.close()

  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-TW' })
  const phonePage = await openGame(phone, errors)
  const phoneStart = await phonePage.locator('[data-act="new"]').boundingBox()
  if (!phoneStart) throw new Error('Mobile start button is not visible')
  await phonePage.locator('[data-act="new"]').tap({ timeout: 10_000 })
  await waitForScreen(phonePage, 'hud')
  await assertEnglish(phonePage, 'Mobile HUD')
  await phonePage.waitForTimeout(1500)
  await phone.close()

  if (errors.length) throw new Error(`Console errors:\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: passed — screenshots are in ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
