<template>
  <v-dialog :model-value="show" persistent max-width="480">
    <v-card title="Teacher mode">
      <v-card-text>
        <p>What do you want to work on?</p>
        <v-list density="compact" class="mt-2">
          <v-list-item prepend-icon="mdi-school-outline" title="Start from the demo exam" subtitle="A new project with a small example" :disabled="busy" @click="create('Demo exam', demoZip())" />
          <v-list-item prepend-icon="mdi-file-outline" title="Start with an empty project" subtitle="A new project without any files" :disabled="busy" @click="create('New exam', emptyZip())" />
          <v-list-item prepend-icon="mdi-folder-outline" :title="`Continue with ${current}`" subtitle="The project as you left it" :disabled="busy" @click="done" />
        </v-list>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup>
// Asked once per browser tab, so that reloading the page does not ask again.
import { computed, ref } from 'vue'
import { session, saveSoon } from '../r/session'
import { projects, createProject } from '../r/projects'
import { demoZip, emptyZip } from '../r/teacher'
import { ui, toast } from '../ui'

const ASKED = 'webr-ide:teacher-asked'
const asked = ref(sessionStorage.getItem(ASKED) === '1')
const busy = ref(false)
const show = computed(() => projects.teacher && !asked.value && session.phase === 'ready' && !session.pkg.running)
const current = computed(() => projects.list.find((p) => p.id === projects.current)?.name || 'Default')

function done() {
  sessionStorage.setItem(ASKED, '1')
  asked.value = true
}

async function create(base, zip) {
  busy.value = true
  const names = new Set(projects.list.map((p) => p.name))
  let name = base
  for (let i = 2; names.has(name); i++) name = `${base} ${i}`
  try {
    await ui.saveEditors()
    await saveSoon()
    sessionStorage.setItem(ASKED, '1') // the page reloads into the new project
    await createProject(name, zip)
  } catch (e) {
    console.error(e)
    sessionStorage.removeItem(ASKED)
    busy.value = false
    toast('Could not create a project: browser storage is full or blocked', 'error')
  }
}
</script>
