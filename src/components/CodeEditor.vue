<template>
  <div class="pane-card">
    <div class="pane-header editor-header">
      <div class="tabs">
        <div
          v-for="t in tabs"
          :key="t.path"
          class="tab"
          :class="{ active: t.path === activePath }"
          :title="t.path"
          @click="activate(t.path)"
          @mousedown.middle.prevent="close(t.path)"
        >
          <v-icon size="14" class="mr-1" :color="isR(t.path) ? 'primary' : undefined">
            {{ isR(t.path) ? 'mdi-language-r' : 'mdi-file-document-outline' }}
          </v-icon>
          <span>{{ t.name }}</span>
          <v-icon v-if="isReadOnly(t.path)" size="12" class="ml-1" title="Read-only">mdi-lock-outline</v-icon>
          <v-icon size="14" class="ml-1 close" @click.stop="close(t.path)">mdi-close</v-icon>
        </div>
      </div>
      <v-spacer />
      <v-tooltip text="New R script">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-file-plus-outline" @click="ui.newScript()" />
        </template>
      </v-tooltip>
    </div>
    <div v-if="active" class="editor-toolbar">
      <span v-if="isReadOnly(active.path)" class="text-caption text-medium-emphasis px-3"><v-icon size="14">mdi-lock-outline</v-icon> Read-only</span>
      <v-btn v-else prepend-icon="mdi-content-save-outline" @click="save(active)">Save</v-btn>
      <v-btn prepend-icon="mdi-download-outline" @click="downloadActive">Download</v-btn>
      <v-spacer />
      <v-btn-toggle v-if="isMd(active.path)" :model-value="showPreview" mandatory density="compact" variant="outlined" divided color="primary" @update:model-value="setPreview">
        <v-btn :value="true" size="small" class="text-none" prepend-icon="mdi-eye-outline">Preview</v-btn>
        <v-btn :value="false" size="small" class="text-none" prepend-icon="mdi-pencil-outline">Source</v-btn>
      </v-btn-toggle>
      <template v-if="isR(active.path)">
        <v-tooltip text="Run current line or selection (Ctrl+Enter)">
          <template #activator="{ props }">
            <v-btn v-bind="props" prepend-icon="mdi-play" color="primary" :disabled="!rReady" @click="runLine">Run</v-btn>
          </template>
        </v-tooltip>
        <v-tooltip text="Run the whole script, echoing code (Ctrl+Shift+Enter)">
          <template #activator="{ props }">
            <v-btn v-bind="props" prepend-icon="mdi-play-box-multiple-outline" :disabled="!rReady" @click="runAll">Run all</v-btn>
          </template>
        </v-tooltip>
        <v-tooltip text="source() the file (Ctrl+Shift+S)">
          <template #activator="{ props }">
            <v-btn v-bind="props" prepend-icon="mdi-arrow-right-bold-box-outline" :disabled="!rReady" @click="sourceFile">Source</v-btn>
          </template>
        </v-tooltip>
      </template>
    </div>
    <div class="pane-body">
      <div ref="host" class="editor-host" :style="{ visibility: active && !showPreview ? 'visible' : 'hidden' }" />
      <MarkdownPreview v-if="showPreview" :path="active.path" :text="previewText" />
      <div v-if="!active && noFiles" class="empty">
        <v-icon size="48" color="grey-lighten-1">mdi-school-outline</v-icon>
        <div class="guide text-body-2 mt-3">
          <p class="font-weight-medium">This project has no files yet. To make an exam:</p>
          <ol>
            <li>
              Add the files for students: drop them on the <b>Files</b> pane, or
              <a href="#" @click.prevent="ui.newScript()">create a new R script</a>.
              A file called <code>README.md</code> is shown to students when they start.
            </li>
            <li>
              Add files that only you need, such as model solutions, to test the exam. Files with
              <i>solution</i> or <i>answer</i> in the name are not selected for the handout.
            </li>
            <li>Click <b>Create exam handout</b>, check which files are selected, and try it with <b>Preview as student</b>.</li>
          </ol>
        </div>
      </div>
      <div v-else-if="!active" class="empty">
        <v-icon size="48" color="grey-lighten-1">mdi-language-r</v-icon>
        <div class="text-body-2 text-medium-emphasis mt-2">
          Open a file from the <b>Files</b> pane, or
          <a href="#" @click.prevent="ui.newScript()">create a new R script</a>.
        </div>
        <div class="text-caption text-medium-emphasis mt-4">
          Ctrl+Enter runs the current line or selection · Ctrl+Shift+Enter runs everything · scripts save automatically
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, markRaw } from 'vue'
import monaco, { languageFor } from '../monaco'
import {
  session, readText, writeFile, exists, sendToConsole, parseStatus, rememberScript,
  basename, isInHome, isReadOnly, listDir, listHome, HOME, loadJson, saveJson,
} from '../r/session'
import MarkdownPreview from './MarkdownPreview.vue'
import { ui, toast } from '../ui'
import { projects } from '../r/projects'

const host = ref(null)
const tabs = ref([]) // { path, name }
const activePath = ref(null)
const models = new Map() // path -> { model, viewState, saveTimer }
const editor = shallowRef(null)
let resizeObs = null

const active = computed(() => tabs.value.find((t) => t.path === activePath.value) || null)
const rReady = computed(() => session.phase === 'ready')
// In teacher mode, a project without files gets an explanation of what to put in it.
const noFiles = ref(false)
watch(
  () => [session.phase, session.fsVersion],
  async () => {
    if (projects.teacher && session.phase === 'ready') noFiles.value = (await listHome()).length === 0
  },
)
const isR = (p) => /\.(r|rprofile)$/i.test(p)
const stateKey = () => `${session.config.storageKey}:editor`

// Markdown files are shown formatted, unless the user chose to see the source.
const isMd = (p) => /\.md$/i.test(p)
const preview = ref({}) // path -> boolean
const previewText = ref('')
const showPreview = computed(() => !!active.value && !!preview.value[activePath.value])

function setPreview(on) {
  preview.value[activePath.value] = on
  if (on) previewText.value = models.get(activePath.value).model.getValue()
  else editor.value.focus()
  persistTabs()
}

function persistTabs() {
  const open = tabs.value.map((t) => t.path)
  saveJson(stateKey(), { open, active: activePath.value, source: open.filter((p) => isMd(p) && !preview.value[p]) })
}

async function openFile(path, { focus = true } = {}) {
  if (!models.has(path)) {
    let text
    try {
      text = await readText(path)
    } catch (e) {
      toast(`Cannot open ${path}`, 'error')
      return
    }
    const model = markRaw(monaco.editor.createModel(text, languageFor(path)))
    model.setEOL(monaco.editor.EndOfLineSequence.LF) // new files default to CRLF on Windows
    model.updateOptions({ tabSize: 2, insertSpaces: true })
    const entry = { model, viewState: null, saveTimer: null }
    model.onDidChangeContent(() => {
      clearTimeout(entry.saveTimer)
      entry.saveTimer = setTimeout(() => save({ path }), 500)
    })
    models.set(path, entry)
    // An empty file is one to write in, so it starts as source.
    preview.value[path] ??= isMd(path) && text.trim() !== ''
    tabs.value.push({ path, name: basename(path) })
  }
  activate(path, focus)
}

function activate(path, focus = true) {
  const cur = models.get(activePath.value)
  if (cur && editor.value) cur.viewState = editor.value.saveViewState()
  activePath.value = path
  const entry = models.get(path)
  if (entry && editor.value) {
    editor.value.setModel(entry.model)
    editor.value.updateOptions({ readOnly: !isInHome(path) || isReadOnly(path) }) // also R's own files
    if (entry.viewState) editor.value.restoreViewState(entry.viewState)
    if (preview.value[path]) previewText.value = entry.model.getValue()
    else if (focus) editor.value.focus()
  }
  persistTabs()
}

async function close(path) {
  const entry = models.get(path)
  if (entry) {
    clearTimeout(entry.saveTimer)
    await save({ path })
    entry.model.dispose()
    models.delete(path)
    delete preview.value[path]
  }
  const i = tabs.value.findIndex((t) => t.path === path)
  if (i >= 0) tabs.value.splice(i, 1)
  if (activePath.value === path) {
    const next = tabs.value[Math.min(i, tabs.value.length - 1)]
    activePath.value = null
    if (next) activate(next.path)
    else editor.value?.setModel(null)
  }
  persistTabs()
}

async function save(tab) {
  const entry = models.get(tab?.path)
  if (!entry) return
  clearTimeout(entry.saveTimer)
  if (isReadOnly(tab.path)) return
  const text = entry.model.getValue()
  rememberScript(tab.path, text)
  await writeFile(tab.path, text)
}

async function saveAll() {
  for (const t of tabs.value) await save(t)
}

function downloadActive() {
  const entry = models.get(activePath.value)
  if (!entry) return
  const blob = new Blob([entry.model.getValue()], { type: 'text/plain' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = basename(activePath.value)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// ---------------------------------------------------------------- running ---
async function runLine() {
  const ed = editor.value
  const model = ed.getModel()
  if (!model || !rReady.value) return
  const sel = ed.getSelection()
  if (!sel.isEmpty()) {
    sendToConsole(model.getValueInRange(sel))
    return
  }
  // No selection: run the statement on this line, extending downwards until
  // it parses (so Ctrl+Enter on "f <- function(x) {" runs the whole function).
  const last = model.getLineCount()
  let start = sel.startLineNumber
  let end = start
  let code = model.getLineContent(start)
  if (code.trim()) {
    while (end < last && (await parseStatus(code)) === 'incomplete') {
      end++
      code += '\n' + model.getLineContent(end)
    }
  }
  // Move to the next non-empty line, like RStudio.
  let next = end + 1
  while (next <= last && !model.getLineContent(next).trim()) next++
  if (next > last) next = Math.min(end + 1, last)
  ed.setPosition({ lineNumber: next, column: 1 })
  ed.revealLine(next)
  if (code.trim()) sendToConsole(code)
}

async function runAll() {
  const model = editor.value?.getModel()
  if (!model) return
  await save(active.value)
  const code = model.getValue().replace(/\s+$/, '')
  if (code) sendToConsole(code)
}

async function sourceFile() {
  if (!active.value) return
  await save(active.value)
  const p = active.value.path
  const shown = p.startsWith(HOME + '/') ? '~/' + p.slice(HOME.length + 1) : p
  sendToConsole(`source(${JSON.stringify(shown)})`)
}

// ---------------------------------------------------- life cycle & resets ---
async function restoreTabs() {
  const st = loadJson(stateKey(), null)
  if (!st) return openReadme()
  for (const p of st.source || []) preview.value[p] = false
  for (const p of st.open || []) {
    if (await exists(p)) await openFile(p, { focus: false })
  }
  if (st.active && models.has(st.active)) activate(st.active, false)
}

/** A handout that is opened for the first time shows its README. */
async function openReadme() {
  if (!session.config.handout) return
  const readme = (await listDir(HOME)).find((f) => !f.dir && /^readme\.md$/i.test(f.name))
  if (readme) await openFile(`${HOME}/${readme.name}`, { focus: false })
}

async function reloadAll() {
  for (const t of [...tabs.value]) {
    const entry = models.get(t.path)
    if (!(await exists(t.path))) {
      entry.model.dispose()
      models.delete(t.path)
      tabs.value = tabs.value.filter((x) => x.path !== t.path)
      continue
    }
    const text = await readText(t.path)
    if (text !== entry.model.getValue()) {
      clearTimeout(entry.saveTimer)
      entry.model.pushEditOperations([], [{ range: entry.model.getFullModelRange(), text }], () => null)
      clearTimeout(entry.saveTimer) // not a user edit: no need to save again
    }
  }
  if (showPreview.value) previewText.value = models.get(activePath.value)?.model.getValue() ?? ''
  if (!models.has(activePath.value)) {
    activePath.value = null
    if (tabs.value.length) activate(tabs.value[0].path, false)
    else editor.value?.setModel(null)
  }
  persistTabs()
}

watch(
  () => session.phase,
  (p) => p === 'ready' && restoreTabs(),
)
watch(
  () => session.resetVersion,
  () => reloadAll(),
)

onMounted(() => {
  editor.value = markRaw(
    monaco.editor.create(host.value, {
      model: null,
      automaticLayout: false,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace",
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      wordWrap: 'off',
      tabSize: 2,
      renderWhitespace: 'selection',
      fixedOverflowWidgets: true,
    }),
  )
  const K = monaco.KeyMod
  const C = monaco.KeyCode
  editor.value.addAction({ id: 'r.runLine', label: 'R: Run line or selection', keybindings: [K.CtrlCmd | C.Enter], run: runLine })
  editor.value.addAction({ id: 'r.runAll', label: 'R: Run all', keybindings: [K.CtrlCmd | K.Shift | C.Enter], run: runAll })
  editor.value.addAction({ id: 'r.source', label: 'R: Source file', keybindings: [K.CtrlCmd | K.Shift | C.KeyS], run: sourceFile })
  editor.value.addAction({ id: 'file.save', label: 'Save', keybindings: [K.CtrlCmd | C.KeyS], run: () => save(active.value) })
  editor.value.addAction({
    id: 'r.assign',
    label: 'Insert <-',
    keybindings: [K.Alt | C.Minus],
    run: (ed) => ed.trigger('keyboard', 'type', { text: ' <- ' }),
  })
  editor.value.addAction({
    id: 'r.pipe',
    label: 'Insert |>',
    keybindings: [K.CtrlCmd | K.Shift | C.KeyM],
    run: (ed) => ed.trigger('keyboard', 'type', { text: ' |> ' }),
  })
  resizeObs = new ResizeObserver(() => editor.value.layout())
  resizeObs.observe(host.value)
  ui.openFile = openFile
  ui.saveEditors = saveAll
  window.addEventListener('beforeunload', saveAllSync)
  document.addEventListener('visibilitychange', saveAllSync) // e.g. before another tab takes over
})

function saveAllSync() {
  // Make sure the latest text is in localStorage before the page goes away.
  for (const t of tabs.value) {
    const entry = models.get(t.path)
    if (entry) rememberScript(t.path, entry.model.getValue())
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', saveAllSync)
  document.removeEventListener('visibilitychange', saveAllSync)
  resizeObs?.disconnect()
  editor.value?.dispose()
})

defineExpose({ openFile, saveAll })
</script>

<style scoped>
.editor-header {
  padding-left: 0;
}
.tabs {
  display: flex;
  overflow-x: auto;
  align-self: stretch;
  scrollbar-width: thin;
}
.tab {
  display: flex;
  align-items: center;
  padding: 0 8px 0 10px;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  border-right: 1px solid #e3e6ea;
  color: #555;
  user-select: none;
}
.tab.active {
  background: #fff;
  color: #1f2328;
  box-shadow: inset 0 -2px 0 rgb(var(--v-theme-primary));
}
.tab .close {
  opacity: 0.4;
  border-radius: 3px;
}
.tab .close:hover {
  opacity: 1;
  background: #e3e6ea;
}
.editor-toolbar {
  display: flex;
  align-items: center;
  padding: 2px 4px;
  border-bottom: 1px solid #e3e6ea;
}
.editor-host {
  position: absolute;
  inset: 0;
}
.guide {
  max-width: 460px;
  text-align: left;
}
.guide ol {
  padding-left: 20px;
}
.guide li {
  margin-top: 8px;
}
.empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px;
}
</style>
