<template>
  <div class="pane-card">
    <div class="pane-header">
      <span class="pane-title">Console</span>
      <span class="text-caption text-medium-emphasis mono">{{ cwdLabel }}</span>
      <v-spacer />
      <v-progress-circular v-if="session.busy" indeterminate size="16" width="2" color="primary" class="mr-2" />
      <v-tooltip :text="session.canInterrupt ? 'Interrupt R (Ctrl+C / Esc)' : 'Interrupting needs a cross-origin isolated page (see README)'">
        <template #activator="{ props }">
          <span v-bind="props">
            <v-btn icon="mdi-stop-circle-outline" color="error" :disabled="!session.busy || !session.canInterrupt" @click="interrupt" />
          </span>
        </template>
      </v-tooltip>
      <v-tooltip text="Clear console (Ctrl+L)">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-broom" @click="clear" />
        </template>
      </v-tooltip>
    </div>
    <div class="pane-body console-body" @click="term && term.focus()">
      <div ref="host" class="console-host" />
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { session, registerConsole, runCode, complete, interrupt as rInterrupt, addHistory, HOME } from '../r/session'

const host = ref(null)
let term = null
let fit = null
let resizeObs = null

const cwdLabel = computed(() => session.cwd.replace(HOME, '~'))

const C = {
  stdout: '',
  stderr: '\x1b[38;2;200;40;40m',
  info: '\x1b[38;2;120;120;120m',
  echo: '\x1b[38;2;30;90;200m',
  prompt: '\x1b[38;2;30;90;200m',
  reset: '\x1b[0m',
}

// ------------------------------------------------------ line editor state ---
let buffer = '' // current input line
let cursor = 0 // position in buffer
let pending = '' // accumulated lines of an incomplete expression
let cursorRow = 0 // row of the cursor relative to the start of the prompt
let atPrompt = false // a prompt + buffer is currently drawn
let running = false
let histIdx = -1 // -1 = editing a new line
let savedLine = ''
const inputQueue = [] // pending chunks of typed / pasted input
const jobs = [] // code sent from the editor: { code, resolve }

const promptStr = () => (pending ? '+ ' : '> ')

function w(s) {
  term.write(s)
}

/** Move to the start of the input area and clear it. */
function eraseInput() {
  if (!atPrompt) return
  if (cursorRow > 0) w(`\x1b[${cursorRow}A`)
  w('\r\x1b[J')
  atPrompt = false
  cursorRow = 0
}

function render() {
  eraseInput()
  const cols = term.cols
  const p = promptStr()
  w(C.prompt + p + C.reset + buffer)
  const len = p.length + buffer.length
  // At an exact multiple of the width xterm keeps the cursor in a "pending
  // wrap" state; force the wrap so the arithmetic below holds.
  if (len > 0 && len % cols === 0) w(' \b')
  const endRow = Math.floor(len / cols)
  const pos = p.length + cursor
  const row = Math.floor(pos / cols)
  const col = pos % cols
  if (endRow > row) w(`\x1b[${endRow - row}A`)
  w('\r')
  if (col > 0) w(`\x1b[${col}C`)
  cursorRow = row
  atPrompt = true
}

/** Print output, keeping a prompt that is being edited below it. */
function printOut(text, kind = 'stdout') {
  if (!term) return
  const wasAtPrompt = atPrompt
  eraseInput()
  const color = C[kind] ?? ''
  w(color + text.replace(/\r?\n/g, '\r\n') + (color ? C.reset : ''))
  if (wasAtPrompt) {
    if (!text.endsWith('\n')) w('\r\n')
    render()
  }
}

// ---------------------------------------------------------------- input ---
function onData(data) {
  if (data === '\x03') return handleCtrlC()
  if (data === '\x1b' && running) return rInterrupt()
  inputQueue.push(data)
  drain()
}

function handleCtrlC() {
  if (term.hasSelection()) {
    navigator.clipboard?.writeText(term.getSelection())
    return
  }
  if (running) return rInterrupt()
  inputQueue.length = 0
  eraseInput()
  w(C.prompt + promptStr() + C.reset + buffer + '^C\r\n')
  buffer = ''
  cursor = 0
  pending = ''
  histIdx = -1
  render()
}

let draining = false
async function drain() {
  if (draining) return
  draining = true
  try {
    await drainLoop()
  } finally {
    draining = false
  }
}

async function drainLoop() {
  while (inputQueue.length || jobs.length) {
    if (jobs.length) {
      await runJob(jobs.shift())
      continue
    }
    const data = inputQueue.shift()
    // Pasted text with newlines: feed line by line.
    if (data.length > 1 && /[\r\n]/.test(data) && !data.startsWith('\x1b')) {
      const lines = data.replace(/\r\n?/g, '\n').split('\n')
      for (let i = 0; i < lines.length; i++) {
        insert(lines[i].replace(/\t/g, '  '))
        if (i < lines.length - 1) await submit()
      }
      continue
    }
    await handleKey(data)
  }
}

function insert(text) {
  // Drop other control characters.
  text = text.replace(/[\x00-\x1f\x7f]/g, '')
  if (!text) return
  buffer = buffer.slice(0, cursor) + text + buffer.slice(cursor)
  cursor += text.length
  render()
}

async function handleKey(data) {
  switch (data) {
    case '\r':
      return submit()
    case '\x7f': // backspace
    case '\b':
      if (cursor > 0) {
        buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor)
        cursor--
        render()
      }
      return
    case '\x1b[3~': // delete
      if (cursor < buffer.length) {
        buffer = buffer.slice(0, cursor) + buffer.slice(cursor + 1)
        render()
      }
      return
    case '\x1b[D':
      if (cursor > 0) cursor--
      return render()
    case '\x1b[C':
      if (cursor < buffer.length) cursor++
      return render()
    case '\x1b[1;5D': // ctrl+left
      cursor = wordLeft()
      return render()
    case '\x1b[1;5C': // ctrl+right
      cursor = wordRight()
      return render()
    case '\x1b[H':
    case '\x1bOH':
    case '\x01':
      cursor = 0
      return render()
    case '\x1b[F':
    case '\x1bOF':
    case '\x05':
      cursor = buffer.length
      return render()
    case '\x1b[A':
      return historyMove(-1)
    case '\x1b[B':
      return historyMove(1)
    case '\x15': // ctrl+u
      buffer = buffer.slice(cursor)
      cursor = 0
      return render()
    case '\x0b': // ctrl+k
      buffer = buffer.slice(0, cursor)
      return render()
    case '\x17': {
      // ctrl+w
      const s = wordLeft()
      buffer = buffer.slice(0, s) + buffer.slice(cursor)
      cursor = s
      return render()
    }
    case '\x0c': // ctrl+l
      return clear()
    case '\t':
      return tabComplete()
    case '\x1b':
      if (pending || buffer) handleCtrlC()
      return
    default:
      if (data.startsWith('\x1b')) return // unhandled escape sequence
      insert(data)
  }
}

function wordLeft() {
  let i = cursor
  while (i > 0 && !/\w/.test(buffer[i - 1])) i--
  while (i > 0 && /[\w.]/.test(buffer[i - 1])) i--
  return i
}
function wordRight() {
  let i = cursor
  while (i < buffer.length && !/\w/.test(buffer[i])) i++
  while (i < buffer.length && /[\w.]/.test(buffer[i])) i++
  return i
}

function historyMove(dir) {
  const h = session.history
  if (!h.length) return
  if (histIdx === -1) {
    if (dir > 0) return
    savedLine = buffer
    histIdx = h.length - 1
  } else {
    histIdx += dir
    if (histIdx >= h.length) {
      histIdx = -1
      buffer = savedLine
      cursor = buffer.length
      return render()
    }
    if (histIdx < 0) histIdx = 0
  }
  buffer = h[histIdx]
  cursor = buffer.length
  render()
}

async function tabComplete() {
  const before = buffer.slice(0, cursor)
  const res = await complete(before, before.length)
  if (!res || res.length < 2) return
  const [token, ...options] = res
  const unique = [...new Set(options)]
  let replacement = null
  if (unique.length === 1) replacement = unique[0]
  else {
    const prefix = commonPrefix(unique)
    if (prefix.length > token.length) replacement = prefix
  }
  if (replacement !== null) {
    buffer = before.slice(0, before.length - token.length) + replacement + buffer.slice(cursor)
    cursor = before.length - token.length + replacement.length
    render()
    return
  }
  // Show the alternatives in columns.
  const shown = unique.slice(0, 200)
  const width = Math.min(40, Math.max(...shown.map((s) => s.length)) + 2)
  const perRow = Math.max(1, Math.floor(term.cols / width))
  let out = ''
  shown.forEach((s, i) => {
    out += s.padEnd(width)
    if ((i + 1) % perRow === 0) out += '\n'
  })
  if (!out.endsWith('\n')) out += '\n'
  if (unique.length > shown.length) out += `… and ${unique.length - shown.length} more\n`
  eraseInput()
  w(C.prompt + promptStr() + C.reset + buffer + '\r\n')
  printOut(out, 'info')
  render()
}

function commonPrefix(list) {
  let p = list[0]
  for (const s of list) while (!s.startsWith(p)) p = p.slice(0, -1)
  return p
}

async function submit() {
  const line = buffer
  // Redraw the finished line with the cursor at the end, then a newline.
  cursor = buffer.length
  render()
  w('\r\n')
  atPrompt = false
  cursorRow = 0
  buffer = ''
  cursor = 0
  histIdx = -1
  addHistory(line)
  const code = pending ? pending + '\n' + line : line
  if (!code.trim()) {
    pending = ''
    render()
    return
  }
  await evaluate(code)
}

async function evaluate(code) {
  running = true
  let status
  try {
    status = await runCode(code)
  } finally {
    running = false
  }
  pending = status === 'incomplete' ? code : ''
  render()
}

/** Code from the editor / other panes: echo it like RStudio does, then run it. */
async function runJob({ code, resolve, echo }) {
  const keep = buffer
  const keepCursor = cursor
  eraseInput()
  if (pending) {
    // An unfinished expression is abandoned, like R does on a new command.
    w(C.info + '(incomplete expression discarded)\r\n' + C.reset)
    pending = ''
  }
  if (echo !== false) {
    const lines = code.split('\n')
    lines.forEach((l, i) => w(C.prompt + (i === 0 ? '> ' : '+ ') + C.echo + l + C.reset + '\r\n'))
  }
  code.split('\n').forEach((l) => addHistory(l))
  running = true
  let status
  try {
    status = await runCode(code)
  } finally {
    running = false
  }
  if (status === 'incomplete') printOut('Error: incomplete expression\n', 'stderr')
  buffer = keep
  cursor = keepCursor
  render()
  resolve(status)
}

function execute(code, opts = {}) {
  return new Promise((resolve) => {
    jobs.push({ code, resolve, echo: opts.echo })
    drain()
  })
}

function clear() {
  eraseInput()
  term.clear()
  w('\x1b[2J\x1b[H')
  render()
}

function interrupt() {
  rInterrupt()
}

onMounted(() => {
  term = new Terminal({
    fontFamily: "'JetBrains Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace",
    fontSize: 13,
    lineHeight: 1.15,
    cursorBlink: true,
    convertEol: false,
    scrollback: 5000,
    theme: {
      background: '#ffffff',
      foreground: '#1f2328',
      cursor: '#1f2328',
      selectionBackground: '#b6d4fe',
    },
  })
  fit = new FitAddon()
  term.loadAddon(fit)
  term.open(host.value)
  // Let the browser handle Ctrl+V (paste) and Ctrl+C with a selection (copy).
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true
    const mod = e.ctrlKey || e.metaKey
    if (mod && (e.key === 'v' || e.key === 'V')) return false
    if (mod && (e.key === 'c' || e.key === 'C') && term.hasSelection()) {
      navigator.clipboard?.writeText(term.getSelection())
      e.preventDefault()
      return false
    }
    return true
  })
  term.onData(onData)
  const doFit = () => {
    try {
      fit.fit()
    } catch (e) {
      /* hidden */
    }
  }
  doFit()
  resizeObs = new ResizeObserver(() => {
    doFit()
    if (atPrompt) render()
  })
  resizeObs.observe(host.value)
  registerConsole({ print: printOut, execute, focus: () => term.focus() })
  render()
})

onBeforeUnmount(() => {
  resizeObs?.disconnect()
  term?.dispose()
})
</script>

<style scoped>
.console-body {
  overflow: hidden;
  padding: 4px 0 0 6px;
  background: #fff;
}
.console-host {
  height: 100%;
  width: 100%;
}
</style>
