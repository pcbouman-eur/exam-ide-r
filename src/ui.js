// Tiny cross-component bridge (the editor registers its functions here).
import { reactive } from 'vue'
import { session, zipDirectory, HOME } from './r/session'

export const ui = reactive({
  rightBottomTab: 'files',
  rightTopTab: 'environment',
  openFile: async () => {},
  newScript: () => {},
  saveEditors: async () => {},
  about: false,
  notify: { show: false, text: '', color: 'success' },
})

export function toast(text, color = 'success') {
  ui.notify = { show: true, text, color }
}

export function saveBlob(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

/** Download a folder (default: everything) as a zip, including the latest edits. */
export async function downloadHome(name = 'my-files.zip', dir = HOME) {
  if (session.busy) return toast('R is still busy. Wait for it to finish or press Stop, then download again.', 'error')
  try {
    await ui.saveEditors()
    saveBlob(new Blob([await zipDirectory(dir)], { type: 'application/zip' }), name)
  } catch (e) {
    console.error(e)
    toast('The download failed. Please try again.', 'error')
  }
}
