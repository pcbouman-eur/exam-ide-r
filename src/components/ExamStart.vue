<template>
  <v-dialog :model-value="projects.choosing" persistent max-width="520">
    <v-card :title="`Exam: ${projects.exam?.key}`">
      <v-card-text>
        <template v-if="earlier.length">
          <p>There is already work for this exam in this browser. Continue only if it is yours.</p>
          <v-list density="compact" class="mb-3">
            <v-list-item
              v-for="p in earlier"
              :key="p.id"
              prepend-icon="mdi-play-circle-outline"
              :title="`Continue with ${p.name}`"
              :subtitle="p.info"
              @click="switchProject(p.id)"
            />
          </v-list>
          <p class="mb-3">Or start again with the handout. The earlier work stays available here.</p>
        </template>
        <p v-else class="mb-3">Choose the handout (a zip file) that you downloaded from the exam to begin.</p>
        <ZipPicker :check="projects.exam?.check" @picked="zip = $event" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="primary" variant="flat" :disabled="!zip" :loading="busy" @click="begin">{{ zip?.wrong ? 'Start anyway' : 'Start' }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import ZipPicker from './ZipPicker.vue'
import { projects, switchProject, createProject, lastSaved } from '../r/projects'

const zip = ref(null)
const error = ref('')
const busy = ref(false)
const when = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
const earlier = computed(() =>
  [...projects.list].reverse().map((p) => {
    const saved = lastSaved(p.id)
    return { ...p, info: saved ? `Last saved ${when(saved)}` : `Started ${when(p.created)}, no changes yet` }
  }),
)

async function begin() {
  busy.value = true
  try {
    await createProject(zip.value.name.replace(/\.zip$/i, ''), zip.value)
  } catch (e) {
    console.error(e)
    error.value = 'The browser could not store the handout: its storage is full or blocked (for example in a private window).'
    busy.value = false
  }
}
</script>
