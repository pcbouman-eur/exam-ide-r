<template>
  <!-- eslint-disable-next-line vue/no-v-html : sanitized below -->
  <div ref="root" class="md" @click="onClick" v-html="html" />
</template>

<script setup>
// Formatted view of a .md file. Exams run on a locked-down network, and a handout
// should not be able to run code in the app: the HTML is sanitized, images only
// come from the user's own files, and no link can navigate away from the app.
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { readFile, exists, isInHome, HOME } from '../r/session'
import { ui, toast } from '../ui'

const props = defineProps({
  path: { type: String, required: true },
  text: { type: String, required: true },
})

const root = ref(null)
const html = ref('')
let urls = [] // blob URLs of the images on screen
let generation = 0

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }
const isExternal = (url) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url)

/** A link or image target, as a path in the file system. Null if it is not a file of the user. */
function localPath(target) {
  let rel = target.split(/[?#]/)[0]
  try {
    rel = decodeURIComponent(rel)
  } catch (e) {
    /* a lone % in a file name: use it as written */
  }
  const parts = rel.startsWith('/') ? [] : props.path.split('/').slice(0, -1)
  for (const part of rel.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  const path = '/' + parts.filter(Boolean).join('/')
  return isInHome(path) && path !== HOME ? path : null
}

const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')

async function render() {
  const mine = ++generation
  const clean = DOMPurify.sanitize(marked.parse(props.text, { gfm: true }), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'video', 'audio', 'source', 'track', 'picture'],
    FORBID_ATTR: ['style', 'srcset', 'background', 'poster', 'id', 'name'],
  })
  // A parsed document is inert: nothing is requested before the sources are replaced.
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  const made = []
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src') || ''
    img.removeAttribute('src')
    const path = !isExternal(src) && localPath(src)
    const type = path && MIME[path.split('.').pop().toLowerCase()]
    try {
      if (!type) throw new Error('not a local image')
      const url = URL.createObjectURL(new Blob([await readFile(path)], { type }))
      made.push(url)
      img.setAttribute('src', url)
    } catch (e) {
      img.replaceWith(`[image not shown: ${img.getAttribute('alt') || src}]`)
    }
  }
  for (const a of doc.querySelectorAll('a[href], area[href]')) {
    const href = a.getAttribute('href')
    if (/^(https?|mailto):/i.test(href)) {
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noopener noreferrer')
    } else {
      // Handled by onClick. Without an href the browser cannot follow it by itself.
      a.removeAttribute('href')
      a.setAttribute('data-link', href)
      a.setAttribute('tabindex', '0')
    }
  }
  if (mine !== generation) return made.forEach((u) => URL.revokeObjectURL(u))
  urls.forEach((u) => URL.revokeObjectURL(u))
  urls = made
  html.value = doc.body.innerHTML
}

async function onClick(e) {
  const link = e.target.closest('[data-link]')
  if (!link) return
  e.preventDefault()
  const target = link.getAttribute('data-link')
  if (target.startsWith('#')) {
    const headings = [...root.value.querySelectorAll('h1, h2, h3, h4, h5, h6')]
    headings.find((h) => slug(h.textContent) === target.slice(1).toLowerCase())?.scrollIntoView()
    return
  }
  const path = !isExternal(target) && localPath(target)
  if (path && (await exists(path))) ui.openFile(path)
  else toast(`There is no file ${target}`, 'error')
}

watch(() => props.path, () => nextTick(() => root.value && (root.value.scrollTop = 0)))
watch(() => [props.path, props.text], render, { immediate: true })
onBeforeUnmount(() => urls.forEach((u) => URL.revokeObjectURL(u)))
</script>

<style scoped>
.md {
  position: absolute;
  inset: 0;
  overflow: auto;
  padding: 16px 24px 32px;
  background: #fff;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: break-word;
}
.md :deep(:is(h1, h2, h3, h4)) {
  line-height: 1.3;
  margin: 1.2em 0 0.5em;
}
.md :deep(h1) { font-size: 1.6em; }
.md :deep(h2) { font-size: 1.3em; }
.md :deep(h3) { font-size: 1.1em; }
.md :deep(:first-child) { margin-top: 0; }
.md :deep(:is(p, ul, ol, pre, table, blockquote)) { margin-bottom: 0.8em; }
.md :deep(:is(ul, ol)) { padding-left: 1.6em; }
.md :deep(code) {
  font-family: 'JetBrains Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
  font-size: 0.9em;
  background: #f2f3f5;
  border-radius: 3px;
  padding: 1px 4px;
}
.md :deep(pre) {
  background: #f2f3f5;
  border-radius: 4px;
  padding: 10px 12px;
  overflow-x: auto;
}
.md :deep(pre code) { padding: 0; }
.md :deep(table) { border-collapse: collapse; }
.md :deep(:is(th, td)) {
  border: 1px solid #d8dce1;
  padding: 3px 10px;
}
.md :deep(th) { background: #f7f8fa; }
.md :deep(blockquote) {
  border-left: 3px solid #d8dce1;
  padding-left: 12px;
  color: #555;
}
.md :deep(img) { max-width: 100%; }
.md :deep(:is(a[href], a[data-link])) {
  color: rgb(var(--v-theme-primary));
  text-decoration: underline;
  cursor: pointer;
}
</style>
