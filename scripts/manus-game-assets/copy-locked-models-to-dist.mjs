// Copy lock-managed model assets into the static build while preserving their stable storage paths.
// This is required by static hosts such as GitHub Pages that cannot serve Manus Storage routes.
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'

const root = process.cwd()
const distRoot = resolve(root, 'dist')
const lock = JSON.parse(readFileSync(resolve(root, 'assets.lock.json'), 'utf8'))
const entries = Object.entries(lock.assets ?? {})
let copied = 0
let totalBytes = 0

function assertInside(parent, child, label) {
  const rel = relative(parent, child)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || resolve(parent, rel) !== child) {
    throw new Error(`${label} escapes its expected directory`)
  }
}

for (const [sourceRel, asset] of entries) {
  if (asset.assetType !== 'model') continue

  const source = resolve(root, sourceRel)
  assertInside(root, source, 'Model source')
  const sourceStat = statSync(source)
  if (sourceStat.size !== asset.size) throw new Error(`Size mismatch for ${sourceRel}: expected ${asset.size}, got ${sourceStat.size}`)

  const data = readFileSync(source)
  const expectedHash = String(asset.sha256 ?? '').replace(/^sha256:/, '')
  const actualHash = createHash('sha256').update(data).digest('hex')
  if (actualHash !== expectedHash) throw new Error(`SHA-256 mismatch for ${sourceRel}`)

  const outputRel = String(asset.path ?? '').replace(/^\/+/, '')
  if (!outputRel.startsWith('manus-storage/public/game/sha256/') || !outputRel.endsWith('.glb')) {
    throw new Error(`Unexpected model output path for ${sourceRel}: ${asset.path}`)
  }
  const output = resolve(distRoot, outputRel)
  assertInside(distRoot, output, 'Model output')
  mkdirSync(dirname(output), { recursive: true })
  copyFileSync(source, output)
  copied += 1
  totalBytes += data.byteLength
}

if (copied === 0) throw new Error('No lock-managed GLB models were copied to dist')
console.log(`[static-assets] Copied ${copied} verified GLB models (${(totalBytes / 1024 / 1024).toFixed(2)} MiB) into dist/manus-storage/`)
