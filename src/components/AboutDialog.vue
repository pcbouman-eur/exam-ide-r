<template>
  <v-dialog v-model="ui.about" max-width="520">
    <v-card title="Exam IDE for R">
      <v-card-text>
        <p>An editor and console for R that runs entirely in your browser, powered by webR {{ version }}.</p>
        <p class="mt-3">
          The app itself is open source under the MIT License. It includes R, webR and R packages, many of which are under the GNU General
          Public License. You may share and change them under the terms of their licenses. Everything comes with
          <b>absolutely no warranty</b>, to the extent permitted by law.
        </p>
        <v-list density="compact" class="mt-2">
          <v-list-item prepend-icon="mdi-scale-balance" title="Licenses and source code of all parts" href="licenses.html" target="_blank" />
          <v-list-item prepend-icon="mdi-download-outline" title="Download the source code of this app" :href="source" download />
          <v-list-item v-if="repository" prepend-icon="mdi-source-repository" title="Project page" :href="repository" target="_blank" />
        </v-list>
        <p class="text-body-2 text-medium-emphasis mt-2">
          Not affiliated with the R Foundation, Posit or the webR project.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="ui.about = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { ui } from '../ui'

const version = __WEBR_DIR__.replace(/^webr-|\/$/g, '')
const source = __SOURCE_ZIP__
const repository = __REPOSITORY__
</script>
