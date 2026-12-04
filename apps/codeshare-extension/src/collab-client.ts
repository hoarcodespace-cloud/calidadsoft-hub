import { WebsocketProvider } from 'y-websocket'
import * as Y from 'yjs'
import { calidadGet, collabSocketUrl } from './hub.ts'
import type { FollowConfig } from './follow.ts'
import { parseFollow } from './follow.ts'
import { absoluteSelection, adoptText, replaceText, sameBuffer, selectionField, textField } from './text-edit.ts'
import { pickPeerOffset, type PeerOffset } from './peer-offset.ts'
import { parseScroll, scrollKey, type ScrollPos } from './scroll.ts'
import { readTokenClaims } from './token-claims.ts'

type MirrorRequest = {
  type?: string
  follow?: unknown
  text?: unknown
  anchor?: unknown
  head?: unknown
  topLine?: unknown
  left?: unknown
}

const installed = globalThis as typeof globalThis & { __calidadCollab?: boolean }
if (!installed.__calidadCollab) {
  installed.__calidadCollab = true
  install()
}

function install() {
  let generation = 0
  let refreshAttempts = 0
  let opening: Promise<void> | null = null
  let active: FollowConfig | null = null
  let session: { url: string; token: string; exp: number } | null = null
  let doc: Y.Doc | null = null
  let treeDoc: Y.Doc | null = null
  let provider: WebsocketProvider | null = null
  let treeProvider: WebsocketProvider | null = null
  let synced = false
  let announced = false
  let pending: { text: string; anchor: number | null; head: number | null; color?: string; scroll: ScrollPos | null } | null = null
  let lastOutbound = ''
  let lastOutboundSelection = ''
  let lastOutboundScroll = ''
  let preferredPeerId: number | null = null
  let outboundTimer = 0
  let selectionPoll = 0
  let connectError = ''
  let chain = Promise.resolve()
  let adoptedFromCodeshare = false
  let adoptOnce = false

  chrome.runtime.onMessage.addListener((message: MirrorRequest, _sender, sendResponse) => {
    if (message?.type === 'mirror-stop') {
      generation += 1
      closeRooms()
      sendResponse({ ok: true })
      return
    }
    if (message?.type !== 'mirror') return
    const follow = parseFollow(message.follow)
    if (!follow || typeof message.text !== 'string') {
      sendResponse({ ok: false, error: 'The buffer did not name a project file.' })
      return
    }
    const payload = {
      follow,
      text: message.text,
      anchor: offset(message.anchor),
      head: offset(message.head),
      scroll: parseScroll({ topLine: message.topLine, left: message.left }),
    }
    const run = chain.then(() => write(payload))
    chain = run.then(
      () => undefined,
      () => undefined,
    )
    void run.then(
      () => sendResponse({ ok: true, detail: `${follow.projectName} · ${follow.filePath}` }),
      (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'The buffer was not sent.' }),
    )
    return true
  })

  async function write(payload: {
    follow: FollowConfig
    text: string
    anchor: number | null
    head: number | null
    scroll: ScrollPos | null
  }) {
    pending = { text: payload.text, anchor: payload.anchor, head: payload.head, scroll: payload.scroll }
    // CodeShare is the source of truth while following: replace Calidad's file text on each adopt.
    adoptOnce = true
    await ensureRooms(payload.follow)
    if (!flush()) throw new Error('The project is still connecting.')
  }

  async function ensureRooms(follow: FollowConfig) {
    const current = connectionKey(follow)
    if (provider && active && connectionKey(active) === current && session && Date.now() < session.exp - 60_000) return
    if (opening) return opening
    const ticket = generation
    opening = openRooms(follow, ticket).finally(() => {
      opening = null
    })
    return opening
  }

  async function openRooms(follow: FollowConfig, ticket: number) {
    const nextSession = await fetchSession(follow)
    if (ticket !== generation) return
    closeRooms()
    active = follow
    session = nextSession
    synced = false
    announced = false
    connectError = ''
    lastOutbound = ''
    lastOutboundSelection = ''
    lastOutboundScroll = ''
    preferredPeerId = null
    adoptedFromCodeshare = false
    adoptOnce = true
    doc = new Y.Doc()
    treeDoc = new Y.Doc()
    const text = doc.getText(textField)
    provider = new WebsocketProvider(nextSession.url, `${follow.projectId}/${follow.fileId}`, doc, {
      connect: false,
      disableBc: true,
      params: { token: nextSession.token },
    })
    provider.awareness.setLocalStateField('user', {
      name: 'CodeShare',
      color: '#cca700',
      device: 'CodeShare tab',
      source: 'codeshare',
    })
    text.observe((_event, transaction) => {
      if (ticket !== generation || !synced || transaction.origin === 'codeshare') return
      scheduleOutbound()
    })
    provider.awareness.on('change', ({ added, updated }: { added: number[]; updated: number[]; removed: number[] }) => {
      if (ticket !== generation || !synced || !provider) return
      const live = doc
      if (!live) return
      const changed = [...added, ...updated]
      for (const clientId of changed) {
        if (clientId === live.clientID) continue
        const state = provider.awareness.getStates().get(clientId)
        const user = state?.user as { source?: unknown } | undefined
        if (user?.source === 'codeshare') continue
        if (plainOffset(state?.offset) || state?.selection || parseScroll(state?.scroll)) preferredPeerId = clientId
      }
      if (changed.some((clientId) => clientId !== live.clientID)) scheduleOutbound()
    })
    provider.on('sync', (isSynced: boolean) => {
      if (ticket !== generation) return
      synced = isSynced
      if (isSynced) {
        refreshAttempts = 0
        flush()
        if (adoptedFromCodeshare) scheduleOutbound()
      }
    })
    provider.on('closed', (event: { code?: number; reason?: string } | null) => {
      if (ticket !== generation) return
      synced = false
      if (event?.code === 4403) {
        connectError = 'Restart the collaboration server, then reload the Calidad page.'
        return
      }
      if (refreshAttempts >= 2) return
      refreshAttempts += 1
      void refreshToken(ticket)
    })
    treeProvider = new WebsocketProvider(nextSession.url, `${follow.projectId}/tree`, treeDoc, {
      connect: false,
      disableBc: true,
      params: { token: nextSession.token },
    })
    provider.connect()
    treeProvider.connect()
    if (selectionPoll) window.clearInterval(selectionPoll)
    selectionPoll = window.setInterval(() => {
      if (ticket === generation && synced) scheduleOutbound()
    }, 120)
    await waitUntilSynced(ticket)
  }

  function scheduleOutbound() {
    if (!synced || !doc || !active || !adoptedFromCodeshare) return
    if (outboundTimer) window.clearTimeout(outboundTimer)
    outboundTimer = window.setTimeout(() => {
      outboundTimer = 0
      publishOutbound()
    }, 50)
  }

  function publishOutbound() {
    if (!synced || !doc || !provider || !active) return
    const text = doc.getText(textField).toString()
    const selection = remoteSelection()
    const scroll = remoteScroll()
    const selectionKey = `${selection?.anchor ?? ''}:${selection?.head ?? ''}:${selection?.color ?? ''}`
    const nextScrollKey = scrollKey(scroll)
    if (sameBuffer(text, lastOutbound) && selectionKey === lastOutboundSelection && nextScrollKey === lastOutboundScroll) return
    if (
      pending &&
      sameBuffer(text, pending.text) &&
      selectionKey === `${pending.anchor ?? ''}:${pending.head ?? ''}:${pending.color ?? ''}` &&
      nextScrollKey === scrollKey(pending.scroll)
    ) {
      return
    }
    lastOutbound = text
    lastOutboundSelection = selectionKey
    lastOutboundScroll = nextScrollKey
    void chrome.runtime.sendMessage({
      type: 'project-buffer',
      follow: active,
      text,
      anchor: selection?.anchor ?? null,
      head: selection?.head ?? null,
      color: selection?.color ?? '#3794ff',
      name: selection?.name ?? 'Calidad',
      topLine: scroll?.topLine ?? null,
      left: scroll?.left ?? null,
    })
  }

  function remoteSelection() {
    if (!doc || !provider) return null
    const peers: PeerOffset[] = []
    for (const [clientId, state] of provider.awareness.getStates()) {
      if (clientId === doc.clientID) continue
      const user = state.user as { source?: unknown; color?: unknown; name?: unknown } | undefined
      if (user?.source === 'codeshare') continue
      const absolute = plainOffset(state.offset) ?? absoluteSelection(doc, state.selection as { anchor?: unknown; head?: unknown } | undefined)
      if (!absolute) continue
      peers.push({
        clientId,
        anchor: absolute.anchor,
        head: absolute.head,
        color: typeof user?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color) ? user.color : '#3794ff',
        name: typeof user?.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 40) : 'Calidad',
      })
    }
    return pickPeerOffset(peers, preferredPeerId)
  }

  function remoteScroll() {
    if (!doc || !provider) return null
    if (preferredPeerId !== null) {
      const state = provider.awareness.getStates().get(preferredPeerId)
      const scroll = parseScroll(state?.scroll)
      if (scroll) return scroll
    }
    for (const [clientId, state] of provider.awareness.getStates()) {
      if (clientId === doc.clientID) continue
      const user = state.user as { source?: unknown } | undefined
      if (user?.source === 'codeshare') continue
      const scroll = parseScroll(state.scroll)
      if (scroll) return scroll
    }
    return null
  }

  function plainOffset(value: unknown) {
    if (!value || typeof value !== 'object') return null
    const row = value as { anchor?: unknown; head?: unknown }
    if (typeof row.anchor !== 'number' || typeof row.head !== 'number') return null
    if (!Number.isInteger(row.anchor) || !Number.isInteger(row.head) || row.anchor < 0 || row.head < 0) return null
    return { anchor: row.anchor, head: row.head }
  }

  function waitUntilSynced(ticket: number) {
    return new Promise<void>((resolve, reject) => {
      const started = Date.now()
      const timer = window.setInterval(() => {
        if (ticket !== generation) {
          window.clearInterval(timer)
          reject(new Error('The follow target changed.'))
          return
        }
        if (connectError) {
          window.clearInterval(timer)
          reject(new Error(connectError))
          return
        }
        if (synced) {
          window.clearInterval(timer)
          resolve()
          return
        }
        if (Date.now() - started > 8000) {
          window.clearInterval(timer)
          reject(new Error('The collaboration server did not accept the buffer. Restart it, then reload this page.'))
        }
      }, 50)
    })
  }

  async function refreshToken(ticket: number) {
    if (!active || ticket !== generation) return
    const nextSession = await fetchSession(active)
    if (ticket !== generation || !provider || !treeProvider) return
    session = nextSession
    provider.params = { token: nextSession.token }
    treeProvider.params = { token: nextSession.token }
    provider.connect()
    treeProvider.connect()
  }

  function flush() {
    if (!synced || !doc || !provider || !pending) return false
    const text = doc.getText(textField)
    // On follow / reconnect, CodeShare is the source of truth: wipe Calidad's prior file text.
    if (adoptOnce) {
      adoptText(text, pending.text, 'codeshare')
      adoptOnce = false
    } else {
      replaceText(text, pending.text, 'codeshare')
    }
    adoptedFromCodeshare = true
    lastOutbound = pending.text
    lastOutboundSelection = `${pending.anchor ?? ''}:${pending.head ?? ''}`
    lastOutboundScroll = scrollKey(pending.scroll)
    const selection = selectionField(text, pending.anchor, pending.head)
    if (selection) provider.awareness.setLocalStateField('selection', selection)
    if (pending.scroll) provider.awareness.setLocalStateField('scroll', pending.scroll)
    if (!announced && treeDoc && active) {
      announced = true
      treeDoc.getMap('tree').set('open', active.fileId)
    }
    return true
  }

  async function fetchSession(follow: FollowConfig) {
    const body = await calidadGet<{ url?: unknown; token?: unknown }>(follow.hub, `/api/projects/${follow.projectId}/collab`)
    const token = typeof body.token === 'string' ? body.token : ''
    const claims = readTokenClaims(token)
    if (!claims) throw new Error('The collaboration session was not valid.')
    if (claims.role === 'VIEWER') throw new Error('This account can view the project, but not change it.')
    if (claims.exp < Date.now()) throw new Error('The collaboration session expired.')
    return { url: collabSocketUrl(typeof body.url === 'string' ? body.url : ''), token, exp: claims.exp }
  }

  function closeRooms() {
    if (outboundTimer) window.clearTimeout(outboundTimer)
    outboundTimer = 0
    if (selectionPoll) window.clearInterval(selectionPoll)
    selectionPoll = 0
    provider?.destroy()
    treeProvider?.destroy()
    doc?.destroy()
    treeDoc?.destroy()
    provider = null
    treeProvider = null
    doc = null
    treeDoc = null
    session = null
    active = null
    synced = false
    announced = false
    lastOutbound = ''
    lastOutboundSelection = ''
    lastOutboundScroll = ''
    preferredPeerId = null
    pending = null
    adoptedFromCodeshare = false
    adoptOnce = false
  }

  function connectionKey(follow: FollowConfig) {
    return `${follow.hub}|${follow.projectId}|${follow.fileId}|${follow.codeshareUrl}`
  }

  function offset(value: unknown) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
  }
}
