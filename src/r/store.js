// Larger project data, kept in the browser's IndexedDB: the handout (zip) that a
// project was created from, and all files except small scripts. Scripts are in
// localStorage (session.js), because only that can still be written while the
// page is closing.
let dbPromise = null
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('webr-ide', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files') // [project key, path] -> Uint8Array
      req.result.createObjectStore('handouts') // project key -> { name, data }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }).catch((e) => {
    dbPromise = null
    throw e
  })
  return dbPromise
}

// Resolves when the transaction is complete, i.e. when the data is really stored.
async function run(stores, mode, fn) {
  const tx = (await open()).transaction(stores, mode)
  return new Promise((resolve, reject) => {
    const req = fn(tx)
    tx.oncomplete = () => resolve(req?.result)
    tx.onabort = tx.onerror = () => reject(tx.error || req?.error)
  })
}

const allOf = (key) => IDBKeyRange.bound([key], [key, []])

export const putFile = (key, path, data) => run('files', 'readwrite', (tx) => tx.objectStore('files').put(data, [key, path]))
export const deleteFile = (key, path) => run('files', 'readwrite', (tx) => tx.objectStore('files').delete([key, path]))
export const clearFiles = (key) => run('files', 'readwrite', (tx) => tx.objectStore('files').delete(allOf(key)))

/** All stored files of a project as { path: Uint8Array }. */
export async function getFiles(key) {
  const out = {}
  await run('files', 'readonly', (tx) => {
    tx.objectStore('files').openCursor(allOf(key)).onsuccess = (e) => {
      const cur = e.target.result
      if (!cur) return
      out[cur.key[1]] = cur.value
      cur.continue()
    }
  })
  return out
}

export const putHandout = (key, name, data) => run('handouts', 'readwrite', (tx) => tx.objectStore('handouts').put({ name, data }, key))
export const getHandout = (key) => run('handouts', 'readonly', (tx) => tx.objectStore('handouts').get(key))

export const deleteProjectData = (key) =>
  run(['files', 'handouts'], 'readwrite', (tx) => {
    tx.objectStore('files').delete(allOf(key))
    tx.objectStore('handouts').delete(key)
  })
