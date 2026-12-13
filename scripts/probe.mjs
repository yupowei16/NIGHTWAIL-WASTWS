import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
await p.waitForTimeout(6000)
await p.click('[data-act="new"]')
await p.waitForTimeout(2500)
await p.mouse.click(640, 360)
await p.waitForTimeout(400)
const log = []
await p.keyboard.down('KeyW')
for (let i = 0; i < 8; i++) {
  await p.waitForTimeout(250)
  log.push(await p.evaluate(() => { const g = window.__game.game; return { x: +g.player.pos.x.toFixed(2), z: +g.player.pos.z.toFixed(2), sp: +g.player.speed.toFixed(2), y: +g.player.pos.y.toFixed(2), yaw: +g.cam.yaw.toFixed(2), mv: g.input.move } }))
}
await p.keyboard.up('KeyW')
console.log(JSON.stringify(log))
await b.close()
