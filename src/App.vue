<template>
  <v-app>
    <v-app-bar density="compact" flat border color="white">
      <template #prepend>
        <v-icon color="primary" class="ml-2">mdi-language-r</v-icon>
      </template>
      <v-app-bar-title class="text-subtitle-1 font-weight-medium">{{ title }}</v-app-bar-title>
      <template v-if="session.config">
        <HandoutDialog v-if="projects.teacher" />
        <ExamMenu v-if="projects.exam" />
        <ProjectMenu v-else />
      </template>
      <v-chip v-if="saveFailed || session.tooLarge.length" size="small" color="error" variant="flat" class="mr-2" prepend-icon="mdi-alert" @click="saveDialog = true">
        {{ saveFailed ? 'Files not saved' : 'Large file not saved' }}
      </v-chip>
      <v-chip v-if="session.phase === 'starting'" size="small" color="primary" variant="tonal" class="mr-2">
        <v-progress-circular indeterminate size="12" width="2" class="mr-2" />{{ session.phaseText }}
      </v-chip>
      <v-chip v-else-if="session.phase === 'failed'" size="small" color="error" variant="tonal" class="mr-2">
        {{ session.phaseText }}
      </v-chip>
      <v-chip
        v-else-if="session.pkg.running"
        size="small"
        color="primary"
        variant="tonal"
        class="mr-2"
        @click="ui.rightBottomTab = 'packages'"
      >
        <v-progress-circular :model-value="pkgPercent" size="14" width="2" class="mr-2" />
        Loading packages {{ session.pkg.done }}/{{ session.pkg.total }}
      </v-chip>
      <v-chip v-else size="small" color="success" variant="tonal" class="mr-2">
        <v-icon start size="14">mdi-check</v-icon>R ready
      </v-chip>
      <v-tooltip text="Reset the files to the course files">
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-backup-restore" :disabled="session.phase !== 'ready'" @click="resetDialog = true" />
        </template>
      </v-tooltip>
      <v-menu>
        <template #activator="{ props }">
          <v-btn v-bind="props" icon="mdi-help-circle-outline" />
        </template>
        <v-card max-width="420" class="pa-4 text-body-2">
          <div class="font-weight-bold mb-2">Keyboard shortcuts</div>
          <table class="keys">
            <tr><td>Ctrl+Enter</td><td>Run line / selection</td></tr>
            <tr><td>Ctrl+Shift+Enter</td><td>Run whole script</td></tr>
            <tr><td>Ctrl+Shift+S</td><td>source() the script</td></tr>
            <tr><td>Alt+-</td><td>Insert <code>&lt;-</code></td></tr>
            <tr><td>Ctrl+Shift+M</td><td>Insert <code>|&gt;</code></td></tr>
            <tr><td>Tab (console)</td><td>Complete names</td></tr>
            <tr><td>↑ / ↓ (console)</td><td>Command history</td></tr>
            <tr><td>Esc / Ctrl+C</td><td>Cancel input / interrupt</td></tr>
          </table>
          <div class="mt-3 text-medium-emphasis">
            R runs entirely in your browser (webR). Your files are saved in this browser automatically,
            but variables are not: run your script again after reloading the page. Use the Files pane to download your work.
          </div>
          <v-btn prepend-icon="mdi-information-outline" color="primary" class="text-none mt-3 ml-n2" @click="ui.about = true">About and licenses</v-btn>
        </v-card>
      </v-menu>
    </v-app-bar>

    <v-main class="main" :inert="loading">
      <splitpanes class="default-theme" @resized="saveLayout('v', $event)">
        <pane :size="layout.v[0]" min-size="20">
          <splitpanes horizontal class="default-theme" @resized="saveLayout('l', $event)">
            <pane :size="layout.l[0]" min-size="10"><CodeEditor /></pane>
            <pane :size="layout.l[1]" min-size="10"><RConsole /></pane>
          </splitpanes>
        </pane>
        <pane :size="layout.v[1]" min-size="15">
          <splitpanes horizontal class="default-theme" @resized="saveLayout('r', $event)">
            <pane :size="layout.r[0]" min-size="10"><EnvironmentPane /></pane>
            <pane :size="layout.r[1]" min-size="10"><RightBottomPane @reset="resetDialog = true" /></pane>
          </splitpanes>
        </pane>
      </splitpanes>
    </v-main>

    <v-dialog v-model="resetDialog" max-width="480">
      <v-card title="Reset files">
        <v-card-text>
          <p class="mb-3">
            All files in your home folder are replaced by
            {{ hasCourseZip() ? 'the original course files' : 'an empty folder (no course files are configured)' }}.
          </p>
          <v-checkbox v-model="resetKeep" density="compact" hide-details color="primary" label="Keep my R scripts (recommended)" />
          <v-checkbox v-model="resetEnv" density="compact" hide-details color="primary" label="Also clear the R workspace" />
          <v-alert v-if="!resetKeep" type="warning" variant="tonal" density="compact" class="mt-3">
            Your own scripts and changes to the course scripts will be lost.
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="resetDialog = false">Cancel</v-btn>
          <v-btn color="warning" variant="flat" :loading="resetting" @click="doReset">Reset</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="saveDialog" max-width="480">
      <v-card title="Your latest work is not saved in this browser">
        <v-card-text>
          <template v-if="saveFailed">
            <p>The browser refused to store your files. Its storage for this site is full, or it is blocked (for example in a private window).</p>
            <p class="mt-3">Download your files now. To make room, delete files or projects you no longer need.</p>
          </template>
          <p v-else>
            These files are too large (over 50 MB) to be kept: <b>{{ session.tooLarge.join(', ') }}</b>. Download them before you close or reload this page.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="saveDialog = false">Close</v-btn>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-download-outline" @click="downloadHome()">Download my files</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="projects.conflict || projects.lost" persistent max-width="480">
      <v-card :title="projects.lost ? 'Project opened in another tab' : 'Project already open in another tab'">
        <v-card-text>
          <p>
            <b>{{ projectName }}</b> can be open in only one tab at a time, so that tabs do not overwrite each other's files.
            Close this tab, or choose what to do here:
          </p>
          <v-list density="compact" class="mt-2">
            <v-list-item prepend-icon="mdi-swap-horizontal" title="Use this project here" subtitle="The other tab stops; its files are kept" @click="takeOver" />
            <v-list-item
              v-for="p in projects.exam ? [] : projects.list.filter((x) => x.id !== projects.current)"
              :key="p.id"
              prepend-icon="mdi-folder-outline"
              :title="`Open ${p.name}`"
              @click="switchProject(p.id)"
            />
            <v-list-item v-if="projects.exam && !projects.exam.preview" prepend-icon="mdi-arrow-left" title="Back to the start screen" @click="leaveProject" />
            <v-list-item v-if="!projects.exam" prepend-icon="mdi-plus" title="Start a new project" @click="newProject" />
          </v-list>
        </v-card-text>
      </v-card>
    </v-dialog>

    <ExamStart />
    <TeacherStart />
    <LoadingScreen v-if="loading" />
    <AboutDialog />
    <DataViewer />
    <v-snackbar v-model="ui.notify.show" :color="ui.notify.color" timeout="2500" location="bottom right">
      {{ ui.notify.text }}
    </v-snackbar>
  </v-app>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { Splitpanes, Pane } from 'splitpanes'
import CodeEditor from './components/CodeEditor.vue'
import RConsole from './components/RConsole.vue'
import EnvironmentPane from './components/EnvironmentPane.vue'
import RightBottomPane from './components/RightBottomPane.vue'
import AboutDialog from './components/AboutDialog.vue'
import DataViewer from './components/DataViewer.vue'
import ProjectMenu from './components/ProjectMenu.vue'
import ExamMenu from './components/ExamMenu.vue'
import HandoutDialog from './components/HandoutDialog.vue'
import ExamStart from './components/ExamStart.vue'
import TeacherStart from './components/TeacherStart.vue'
import LoadingScreen from './components/LoadingScreen.vue'
import { session, start, resetFileSystem, hasCourseZip, loadJson, saveJson } from './r/session'
import { projects, openProject, switchProject, createProject, takeOver, leaveProject } from './r/projects'
import { loadConfig } from './config'
import { ui, toast, downloadHome } from './ui'

const title = computed(() => session.config?.title || 'Exam IDE for R')
const pkgPercent = computed(() => (100 * session.pkg.done) / Math.max(1, session.pkg.total))

const layout = reactive(loadJson('webr-ide:layout', { v: [58, 42], l: [55, 45], r: [40, 60] }))
function saveLayout(which, e) {
  const panes = Array.isArray(e) ? e : e.panes
  layout[which] = panes.map((p) => p.size)
  saveJson('webr-ide:layout', layout)
}

const resetDialog = ref(false)
const resetKeep = ref(true)
const resetEnv = ref(false)
const resetting = ref(false)
async function doReset() {
  resetting.value = true
  try {
    await resetFileSystem({ keepScripts: resetKeep.value, clearEnv: resetEnv.value })
  } finally {
    resetting.value = false
    resetDialog.value = false
  }
}

const saveFailed = computed(() => session.saveFailed || session.filesFailed)
// Wait for the packages that are loaded at start-up, so that scripts can rely on them.
const loading = computed(
  () => !projects.choosing && !projects.conflict && !projects.lost && (session.phase !== 'ready' || session.pkg.running),
)
const saveDialog = ref(false)
const projectName = computed(() => projects.list.find((p) => p.id === projects.current)?.name)
async function newProject() {
  const names = new Set(projects.list.map((p) => p.name))
  let i = 2
  while (names.has(`Project ${i}`)) i++
  try {
    await createProject(`Project ${i}`)
  } catch (e) {
    toast('Could not create a project: browser storage is full or blocked', 'error')
  }
}

onMounted(async () => {
  const cfg = await loadConfig()
  document.title = cfg.title
  const project = await openProject(cfg.storageKey)
  if (!project) return // a dialog offers choices
  start({ ...cfg, storageKey: project.key, handout: project.handout })
})
</script>

<style scoped>
.main {
  height: 100vh;
  box-sizing: border-box;
  background: #e3e6ea;
}
.main :deep(.splitpanes) {
  height: 100%;
}
.main :deep(.splitpanes__pane) {
  background: #fff;
}
.keys td {
  padding: 2px 12px 2px 0;
}
.keys td:first-child {
  font-family: monospace;
  white-space: nowrap;
}
</style>
