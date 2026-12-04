import { calidadGet } from './hub.ts'
import { followStorageKey, parseFollow, type FollowConfig } from './follow.ts'
import { codeshareKey, sameCodeshare } from './codeshare-url.ts'
import { chooseFollow, type FileMatch, type ProjectBundle, type ProjectMatch, type WorkspaceMatch } from './match-project.ts'
import { fitsMirror } from './text-edit.ts'

type Status = { state: 'idle' | 'waiting' | 'live' | 'error'; detail: string }
type BufferMessage = {
  type: 'buffer'
  url?: unknown
  topUrl?: unknown
  text?: unknown
  anchor?: unknown
  head?: unknown
  topLine?: unknown
  left?: unknown
}
type ProjectBufferMessage = {
  type: 'project-buffer'
  follow?: unknown
  text?: unknown
  anchor?: unknown
  head?: unknown
  color?: unknown
  name?: unknown
  topLine?: unknown
  left?: unknown
}

const status: Status = { state: 'idle', detail: 'Open a CodeShare tab to follow it.' }
let ports = 0
let cache: { key: string; follow: FollowConfig; at: number } | null = null
let activeFollow: FollowConfig | null = null

void loadFollow().then((follow) => {
  if (follow) void armFollow().catch(() => undefined)
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'codeshare') return
  ports += 1
  port.onMessage.addListener((message: BufferMessage) => {
    if (message?.type === 'buffer') void onBuffer(message)
  })
  port.onDisconnect.addListener(() => {
    ports = Math.max(0, ports - 1)
    if (ports === 0) setStatus('waiting', 'Open the CodeShare tab to follow it.')
  })
})

type RuntimeMessage =
  | { type: 'status' }
  | { type: 'mirror-status'; state?: Status['state']; detail?: string }
  | ProjectBufferMessage
  | { type: 'follow-updated' | 'follow-cleared' }

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message?.type === 'status') {
    sendResponse(status)
    return
  }
  if (message?.type === 'mirror-status' && message.state && message.detail) {
    setStatus(message.state, message.detail)
    return
  }
  if (message?.type === 'project-buffer') {
    void onProjectBuffer(message).then(
      () => sendResponse({ ok: true }),
      (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'The CodeShare tab was not updated.' }),
    )
    return true
  }
  if (message?.type === 'follow-updated' || message?.type === 'follow-cleared') {
    cache = null
    if (message.type === 'follow-cleared') {
      activeFollow = null
      void stopTabs()
      setStatus('waiting', 'Open a CodeShare tab to follow it.')
      sendResponse(status)
      return true
    }
    void armFollow().then(
      () => sendResponse(status),
      (error: unknown) => {
        setStatus('error', error instanceof Error ? error.message : 'The follow target was not armed.')
        sendResponse(status)
      },
    )
    return true
  }
  return undefined
})

async function armFollow() {
  const follow = await loadFollow()
  activeFollow = follow
  if (!follow) {
    setStatus('waiting', 'Open a CodeShare tab to follow it.')
    return
  }
  const codeshareTabs = await chrome.tabs.query({ url: ['https://codeshare.io/*', 'https://www.codeshare.io/*'] })
  const matched = codeshareTabs.filter(
    (tab): tab is chrome.tabs.Tab & { id: number; url: string } =>
      typeof tab.id === 'number' && typeof tab.url === 'string' && sameCodeshare(follow.codeshareUrl, tab.url),
  )
  if (matched.length === 0) {
    setStatus('waiting', 'Open the CodeShare tab to follow it.')
    return
  }
  await Promise.all(matched.map((tab) => ensureCodeshareScripts(tab.id)))
  const project = await projectTab(follow)
  if (project?.id) {
    await chrome.scripting.executeScript({ target: { tabId: project.id }, files: [await clientFile()] }).catch(() => undefined)
  }
  // Give the bridge a moment to reconnect after inject.
  await wait(250)
  if (ports > 0) {
    setStatus('waiting', `Watching ${follow.projectName} · ${follow.filePath}…`)
  } else {
    setStatus('waiting', 'CodeShare is open. Refresh that tab once, then type in either editor.')
  }
}

async function ensureCodeshareScripts(tabId: number) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'ping' })
    return
  } catch {
    // Content scripts are missing after an extension reload.
  }
  const bridge = await bridgeFile()
  const reader = await readerFile()
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: [bridge] })
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: [reader], world: 'MAIN' })
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

async function onBuffer(message: BufferMessage) {
  const page = pageUrl(message)
  if (!page || typeof message.text !== 'string') return
  if (!fitsMirror(message.text)) {
    setStatus('error', 'That CodeShare buffer is larger than a project file.')
    return
  }
  try {
    const follow = await resolveFollow(page)
    activeFollow = follow
    const tab = await projectTab(follow)
    if (!tab?.id) {
      setStatus('waiting', 'Open the Calidad project so it can receive this buffer.')
      return
    }
    const payload = {
      type: 'mirror',
      follow,
      text: message.text,
      anchor: offset(message.anchor),
      head: offset(message.head),
      topLine: line(message.topLine),
      left: scrollLeft(message.left),
    }
    const result = await deliver(tab.id, payload)
    if (!result?.ok) {
      setStatus('error', result?.error ?? 'The project did not receive the buffer.')
      return
    }
    setStatus('live', result.detail ?? `${follow.projectName} · ${follow.filePath}`)
  } catch (error) {
    setStatus('error', error instanceof Error ? error.message : 'The buffer was not sent.')
  }
}

async function onProjectBuffer(message: ProjectBufferMessage) {
  const follow = parseFollow(message.follow) ?? activeFollow
  if (!follow || typeof message.text !== 'string') return
  if (!fitsMirror(message.text)) {
    setStatus('error', 'That project file is larger than a CodeShare buffer.')
    return
  }
  activeFollow = follow
  const tabs = await chrome.tabs.query({ url: ['https://codeshare.io/*', 'https://www.codeshare.io/*'] })
  const targets = tabs.filter((tab) => typeof tab.url === 'string' && sameCodeshare(follow.codeshareUrl, tab.url) && typeof tab.id === 'number')
  if (targets.length === 0) {
    setStatus('waiting', 'Open the CodeShare tab so Calidad can write back.')
    return
  }
  await Promise.all(
    targets.map((tab) =>
      chrome.tabs
        .sendMessage(tab.id!, {
          type: 'write-buffer',
          text: message.text,
          anchor: offset(message.anchor),
          head: offset(message.head),
          color: color(message.color),
          name: label(message.name),
          topLine: line(message.topLine),
          left: scrollLeft(message.left),
        })
        .catch(async () => {
          await chrome.scripting.executeScript({ target: { tabId: tab.id! }, files: [await bridgeFile()] })
          return chrome.tabs.sendMessage(tab.id!, {
            type: 'write-buffer',
            text: message.text,
            anchor: offset(message.anchor),
            head: offset(message.head),
            color: color(message.color),
            name: label(message.name),
            topLine: line(message.topLine),
            left: scrollLeft(message.left),
          })
        }),
    ),
  )
  setStatus('live', `${follow.projectName} · ${follow.filePath}`)
}

async function resolveFollow(page: string) {
  const saved = await loadFollow()
  if (saved && sameCodeshare(saved.codeshareUrl, page)) return saved
  const key = codeshareKey(page) ?? page
  if (cache && cache.key === key && Date.now() - cache.at < 15000) return cache.follow
  const hubs = [...new Set([saved?.hub, 'http://localhost:3000', 'http://127.0.0.1:3000'].filter((hub): hub is string => !!hub))]
  let failure = 'Attach this CodeShare link to the project, or choose the file in the extension popup.'
  for (const hub of hubs) {
    try {
      const choice = chooseFollow(page, null, await loadBundles(hub), hub)
      if (!choice) continue
      if ('error' in choice) throw new Error(choice.error)
      cache = { key, follow: choice.follow, at: Date.now() }
      return choice.follow
    } catch (error) {
      failure = error instanceof Error ? error.message : failure
    }
  }
  throw new Error(failure)
}

async function loadBundles(hub: string): Promise<ProjectBundle[]> {
  const listed = await calidadGet<{ projects?: ProjectMatch[] }>(hub, '/api/projects')
  const projects = listed.projects ?? []
  const bundles: ProjectBundle[] = []
  for (const project of projects) {
    const [files, workspaces] = await Promise.all([
      calidadGet<{ files?: FileMatch[] }>(hub, `/api/projects/${project.id}/files`),
      calidadGet<{ workspaces?: WorkspaceMatch[] }>(hub, `/api/projects/${project.id}/workspaces`),
    ])
    bundles.push({ project, files: files.files ?? [], workspaces: workspaces.workspaces ?? [] })
  }
  return bundles
}

async function projectTab(follow: FollowConfig) {
  const tabs = await chrome.tabs.query({ url: tabPatterns(follow.hub) })
  return tabs.find((tab) => tab.url?.includes(`/project/${follow.projectId}`)) ?? tabs[0]
}

function tabPatterns(hub: string) {
  const patterns = [`${hub}/*`]
  try {
    const url = new URL(hub)
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      patterns.push(`http://localhost:${url.port || '80'}/*`, `http://127.0.0.1:${url.port || '80'}/*`)
    }
  } catch {
    // The hub was already checked before it was stored.
  }
  return [...new Set(patterns)]
}

async function deliver(
  tabId: number,
  payload: {
    type: string
    follow: FollowConfig
    text: string
    anchor: number | null
    head: number | null
    topLine: number | null
    left: number | null
  },
) {
  try {
    return await chrome.tabs.sendMessage(tabId, payload)
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: [await clientFile()] })
    return chrome.tabs.sendMessage(tabId, payload)
  }
}

async function clientFile() {
  for (const file of ['dist/collab-client.js', 'collab-client.js']) {
    const response = await fetch(chrome.runtime.getURL(file))
    if (response.ok) return file
  }
  throw new Error('Reload the Calidad CodeShare extension.')
}

async function bridgeFile() {
  for (const file of ['dist/bridge.js', 'bridge.js']) {
    const response = await fetch(chrome.runtime.getURL(file))
    if (response.ok) return file
  }
  throw new Error('Reload the Calidad CodeShare extension.')
}

async function readerFile() {
  for (const file of ['dist/reader.js', 'reader.js']) {
    const response = await fetch(chrome.runtime.getURL(file))
    if (response.ok) return file
  }
  throw new Error('Reload the Calidad CodeShare extension.')
}

async function stopTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://localhost:3000/*', 'http://127.0.0.1:3000/*'] })
  await Promise.all(tabs.map((tab) => (tab.id ? chrome.tabs.sendMessage(tab.id, { type: 'mirror-stop' }).catch(() => undefined) : undefined)))
}

async function loadFollow() {
  const stored = await chrome.storage.local.get(followStorageKey)
  return parseFollow(stored[followStorageKey])
}

function pageUrl(message: BufferMessage) {
  const url = typeof message.url === 'string' ? message.url : ''
  const topUrl = typeof message.topUrl === 'string' ? message.topUrl : ''
  if (codeshareKey(topUrl)) return topUrl
  if (codeshareKey(url)) return url
  return null
}

function offset(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function line(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null
}

function scrollLeft(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
}

function color(value: unknown) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#3794ff'
}

function label(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : 'Calidad'
}

function setStatus(state: Status['state'], detail: string) {
  status.state = state
  status.detail = detail
  const text = state === 'live' ? 'ON' : state === 'error' ? '!' : ''
  void chrome.action.setBadgeText({ text })
  void chrome.action.setBadgeBackgroundColor({ color: state === 'error' ? '#f14c4c' : '#0e639c' })
}
