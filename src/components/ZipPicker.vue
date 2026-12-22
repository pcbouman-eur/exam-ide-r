<template>
  <div>
    <div class="drop" :class="{ dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
      <v-icon size="32" color="primary">{{ picked ? 'mdi-folder-zip' : 'mdi-folder-zip-outline' }}</v-icon>
      <div v-if="picked" class="my-2"><b>{{ picked.name }}</b> ({{ picked.count }} file{{ picked.count === 1 ? '' : 's' }})</div>
      <div v-else class="my-2">Drop the zip file here, or</div>
      <v-btn variant="tonal" color="primary" class="text-none" @click="input.click()">{{ picked ? 'Choose another file' : 'Choose file…' }}</v-btn>
      <input ref="input" type="file" accept=".zip,application/zip" hidden @change="onChange" />
    </div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
    <v-alert v-else-if="wrong" type="warning" variant="tonal" density="compact" class="mt-3">
      This does not seem to be the handout for this exam. Check that you chose the right file.
    </v-alert>
  </div>
</template>

<script setup>
// Lets the user pick a zip file, and checks it. Emits { name, bytes, count, wrong } or null.
import { ref } from 'vue'
import { parseZip, checkCode } from '../r/zip'

const props = defineProps({ check: { type: String, default: '' } })
const emit = defineEmits(['picked'])
const input = ref(null)
const dragging = ref(false)
const picked = ref(null) // { name, count }
const error = ref('')
const wrong = ref(false)

function onChange(ev) {
  use(ev.target.files[0])
  ev.target.value = ''
}
function onDrop(ev) {
  dragging.value = false
  use(ev.dataTransfer.files[0])
}

async function use(file) {
  if (!file) return
  picked.value = null
  error.value = ''
  wrong.value = false
  emit('picked', null)
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const count = Object.keys(parseZip(bytes)).length
    if (!count) throw new Error('This zip file is empty.')
    const code = props.check && (await checkCode(bytes))
    wrong.value = !!code && code !== props.check
    picked.value = { name: file.name, count }
    emit('picked', { name: file.name, bytes, count, wrong: wrong.value })
  } catch (e) {
    error.value = `${file.name}: ${e.message}`
  }
}
</script>

<style scoped>
.drop {
  border: 2px dashed #b8c0ca;
  border-radius: 8px;
  padding: 20px;
  text-align: center;
}
.drop.dragging {
  border-color: rgb(var(--v-theme-primary));
  background: #eef4ff;
}
</style>
