import { parseScroll } from './scroll.ts'

type BufferEvent = MessageEvent<{
  source?: string
  type?: string
  text?: unknown
  anchor?: unknown
  head?: unknown
  topLine?: unknown
  left?: unknown
}>

export {}

const installed = globalThis as typeof globalThis & { __calidadCodeshareBridge?: boolean }
if (!installed.__calidadCodeshareBridge) {
  installed.__calidadCodeshareBridge = true
  install()
}

function install() {
  let port: chrome.runtime.Port | null = null
  let pending: {
    url: string
    topUrl: string
    text: string
    anchor: number | null
    head: number | null
    topLine: number | null
    left: number | null
  } | null = null
  let lastSent = ''
  let suppressUntil = 0

  function pageUrls() {
    const url = location.href
    let topUrl = url
    try {
      if (window.top && window.top !== window) topUrl = window.top.location.href
    } catch {
      topUrl = document.referrer || url
    }
    return { url, topUrl }
  }

  function connect() {
    port = chrome.runtime.connect({ name: 'codeshare' })
    port.onDisconnect.addListener(() => {
      port = null
      window.setTimeout(connect, 400)
    })
    if (pending) post(pending)
  }

  function post(message: NonNullable<typeof pending>) {
    pending = message
    try {
      port?.postMessage({ type: 'buffer', ...message })
    } catch {
      port = null
    }
  }

  function offset(value: unknown) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
  }

  function color(value: unknown) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#3794ff'
  }

  function label(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : 'Calidad'
  }

  function take(text: string, anchor: unknown, head: unknown, topLine: unknown, left: unknown) {
    if (Date.now() < suppressUntil) return
    const nextAnchor = offset(anchor)
    const nextHead = offset(head)
    const scroll = parseScroll({ topLine, left })
    const key = `${nextAnchor ?? ''}:${nextHead ?? ''}:${scroll?.topLine ?? ''}:${scroll?.left ?? ''}:${text}`
    if (key === lastSent) return
    lastSent = key
    post({
      ...pageUrls(),
      text,
      anchor: nextAnchor,
      head: nextHead,
      topLine: scroll?.topLine ?? null,
      left: scroll?.left ?? null,
    })
  }

  function writeBack(
    text: string,
    anchor: number | null,
    head: number | null,
    caretColor: string,
    name: string,
    topLine: number | null,
    left: number | null,
  ) {
    lastSent = `${anchor ?? ''}:${head ?? ''}:${topLine ?? ''}:${left ?? ''}:${text}`
    suppressUntil = Date.now() + 250
    const payload = { text, anchor, head, color: caretColor, name, topLine, left, at: Date.now() }
    document.documentElement.dataset.calidadCodeshareWrite = JSON.stringify(payload)
    window.postMessage({ source: 'calidad-codeshare-writer', type: 'write', ...payload }, window.location.origin)
  }

  window.addEventListener('message', (event: BufferEvent) => {
    if (event.origin !== location.origin) return
    if (event.data?.source !== 'calidad-codeshare-reader' || event.data.type !== 'buffer') return
    if (typeof event.data.text !== 'string') return
    take(event.data.text, event.data.anchor, event.data.head, event.data.topLine, event.data.left)
  })

  chrome.runtime.onMessage.addListener(
    (
      message: {
        type?: string
        text?: unknown
        anchor?: unknown
        head?: unknown
        color?: unknown
        name?: unknown
        topLine?: unknown
        left?: unknown
      },
      _sender,
      sendResponse,
    ) => {
      if (message?.type === 'ping') {
        sendResponse({ ok: true })
        return
      }
      if (message?.type !== 'write-buffer' || typeof message.text !== 'string') return
      const scroll = parseScroll({ topLine: message.topLine, left: message.left })
      writeBack(
        message.text,
        offset(message.anchor),
        offset(message.head),
        color(message.color),
        label(message.name),
        scroll?.topLine ?? null,
        scroll?.left ?? null,
      )
      sendResponse({ ok: true })
    },
  )

  window.setInterval(() => {
    const raw = document.documentElement.dataset.calidadCodeshare
    if (!raw) return
    try {
      const parsed = JSON.parse(raw) as { text?: unknown; anchor?: unknown; head?: unknown; topLine?: unknown; left?: unknown }
      if (typeof parsed.text === 'string') take(parsed.text, parsed.anchor, parsed.head, parsed.topLine, parsed.left)
    } catch {
      // The page has not published a buffer yet.
    }
  }, 200)

  connect()
}
