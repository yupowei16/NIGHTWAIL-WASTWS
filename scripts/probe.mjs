import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 900, height: 900 } })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(String(e)))
await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
await p.waitForTimeout(5000)
await p.evaluate(() => document.querySelector('[data-act="new"]').click())
await p.waitForTimeout(2000)
const which = process.argv[2] || 'pistol'
await p.evaluate(w => {
  const g = window.__game.game
  g.weapons.equip(w, true)
  document.querySelectorAll('.hud, .hud *').forEach(e => { e.style.visibility = 'hidden' })
  const grp = g.weapons.group
  grp.position.set(0, 0, -1.1)
  grp.rotation.set(0, 0, 0)
}, which)
const views = [
  { name: 'side', pos: [0.42, 0.06, -0.95], look: [0, 0, -1.1] },
  { name: 'front', pos: [0, 0.08, -0.55], look: [0, 0, -1.1] },
  { name: 'top', pos: [0, 0.5, -1.0], look: [0, 0, -1.1] },
]
for (const v of views) {
  await p.evaluate(v => {
    const g = window.__game.game
    const cam = g.weapons.vmCamera
    cam.position.set(...v.pos)
    cam.lookAt(...v.look)
    cam.fov = 40
    cam.updateProjectionMatrix()
  }, v)
  await p.waitForTimeout(300)
  await p.screenshot({ path: `shots/vm-${which}-${v.name}.png` })
}
await p.evaluate(() => {
  const g = window.__game.game
  const cam = g.weapons.vmCamera
  cam.position.set(0, 0, 0)
  cam.rotation.set(0, 0, 0)
  cam.fov = 52
  cam.updateProjectionMatrix()
  const grp = g.weapons.group
  grp.position.copy(g.weapons.view ? g.weapons.view.hip : grp.position)
  grp.rotation.set(0, -0.05, 0)
})
await p.waitForTimeout(400)
await p.screenshot({ path: `shots/vm-${which}-hip.png` })
console.log('errors', errs.join('|'))
await b.close()
