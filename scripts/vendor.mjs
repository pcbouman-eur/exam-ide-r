// Copies the webR runtime into public/webr-<version>/ and mirrors the configured R
// packages (plus all their dependencies) into public/repo/, so the built site
// downloads nothing from third-party servers.
//
//   node scripts/vendor.mjs            (runs automatically before `npm run build`)
//   node scripts/vendor.mjs --clean    (re-download everything)
//
// Package list: "packages" in public/config.json plus the optional
// "extraPackages" (packages students may install themselves later).
// Source repository: "sourceRepo" in public/config.json (default repo.r-wasm.org).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = path.join(root, 'public')
const webrSrc = path.join(root, 'node_modules', 'webr', 'dist')
const repoOut = path.join(publicDir, 'repo')
const clean = process.argv.includes('--clean')

const config = JSON.parse(fs.readFileSync(path.join(publicDir, 'config.json'), 'utf8'))
const sourceRepo = (config.sourceRepo || 'https://repo.r-wasm.org').replace(/\/$/, '')

// ------------------------------------------------------------- webR runtime ---
const webrVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'webr', 'package.json'), 'utf8')).version
// The version is in the folder name so that browsers can cache these files for long.
const webrDir = `webr-${webrVersion}`
const webrOut = path.join(publicDir, webrDir)
for (const d of fs.readdirSync(publicDir)) {
  if (/^webr(-\d[\w.-]*)?$/.test(d) && d !== webrDir) fs.rmSync(path.join(publicDir, d), { recursive: true, force: true })
}
const stamp = path.join(webrOut, '.version')
if (clean || !fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== webrVersion) {
  fs.rmSync(webrOut, { recursive: true, force: true })
  fs.mkdirSync(webrOut, { recursive: true })
  for (const f of ['R.js', 'R.wasm', 'libRblas.so', 'libRlapack.so', 'webr-worker.js', 'webr.mjs']) {
    fs.copyFileSync(path.join(webrSrc, f), path.join(webrOut, f))
  }
  fs.cpSync(path.join(webrSrc, 'vfs'), path.join(webrOut, 'vfs'), { recursive: true })
  fs.writeFileSync(stamp, webrVersion)
  console.log(`webR ${webrVersion} copied to public/${webrDir}/`)
} else {
  console.log(`webR ${webrVersion} already in public/${webrDir}/`)
}

// R version used by this webR build, e.g. "4.6" (the repo layout depends on it).
const webrJs = fs.readFileSync(path.join(webrSrc, 'webr.mjs'), 'utf8')
const m = webrJs.match(/"https:\/\/repo\.r-wasm\.org",\w+="[\d.]+",\w+="(\d+\.\d+)\.\d+"/)
if (!m) throw new Error('Could not determine the R version of this webR build')
const rVersion = m[1]

// ---------------------------------------------------------------- packages ---
const BUNDLED = new Set([
  'R', 'base', 'compiler', 'datasets', 'grDevices', 'graphics', 'grid', 'methods', 'parallel',
  'splines', 'stats', 'stats4', 'tcltk', 'tools', 'utils', 'webr', 'translations',
])
const contribPath = `bin/emscripten/contrib/${rVersion}`
const contribOut = path.join(repoOut, contribPath)
if (clean) fs.rmSync(repoOut, { recursive: true, force: true })
fs.mkdirSync(contribOut, { recursive: true })

console.log(`Reading ${sourceRepo}/${contribPath}/PACKAGES`)
const res = await fetch(`${sourceRepo}/${contribPath}/PACKAGES`)
if (!res.ok) throw new Error(`Cannot download PACKAGES: HTTP ${res.status}`)
const index = new Map()
for (const block of (await res.text()).replace(/\r/g, '').split(/\n\s*\n/)) {
  if (!block.trim()) continue
  const fields = {}
  let key = null
  for (const line of block.split('\n')) {
    if (/^\s/.test(line) && key) fields[key] += ' ' + line.trim()
    else {
      const i = line.indexOf(':')
      key = line.slice(0, i)
      fields[key] = line.slice(i + 1).trim()
    }
  }
  index.set(fields.Package, { fields, text: block.trim() })
}

const deps = (pkg) =>
  ['Depends', 'Imports']
    .flatMap((f) => (index.get(pkg).fields[f] || '').split(','))
    .map((d) => d.replace(/\(.*\)/, '').trim())
    .filter((d) => d && !BUNDLED.has(d))

const wanted = [...new Set([...(config.packages || []), ...(config.extraPackages || [])])]
const needed = new Set()
const missing = new Set()
const queue = [...wanted]
while (queue.length) {
  const p = queue.shift()
  if (needed.has(p) || missing.has(p) || BUNDLED.has(p)) continue
  if (!index.has(p)) {
    missing.add(p)
    continue
  }
  needed.add(p)
  queue.push(...deps(p))
}

// Packages whose dependencies are not all available would fail anyway.
const broken = new Set()
let changed = true
while (changed) {
  changed = false
  for (const p of needed) {
    if (!broken.has(p) && deps(p).some((d) => missing.has(d) || broken.has(d))) {
      broken.add(p)
      changed = true
    }
  }
}
for (const p of broken) needed.delete(p)

const names = [...needed].sort()
let bytes = 0
let downloaded = 0
const limit = 6
let next = 0
async function worker() {
  while (next < names.length) {
    const p = names[next++]
    const file = `${p}_${index.get(p).fields.Version}.tgz`
    const dest = path.join(contribOut, file)
    if (!fs.existsSync(dest)) {
      const r = await fetch(`${sourceRepo}/${contribPath}/${file}`)
      if (!r.ok) throw new Error(`Download of ${file} failed: HTTP ${r.status}`)
      fs.writeFileSync(dest + '.part', Buffer.from(await r.arrayBuffer()))
      fs.renameSync(dest + '.part', dest)
      downloaded++
    }
    bytes += fs.statSync(dest).size
  }
}
await Promise.all(Array.from({ length: limit }, worker))

// Remove stale package files (old versions, packages no longer configured).
const keep = new Set(names.map((p) => `${p}_${index.get(p).fields.Version}.tgz`))
for (const f of fs.readdirSync(contribOut)) {
  if (f.endsWith('.tgz') && !keep.has(f)) fs.rmSync(path.join(contribOut, f))
}

const packagesText = names.map((p) => index.get(p).text).join('\n\n') + '\n'
fs.writeFileSync(path.join(contribOut, 'PACKAGES'), packagesText)
fs.writeFileSync(path.join(contribOut, 'PACKAGES.gz'), zlib.gzipSync(packagesText))

console.log(
  `${names.length} packages in public/repo/ (${(bytes / 1024 / 1024).toFixed(0)} MB, ${downloaded} downloaded now)`,
)
if (missing.size) console.warn(`Not available as WebAssembly build: ${[...missing].join(', ')}`)
if (broken.size) console.warn(`Skipped because of missing dependencies: ${[...broken].join(', ')}`)
