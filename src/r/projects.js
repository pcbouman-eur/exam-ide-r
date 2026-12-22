// Projects: separate sets of R scripts within one course, kept in this browser.
// A project is open in at most one tab at a time (Web Locks API), because two
// tabs saving the same set of scripts would overwrite each other's work.
//
// The first project has id '' and uses the course's storage key itself; others
// use `<course key>:p-<id>`. Switching projects reloads the page, so every
// project starts with a clean R session (as in RStudio).
//
// Exam mode (index.html#exam=<key>) has its own list of projects per key, which
// starts empty: a project is made from the handout that the student provides.
import { reactive } from 'vue'
import { putHandout, deleteProjectData } from './store'

export const DEFAULT_ID = ''
export const projects = reactive({
  exam: null, // { key, check, preview } in exam mode
  teacher: false, // #teacher=true: offers tools to make an exam handout
  choosing: false, // exam mode, and this tab has no project yet: ask for the handout
  list: [{ id: DEFAULT_ID, name: 'Default' }],
  current: DEFAULT_ID,
  conflict: false, // the project is open in another tab, so nothing is started here
  lost: false, // another tab took over this project: this tab must not save anymore
})

/**
 * Settings after the # in the URL: #teacher=true or #exam=stats-2027&check=1a2b3c4d
 * (preview=<id> is added by the teacher's preview button).
 */
function readHash() {
  const params = new URLSearchParams(location.hash.slice(1))
  const key = (params.get('exam') || '').trim().slice(0, 80)
  projects.teacher = !key && params.get('teacher') === 'true'
  projects.exam = key
    ? { key, check: (params.get('check') || '').trim().toLowerCase().slice(0, 8), preview: params.get('preview') }
    : null
}
window.addEventListener('hashchange', () => location.reload())

let courseKey = ''
const PREVIEWS = 'webr-ide:preview' // course key of the teacher's temporary projects
const listKey = () => `${courseKey}:projects`
const lastKey = () => `${courseKey}:last-project`
const prefix = (id) => (id ? `${courseKey}:p-${id}` : courseKey)
const TAKE_OVER = 'webr-ide:take-over'

function readList() {
  try {
    const stored = JSON.parse(localStorage.getItem(listKey()))
    if (Array.isArray(stored) && (stored.length || projects.exam)) return stored
  } catch (e) {
    // fall through to the default
  }
  return projects.exam ? [] : [{ id: DEFAULT_ID, name: 'Default' }]
}

function writeList(list) {
  localStorage.setItem(listKey(), JSON.stringify(list))
  projects.list = list
}

// sessionStorage: which project this tab uses. localStorage: which one a new tab opens.
function remember(id) {
  try {
    sessionStorage.setItem(lastKey(), id)
    localStorage.setItem(lastKey(), id)
  } catch (e) {
    console.warn(e)
  }
}

/** When a project's files were last saved (ms), or null. */
export function lastSaved(id) {
  return Number(localStorage.getItem(`${prefix(id)}:saved`)) || null
}

/** Resolves to true if this tab now has the project, false if another tab has it. */
function lock(id, steal) {
  // Only available on https:// and localhost; without it there is no protection.
  if (!navigator.locks) return Promise.resolve(true)
  return new Promise((resolve) => {
    navigator.locks
      .request(prefix(id), steal ? { steal: true } : { ifAvailable: true }, (l) => {
        resolve(!!l)
        return l ? new Promise(() => {}) : undefined // hold it until the tab closes
      })
      .catch(() => {
        projects.lost = true
        resolve(false)
      })
  })
}

/**
 * Choose and lock the project for this tab. Returns { key, handout } with the
 * storage key to use, or null when the student has to make a choice first.
 */
export async function openProject(key) {
  readHash()
  const { exam } = projects
  courseKey = PREVIEWS
  // The preview may be gone, e.g. when its link is opened later: then this is a normal exam.
  if (exam?.preview && !readList().some((p) => p.id === exam.preview)) exam.preview = null
  if (!exam?.preview) courseKey = exam ? `webr-ide:exam:${exam.key}` : key
  projects.list = readList()
  let id = DEFAULT_ID
  let steal = false
  try {
    id = sessionStorage.getItem(lastKey())
    // In exam mode a new tab always asks: someone else may have used this computer.
    if (id === null && !projects.exam) id = localStorage.getItem(lastKey())
    if (exam?.preview) id = exam.preview
    id ??= DEFAULT_ID
    steal = sessionStorage.getItem(TAKE_OVER) === '1'
    sessionStorage.removeItem(TAKE_OVER)
  } catch (e) {
    console.warn(e)
  }
  if (!projects.list.some((p) => p.id === id)) {
    if (projects.exam) {
      projects.choosing = true
      return null
    }
    id = projects.list[0].id
  }
  projects.current = id
  let ok = await lock(id, steal)
  // After a reload, the previous page may need a moment to release its lock.
  for (let i = 0; !ok && i < 5; i++) {
    await new Promise((r) => setTimeout(r, 200))
    ok = await lock(id, false)
  }
  if (!ok) {
    projects.conflict = true
    return null
  }
  remember(id)
  return { key: prefix(id), handout: !!projects.list.find((p) => p.id === id).handout }
}

export function switchProject(id) {
  remember(id)
  location.reload()
}

/** Open the current project here, even though another tab has it. */
export function takeOver() {
  sessionStorage.setItem(TAKE_OVER, '1')
  switchProject(projects.current)
}

/** Exam mode: back to the choice between continuing and providing a handout. */
export function leaveProject() {
  sessionStorage.removeItem(lastKey())
  location.reload()
}

/**
 * Create a project and open it. `zip` ({ name, bytes }) replaces the course files.
 * Throws if the browser's storage is full or blocked.
 */
export async function createProject(name, zip = null) {
  const id = Date.now().toString(36)
  if (zip) await putHandout(prefix(id), zip.name, zip.bytes)
  try {
    writeList([...readList(), { id, name, created: Date.now(), ...(zip && { handout: true }) }])
  } catch (e) {
    if (zip) await deleteProjectData(prefix(id)).catch(() => {})
    throw e
  }
  switchProject(id)
}

export function renameProject(name) {
  writeList(readList().map((p) => (p.id === projects.current ? { ...p, name } : p)))
}

/** Delete the current project (this tab has its lock, so no other tab uses it). */
/** Store a handout as a temporary project; returns the id for #preview=<id>. */
export async function createPreview(zip) {
  const listed = `${PREVIEWS}:projects`
  const held = new Set(((await navigator.locks?.query())?.held || []).map((l) => l.name))
  let list = []
  try {
    list = JSON.parse(localStorage.getItem(listed)) || []
  } catch (e) {
    // start a new list
  }
  // Clean up earlier previews that are not open in a tab anymore.
  for (const p of list.filter((x) => !held.has(`${PREVIEWS}:p-${x.id}`))) {
    await removeData(`${PREVIEWS}:p-${p.id}`)
    list = list.filter((x) => x.id !== p.id)
  }
  const id = Date.now().toString(36)
  await putHandout(`${PREVIEWS}:p-${id}`, zip.name, zip.bytes)
  localStorage.setItem(listed, JSON.stringify([...list, { id, name: 'Preview', created: Date.now(), handout: true }]))
  return id
}

async function removeData(storageKey) {
  for (const part of ['scripts', 'history', 'editor', 'saved']) localStorage.removeItem(`${storageKey}:${part}`)
  await deleteProjectData(storageKey).catch((e) => console.error(e))
}

export async function deleteProject() {
  const id = projects.current
  if (id === DEFAULT_ID) return
  projects.lost = true // nothing may be saved for it from here on
  writeList(readList().filter((p) => p.id !== id))
  await removeData(prefix(id))
  if (projects.exam?.preview) {
    window.close()
    location.hash = '' // only gets here if the browser does not allow closing the tab
  } else if (projects.exam) leaveProject()
  else switchProject(DEFAULT_ID)
}
