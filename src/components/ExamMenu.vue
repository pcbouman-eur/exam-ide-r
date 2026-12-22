<template>
  <v-btn v-if="projects.exam.preview" prepend-icon="mdi-eye-off-outline" color="warning" variant="flat" class="text-none mr-1" @click="deleteProject">
    Preview: close and delete
  </v-btn>
  <v-btn prepend-icon="mdi-download" color="primary" variant="flat" class="text-none mr-1" :loading="downloading" @click="download">Download to hand in</v-btn>
  <span v-if="projects.exam.preview" class="text-body-2 mx-2">Exam: {{ projects.exam.key }}</span>
  <v-menu v-else>
    <template #activator="{ props }">
      <v-btn v-bind="props" append-icon="mdi-menu-down" class="text-none mr-2">Exam: {{ projects.exam.key }}</v-btn>
    </template>
    <v-list density="compact">
      <v-list-item prepend-icon="mdi-arrow-left" title="Back to the start screen" @click="back" />
      <v-list-item prepend-icon="mdi-delete-outline" title="Remove my work from this browser…" base-color="error" @click="removing = true" />
    </v-list>
  </v-menu>

  <v-dialog v-model="removing" max-width="440">
    <v-card title="Remove your work?">
      <v-card-text>
        All files of this exam attempt are deleted from this browser. This cannot be undone. Only do this after you handed in your work,
        for example on a shared computer.
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="removing = false">Cancel</v-btn>
        <v-btn color="error" variant="flat" @click="deleteProject">Remove</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { projects, leaveProject, deleteProject } from '../r/projects'
import { saveSoon } from '../r/session'
import { ui, downloadHome } from '../ui'

const removing = ref(false)
const downloading = ref(false)

async function back() {
  await ui.saveEditors()
  await saveSoon()
  leaveProject()
}

async function download() {
  downloading.value = true
  const d = new Date()
  const two = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
  await downloadHome(`${projects.exam.key.replace(/[^\w.-]+/g, '_')}-${stamp}.zip`)
  downloading.value = false
}
</script>
