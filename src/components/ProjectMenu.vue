<template>
  <v-menu>
    <template #activator="{ props }">
      <v-btn v-bind="props" prepend-icon="mdi-folder-account-outline" append-icon="mdi-menu-down" class="text-none mr-2 project-btn">
        {{ currentName }}
      </v-btn>
    </template>
    <v-list density="compact" max-width="320">
      <v-list-subheader>Projects in this browser</v-list-subheader>
      <v-list-item
        v-for="p in projects.list"
        :key="p.id"
        :title="p.name"
        :prepend-icon="p.id === projects.current ? 'mdi-check' : 'mdi-folder-outline'"
        @click="p.id !== projects.current && open(p.id)"
      />
      <v-divider class="my-1" />
      <v-list-item prepend-icon="mdi-plus" title="New project…" @click="ask('new')" />
      <v-list-item prepend-icon="mdi-folder-zip-outline" title="New project from zip…" @click="ask('zip')" />
      <v-list-item prepend-icon="mdi-form-textbox" title="Rename this project…" @click="ask('rename')" />
      <v-list-item
        v-if="projects.current !== DEFAULT_ID"
        prepend-icon="mdi-delete-outline"
        title="Delete this project…"
        base-color="error"
        @click="deleting = true"
      />
    </v-list>
  </v-menu>

  <v-dialog v-model="naming" max-width="420">
    <v-card :title="{ new: 'New project', zip: 'New project from zip', rename: 'Rename project' }[mode]">
      <v-card-text>
        <ZipPicker v-if="mode === 'zip'" class="mb-4" @picked="onZip" />
        <v-text-field v-model="name" label="Name" autofocus density="compact" variant="outlined" hide-details maxlength="60" @keyup.enter="confirm" />
        <p v-if="mode !== 'rename'" class="text-body-2 text-medium-emphasis mt-3">
          A project has its own files and starts with {{ mode === 'zip' ? 'the files in the zip' : 'the course files' }}. R restarts when
          you switch projects, so run your script again when you come back.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="naming = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!name.trim() || (mode === 'zip' && !zip)" @click="confirm">{{ mode === 'rename' ? 'Rename' : 'Create' }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="deleting" max-width="420">
    <v-card title="Delete project?">
      <v-card-text>All files in <b>{{ currentName }}</b> are deleted from this browser. This cannot be undone.</v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="deleting = false">Cancel</v-btn>
        <v-btn color="error" variant="flat" @click="deleteProject">Delete</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { projects, DEFAULT_ID, switchProject, createProject, renameProject, deleteProject } from '../r/projects'
import { saveSoon } from '../r/session'
import { ui, toast } from '../ui'
import ZipPicker from './ZipPicker.vue'

const currentName = computed(() => projects.list.find((p) => p.id === projects.current)?.name || 'Default')
const naming = ref(false)
const deleting = ref(false)
const mode = ref('new')
const name = ref('')
const zip = ref(null)

async function flush() {
  await ui.saveEditors()
  await saveSoon()
}
async function open(id) {
  await flush()
  switchProject(id)
}
function onZip(z) {
  zip.value = z
  if (z && !name.value.trim()) name.value = z.name.replace(/\.zip$/i, '').slice(0, 60)
}

function ask(what) {
  mode.value = what
  name.value = what === 'rename' ? currentName.value : ''
  zip.value = null
  naming.value = true
}

async function confirm() {
  const value = name.value.trim()
  if (!value || (mode.value === 'zip' && !zip.value)) return
  if (projects.list.some((p) => p.name === value && (mode.value !== 'rename' || p.id !== projects.current))) {
    return toast(`There is already a project called ${value}`, 'error')
  }
  try {
    if (mode.value === 'rename') renameProject(value)
    else {
      await flush()
      await createProject(value, mode.value === 'zip' ? zip.value : null)
    }
    naming.value = false
  } catch (e) {
    toast('Could not save the project: browser storage is full or blocked', 'error')
  }
}
</script>

<style scoped>
.project-btn :deep(.v-btn__content) {
  display: block;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
