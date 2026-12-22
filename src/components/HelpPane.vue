<template>
  <div class="help">
    <div class="toolbar">
      <v-text-field
        v-model="topic"
        density="compact"
        variant="outlined"
        hide-details
        placeholder="Search help, e.g. lm"
        prepend-inner-icon="mdi-magnify"
        class="mx-1"
        @keyup.enter="search"
      />
    </div>
    <div class="body">
      <pre v-if="session.help" class="mono">{{ session.help.text }}</pre>
      <div v-else class="text-body-2 text-medium-emphasis pa-4">
        Type a topic above, or run <code>?mean</code> / <code>help(mean)</code> in the console.
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { session, showHelp } from '../r/session'

const topic = ref('')
function search() {
  if (topic.value.trim()) showHelp(topic.value.trim())
}
</script>

<style scoped>
.help {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.toolbar {
  padding: 4px;
  border-bottom: 1px solid #e3e6ea;
}
.body {
  flex: 1;
  overflow: auto;
  min-height: 0;
}
pre {
  font-size: 12.5px;
  padding: 8px 12px;
  white-space: pre-wrap;
}
</style>
