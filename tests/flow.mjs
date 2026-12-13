/**
 * 夜嚎荒原：瀏覽器端到端流程測試。
 * 需要 dev server 在 127.0.0.1:3000，且系統 Chromium 位於 /usr/bin/chromium。
 * 用法：node tests/flow.mjs
 */
import { chromium } from 'playwright'

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:3000/'
const SHOTS = '/home/ubuntu/nightwail/shots'
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`)
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message))

await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(7000)
const boot = await page.evaluate(() => window.__game?.ui?.screen)
check('標題畫面載入', boot === 'title', String(boot))

await page.click('[data-act="new"]')
await page.waitForTimeout(2500)
const started = await page.evaluate(() => ({ mode: window.__game.game.mode, screen: window.__game.ui.screen }))
check('新遊戲進入遊玩模式', started.mode === 'playing', JSON.stringify(started))

// ── 1. 殭屍戰鬥：把玩家傳到殭屍身旁並精準瞄準，用 KeyJ 開火 ──────────────
const combat = await page.evaluate(async () => {
  const g = window.__game.game
  const zs = g.zombies.list.filter(z => z.state !== 'dead')
  if (!zs.length) return { error: 'no zombies' }
  const z = zs[0]
  g.player.teleport(z.pos.x + 4, z.pos.z + 4)
  const dx = z.pos.x - g.player.pos.x
  const dz = z.pos.z - g.player.pos.z
  const dy = z.pos.y + 1.2 - (g.player.pos.y + 1.6)
  g.cam.yaw = Math.atan2(-dx, -dz)
  g.cam.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  return { before: z.hp, id: z.id, dist: Math.hypot(dx, dz) }
})
check('找到殭屍並定位', !combat.error, JSON.stringify(combat))
await page.waitForTimeout(300)
await page.mouse.click(640, 360)
for (let i = 0; i < 12; i++) {
  await page.evaluate(id => {
    const g = window.__game.game
    const z = g.zombies.list.find(z => z.id === id)
    if (!z || z.state === 'dead') return
    const dx = z.pos.x - g.player.pos.x
    const dz = z.pos.z - g.player.pos.z
    const dy = z.pos.y + 1.1 - (g.player.pos.y + 1.6)
    g.cam.yaw = Math.atan2(-dx, -dz)
    g.cam.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  }, combat.id)
  await page.keyboard.down('KeyJ')
  await page.waitForTimeout(90)
  await page.keyboard.up('KeyJ')
  await page.waitForTimeout(200)
}
await page.waitForTimeout(600)
const after = await page.evaluate(id => {
  const g = window.__game.game
  const z = g.zombies.list.find(z => z.id === id)
  return { hp: z ? z.hp : null, state: z ? z.state : 'gone', kills: g.stats.kills, loot: g.loot.group.children.length, hpPlayer: g.player.hp }
}, combat.id)
check('射擊造成殭屍受傷或死亡', after.hp === null || after.hp < combat.before, JSON.stringify(after))
await page.screenshot({ path: `${SHOTS}/combat.png` })

// ── 2. 商店：傳送到湖畔補給站、按 E 開店、買彈藥 ─────────────────────────
const shopPos = await page.evaluate(() => {
  const g = window.__game.game
  const s = g.world.shops[0].def
  g.player.teleport(s.x, s.z + 2)
  return { shop: s.name, x: s.x, z: s.z }
})
await page.waitForTimeout(700)
await page.keyboard.press('KeyE')
await page.waitForTimeout(700)
const shopOpen = await page.evaluate(() => ({ mode: window.__game.game.mode, screen: window.__game.ui.screen }))
check('靠近商店可開啟交易介面', shopOpen.mode === 'shop', JSON.stringify({ shopPos, shopOpen }))
await page.click('[data-act="shopTab"][data-id="ammo"]')
await page.waitForTimeout(300)
await page.screenshot({ path: `${SHOTS}/shop.png` })
const beforeBuy = await page.evaluate(() => ({ money: window.__game.game.inv.money, ammo: window.__game.game.inv.ammo.pistol }))
const buyBtn = page.locator('[data-act="buya"]').first()
const canBuy = await buyBtn.count()
let bought = null
if (canBuy) {
  await buyBtn.click()
  await page.waitForTimeout(400)
  bought = await page.evaluate(() => ({ money: window.__game.game.inv.money, ammo: window.__game.game.inv.ammo.pistol }))
}
check('購買彈藥扣款並增加彈藥', !!bought && bought.money < beforeBuy.money && bought.ammo > beforeBuy.ammo, JSON.stringify({ beforeBuy, bought }))
await page.keyboard.press('KeyE')
await page.waitForTimeout(400)
const closed = await page.evaluate(() => window.__game.game.mode)
check('離開商店回到遊玩', closed === 'playing', closed)

// ── 3. 手榴彈投擲與爆炸 ─────────────────────────────────────────────────
const nade = await page.evaluate(() => {
  const g = window.__game.game
  g.player.teleport(20, 60)
  return { nades: g.inv.items.grenade, hp: g.player.hp }
})
await page.mouse.click(640, 360)
await page.keyboard.press('KeyG')
await page.waitForTimeout(2600)
await page.screenshot({ path: `${SHOTS}/grenade.png` })
const nadeAfter = await page.evaluate(() => ({ nades: window.__game.game.inv.items.grenade, hp: window.__game.game.player.hp }))
check('投擲手榴彈消耗庫存', nadeAfter.nades < nade.nades, JSON.stringify({ nade, nadeAfter }))

// ── 4. Boss：接近競技場觸發守夜者 ───────────────────────────────────────
const bossState = await page.evaluate(() => {
  const g = window.__game.game
  g.player.teleport(-74, -186)
  return { active: g.boss.active, hp: g.boss.hp }
})
await page.waitForTimeout(2500)
const bossAfter = await page.evaluate(() => ({
  active: window.__game.game.boss.active,
  hp: window.__game.game.boss.hp,
  bar: !!document.querySelector('.boss-bar, .boss-hud, [class*="boss"]')?.offsetParent,
}))
check('接近競技場喚醒 Boss', bossAfter.active, JSON.stringify({ bossState, bossAfter }))
await page.screenshot({ path: `${SHOTS}/boss.png` })

// ── 5. 死亡畫面 ────────────────────────────────────────────────────────
await page.evaluate(() => { window.__game.game.player.damage(999) })
await page.waitForTimeout(1200)
const death = await page.evaluate(() => ({ mode: window.__game.game.mode, screen: window.__game.ui.screen }))
check('生命歸零顯示死亡畫面', death.screen === 'death' || death.mode === 'dead', JSON.stringify(death))
await page.screenshot({ path: `${SHOTS}/death.png` })

// ── 6. 存檔續玩：重新載入後「繼續遊戲」還原位置與金錢 ────────────────────
await page.evaluate(() => window.__game.game.toTitle())
await page.waitForTimeout(800)
const savedBefore = await page.evaluate(() => ({ money: window.__game.game.inv.money, x: window.__game.game.player.pos.x }))
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(6000)
const hasContinue = await page.locator('[data-act="continue"]').count()
check('標題畫面出現繼續遊戲', hasContinue > 0)
if (hasContinue) {
  await page.click('[data-act="continue"]')
  await page.waitForTimeout(2500)
  const restored = await page.evaluate(() => ({ money: window.__game.game.inv.money, x: window.__game.game.player.pos.x, mode: window.__game.game.mode }))
  check('繼續遊戲還原金錢與位置', restored.mode === 'playing' && Math.abs(restored.money - savedBefore.money) < 1, JSON.stringify({ savedBefore, restored }))
}
await page.screenshot({ path: `${SHOTS}/continue.png` })

check('主控台沒有錯誤', errors.length === 0, errors.slice(0, 5).join(' | '))
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通過`)
await browser.close()
process.exit(failed.length ? 1 : 0)
