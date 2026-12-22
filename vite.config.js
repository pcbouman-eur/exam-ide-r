import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import appPackage from './package.json' with { type: 'json' }
import webrPackage from './node_modules/webr/package.json' with { type: 'json' }

// Cross-origin isolation lets webR use SharedArrayBuffer, which enables the
// "interrupt" (stop) button. The same headers are in public/_headers for
// Netlify / Cloudflare Pages. Without them the app still works.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  // Relative base so the build works from any sub-path (GitHub Pages, a VLE, ...)
  base: './',
  plugins: [vue(), vuetify({ autoImport: true })],
  worker: { format: 'es' },
  define: {
    // Name of the folder that scripts/vendor.mjs creates.
    __WEBR_DIR__: JSON.stringify(`webr-${webrPackage.version}/`),
    // For the About window; see scripts/licenses.mjs.
    __SOURCE_ZIP__: JSON.stringify(`source/${appPackage.name}-source.zip`),
    __REPOSITORY__: JSON.stringify(appPackage.repository || ''),
  },
  build: { chunkSizeWarningLimit: 6000 },
  server: { headers: isolation },
  preview: { headers: isolation },
})
