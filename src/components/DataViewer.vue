<template>
  <v-dialog :model-value="!!session.viewer" max-width="1200" scrollable @update:model-value="(v) => !v && (session.viewer = null)">
    <v-card v-if="session.viewer">
      <v-card-title class="d-flex align-center">
        <v-icon class="mr-2" color="primary">mdi-table</v-icon>
        <span class="mono">{{ session.viewer.title }}</span>
        <span class="text-caption text-medium-emphasis ml-3">
          {{ session.viewer.total }} rows × {{ session.viewer.columns.length - 1 }} columns
          <template v-if="session.viewer.total > session.viewer.rows.length">(showing first {{ session.viewer.rows.length }})</template>
        </span>
        <v-spacer />
        <v-btn icon="mdi-close" @click="session.viewer = null" />
      </v-card-title>
      <v-card-text class="pa-0" style="height: 70vh">
        <table class="viewer mono">
          <thead>
            <tr>
              <th v-for="c in session.viewer.columns" :key="c">{{ c }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in session.viewer.rows" :key="i">
              <td v-for="(c, j) in session.viewer.columns" :key="c" :class="{ rn: j === 0 }">{{ r[c] }}</td>
            </tr>
          </tbody>
        </table>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { session } from '../r/session'
</script>

<style scoped>
.viewer {
  border-collapse: collapse;
  font-size: 12.5px;
}
.viewer th,
.viewer td {
  border: 1px solid #e6e8eb;
  padding: 2px 8px;
  white-space: nowrap;
  text-align: left;
}
.viewer th {
  position: sticky;
  top: 0;
  background: #f2f4f7;
  z-index: 1;
}
.viewer td.rn {
  color: #888;
  background: #fafbfc;
}
.viewer tbody tr:hover td {
  background: #eef4ff;
}
</style>
