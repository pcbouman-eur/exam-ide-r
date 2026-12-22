<template>
  <v-overlay :model-value="true" persistent no-click-animation scrim="#e3e6ea" opacity="0.85" class="align-center justify-center">
    <v-card width="380" class="pa-6 text-center">
      <template v-if="session.phase === 'failed'">
        <v-icon size="40" color="error">mdi-alert-circle-outline</v-icon>
        <div class="my-3">{{ session.phaseText }}</div>
        <v-btn color="primary" variant="flat" @click="reload">Try again</v-btn>
      </template>
      <template v-else>
        <v-icon size="40" color="primary">mdi-language-r</v-icon>
        <div class="text-subtitle-1 font-weight-medium mt-2">Preparing R</div>
        <div class="text-body-2 text-medium-emphasis mb-4">
          {{ installing ? `Installing packages (${session.pkg.done} of ${session.pkg.list.length})` : session.phaseText }}
        </div>
        <v-progress-linear :indeterminate="!installing" :model-value="percent" color="primary" rounded height="6" />
        <div class="text-caption text-medium-emphasis mt-4">The first time can take a few minutes on a slow connection.</div>
      </template>
    </v-card>
  </v-overlay>
</template>

<script setup>
import { computed } from 'vue'
import { session } from '../r/session'

const installing = computed(() => session.phase === 'ready')
const percent = computed(() => (100 * session.pkg.done) / Math.max(1, session.pkg.list.length))
const reload = () => location.reload()
</script>
