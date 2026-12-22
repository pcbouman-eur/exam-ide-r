// The app's own code is MIT, but the built site contains R, webR and packages under
// the GPL. This makes everything needed to distribute that:
//   public/source/packages/   source code of every mirrored R package (exact versions)
//   public/source/*.zip       source code of this app
//   public/licenses.html      license texts and copyright notices of all parts
//
//   node scripts/licenses.mjs     (runs automatically before `npm run build`, after vendor.mjs)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (...p) => path.join(root, ...p)
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const pkg = readJson(at('package.json'))
const config = readJson(at('public/config.json'))
const webrVersion = readJson(at('node_modules/webr/package.json')).version
const sourceRepo = (config.sourceRepo || 'https://repo.r-wasm.org').replace(/\/$/, '')
const contribRoot = at('public/repo/bin/emscripten/contrib')
const rVersion = fs.readdirSync(contribRoot).sort().pop()
const contrib = path.join(contribRoot, rVersion)
const sourceOut = at('public/source/packages')
fs.mkdirSync(sourceOut, { recursive: true })

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Read selected files from a .tgz as { name: text }. */
function readTgz(file, want) {
  const tar = zlib.gunzipSync(fs.readFileSync(file))
  const str = (a, n) => tar.toString('utf8', a, a + n).replace(/\0.*$/s, '')
  const out = {}
  for (let pos = 0; pos + 512 <= tar.length && tar[pos]; ) {
    const name = [str(pos + 345, 155), str(pos, 100)].filter(Boolean).join('/')
    const size = parseInt(str(pos + 124, 12).trim() || '0', 8)
    if (want.test(name)) out[name] = tar.toString('utf8', pos + 512, pos + 512 + size)
    pos += 512 + Math.ceil(size / 512) * 512
  }
  return out
}

/** Parse a DESCRIPTION file. */
function dcf(text) {
  const out = {}
  let key
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (/^\s/.test(line) && key) out[key] += ' ' + line.trim()
    else if (line.includes(':')) {
      key = line.slice(0, line.indexOf(':'))
      out[key] = line.slice(key.length + 1).trim()
    }
  }
  return out
}

// ------------------------------------------------------------- R packages ---
const rPackages = fs
  .readdirSync(contrib)
  .filter((f) => f.endsWith('.tgz'))
  .map((f) => {
    const files = readTgz(path.join(contrib, f), /^[^/]+\/(DESCRIPTION|LICEN[CS]E[^/]*|COPYRIGHTS?|inst\/COPYRIGHTS?)$/i)
    const name = f.slice(0, f.indexOf('_'))
    return { name, info: dcf(files[`${name}/DESCRIPTION`]), files, source: f.replace(/\.tgz$/, '.tar.gz') }
  })

let next = 0
let downloaded = 0
async function download() {
  while (next < rPackages.length) {
    const p = rPackages[next++]
    const dest = path.join(sourceOut, p.source)
    if (fs.existsSync(dest)) continue
    // The repository of the binaries comes first: it has the sources they were built from.
    const urls = [
      `${sourceRepo}/src/contrib/${p.source}`,
      `https://cran.r-project.org/src/contrib/${p.source}`,
      `https://cran.r-project.org/src/contrib/Archive/${p.name}/${p.source}`,
    ]
    let ok = false
    for (const url of urls) {
      const res = await fetch(url)
      if (!res.ok) continue
      fs.writeFileSync(dest + '.part', Buffer.from(await res.arrayBuffer()))
      fs.renameSync(dest + '.part', dest)
      downloaded++
      ok = true
      break
    }
    if (!ok) throw new Error(`No source code found for ${p.source}`)
  }
}
await Promise.all(Array.from({ length: 6 }, download))
const keep = new Set(rPackages.map((p) => p.source))
for (const f of fs.readdirSync(sourceOut)) if (!keep.has(f)) fs.rmSync(path.join(sourceOut, f))

// ------------------------------------------------------------- app source ---
const appFiles = [
  'src', 'scripts', 'example-course', 'public/config.json', 'public/files.zip', 'public/_headers',
  'index.html', 'package.json', 'package-lock.json', 'vite.config.js', 'README.md', 'ROADMAP.md', 'LICENSE', '.gitignore', '.gitattributes',
  'wrangler.jsonc', '.github',
]
const entries = {}
const add = (rel) => {
  if (!fs.existsSync(at(rel))) return
  if (fs.statSync(at(rel)).isDirectory()) fs.readdirSync(at(rel)).sort().forEach((f) => add(`${rel}/${f}`))
  else entries[`${pkg.name}/${rel}`] = new Uint8Array(fs.readFileSync(at(rel)))
}
appFiles.forEach(add)
const appZip = `${pkg.name}-source.zip`
fs.writeFileSync(at('public/source', appZip), zipSync(entries, { mtime: new Date(2026, 0, 1) }))

// ---------------------------------------------------- JavaScript libraries ---
const dirs = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' })
  .split('\n')
  .filter((d) => d.includes('node_modules') && fs.existsSync(path.join(d, 'package.json')))
const libraries = [...new Set(dirs)]
  .map((d) => {
    const p = readJson(path.join(d, 'package.json'))
    const texts = fs
      .readdirSync(d)
      .filter((f) => /^(licen[cs]e|copying|notice|thirdpartynotices)/i.test(f) && fs.statSync(path.join(d, f)).isFile())
      .map((f) => fs.readFileSync(path.join(d, f), 'utf8'))
    const license = typeof p.license === 'string' ? p.license : [p.license || p.licenses || []].flat().map((l) => l.type).join(', ')
    const author = typeof p.author === 'string' ? p.author : p.author?.name
    const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url
    return { name: p.name, version: p.version, license: p.name === 'webr' ? 'GPL-3.0 (binaries), MIT (scripts)' : license, author, repo, texts }
  })
  .sort((a, b) => a.name.localeCompare(b.name))

// ------------------------------------------- standard license texts (from R) ---
const share = at(`public/webr-${webrVersion}/vfs/usr/lib/R/share`)
const image = zlib.gunzipSync(fs.readFileSync(`${share}.data.gz`))
const standard = readJson(`${share}.js.metadata`)
  .files.filter((f) => /^\/licenses\/[^/]+$/.test(f.filename) && !/license\.db|AGPL/.test(f.filename))
  .map((f) => ({ name: path.basename(f.filename), text: image.toString('utf8', f.start, f.end) }))

// ------------------------------------------------------------------- page ---
const details = (title, body) => `<details><summary>${title}</summary>${body}</details>`
const pre = (t) => `<pre>${esc(t.trim())}</pre>`
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Licenses and source code - Exam IDE for R</title>
<style>
body { font: 15px/1.5 system-ui, sans-serif; max-width: 860px; margin: 32px auto; padding: 0 16px; color: #1f2328; }
summary { cursor: pointer; padding: 3px 0; } details { border-bottom: 1px solid #eceff2; }
pre { white-space: pre-wrap; background: #f7f8fa; padding: 12px; font-size: 12px; } h2 { margin-top: 36px; }
</style>
</head>
<body>
<h1>Licenses and source code</h1>
<p>The code of Exam IDE for R itself is available under the MIT License:</p>
${pre(fs.readFileSync(at('LICENSE'), 'utf8'))}
<p>This site also distributes R, webR, R packages and JavaScript libraries. Each has its own license, listed here
together with its source code. R, webR and many of the packages are under the GNU General Public License, so the site
as a whole is distributed under the terms of <a href="#GPL-3">version 3</a> of that license, without any warranty.</p>

<h2>Source code</h2>
<ul>
<li><a href="source/${appZip}">Exam IDE for R</a> (this app, including its build scripts)</li>
<li><a href="https://github.com/r-wasm/webr/tree/v${webrVersion}">webR ${webrVersion}</a>
  (<a href="https://github.com/r-wasm/webr/archive/refs/tags/v${webrVersion}.tar.gz">download</a>), including its changes to R and its build scripts</li>
<li><a href="https://cran.r-project.org/src/base/R-4/">R ${rVersion}</a>, as used by that version of webR</li>
<li>R packages: see the list below</li>
</ul>

<h2>R packages</h2>
${rPackages
  .map((p) => {
    const i = p.info
    const notice = Object.entries(p.files).filter(([n]) => !n.endsWith('/DESCRIPTION'))
    return details(
      `<b>${esc(p.name)}</b> ${esc(i.Version)} - ${esc(i.License)}`,
      `<p>${esc(i.Author || i['Authors@R'] || i.Maintainer || '')}</p>` +
        (i.Copyright ? `<p>Copyright: ${esc(i.Copyright)}</p>` : '') +
        `<p><a href="source/packages/${esc(p.source)}">Source code</a></p>` +
        notice.map(([, t]) => pre(t)).join(''),
    )
  })
  .join('\n')}

<h2>webR and JavaScript libraries</h2>
${libraries
  .map((l) =>
    details(
      `<b>${esc(l.name)}</b> ${esc(l.version)} - ${esc(l.license)}`,
      (l.author ? `<p>${esc(l.author)}</p>` : '') + (l.repo ? `<p>${esc(l.repo.replace(/^git\+/, ''))}</p>` : '') + l.texts.map(pre).join(''),
    ),
  )
  .join('\n')}

<h2>Standard license texts</h2>
${standard.map((s) => details(esc(s.name), pre(s.text)).replace('<details>', `<details id="${esc(s.name)}">`)).join('\n')}
</body>
</html>
`
fs.writeFileSync(at('public/licenses.html'), page)
console.log(`Licenses: ${rPackages.length} R packages (${downloaded} sources downloaded now), ${libraries.length} JavaScript libraries`)
const without = libraries.filter((l) => !l.texts.length).map((l) => l.name)
if (without.length) console.warn(`No license text in the npm package of: ${without.join(', ')}`)
