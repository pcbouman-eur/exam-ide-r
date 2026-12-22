// Loads config.json (next to index.html). Query parameters override it, e.g.
//   index.html?zip=week3.zip            -> use another course zip
//   index.html?zip=https://x/y.zip      -> any CORS-enabled URL
//   index.html?packages=ggplot2,zoo     -> another package set
const defaults = {
  title: 'Exam IDE for R',
  zip: 'files.zip',
  packages: [],
  attach: [],
  // Self-hosted by default (see scripts/vendor.mjs). Relative URLs are
  // resolved against the page; use https://webr.r-wasm.org/v0.6.1/ and
  // https://repo.r-wasm.org/ to load from the public CDN instead.
  // The folder name contains the webR version (webr-0.6.1/), so browsers never mix
  // cached files of different versions.
  webrBaseUrl: __WEBR_DIR__,
  repoUrl: 'repo/',
  // Package repositories (WebAssembly binaries), searched in order.
  repos: ['repo/'],
  storageKey: null,
}

export async function loadConfig() {
  let fileConfig = {}
  try {
    const res = await fetch('config.json', { cache: 'no-cache' })
    if (res.ok) fileConfig = await res.json()
  } catch (e) {
    console.warn('No config.json found, using defaults', e)
  }
  const cfg = { ...defaults, ...fileConfig }
  const params = new URLSearchParams(location.search)
  if (params.has('zip')) cfg.zip = params.get('zip')
  if (params.has('packages')) cfg.packages = params.get('packages').split(',').filter(Boolean)
  if (params.has('title')) cfg.title = params.get('title')
  // webR runs in a worker, so its URLs must be absolute.
  const abs = (u) => new URL(u, location.href).href
  cfg.webrBaseUrl = abs(cfg.webrBaseUrl)
  cfg.repoUrl = abs(cfg.repoUrl).replace(/\/$/, '')
  cfg.repos = cfg.repos.map((r) => abs(r).replace(/\/$/, ''))
  cfg.packages = [...new Set(cfg.packages.map((p) => p.trim()).filter(Boolean))]
  // Scripts are stored per course, so different zips don't mix students' work.
  cfg.storageKey = cfg.storageKey || `webr-ide:${cfg.zip || 'default'}`
  return cfg
}
