<template>
  <div class="pane-card">
    <div class="pane-header">
      <v-tabs v-model="ui.rightTopTab" density="compact" height="34" color="primary">
        <v-tab value="environment" class="text-none">Environment</v-tab>
        <v-tab value="history" class="text-none">History</v-tab>
      </v-tabs>
      <v-spacer />
      <template v-if="ui.rightTopTab === 'environment'">
        <v-tooltip text="Refresh">
          <template #activator="{ props }">
            <v-btn v-bind="props" icon="mdi-refresh" :disabled="!ready" @click="refreshEnv" />
          </template>
        </v-tooltip>
        <v-tooltip text="Remove all objects from the workspace">
          <template #activator="{ props }">
            <v-btn v-bind="props" icon="mdi-broom" :disabled="!ready || !session.env.length" @click="confirmClear = true" />
          </template>
        </v-tooltip>
      </template>
      <template v-else>
        <v-tooltip text="Clear history">
          <template #activator="{ props }">
            <v-btn v-bind="props" icon="mdi-delete-sweep-outline" :disabled="!session.history.length" @click="clearHistory" />
          </template>
        </v-tooltip>
      </template>
    </div>

    <div v-if="ui.rightTopTab === 'environment'" class="pane-body">
      <div v-if="!session.env.length" class="text-body-2 text-medium-emphasis pa-4">Environment is empty</div>
      <table v-else class="env-table">
        <template v-for="g in groups" :key="g.key">
          <tr v-if="g.items.length" class="group">
            <td colspan="2">{{ g.label }}</td>
          </tr>
          <tr
            v-for="o in g.items"
            :key="o.name"
            :class="{ clickable: g.key === 'data' }"
            :title="g.key === 'data' ? 'Click to view' : o.cls"
            @click="g.key === 'data' && openViewerFor(o.name)"
          >
            <td class="name mono">
              <v-icon v-if="g.key === 'data'" size="14" color="primary" class="mr-1">mdi-table</v-icon>{{ o.name }}
            </td>
            <td class="desc mono">{{ o.desc }}</td>
          </tr>
        </template>
      </table>
    </div>

    <div v-else class="pane-body">
      <div v-if="!session.history.length" class="text-body-2 text-medium-emphasis pa-4">No commands yet</div>
      <div
        v-for="(h, i) in reversedHistory"
        :key="i"
        class="hist mono"
        title="Click to run in console"
        @click="sendToConsole(h)"
      >
        {{ h }}
      </div>
    </div>

    <v-dialog v-model="confirmClear" max-width="420">
      <v-card title="Clear workspace?" text="All objects in the global environment will be removed.">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmClear = false">Cancel</v-btn>
          <v-btn color="error" variant="flat" @click="doClear">Clear</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { session, refreshEnv, clearWorkspace, openViewerFor, sendToConsole, saveJson } from '../r/session'
import { ui } from '../ui'

const confirmClear = ref(false)
const ready = computed(() => session.phase === 'ready')
const groups = computed(() => [
  { key: 'data', label: 'Data', items: session.env.filter((o) => o.group === 'data') },
  { key: 'value', label: 'Values', items: session.env.filter((o) => o.group === 'value') },
  { key: 'function', label: 'Functions', items: session.env.filter((o) => o.group === 'function') },
])
const reversedHistory = computed(() => [...session.history].reverse())

function doClear() {
  confirmClear.value = false
  clearWorkspace()
}
function clearHistory() {
  session.history.splice(0)
  saveJson(`${session.config.storageKey}:history`, [])
}
</script>

<style scoped>
.env-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  table-layout: fixed;
}
.env-table td {
  padding: 3px 8px;
  border-bottom: 1px solid #f0f1f3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.env-table .name {
  width: 35%;
  font-weight: 600;
}
.env-table .desc {
  color: #555;
}
.env-table tr.group td {
  background: #f7f8fa;
  font-weight: 600;
  font-size: 12px;
  color: #666;
}
.env-table tr.clickable {
  cursor: pointer;
}
.env-table tr.clickable:hover td {
  background: #eef4ff;
}
.hist {
  font-size: 12.5px;
  padding: 2px 8px;
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  border-bottom: 1px solid #f5f5f5;
}
.hist:hover {
  background: #eef4ff;
}
</style>
