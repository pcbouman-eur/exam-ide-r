<template>
  <div class="pkgs">
    <div class="px-3 py-2 text-caption text-medium-emphasis">
      <template v-if="session.pkg.list.length">Load a package with <code>library(name)</code> or the button. The first time takes a little longer.</template>
      <template v-else>No course packages configured. Use <code>library(name)</code> to load one.</template>
    </div>
    <v-list density="compact" class="py-0">
      <v-list-item v-for="p in session.pkg.list" :key="p.name" :title="p.name">
        <template #prepend>
          <v-icon v-if="p.status === 'loaded'" color="success" size="18" title="Loaded">mdi-check-circle</v-icon>
          <v-icon v-else-if="p.status === 'unavailable'" color="error" size="18" title="Not available">mdi-alert-circle</v-icon>
          <v-icon v-else color="grey-lighten-1" size="18" title="Available">mdi-circle-outline</v-icon>
        </template>
        <template v-if="p.status !== 'unavailable'" #append>
          <v-btn v-if="!p.attached" class="text-none" :disabled="session.phase !== 'ready'" @click="sendToConsole(`library(${p.name})`)">library()</v-btn>
          <v-btn icon="mdi-help-circle-outline" :disabled="session.phase !== 'ready'" @click="showHelp(p.name)" />
        </template>
      </v-list-item>
    </v-list>
  </div>
</template>

<script setup>
import { session, sendToConsole, runQuiet } from '../r/session'

function showHelp(name) {
  runQuiet(`.ide_need("${name}"); print(utils::help(package = "${name}"))`)
}
</script>

<style scoped>
.pkgs {
  height: 100%;
  overflow: auto;
}
</style>
