<template>
  <div class="pkgs">
    <div class="px-3 py-2 text-caption text-medium-emphasis">
      <template v-if="session.pkg.running">Installing course packages ({{ session.pkg.done }} / {{ session.pkg.list.length }})…</template>
      <template v-else-if="session.pkg.list.length">These packages are installed. Load one with <code>library(name)</code> or the button.</template>
      <template v-else>No course packages configured. Use <code>webr::install("name")</code> to install more.</template>
    </div>
    <v-list density="compact" class="py-0">
      <v-list-item v-for="p in session.pkg.list" :key="p.name" :title="p.name">
        <template #prepend>
          <v-progress-circular v-if="p.status === 'installing'" indeterminate size="16" width="2" color="primary" class="mr-4" />
          <v-icon v-else-if="p.status === 'installed'" color="success" size="18">mdi-check-circle</v-icon>
          <v-icon v-else-if="p.status === 'failed'" color="error" size="18">mdi-alert-circle</v-icon>
          <v-icon v-else color="grey-lighten-1" size="18">mdi-clock-outline</v-icon>
        </template>
        <template #append>
          <v-btn v-if="p.status === 'installed'" class="text-none" @click="sendToConsole(`library(${p.name})`)">library()</v-btn>
          <v-btn v-if="p.status === 'installed'" icon="mdi-help-circle-outline" @click="showHelp(p.name, true)" />
        </template>
      </v-list-item>
    </v-list>
  </div>
</template>

<script setup>
import { session, sendToConsole, runQuiet } from '../r/session'

function showHelp(name) {
  runQuiet(`print(utils::help(package = "${name}"))`)
}
</script>

<style scoped>
.pkgs {
  height: 100%;
  overflow: auto;
}
</style>
