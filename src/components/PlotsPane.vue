<template>
  <div class="plots">
    <div class="toolbar">
      <v-btn icon="mdi-chevron-left" :disabled="session.plotIndex <= 0" @click="session.plotIndex--" />
      <v-btn icon="mdi-chevron-right" :disabled="session.plotIndex >= session.plots.length - 1" @click="session.plotIndex++" />
      <span class="text-caption text-medium-emphasis mx-2">
        {{ session.plots.length ? `${session.plotIndex + 1} / ${session.plots.length}` : '' }}
      </span>
      <v-spacer />
      <v-tooltip text="Zoom">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-magnify-plus-outline" :disabled="!plot" @click="zoom = true" />
        </template>
      </v-tooltip>
      <v-tooltip text="Download PNG">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-download-outline" :disabled="!plot" @click="download" />
        </template>
      </v-tooltip>
      <v-tooltip text="Remove this plot">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-close" :disabled="!plot" @click="remove" />
        </template>
      </v-tooltip>
      <v-tooltip text="Remove all plots">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-broom" :disabled="!plot" @click="clearAll" />
        </template>
      </v-tooltip>
    </div>
    <div class="view">
      <img v-if="plot && plot.url" :src="plot.url" alt="R plot" />
      <div v-else class="text-body-2 text-medium-emphasis pa-4">
        Plots you make (e.g. <code>plot(cars)</code> or a ggplot) appear here.
      </div>
    </div>
    <v-dialog v-model="zoom" max-width="95vw">
      <v-card v-if="plot">
        <img :src="plot.url" style="max-width: 100%; max-height: 88vh; object-fit: contain; background: #fff" alt="R plot" />
        <v-card-actions>
          <v-spacer />
          <v-btn @click="zoom = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { session } from '../r/session'

const zoom = ref(false)
const plot = computed(() => session.plots[session.plotIndex] || null)

function download() {
  const a = document.createElement('a')
  a.href = plot.value.url
  a.download = `plot-${session.plotIndex + 1}.png`
  a.click()
}
function remove() {
  session.plots.splice(session.plotIndex, 1)
  session.plotIndex = Math.min(session.plotIndex, session.plots.length - 1)
}
function clearAll() {
  session.plots.splice(0)
  session.plotIndex = -1
}
</script>

<style scoped>
.plots {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.toolbar {
  display: flex;
  align-items: center;
  padding: 2px 4px;
  border-bottom: 1px solid #e3e6ea;
}
.view {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  padding: 4px;
}
.view img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
</style>
