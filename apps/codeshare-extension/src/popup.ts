import { calidadGet, calidadPost, hubOrigin } from './hub.ts'
import { codeshareKey } from './codeshare-url.ts'
import { followStorageKey, parseFollow, type FollowConfig } from './follow.ts'

type ProjectRow = { id: string; name: string; entryPath: string; role: string }
type FileRow = { id: string; path: string; type: string }
type WorkspaceRow = { url: string }
type Status = { state: string; detail: string }

const hubInput = document.querySelector<HTMLInputElement>('#hub')!
const loadButton = document.querySelector<HTMLButtonElement>('#load')!
const projectSelect = document.querySelector<HTMLSelectElement>('#project')!
const fileSelect = document.querySelector<HTMLSelectElement>('#file')!
const codeshareInput = document.querySelector<HTMLInputElement>('#codeshare')!
const saveButton = document.querySelector<HTMLButtonElement>('#save')!
const stopButton = document.querySelector<HTMLButtonElement>('#stop')!
const message = document.querySelector<HTMLParagraphElement>('#message')!
const statusLine = document.querySelector<HTMLParagraphElement>('#status')!

let projects: ProjectRow[] = []
let files: FileRow[] = []

void restore()
window.setInterval(() => void refreshStatus(), 1000)

loadButton.addEventListener('click', () => void loadProjects())
projectSelect.addEventListener('change', () => void loadProject(projectSelect.value))
saveButton.addEventListener('click', () => void save())
stopButton.addEventListener('click', () => void stop())

async function restore() {
  const stored = await chrome.storage.local.get(followStorageKey)
  const follow = parseFollow(stored[followStorageKey])
  if (follow) {
    hubInput.value = follow.hub
    codeshareInput.value = follow.codeshareUrl
    await loadProjects(follow)
  }
  await refreshStatus()
}

async function loadProjects(selected?: FollowConfig) {
  message.textContent = ''
  let hub = ''
  try {
    hub = hubOrigin(hubInput.value)
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'Enter the Calidad address.'
    return
  }
  hubInput.value = hub
  try {
    const body = await calidadGet<{ projects?: ProjectRow[] }>(hub, '/api/projects')
    projects = Array.isArray(body.projects) ? body.projects : []
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'The projects were not loaded.'
    return
  }
  projectSelect.replaceChildren()
  if (projects.length === 0) {
    message.textContent = 'This Calidad account has no projects.'
    fileSelect.replaceChildren()
    return
  }
  for (const project of projects) {
    const option = document.createElement('option')
    option.value = project.id
    option.textContent = project.name
    projectSelect.append(option)
  }
  const wanted = selected?.projectId && projects.some((project) => project.id === selected.projectId) ? selected.projectId : projects[0].id
  projectSelect.value = wanted
  await loadProject(wanted, selected)
}

async function loadProject(projectId: string, selected?: FollowConfig) {
  message.textContent = ''
  const project = projects.find((item) => item.id === projectId)
  if (!project) return
  try {
    const [fileBody, workspaceBody] = await Promise.all([
      calidadGet<{ files?: FileRow[] }>(hubInput.value, `/api/projects/${projectId}/files`),
      calidadGet<{ workspaces?: WorkspaceRow[] }>(hubInput.value, `/api/projects/${projectId}/workspaces`),
    ])
    files = (fileBody.files ?? []).filter((file) => file.type === 'FILE')
    const link = workspaceBody.workspaces?.find((item) => codeshareKey(item.url))
    if (link && !codeshareInput.value.trim()) codeshareInput.value = link.url
    if (selected?.codeshareUrl) codeshareInput.value = selected.codeshareUrl
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'That project was not loaded.'
    return
  }
  fileSelect.replaceChildren()
  for (const file of files) {
    const option = document.createElement('option')
    option.value = file.id
    option.textContent = file.path
    fileSelect.append(option)
  }
  const entry = files.find((file) => file.path === project.entryPath)
  const wanted = selected?.fileId && files.some((file) => file.id === selected.fileId) ? selected.fileId : (entry?.id ?? files[0]?.id ?? '')
  if (wanted) fileSelect.value = wanted
  if (project.role === 'VIEWER') message.textContent = 'This account can view the project, but not change it.'
}

async function save() {
  message.textContent = ''
  const project = projects.find((item) => item.id === projectSelect.value)
  const file = files.find((item) => item.id === fileSelect.value)
  if (!project || !file) {
    message.textContent = 'Choose a project and a file.'
    return
  }
  if (project.role === 'VIEWER') {
    message.textContent = 'This account can view the project, but not change it.'
    return
  }
  let hub = ''
  try {
    hub = hubOrigin(hubInput.value)
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'Enter the Calidad address.'
    return
  }
  if (!codeshareKey(codeshareInput.value)) {
    message.textContent = 'Paste a https://codeshare.io/... link.'
    return
  }
  const follow: FollowConfig = {
    hub,
    projectId: project.id,
    projectName: project.name,
    fileId: file.id,
    filePath: file.path,
    codeshareUrl: codeshareInput.value.trim(),
  }
  if (!parseFollow(follow)) {
    message.textContent = 'That project file cannot be followed.'
    return
  }
  try {
    await calidadPost(hub, `/api/projects/${project.id}/workspaces`, { url: follow.codeshareUrl })
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'The CodeShare link was not attached to the project.'
    return
  }
  await chrome.storage.local.set({ [followStorageKey]: follow })
  await chrome.runtime.sendMessage({ type: 'follow-updated' })
  await refreshStatus()
}

async function stop() {
  await chrome.storage.local.remove(followStorageKey)
  await chrome.runtime.sendMessage({ type: 'follow-cleared' })
  await refreshStatus()
}

async function refreshStatus() {
  const stored = await chrome.storage.local.get(followStorageKey)
  const follow = parseFollow(stored[followStorageKey])
  stopButton.disabled = !follow
  try {
    const current = (await chrome.runtime.sendMessage({ type: 'status' })) as Status | undefined
    if (!current) return
    statusLine.textContent = current.detail
    statusLine.dataset.state = current.state
  } catch {
    statusLine.textContent = follow ? 'Open the CodeShare tab to follow it.' : 'Choose a project in the extension popup.'
  }
}
