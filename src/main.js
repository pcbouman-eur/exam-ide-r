import { createApp } from 'vue'
import { createVuetify } from 'vuetify'
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import 'splitpanes/dist/splitpanes.css'
import '@xterm/xterm/css/xterm.css'
import './style.css'
import App from './App.vue'

const vuetify = createVuetify({
  theme: { defaultTheme: 'light' },
  defaults: {
    VBtn: { variant: 'text', size: 'small' },
    VTooltip: { location: 'bottom', openDelay: 400 },
  },
})

createApp(App).use(vuetify).mount('#app')
