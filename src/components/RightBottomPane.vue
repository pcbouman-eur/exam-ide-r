<template>
  <div class="pane-card">
    <div class="pane-header">
      <v-tabs v-model="ui.rightBottomTab" density="compact" height="34" color="primary">
        <v-tab value="files" class="text-none">Files</v-tab>
        <v-tab value="plots" class="text-none">
          Plots
          <v-badge v-if="session.plots.length" :content="session.plots.length" inline color="grey-lighten-1" />
        </v-tab>
        <v-tab value="packages" class="text-none">Packages</v-tab>
        <v-tab value="help" class="text-none">Help</v-tab>
      </v-tabs>
    </div>
    <div class="pane-body">
      <FilesPane v-show="ui.rightBottomTab === 'files'" @reset="$emit('reset')" />
      <PlotsPane v-show="ui.rightBottomTab === 'plots'" />
      <PackagesPane v-show="ui.rightBottomTab === 'packages'" />
      <HelpPane v-show="ui.rightBottomTab === 'help'" />
    </div>
  </div>
</template>

<script setup>
import { watch } from 'vue'
import { session } from '../r/session'
import { ui } from '../ui'
import FilesPane from './FilesPane.vue'
import PlotsPane from './PlotsPane.vue'
import PackagesPane from './PackagesPane.vue'
import HelpPane from './HelpPane.vue'

defineEmits(['reset'])

// Jump to the pane that just received something new, like RStudio does.
watch(() => session.plots.length, (n, o) => n > o && (ui.rightBottomTab = 'plots'))
watch(() => session.help?.version, (v) => v && (ui.rightBottomTab = 'help'))
</script>
