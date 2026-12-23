<template>
  <v-btn prepend-icon="mdi-school-outline" color="primary" variant="flat" class="text-none mr-1" @click="open">Create exam handout</v-btn>

  <v-dialog v-model="show" max-width="640" scrollable>
    <v-card title="Create exam handout">
      <!-- pt-2: this part scrolls, and would cut off the raised label of the first field -->
      <v-card-text class="pt-2">
        <v-text-field
          v-model="key"
          label="Exam name"
          hint="Students see this name. Use a new one for every exam, for example stats-2027."
          persistent-hint
          density="compact"
          variant="outlined"
          maxlength="60"
        />

        <div class="head">Files in the handout ({{ chosen.length }} of {{ files.length }})</div>
        <div class="box">
          <div v-for="f in files" :key="f.name" class="file">
            <v-checkbox v-model="ticks[f.name]" density="compact" hide-details color="primary" class="flex-grow-1">
              <template #label>
                <span class="mono">{{ f.name }}</span>
                <span v-if="looksLikeSolution(f.name)" class="note text-error">may contain solutions</span>
                <span v-else-if="isLeftover(f.name)" class="note">usually not needed</span>
              </template>
            </v-checkbox>
            <v-checkbox v-model="locked[f.name]" :disabled="!ticks[f.name]" label="read-only" density="compact" hide-details color="primary" class="flex-grow-0" />
          </div>
          <div v-if="!files.length" class="pa-3 text-medium-emphasis">This project has no files yet.</div>
        </div>

        <div class="head">Packages in the Packages pane</div>
        <v-radio-group v-model="allPackages" density="compact" hide-details inline>
          <v-radio :value="true" label="All" />
          <v-radio :value="false" label="Only list these" />
        </v-radio-group>
        <div v-if="!allPackages" class="box packages">
          <v-checkbox v-for="p in available" :key="p" v-model="packages" :value="p" :label="p" density="compact" hide-details color="primary" />
        </div>

        <div class="head">Load at start-up</div>
        <div class="box packages">
          <v-checkbox v-for="p in available" :key="p" v-model="attach" :value="p" :label="p" density="compact" hide-details color="primary" />
        </div>
        <p class="text-caption text-medium-emphasis mt-1">As if the student had typed library(). Each one makes starting a little slower.</p>

        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-4">{{ error }}</v-alert>

        <template v-if="link">
          <v-alert type="success" variant="tonal" density="compact" class="mt-4">
            <b>{{ zipName }}</b> has been downloaded. Give students that file together with this link:
          </v-alert>
          <v-text-field :model-value="link" readonly density="compact" variant="outlined" hide-details class="mt-3 link" @focus="$event.target.select()">
            <template #append-inner><v-btn prepend-icon="mdi-content-copy" class="text-none" @click="copy">Copy</v-btn></template>
          </v-text-field>
          <p class="text-body-2 text-medium-emphasis mt-2">
            The link belongs to this exact zip file. If you change the handout, replace both the file and the link.
          </p>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-btn @click="show = false">Close</v-btn>
        <v-spacer />
        <v-btn prepend-icon="mdi-eye-outline" :disabled="!usable" @click="preview">Preview as student</v-btn>
        <v-btn color="primary" variant="flat" prepend-icon="mdi-download" :disabled="!usable" :loading="busy" @click="create">Create and download</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
// Teacher mode (#teacher=true): turn the current project into an exam handout
// and the link that goes with it, or try it first in a temporary project.
import { computed, reactive, ref, watch } from 'vue'
import { session, listHome, readText, zipFilesOf } from '../r/session'
import { createPreview } from '../r/projects'
import { checkCode } from '../r/zip'
import { SETTINGS_FILE, writeSettings } from '../r/handout'
import { ui, toast, saveBlob } from '../ui'

const show = ref(false)
const busy = ref(false)
const error = ref('')
const link = ref('')
const zipName = ref('')
const key = ref('')
const files = ref([])
const ticks = reactive({})
const allPackages = ref(true)
const packages = ref([])
const locked = reactive({}) // file name -> read-only for students
const attach = ref([])

const looksLikeSolution = (n) => /solution|answer|uitwerking|antwoord|oplossing/i.test(n)
const isLeftover = (n) => /(^|\/)(\.[^/]+|Rplots\.pdf)$/i.test(n)
const chosen = computed(() => files.value.filter((f) => ticks[f.name]).map((f) => f.name))
const available = computed(() => session.pkg.list.filter((p) => p.status !== 'unavailable').map((p) => p.name))
const usable = computed(() => key.value.trim() && chosen.value.length > 0)

// A created link is only valid for exactly these choices.
watch([key, chosen, allPackages, packages, attach, () => ({ ...locked })], () => {
  link.value = ''
})

async function open() {
  if (session.busy) return toast('R is still busy. Wait for it to finish or press Stop first.', 'error')
  error.value = ''
  link.value = ''
  await ui.saveEditors()
  // Settings are made here: a file of that name in the project is not handed out.
  files.value = (await listHome()).filter((f) => f.name !== SETTINGS_FILE).sort((a, b) => a.name.localeCompare(b.name))
  for (const { name } of files.value) {
    ticks[name] ??= !looksLikeSolution(name) && !isLeftover(name)
    locked[name] ??= session.readOnly.includes(name)
  }
  if (!attach.value.length) attach.value = session.config.attach.filter((p) => available.value.includes(p))
  if (!packages.value.length) packages.value = await usedPackages()
  show.value = true
}

/** Packages that the scripts mention: library(x), require(x) or x::y. */
async function usedPackages() {
  let code = ''
  for (const f of files.value) if (/\.(r|rmd|qmd)$/i.test(f.name) && f.size < 512 * 1024) code += (await readText(f.name, true)) + '\n'
  const found = new Set([...code.matchAll(/\b(?:library|require)\s*\(\s*["']?([\w.]+)|\b([\w.]+)::/g)].map((m) => m[1] || m[2]))
  return available.value.filter((p) => found.has(p))
}

const slug = () => key.value.trim().replace(/[^\w.-]+/g, '_')

// All files go in one folder: the app removes that again, and it keeps things tidy
// for students who unpack the zip themselves.
const makeZip = () => zipFilesOf(chosen.value, `${slug()}/`, settingsFile())

/** Only what differs from the site is written; without any, the zip has no settings. */
function settingsFile() {
  const settings = {}
  if (!allPackages.value) settings.packages = packages.value
  if ([...attach.value].sort().join() !== [...session.config.attach].sort().join()) settings.attach = attach.value
  const readOnly = chosen.value.filter((name) => locked[name])
  if (readOnly.length) settings.readOnly = readOnly
  return Object.keys(settings).length ? { [SETTINGS_FILE]: writeSettings(settings) } : {}
}

function makeUrl(settings) {
  const query = new URLSearchParams(location.search)
  query.delete('zip')
  query.delete('packages') // part of the settings in the zip
  const q = query.toString().replace(/%2C/g, ',')
  return `${location.origin}${location.pathname}${q ? `?${q}` : ''}#${new URLSearchParams(settings)}`
}

async function create() {
  busy.value = true
  error.value = ''
  try {
    await ui.saveEditors()
    const bytes = await makeZip()
    const check = await checkCode(bytes)
    zipName.value = `${slug()}.zip`
    saveBlob(new Blob([bytes], { type: 'application/zip' }), zipName.value)
    link.value = makeUrl({ exam: key.value.trim(), ...(check && { check }) })
  } catch (e) {
    console.error(e)
    error.value = `The handout could not be created: ${e.message || e}`
  }
  busy.value = false
}

async function preview() {
  error.value = ''
  const tab = window.open('', '_blank') // directly in the click, or browsers block it
  if (!tab) {
    error.value = 'The browser blocked the new tab. Allow pop-ups for this site and try again.'
    return
  }
  try {
    await ui.saveEditors()
    const id = await createPreview({ name: `${slug()}.zip`, bytes: await makeZip() })
    tab.location.href = makeUrl({ exam: key.value.trim(), preview: id })
  } catch (e) {
    console.error(e)
    tab.close()
    error.value = `The preview could not be started: ${e.message || e}`
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    toast('Link copied')
  } catch (e) {
    toast('Could not copy. Select the link and press Ctrl+C.', 'error')
  }
}
</script>

<style scoped>
.head {
  font-weight: 600;
  margin: 18px 0 6px;
}
.box {
  border: 1px solid #dfe3e8;
  border-radius: 6px;
  max-height: 190px;
  overflow: auto;
  padding: 2px 8px;
}
.packages {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
}
.file {
  display: flex;
  align-items: center;
}
.note {
  margin-left: 10px;
  font-size: 12px;
  color: #888;
}
.link :deep(input) {
  font-size: 13px;
}
</style>
