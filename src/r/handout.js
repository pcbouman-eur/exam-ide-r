// Settings of an exam handout. The teacher dialog writes them to exam.json in the zip.
// The app reads that file from the zip and never puts it among the student's files,
// so students do not see it and R code cannot change it.
export const SETTINGS_FILE = 'exam.json'

// Names end up in R code, so only real package names are accepted.
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9.]*$/

const names = (list) => (Array.isArray(list) ? [...new Set(list.filter((p) => typeof p === 'string' && PACKAGE_NAME.test(p)))] : null)

/**
 * Take the settings out of the files of a handout. `packages` and `attach` are null
 * when the handout does not set them. Throws if the file cannot be read.
 */
export function takeSettings(files) {
  const none = { packages: null, attach: null, readOnly: [] }
  if (!Object.hasOwn(files, SETTINGS_FILE)) return none
  const data = files[SETTINGS_FILE]
  delete files[SETTINGS_FILE]
  const json = JSON.parse(new TextDecoder().decode(data))
  return {
    packages: names(json.packages),
    attach: names(json.attach),
    readOnly: Array.isArray(json.readOnly) ? json.readOnly.filter((f) => typeof f === 'string' && Object.hasOwn(files, f)) : [],
  }
}

export function writeSettings(settings) {
  return new TextEncoder().encode(JSON.stringify(settings, null, 2) + '\n')
}
