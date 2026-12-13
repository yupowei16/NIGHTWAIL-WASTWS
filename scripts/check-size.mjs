// 夜嚎荒原的建置大小預算：阻擋進入標題前的程式碼與樣式不可過大，整體下載量也要合理。
// 以 gzip 後的 JS／CSS 為準；音效與貼圖以原始大小計。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const MB = 1024 * 1024
const BUDGET = { js: 1.2 * MB, css: 0.2 * MB, total: 60 * MB }

const walk = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})

const files = walk('dist').map(path => {
  const raw = readFileSync(path)
  const text = /\.(js|css|html|json|svg)$/.test(path)
  return { path, size: raw.length, wire: text ? gzipSync(raw).length : raw.length }
})

const sum = pred => files.filter(pred).reduce((n, f) => n + f.wire, 0)
const js = sum(f => f.path.endsWith('.js'))
const css = sum(f => f.path.endsWith('.css') || f.path.endsWith('.html'))
const audio = sum(f => /\.(mp3|ogg|wav)$/.test(f.path))
const total = sum(() => true)
const mb = n => `${(n / MB).toFixed(2)} MB`

console.log(`bundle (gzip): js ${mb(js)} / css ${mb(css)}`)
console.log(`assets: audio ${mb(audio)} / total dist ${mb(total)}`)

const over = Object.entries({ js, css, total }).filter(([k, v]) => v > BUDGET[k])
if (over.length) {
  for (const [k, v] of over) console.error(`over budget: ${k} ${mb(v)} > ${mb(BUDGET[k])}`)
  process.exit(1)
}
