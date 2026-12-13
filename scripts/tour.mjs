import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(String(e)))
await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
await p.waitForTimeout(5000)
await p.evaluate(() => document.querySelector('[data-act="new"]').click())
await p.waitForTimeout(2000)
const spots = JSON.parse(process.argv[2] || '[]')
for (const s of spots) {
  await p.evaluate(s => {
    const g = window.__game.game
    g.player.teleport(s.x, s.z)
    g.player.yaw = s.yaw ?? 0
    g.player.pitch = s.pitch ?? -0.05
  }, s)
  await p.waitForTimeout(900)
  await p.screenshot({ path: `shots/tour-${s.name}.png` })
}
console.log('errors', errs.join('|'))
await b.close()
