import { unzipSync } from 'fflate'

/** Unpack a course zip or handout to { relPath: Uint8Array }. Throws a readable error. */
export function parseZip(bytes) {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This is not a zip file.')
  if (bytes[6] & 1) throw new Error('This zip file is protected with a password.')
  let entries
  try {
    entries = unzipSync(bytes)
  } catch (e) {
    throw new Error('This zip file is damaged. Try to download it again.')
  }
  const files = {}
  for (const [name, data] of Object.entries(entries)) {
    const n = name.replace(/\\/g, '/') // some Windows tools write backslashes
    if (n.endsWith('/') || n.startsWith('__MACOSX/') || n.endsWith('.DS_Store')) continue
    const parts = n.split('/').filter((p) => p && p !== '.')
    if (!parts.length || parts.includes('..')) continue
    files[parts.join('/')] = data
  }
  // A zip of a folder: drop the single top-level folder.
  const names = Object.keys(files)
  const tops = new Set(names.map((n) => n.split('/')[0]))
  if (tops.size !== 1 || !names.every((n) => n.includes('/'))) return files
  const strip = [...tops][0].length + 1
  return Object.fromEntries(names.map((n) => [n.slice(strip), files[n]]))
}

/** First 8 characters of the SHA-256 of a file, or null if the browser cannot tell. */
export async function checkCode(bytes) {
  if (!globalThis.crypto?.subtle) return null
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...hash.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
