// What a teacher can start from. Both are stored like a handout that a student
// provides, so Reset goes back to these files.
import { strToU8, zipSync } from 'fflate'

const demo = import.meta.glob('../demo/**/*', { query: '?raw', import: 'default', eager: true })

export function demoZip() {
  const files = Object.entries(demo).map(([path, text]) => [path.replace('../demo/', ''), strToU8(text)])
  return { name: 'demo-exam.zip', bytes: zipSync(Object.fromEntries(files)) }
}

export function emptyZip() {
  return { name: 'empty.zip', bytes: zipSync({}) }
}
