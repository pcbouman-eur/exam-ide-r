// Everything that talks to webR lives here: start-up, package installation,
// evaluating console code, the virtual file system, the course zip and the
// persistence of students' R scripts in the browser.
import { reactive, markRaw } from 'vue'
import { WebR } from 'webr'
import { zipSync } from 'fflate'
import ideTools from './ide-tools.R?raw'
import { projects } from './projects'
import { parseZip } from './zip'
import { takeSettings } from './handout'
import { getFiles, putFile, deleteFile, clearFiles, getHandout } from './store'

export const HOME = '/home/web_user'
const SCRIPT_RE = /\.(r|rmd|qmd|rmarkdown)$/i
const MAX_SCRIPT_BYTES = 512 * 1024 // larger ones are stored like data files
const MAX_FILE_BYTES = 50 * 1024 * 1024
const PLOT_W = 504
const PLOT_H = 378
const MAX_PLOTS = 60

export const session = reactive({
  config: null,
  phase: 'starting', // starting | ready | failed
  phaseText: 'Starting R…',
  busy: false,
  canInterrupt: false,
  // list: the course packages. done/total/running: the ones loaded at start-up.
  pkg: { list: [], done: 0, total: 0, running: false },
  env: [],
  plots: [], // { id, url }
  plotIndex: -1,
  fsVersion: 0, // bumped whenever the file system may have changed
  resetVersion: 0, // bumped after a file-system reset (editor reloads tabs)
  cwd: HOME,
  readOnly: [], // files of the handout that may not be changed, relative to home
  help: null, // { title, text, version }
  viewer: null, // { title, columns, rows, total }
  history: [],
  lastError: null,
  saveFailed: false, // the browser refused to store the scripts (storage full or blocked)
  filesFailed: false, // same, for the other files
  tooLarge: [], // files over MAX_FILE_BYTES, which are not stored
})

let webR = null
let cfg = null // plain (non-reactive) config: Vue proxies cannot be posted to the webR worker
let shelter = null
let zipFiles = null // { relPath: Uint8Array } from the course zip
let zipScripts = {} // { relPath: text } scripts as shipped in the zip

// ---------------------------------------------------------------- output ---
// The console component registers itself here; output that arrives before
// that is buffered.
let consoleSink = null
const pendingOutput = []
export function registerConsole(sink) {
  consoleSink = sink
  for (const [text, kind] of pendingOutput.splice(0)) sink.print(text, kind)
}
export function print(text, kind = 'stdout') {
  if (consoleSink) consoleSink.print(text, kind)
  else pendingOutput.push([text, kind])
}
/** Ask the console to echo + run code, as if typed (used by the editor etc). */
export function sendToConsole(code, opts) {
  if (consoleSink) return consoleSink.execute(code, opts)
}

// ----------------------------------------------------------------- queue ---
// webR evaluates one request at a time anyway; queueing on our side keeps
// shelters and the busy flag consistent.
let queue = Promise.resolve()
function enqueue(fn) {
  const p = queue.then(fn)
  queue = p.catch(() => {})
  return p
}
const ready = () => session.phase === 'ready'

// R's parser rejects the \r of Windows line endings, so text is always handled with \n.
const toLF = (text) => text.replace(/\r\n?/g, '\n')

// ----------------------------------------------------------------- start ---
export async function start(config) {
  cfg = JSON.parse(JSON.stringify(config))
  session.config = config
  session.history = loadJson(`${config.storageKey}:history`, [])
  try {
    session.phaseText = 'Downloading R (WebAssembly)…'
    webR = markRaw(new WebR({ baseUrl: cfg.webrBaseUrl, repoUrl: cfg.repoUrl, interactive: false }))
    await webR.init()
    session.canInterrupt = typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated
    shelter = await new webR.Shelter()
    readLoop()

    session.phaseText = 'Setting up R…'
    await webR.evalRVoid(ideTools)
    await webR.evalRVoid(`
      options(device = function(...) webr::canvas(width = ${PLOT_W}, height = ${PLOT_H}, bg = "white", ...),
              help_type = "text", width = 80, menu.graphics = FALSE)
      options(repos = c(${cfg.repos.map((r) => JSON.stringify(r)).join(', ')}))
      options(webr_pkg_repos = getOption("repos"))
      webr::pager_install()
      webr::viewer_install()
    `)

    session.phaseText = 'Loading course files…'
    if (config.handout) await loadHandout()
    else await loadZip(config.zip)
    await extractZip()
    await restoreFiles()
    restoreScripts()
    await writeStoredScripts()
    await markFilesSaved()
    await webR.evalRVoid(`setwd("${HOME}")`)

    session.pkg.list = [...new Set([...cfg.packages, ...cfg.attach])].map((name) => ({ name, status: 'available', attached: false }))
    session.pkg.running = cfg.attach.length > 0
    session.phase = 'ready'
    session.phaseText = 'Ready'
    print(`${(await evalString('R.version.string'))} running in your browser via webR ${webR.version}.\n` +
      'Your files are kept in this browser. Variables are not: run your script again after reloading the page.\n\n', 'info')
    refreshEnv()
    session.fsVersion++
    attachPackages(cfg.attach)
  } catch (e) {
    console.error(e)
    session.phase = 'failed'
    session.phaseText = `R failed to start: ${e.message || e}`
  }
}

// Other packages are installed when first used (see ide-tools.R).
async function attachPackages(names) {
  session.pkg.done = 0
  session.pkg.total = names.length
  const failed = []
  for (const name of names) {
    await runQuiet(`suppressPackageStartupMessages(library(${name}))`).catch((e) => console.error(e))
    if ((await enqueue(() => evalString(`as.character("package:${name}" %in% search())`))) !== 'TRUE') failed.push(name)
    session.pkg.done++
  }
  if (failed.length) print(`Some packages could not be loaded: ${failed.join(', ')}\n`, 'stderr')
  if (names.length) refreshEnv()
  session.pkg.running = false
}

/** Update which course packages are loaded in this R session. */
function refreshPackages() {
  return enqueue(() =>
    withEnv('.ide_packages(as.character(pkgs))', { pkgs: session.pkg.list.map((p) => p.name) }, (r) => r.toJs()),
  ).then((state) => {
    const [loaded, attached, unavailable] = state.values.map((v) => v.values)
    for (const p of session.pkg.list) {
      p.status = unavailable.includes(p.name) ? 'unavailable' : loaded.includes(p.name) ? 'loaded' : 'available'
      p.attached = attached.includes(p.name)
    }
  }).catch((e) => console.error(e))
}

// ------------------------------------------------------------ read loop ---
// Messages that R sends outside of an evaluation: plots, help pages, View().
let currentCanvas = null
let plotTimer = null
async function readLoop() {
  for (;;) {
    let msg
    try {
      msg = await webR.read()
    } catch (e) {
      return
    }
    switch (msg.type) {
      case 'stdout':
        print(msg.data + '\n', 'info')
        break
      case 'stderr':
        print(msg.data + '\n', 'stderr')
        break
      case 'canvas':
        handleCanvas(msg.data)
        break
      case 'ideInstall':
        print(`Installing package ${msg.data.name}…\n`, 'info')
        break
      case 'pager':
        showPager(msg.data)
        break
      case 'ideView':
        openViewer('.ide_view(.ide_view_obj)', msg.data.title)
        break
      case 'browse':
        window.open(msg.data.url, '_blank')
        break
      case 'closed':
        return
    }
  }
}

function handleCanvas(data) {
  if (data.event === 'canvasNewPage') {
    currentCanvas = null
    return
  }
  if (data.event !== 'canvasImage') return
  const img = data.image
  if (!currentCanvas) {
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    currentCanvas = { canvas, id: Date.now() + Math.random() }
    session.plots.push({ id: currentCanvas.id, url: '' })
    if (session.plots.length > MAX_PLOTS) session.plots.splice(0, session.plots.length - MAX_PLOTS)
    session.plotIndex = session.plots.length - 1
  }
  // Images are incremental: draw them on top of what is already there.
  currentCanvas.canvas.getContext('2d').drawImage(img, 0, 0)
  // Plots can be redrawn many times in quick succession; snapshot lazily.
  const target = currentCanvas
  clearTimeout(plotTimer)
  plotTimer = setTimeout(() => {
    const plot = session.plots.find((p) => p.id === target.id)
    if (plot) plot.url = target.canvas.toDataURL('image/png')
  }, 60)
}

async function showPager({ path, title, deleteFile }) {
  try {
    const data = await webR.FS.readFile(path)
    // Rd2txt uses backspace over-striking for bold/underline; strip it.
    const text = new TextDecoder().decode(data).replace(/.\x08/g, '')
    session.help = { title: title || 'Help', text, version: Date.now() }
    if (deleteFile) await webR.FS.unlink(path)
  } catch (e) {
    console.error(e)
  }
}

// ------------------------------------------------------------ evaluation ---
/** Evaluate console code. Resolves to "ok", "error" or "incomplete". */
export function runCode(code) {
  code = toLF(code)
  return enqueue(async () => {
    session.busy = true
    try {
      const env = await new shelter.REnvironment({ code })
      const r = await shelter.captureR('.ide_run(code)', {
        env,
        captureStreams: true,
        captureConditions: false,
        captureGraphics: false,
      })
      for (const o of r.output) print(o.data + '\n', o.type)
      return await r.result.toString()
    } catch (e) {
      print(`${e.message || e}\n`, 'stderr')
      return 'error'
    } finally {
      await shelter.purge()
      await enforceReadOnly()
      session.busy = false
    }
  }).then((status) => {
    if (status !== 'incomplete') afterCommand()
    return status
  })
}

/** Run code without echo; output is shown in the console. */
export function runQuiet(code) {
  return enqueue(async () => {
    try {
      const env = await new shelter.REnvironment({ code })
      const r = await shelter.captureR('.ide_run(code)', { env, captureStreams: true, captureConditions: false, captureGraphics: false })
      for (const o of r.output) print(o.data + '\n', o.type)
    } finally {
      await shelter.purge()
      await enforceReadOnly()
    }
  })
}

export function addHistory(line) {
  if (!line.trim()) return
  if (session.history[session.history.length - 1] !== line) session.history.push(line)
  if (session.history.length > 500) session.history.splice(0, session.history.length - 500)
  saveJson(`${session.config.storageKey}:history`, session.history)
}

export function interrupt() {
  if (webR) webR.interrupt()
}

export function parseStatus(code) {
  code = toLF(code)
  return enqueue(() => withEnv('.ide_parse_status(code)', { code }, (r) => r.toString()))
}

export async function complete(line, cursor) {
  if (!ready()) return null
  return enqueue(() =>
    withEnv('.ide_complete(line, cursor)', { line, cursor }, (r) => r.toArray()),
  ).catch(() => null)
}

export function refreshEnv() {
  if (session.pkg.list.length) refreshPackages()
  return enqueue(async () => {
    const r = await webR.evalR('.ide_env()')
    try {
      session.env = await r.toD3()
    } finally {
      webR.destroy(r)
    }
  }).catch((e) => console.error(e))
}

export function clearWorkspace() {
  return enqueue(() => webR.evalRVoid('rm(list = ls(envir = globalenv(), all.names = TRUE), envir = globalenv())')).then(
    refreshEnv,
  )
}

export function openViewerFor(name) {
  return openViewer(`.ide_view(get(name, envir = globalenv()))`, name, { name })
}

function openViewer(expr, title, vars = {}) {
  return enqueue(async () => {
    try {
      const env = await new shelter.REnvironment(vars)
      const df = await shelter.evalR(expr, { env })
      const env2 = await new shelter.REnvironment({ x: df })
      const total = await (await shelter.evalR('attr(x, "total_rows")', { env: env2 })).toNumber()
      const columns = await (await shelter.evalR('names(x)', { env: env2 })).toArray()
      const rows = await df.toD3()
      session.viewer = { title, columns, rows, total }
    } finally {
      await shelter.purge()
    }
  }).catch((e) => print(`${e.message || e}\n`, 'stderr'))
}

export function showHelp(topic) {
  return runQuiet(`print(utils::help(${JSON.stringify(topic)}, help_type = "text"))`)
}

async function evalString(code) {
  const r = await webR.evalR(code)
  try {
    return await r.toString()
  } finally {
    webR.destroy(r)
  }
}

async function withEnv(code, vars, fn) {
  const env = await new shelter.REnvironment(vars)
  try {
    return await fn(await shelter.evalR(code, { env }))
  } finally {
    await shelter.purge()
  }
}

let afterTimer = null
function afterCommand() {
  clearTimeout(afterTimer)
  afterTimer = setTimeout(async () => {
    refreshEnv()
    session.cwd = await enqueue(() => evalString('getwd()')).catch(() => session.cwd)
    session.fsVersion++
    scheduleSnapshot()
  }, 50)
}

// ------------------------------------------------------------ file system ---
export function listDir(path) {
  return enqueue(() => withEnv('.ide_ls(path)', { path }, (r) => r.toD3()))
}

export function readFile(path) {
  return enqueue(() => webR.FS.readFile(path))
}

/** Text of a file. `inHome`: the path is relative to the home folder. */
export async function readText(path, inHome = false) {
  if (inHome) path = `${HOME}/${path}`
  return toLF(new TextDecoder().decode(await readFile(path)))
}

export function writeFile(path, data) {
  if (typeof data === 'string') data = new TextEncoder().encode(data)
  return enqueue(async () => {
    await mkdirp(dirname(path))
    await webR.FS.writeFile(path, data)
  }).then(() => {
    session.fsVersion++
    scheduleSnapshot()
  })
}

export function makeDir(path) {
  return enqueue(() => mkdirp(path)).then(() => session.fsVersion++)
}

export function removePath(path) {
  return enqueue(() => withEnv('unlink(path, recursive = TRUE)', { path }, () => {})).then(() => {
    session.fsVersion++
    scheduleSnapshot()
  })
}

export function renamePath(from, to) {
  return enqueue(() => withEnv('file.rename(from, to)', { from, to }, (r) => r.toBoolean())).then((ok) => {
    session.fsVersion++
    scheduleSnapshot()
    return ok
  })
}

export function exists(path) {
  return enqueue(() => withEnv('file.exists(path)', { path }, (r) => r.toBoolean()))
}

export function setWorkingDir(path) {
  return runQuiet(`setwd(${JSON.stringify(path)})`).then(afterCommand)
}

/** Zip a directory (default: home) for downloading. */
export async function zipDirectory(dir = HOME) {
  const files = await enqueue(() =>
    withEnv('setdiff(list.files(dir, recursive = TRUE, all.files = TRUE), "default.profraw")', { dir }, (r) => r.toArray()),
  )
  const out = {}
  for (const rel of files) out[rel] = await readFile(`${dir}/${rel}`)
  return zipSync(out)
}

/** Zip these files from home, in a folder. The same files always give the same bytes. */
export async function zipFilesOf(names, folder, extra = {}) {
  const out = {}
  for (const [name, data] of Object.entries(extra)) out[folder + name] = data
  for (const rel of [...names].sort()) out[folder + rel] = await readFile(`${HOME}/${rel}`)
  return zipSync(out, { mtime: new Date(2026, 0, 1) })
}

async function mkdirp(path) {
  let cur = ''
  for (const part of path.split('/').filter(Boolean)) {
    cur += '/' + part
    try {
      await webR.FS.mkdir(cur)
    } catch (e) {
      // already exists
    }
  }
}

export function dirname(p) {
  const i = p.lastIndexOf('/')
  return i <= 0 ? '/' : p.slice(0, i)
}
/** Is this path the home folder or something in it? */
export function isInHome(p) {
  return p === HOME || p.startsWith(HOME + '/')
}
export function basename(p) {
  return p.slice(p.lastIndexOf('/') + 1)
}

// ------------------------------------------------------------- course zip ---
async function loadZip(url) {
  zipFiles = {}
  zipScripts = {}
  if (!url) return
  try {
    const res = await fetch(url, { cache: 'no-cache' })
    if (!res.ok) {
      if (res.status !== 404) print(`Could not download course files (${url}): HTTP ${res.status}\n`, 'stderr')
      return
    }
    useZip(new Uint8Array(await res.arrayBuffer()))
  } catch (e) {
    print(`Could not load course files (${url}): ${e.message || e}\n`, 'stderr')
  }
}

function useZip(bytes) {
  zipFiles = parseZip(bytes)
  for (const [rel, data] of Object.entries(zipFiles)) {
    if (SCRIPT_RE.test(rel)) zipScripts[rel] = toLF(new TextDecoder().decode(data))
  }
}

async function loadHandout() {
  zipFiles = {}
  zipScripts = {}
  try {
    useZip((await getHandout(cfg.storageKey)).data)
    applySettings()
  } catch (e) {
    console.error(e)
    print('The zip file of this project could not be loaded from this browser.\n', 'stderr')
  }
}

/** The settings in the handout go before those of the site and the link. */
function applySettings() {
  let settings
  try {
    settings = takeSettings(zipFiles)
  } catch (e) {
    console.error(e)
    print('The settings in this handout could not be read.\n', 'stderr')
    return
  }
  if (settings.packages) cfg.packages = settings.packages
  if (settings.attach) cfg.attach = settings.attach
  session.readOnly = settings.readOnly
}

async function extractZip() {
  for (const [rel, data] of Object.entries(zipFiles)) {
    if (session.readOnly.includes(rel)) continue
    const path = `${HOME}/${rel}`
    await mkdirp(dirname(path))
    await webR.FS.writeFile(path, data)
  }
  for (const rel of session.readOnly) await writeOriginal(rel)
}

// ------------------------------------------------------- read-only files ---
// R enforces the file permissions, so writing to such a file fails. It can still be
// deleted or replaced, so after every command each one is checked: it must exist
// and be read-only. The contents are not compared, to keep this cheap: changing
// them otherwise takes a deliberate Sys.chmod(), which this does not try to stop.

export function isReadOnly(path) {
  return path.startsWith(HOME + '/') && session.readOnly.includes(path.slice(HOME.length + 1))
}
/** A read-only file, or a folder that contains one. */
export function holdsReadOnly(path) {
  return isReadOnly(path) || session.readOnly.some((rel) => `${HOME}/${rel}`.startsWith(path + '/'))
}

/** Put the file of the handout in place and protect it. */
async function writeOriginal(rel) {
  const path = `${HOME}/${rel}`
  await withEnv('unlink(path, recursive = TRUE)', { path }, () => {})
  await mkdirp(dirname(path))
  await webR.FS.writeFile(path, zipFiles[rel])
  await withEnv('Sys.chmod(path, "0444", use_umask = FALSE)', { path }, () => {})
}

/** Runs inside the queue. */
async function enforceReadOnly() {
  if (!session.readOnly.length) return
  try {
    const changed = await withEnv(
      'which(!(!dir.exists(paths) & as.character(file.mode(paths)) == "444") %in% TRUE)', // NA: it is gone
      { paths: session.readOnly.map((rel) => `${HOME}/${rel}`) },
      (r) => r.toArray(),
    )
    for (const i of changed) {
      const rel = session.readOnly[i - 1]
      await writeOriginal(rel)
      print(`${rel} is read-only: the original was put back.\n`, 'stderr')
    }
  } catch (e) {
    console.error(e)
  }
}

// -------------------------------------------------- persistence of scripts ---
// Scripts (.R, .Rmd, .qmd) anywhere under the home directory are stored in
// localStorage, but only when they differ from the version in the course zip.
let storedScripts = {}
const scriptsKey = () => `${session.config.storageKey}:scripts`

let lastScripts = null
function saveScripts() {
  session.saveFailed = !saveJson(scriptsKey(), storedScripts)
  const json = JSON.stringify(storedScripts)
  if (!session.saveFailed && json !== lastScripts && (lastScripts !== null || json !== '{}')) markSaved()
  lastScripts = json
}

let askedToPersist = false
function askToPersist() {
  // Ask the browser not to clear this site's data by itself. Firefox shows a
  // question for this, so only ask once there is something worth keeping.
  if (!askedToPersist) {
    askedToPersist = true
    navigator.storage?.persist?.().catch(() => {})
  }
}

function restoreScripts() {
  storedScripts = loadJson(scriptsKey(), {})
  lastScripts = JSON.stringify(storedScripts)
}

async function writeStoredScripts() {
  for (const [rel, text] of Object.entries(storedScripts)) {
    if (session.readOnly.includes(rel)) continue
    const path = `${HOME}/${rel}`
    await mkdirp(dirname(path))
    await webR.FS.writeFile(path, new TextEncoder().encode(text))
  }
}

// All other files under home are stored in IndexedDB, when they are new or differ
// from the course files. Changes are detected by size and modification time.
let savedFiles = new Map() // path -> "size:mtime" as last stored (or as in the zip)
const isStoredScript = (f) => SCRIPT_RE.test(f.name) && f.size <= MAX_SCRIPT_BYTES
const signature = (f) => `${f.size}:${f.mtime}`

function readHome() {
  return withEnv(
    'f <- setdiff(list.files(dir, recursive = TRUE, all.files = TRUE), "default.profraw"); i <- file.info(file.path(dir, f)); data.frame(name = f, size = i$size, mtime = as.numeric(i$mtime))',
    { dir: HOME },
    (r) => r.toD3(),
  )
}

/** All files under home as { name, size, mtime }. */
export const listHome = () => enqueue(readHome)

/** Regard the files as they are now as stored. */
async function markFilesSaved() {
  savedFiles = new Map((await readHome()).filter((f) => !isStoredScript(f)).map((f) => [f.name, signature(f)]))
}

async function restoreFiles() {
  try {
    for (const [rel, data] of Object.entries(await getFiles(cfg.storageKey))) {
      if (session.readOnly.includes(rel)) continue
      const path = `${HOME}/${rel}`
      await mkdirp(dirname(path))
      await webR.FS.writeFile(path, data)
    }
  } catch (e) {
    console.error(e)
    print('Your saved data files could not be read from this browser.\n', 'stderr')
  }
}

let snapshotTimer = null
let snapshots = Promise.resolve()
let unsaved = false
export function scheduleSnapshot() {
  unsaved = true
  clearTimeout(snapshotTimer)
  snapshotTimer = setTimeout(saveNow, 800)
}

/** Store everything that changed in the home folder. */
export function saveNow() {
  clearTimeout(snapshotTimer)
  snapshots = snapshots.then(snapshot).catch((e) => console.error(e))
  return snapshots
}

/** saveNow(), but gives up when R stays busy (e.g. in an endless loop). */
export const saveSoon = () => Promise.race([saveNow(), new Promise((r) => setTimeout(r, 3000))])

async function snapshot() {
  if (!ready() || projects.lost) return
  unsaved = false
  // Read-only files always come from the handout, so they are not stored.
  const found = (await listHome()).filter((f) => !session.readOnly.includes(f.name))
  const next = {}
  for (const { name: rel } of found.filter(isStoredScript)) {
    const text = toLF(new TextDecoder().decode(await readFile(`${HOME}/${rel}`)))
    if (zipScripts[rel] !== text) next[rel] = text
  }
  storedScripts = next
  saveScripts()

  const files = found.filter((f) => !isStoredScript(f))
  session.tooLarge = files.filter((f) => f.size > MAX_FILE_BYTES).map((f) => f.name)
  const current = new Map(files.filter((f) => f.size <= MAX_FILE_BYTES).map((f) => [f.name, signature(f)]))
  try {
    for (const [rel, sig] of current) {
      if (savedFiles.get(rel) === sig) continue
      const data = await readFile(`${HOME}/${rel}`).catch(() => null)
      if (projects.lost) return
      if (!data) continue // deleted in the meantime
      await putFile(cfg.storageKey, rel, data)
      savedFiles.set(rel, sig)
      markSaved()
    }
    for (const rel of [...savedFiles.keys()]) {
      if (current.has(rel)) continue
      await deleteFile(cfg.storageKey, rel)
      savedFiles.delete(rel)
    }
    session.filesFailed = false
  } catch (e) {
    console.error(e)
    session.filesFailed = true
  }
}

function markSaved() {
  saveJson(`${cfg.storageKey}:saved`, Date.now())
  askToPersist()
}

window.addEventListener('beforeunload', (e) => {
  if (!projects.lost && (unsaved || session.saveFailed || session.filesFailed)) e.preventDefault()
})

/** Called by the editor on every (auto)save so nothing is lost on reload. */
export function rememberScript(path, text) {
  if (!path.startsWith(HOME + '/') || !SCRIPT_RE.test(path) || isReadOnly(path)) return
  if (text.length > MAX_SCRIPT_BYTES) return // stored by saveNow()
  const rel = path.slice(HOME.length + 1)
  if (zipScripts[rel] === text) delete storedScripts[rel]
  else storedScripts[rel] = text
  saveScripts()
}

export function forgetScript(path) {
  const rel = path.slice(HOME.length + 1)
  delete storedScripts[rel]
  saveScripts()
}

export function hasCourseZip() {
  return zipFiles && Object.keys(zipFiles).length > 0
}

/**
 * Restore the home directory to the state of the course zip.
 * keepScripts: put the student's scripts back afterwards.
 */
export async function resetFileSystem({ keepScripts = true, clearEnv = false } = {}) {
  await saveNow()
  await enqueue(async () => {
    await webR.evalRVoid(`
      setwd("${HOME}")
      unlink(list.files("${HOME}", all.files = TRUE, no.. = TRUE, full.names = TRUE), recursive = TRUE)
    `)
    await extractZip()
    if (keepScripts) await writeStoredScripts()
    else {
      storedScripts = {}
      saveScripts()
    }
    await markFilesSaved()
    if (clearEnv) await webR.evalRVoid('rm(list = ls(envir = globalenv(), all.names = TRUE), envir = globalenv())')
  })
  await clearFiles(cfg.storageKey).catch((e) => console.error(e))
  session.cwd = HOME
  session.fsVersion++
  session.resetVersion++
  refreshEnv()
  print(`File system reset to the course files${keepScripts ? ' (your R scripts were kept)' : ''}.\n`, 'info')
}

// ------------------------------------------------------------ misc utils ---
export function loadJson(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : fallback
  } catch (e) {
    return fallback
  }
}
/** Returns false if the browser refused to store it. */
export function saveJson(key, value) {
  // Another tab has this project now; saving here would overwrite its work.
  if (projects.lost && key.startsWith(session.config?.storageKey)) return true
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (e) {
    console.warn('Could not save to localStorage', e)
    return false
  }
}

