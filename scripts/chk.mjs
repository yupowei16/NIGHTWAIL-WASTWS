import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] })
const p = await b.newPage()
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE', m.text().slice(0,300)) })
p.on('pageerror', e => console.log('PAGEERR', String(e).slice(0,300)))
await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
await p.waitForTimeout(7000)
console.log('boot', await p.evaluate(() => document.body.innerText.slice(0,120)))
await b.close()
