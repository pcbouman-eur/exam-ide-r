<template>
  <div class="files">
    <div class="toolbar">
      <v-tooltip text="New folder">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-folder-plus-outline" :disabled="!inHome" @click="promptName('folder')" />
        </template>
      </v-tooltip>
      <v-tooltip text="New R script here">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-file-plus-outline" :disabled="!inHome" @click="promptName('script')" />
        </template>
      </v-tooltip>
      <v-tooltip text="Upload files">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-upload-outline" :disabled="!inHome" @click="fileInput.click()" />
        </template>
      </v-tooltip>
      <v-tooltip text="Download this folder as .zip">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-folder-download-outline" @click="downloadZip" />
        </template>
      </v-tooltip>
      <v-tooltip text="Refresh">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-refresh" @click="load" />
        </template>
      </v-tooltip>
      <v-menu location="bottom start">
        <template #activator="{ props }">
          <v-btn v-bind="props" prepend-icon="mdi-cog-outline" append-icon="mdi-menu-down" class="text-none">More</v-btn>
        </template>
        <v-list density="compact">
          <v-list-item prepend-icon="mdi-folder-marker-outline" title="Set as working directory" :disabled="dir === session.cwd" @click="setWorkingDir(dir)" />
          <v-list-item prepend-icon="mdi-crosshairs-gps" title="Go to working directory" :disabled="dir === session.cwd" @click="dir = session.cwd" />
        </v-list>
      </v-menu>
      <v-spacer />
      <v-tooltip text="Reset files to the course files (keeps your R scripts)">
        <template #activator="{ props }">
          <v-btn v-bind="props" prepend-icon="mdi-backup-restore" color="warning" class="text-none" @click="$emit('reset')">Reset</v-btn>
        </template>
      </v-tooltip>
      <input ref="fileInput" type="file" multiple hidden @change="upload" />
    </div>

    <div class="crumbs">
      <template v-for="(c, i) in crumbs" :key="c.path">
        <span v-if="i > 0" class="sep">{{ i === 1 && !inHome ? '|' : '›' }}</span>
        <a href="#" @click.prevent="dir = c.path"><v-icon v-if="c.path === HOME" size="15" class="mr-1">mdi-home</v-icon>{{ c.label }}</a>
      </template>
      <span v-if="!inHome" class="view-only">R system folder (view only)</span>
    </div>

    <div class="list" :class="{ dragging }" @dragover.prevent="dragging = inHome" @dragleave="dragging = false" @drop.prevent="onDrop">
      <div v-if="dir !== HOME && dir !== '/'" class="row" @click="dir = dirname(dir)">
        <v-icon size="18" color="amber-darken-2">mdi-arrow-up-bold</v-icon>
        <span class="name">..</span>
      </div>
      <div v-for="f in entries" :key="f.name" class="row" @click="openEntry(f)">
        <v-icon size="18" :color="f.dir ? 'amber-darken-2' : iconColor(f.name)">{{ icon(f) }}</v-icon>
        <span class="name" :title="f.name">{{ f.name }}<v-icon v-if="isReadOnly(join(f.name))" size="13" class="ml-1" title="Read-only">mdi-lock-outline</v-icon></span>
        <span class="size">{{ f.dir ? '' : formatSize(f.size) }}</span>
        <span class="mtime">{{ f.mtime }}</span>
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn v-bind="props" icon="mdi-dots-vertical" size="x-small" @click.stop />
          </template>
          <v-list density="compact">
            <v-list-item v-if="!f.dir && isText(f.name)" prepend-icon="mdi-pencil-outline" title="Open in editor" @click="openInEditor(f)" />
            <v-list-item v-if="!f.dir" prepend-icon="mdi-download-outline" title="Download" @click="download(f)" />
            <v-list-item v-if="isData(f.name)" prepend-icon="mdi-table-arrow-down" title="Import into R…" @click="importData(f)" />
            <v-list-item v-if="inHome && !f.dir" prepend-icon="mdi-content-duplicate" title="Make a copy" @click="promptName('copy', f)" />
            <v-list-item v-if="inHome && !holdsReadOnly(join(f.name))" prepend-icon="mdi-form-textbox" title="Rename" @click="promptName('rename', f)" />
            <v-list-item prepend-icon="mdi-content-copy" title="Copy path to console" @click="copyPath(f)" />
            <v-list-item v-if="inHome && !holdsReadOnly(join(f.name))" prepend-icon="mdi-delete-outline" title="Delete" base-color="error" @click="toDelete = f" />
          </v-list>
        </v-menu>
      </div>
      <div v-if="!entries.length" class="text-body-2 text-medium-emphasis pa-4">
        Empty folder.{{ inHome ? ' Drop files here to upload them.' : '' }}
      </div>
    </div>

    <v-dialog v-model="nameDialog.show" max-width="420">
      <v-card :title="nameDialog.title">
        <v-card-text>
          <v-text-field v-model="nameDialog.value" autofocus density="compact" variant="outlined" hide-details @keyup.enter="confirmName" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="nameDialog.show = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!nameDialog.value.trim()" @click="confirmName">OK</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!toDelete" max-width="420" @update:model-value="(v) => !v && (toDelete = null)">
      <v-card v-if="toDelete" title="Delete?">
        <v-card-text>
          Delete <b>{{ toDelete.name }}</b>{{ toDelete.dir ? ' and everything in it' : '' }}?
          <span v-if="isScript(toDelete.name)">This also removes it from the scripts saved in your browser.</span>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="toDelete = null">Cancel</v-btn>
          <v-btn color="error" variant="flat" @click="doDelete">Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import {
  session, HOME, listDir, readFile, writeFile, makeDir, removePath, renamePath, setWorkingDir,
  dirname, basename, isInHome, exists, isReadOnly, holdsReadOnly, forgetScript, sendToConsole,
} from '../r/session'
import { ui, toast, saveBlob, downloadHome } from '../ui'

defineEmits(['reset'])

const dir = ref(HOME)
// Outside the home folder are only R's own files; changing those can break R.
const inHome = computed(() => isInHome(dir.value))
const entries = ref([])
const fileInput = ref(null)
const dragging = ref(false)
const toDelete = ref(null)
const nameDialog = reactive({ show: false, title: '', value: '', mode: '', target: null })

const TEXT_EXT = /\.(r|rmd|qmd|rprofile|txt|csv|tsv|md|json|ya?ml|html?|xml|log|sql|py|js|css|dat|tex|bib|sh|ini|cfg|renviron)$/i
const isText = (n) => TEXT_EXT.test(n) || !n.includes('.')
const isScript = (n) => /\.(r|rmd|qmd|rmarkdown)$/i.test(n)
const isData = (n) => /\.(csv|tsv|txt|xlsx?|rds|rdata|rda)$/i.test(n)

const crumbs = computed(() => {
  const out = []
  out.push({ label: 'Home', path: HOME }) // always there, so there is always a way back
  if (inHome.value) {
    let cur = HOME
    for (const p of dir.value.slice(HOME.length).split('/').filter(Boolean)) {
      cur += '/' + p
      out.push({ label: p, path: cur })
    }
  } else {
    out.push({ label: '/', path: '/' })
    let cur = ''
    for (const p of dir.value.split('/').filter(Boolean)) {
      cur += '/' + p
      out.push({ label: p, path: cur })
    }
  }
  return out
})

async function load() {
  if (session.phase !== 'ready') return
  const target = dir.value
  try {
    const rows = await listDir(target)
    if (target !== dir.value) return // a newer listing is on its way
    rows.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
    entries.value = rows
  } catch (e) {
    entries.value = []
    if (dir.value !== HOME) dir.value = HOME
  }
}

watch([dir, () => session.fsVersion, () => session.phase], load, { immediate: true })
watch(
  () => session.resetVersion,
  () => {
    dir.value = HOME
  },
)

const join = (name) => (dir.value === '/' ? '' : dir.value) + '/' + name

function icon(f) {
  if (f.dir) return 'mdi-folder'
  const n = f.name.toLowerCase()
  if (/\.r$/.test(n)) return 'mdi-language-r'
  if (/\.(rmd|qmd|md)$/.test(n)) return 'mdi-language-markdown-outline'
  if (/\.(csv|tsv|xlsx?)$/.test(n)) return 'mdi-file-table-outline'
  if (/\.(png|jpe?g|gif|svg)$/.test(n)) return 'mdi-file-image-outline'
  if (/\.(rds|rdata|rda)$/.test(n)) return 'mdi-database-outline'
  if (/\.pdf$/.test(n)) return 'mdi-file-pdf-box'
  return 'mdi-file-outline'
}
function iconColor(n) {
  if (/\.r$/i.test(n)) return 'primary'
  if (/\.(csv|tsv|xlsx?)$/i.test(n)) return 'green'
  return 'grey-darken-1'
}
function formatSize(b) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

function openEntry(f) {
  if (f.dir) dir.value = join(f.name)
  else if (isText(f.name) && f.size < 2 * 1024 * 1024) openInEditor(f)
  else download(f)
}

function openInEditor(f) {
  ui.openFile(join(f.name))
}

async function download(f) {
  const data = await readFile(join(f.name))
  saveBlob(new Blob([data]), f.name)
}

function downloadZip() {
  return downloadHome(`${dir.value === HOME ? 'my-files' : basename(dir.value) || 'files'}.zip`, dir.value)
}

function relPath(f) {
  const p = join(f.name)
  if (p.startsWith(session.cwd + '/')) return p.slice(session.cwd.length + 1)
  return p
}

function copyPath(f) {
  const p = JSON.stringify(relPath(f))
  navigator.clipboard?.writeText(p)
  toast(`Copied ${p}`)
}

function importData(f) {
  const p = JSON.stringify(relPath(f))
  const base = f.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_.]/g, '_').replace(/^([^A-Za-z.])/, 'x$1')
  const n = f.name.toLowerCase()
  let code
  if (n.endsWith('.csv')) code = `${base} <- read.csv(${p})`
  else if (n.endsWith('.tsv') || n.endsWith('.txt')) code = `${base} <- read.delim(${p})`
  else if (/\.xlsx?$/.test(n)) code = `${base} <- readxl::read_excel(${p})`
  else if (n.endsWith('.rds')) code = `${base} <- readRDS(${p})`
  else code = `load(${p})`
  sendToConsole(code)
}

async function upload(ev) {
  await uploadFiles([...ev.target.files])
  ev.target.value = ''
}

async function onDrop(ev) {
  dragging.value = false
  if (inHome.value) await uploadFiles([...ev.dataTransfer.files])
}

async function uploadFiles(files) {
  const allowed = files.filter((f) => !holdsReadOnly(join(f.name)))
  for (const file of allowed) {
    await writeFile(join(file.name), new Uint8Array(await file.arrayBuffer()))
  }
  if (allowed.length < files.length) toast('Read-only files cannot be replaced', 'error')
  else if (files.length) toast(`Uploaded ${files.length} file${files.length > 1 ? 's' : ''}`)
}

function promptName(mode, target = null) {
  Object.assign(nameDialog, {
    show: true,
    mode,
    target,
    title: { folder: 'New folder', script: 'New R script', rename: `Rename ${target?.name}`, copy: `Copy ${target?.name}` }[mode],
    value: mode === 'rename' ? target.name : mode === 'copy' ? copyName(target.name) : mode === 'script' ? nextScriptName() : 'new-folder',
  })
}

/** data.csv -> data-copy.csv, or data-copy2.csv if that is taken. */
function copyName(name) {
  const [, base, ext] = name.match(/^(.+?)(\.[^.]*)?$/)
  const names = new Set(entries.value.map((e) => e.name))
  let i = 1
  const candidate = () => `${base}-copy${i > 1 ? i : ''}${ext || ''}`
  while (names.has(candidate())) i++
  return candidate()
}

function nextScriptName() {
  const names = new Set(entries.value.map((e) => e.name))
  let i = 1
  while (names.has(`script${i}.R`)) i++
  return `script${i}.R`
}

async function confirmName() {
  const value = nameDialog.value.trim()
  if (!value || value.includes('/')) return
  nameDialog.show = false
  const path = join(value)
  if (holdsReadOnly(path)) return toast(`${value} is read-only`, 'error')
  if (nameDialog.mode === 'folder') await makeDir(path)
  else if (nameDialog.mode === 'script') {
    const name = /\.[A-Za-z]+$/.test(value) ? value : value + '.R'
    const p = join(name)
    if (entries.value.some((e) => e.name === name)) return toast(`${name} already exists`, 'error')
    await writeFile(p, '')
    ui.openFile(p)
  } else if (nameDialog.mode === 'copy') {
    // A new file with the same contents is writable, also when the original is not.
    if (await exists(path)) return toast(`${value} already exists`, 'error')
    await writeFile(path, await readFile(join(nameDialog.target.name)))
  } else if (nameDialog.mode === 'rename') {
    const from = join(nameDialog.target.name)
    if (isScript(nameDialog.target.name)) forgetScript(from)
    const ok = await renamePath(from, path)
    if (!ok) toast('Rename failed', 'error')
  }
}

async function doDelete() {
  const f = toDelete.value
  toDelete.value = null
  if (isScript(f.name)) forgetScript(join(f.name))
  await removePath(join(f.name))
}

// The editor's "new script" button creates the script in the folder shown here.
ui.newScript = async () => {
  if (!inHome.value) {
    dir.value = HOME
    await load() // the suggested name depends on the files listed
  }
  promptName('script')
}
</script>

<style scoped>
.files {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.toolbar {
  display: flex;
  align-items: center;
  padding: 2px 4px;
  border-bottom: 1px solid #e3e6ea;
}
.crumbs {
  font-size: 12.5px;
  padding: 4px 10px;
  border-bottom: 1px solid #f0f1f3;
  white-space: nowrap;
  overflow-x: auto;
}
.crumbs a {
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
}
.crumbs .view-only {
  margin-left: 12px;
  color: #999;
}
.crumbs .sep {
  margin: 0 4px;
  color: #999;
}
.list {
  flex: 1;
  overflow: auto;
}
.list.dragging {
  outline: 2px dashed rgb(var(--v-theme-primary));
  outline-offset: -4px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 1px 4px 1px 10px;
  font-size: 13px;
  cursor: pointer;
  border-bottom: 1px solid #f5f5f5;
  min-height: 28px;
}
.row:hover {
  background: #eef4ff;
}
.row .name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row .size {
  width: 70px;
  text-align: right;
  color: #777;
  font-size: 12px;
}
.row .mtime {
  width: 112px;
  color: #999;
  font-size: 12px;
}
@container (max-width: 380px) {
  .row .mtime {
    display: none;
  }
}
</style>
