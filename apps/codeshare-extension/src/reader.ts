const source = 'calidad-codeshare-reader'
const writer = 'calidad-codeshare-writer'

export {}

type Snapshot = {
  text: string
  anchor: number | null
  head: number | null
  topLine: number | null
  left: number | null
}

let lastKey = ''
let lastScrollKey = ''
let timer = 0
let suppressUntil = 0
let lastLocalEdit = 0
let lastLocalScroll = 0
let lastPublishedText = ''
let remoteSelection: CodeMirrorMarker | null = null
let remoteCaret: CodeMirrorMarker | null = null
let lastRemote: {
  text: string
  anchor: number | null
  head: number | null
  color: string
  name: string
  topLine: number | null
  left: number | null
} | null = null
const readyAt = Date.now() + 600
const defaultColor = '#3794ff'
const typingWindowMs = 600
const scrollGuardMs = 220

function sameText(left: string, right: string) {
  return left.replace(/\r\n/g, '\n').replace(/\r/g, '\n') === right.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function publish(snapshot: Snapshot) {
  if (Date.now() < readyAt || Date.now() < suppressUntil) return
  const key = `${snapshot.anchor ?? ''}:${snapshot.head ?? ''}:${snapshot.topLine ?? ''}:${snapshot.left ?? ''}:${snapshot.text}`
  if (key === lastKey) return
  if (!sameText(snapshot.text, lastPublishedText)) lastLocalEdit = Date.now()
  lastPublishedText = snapshot.text
  lastKey = key
  const payload = {
    text: snapshot.text,
    anchor: snapshot.anchor,
    head: snapshot.head,
    topLine: snapshot.topLine,
    left: snapshot.left,
  }
  document.documentElement.dataset.calidadCodeshare = JSON.stringify(payload)
  window.postMessage({ source, type: 'buffer', ...payload }, window.location.origin)
}

function schedule(snapshot: Snapshot) {
  if (timer) window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = 0
    publish(snapshot)
  }, 40)
}

function applyWrite(
  text: string,
  anchor: number | null,
  head: number | null,
  color = defaultColor,
  name = 'Calidad',
  topLine: number | null = null,
  left: number | null = null,
) {
  lastRemote = { text, anchor, head, color, name, topLine, left }
  const typing = Date.now() - lastLocalEdit < typingWindowMs
  if (typing) {
    const editor = bestCodeMirror5()
    if (editor) paintRemoteCaret(editor, editor.getValue(), anchor, head, color, name)
    return true
  }
  suppressUntil = Date.now() + 350
  lastKey = `${anchor ?? ''}:${head ?? ''}:${topLine ?? ''}:${left ?? ''}:${text}`
  if (topLine !== null) lastScrollKey = `${topLine}:${left ?? 0}`
  if (
    writeCodeMirror5(text, anchor, head, color, name, topLine, left) ||
    writeCodeMirror6(text, anchor, head, topLine, left) ||
    writeAce(text, anchor, head) ||
    writeMonaco(text, anchor, head, topLine, left) ||
    writeVisibleTextarea(text, anchor, head)
  ) {
    document.documentElement.dataset.calidadCodeshare = JSON.stringify({ text, anchor, head, topLine, left })
    return true
  }
  return false
}

function read() {
  const cm5 = readCodeMirror5()
  if (cm5) return cm5
  const cm6 = readCodeMirror6()
  if (cm6) return cm6
  const ace = readAce()
  if (ace) return ace
  const monaco = readMonaco()
  if (monaco) return monaco
  return readVisibleTextarea()
}

function readCodeMirror5(): Snapshot | null {
  const editor = bestCodeMirror5()
  if (!editor) return null
  bindCodeMirrorScroll(editor)
  const text = editor.getValue()
  const anchor = editor.indexFromPos(editor.getCursor('anchor'))
  const head = editor.indexFromPos(editor.getCursor('head'))
  const scroll = readCodeMirror5Scroll(editor)
  return { text, anchor, head, topLine: scroll.topLine, left: scroll.left }
}

function readCodeMirror5Scroll(editor: CodeMirrorEditor) {
  if (typeof editor.getScrollInfo !== 'function' || typeof editor.lineAtHeight !== 'function') {
    return { topLine: null as number | null, left: null as number | null }
  }
  const info = editor.getScrollInfo()
  const line = editor.lineAtHeight(info.top, 'local')
  return {
    topLine: Number.isInteger(line) && line >= 0 ? line + 1 : null,
    left: Number.isFinite(info.left) ? Math.max(0, Math.round(info.left)) : null,
  }
}

function applyCodeMirror5Scroll(editor: CodeMirrorEditor, topLine: number | null, left: number | null) {
  if (topLine === null) return
  if (Date.now() - lastLocalScroll < scrollGuardMs) return
  if (typeof editor.heightAtLine !== 'function' || typeof editor.scrollTo !== 'function') return
  const key = `${topLine}:${left ?? 0}`
  if (key === lastScrollKey) {
    const current = readCodeMirror5Scroll(editor)
    if (current.topLine === topLine && (left === null || current.left === left)) return
  }
  lastScrollKey = key
  suppressUntil = Date.now() + 350
  const line = Math.max(0, topLine - 1)
  const y = editor.heightAtLine(line, 'local')
  const x = left ?? 0
  editor.scrollTo(x, y)
}

function writeCodeMirror5(
  text: string,
  anchor: number | null,
  head: number | null,
  color: string,
  name: string,
  topLine: number | null,
  left: number | null,
) {
  const editor = bestCodeMirror5()
  if (!editor || typeof editor.setValue !== 'function' || typeof editor.posFromIndex !== 'function') return false
  const current = editor.getValue()
  if (!sameText(current, text)) {
    const localAnchor = editor.indexFromPos(editor.getCursor('anchor'))
    const localHead = editor.indexFromPos(editor.getCursor('head'))
    editor.setValue(text)
    const nextAnchor = Math.max(0, Math.min(localAnchor, text.length))
    const nextHead = Math.max(0, Math.min(localHead, text.length))
    if (typeof editor.setSelection === 'function') {
      editor.setSelection(editor.posFromIndex(nextAnchor), editor.posFromIndex(nextHead))
    } else if (typeof editor.setCursor === 'function') {
      editor.setCursor(editor.posFromIndex(nextHead))
    }
  }
  applyCodeMirror5Scroll(editor, topLine, left)
  paintRemoteCaret(editor, text, anchor, head, color, name)
  return true
}

function paintRemoteCaret(
  editor: CodeMirrorEditor,
  text: string,
  anchor: number | null,
  head: number | null,
  color: string,
  name: string,
) {
  clearRemoteCaret()
  ensureRemoteStyles(color)
  if (anchor === null || head === null || typeof editor.posFromIndex !== 'function') return
  const length = text.length
  const start = Math.max(0, Math.min(anchor, head, length))
  const end = Math.max(0, Math.min(Math.max(anchor, head), length))
  const tip = Math.max(0, Math.min(head, length))
  if (start !== end && typeof editor.markText === 'function') {
    remoteSelection = editor.markText(editor.posFromIndex(start), editor.posFromIndex(end), {
      className: 'calidad-remote-selection',
      css: `background-color: ${color}66`,
      inclusiveLeft: false,
      inclusiveRight: false,
    })
  }
  if (typeof editor.setBookmark === 'function') {
    const widget = document.createElement('span')
    widget.className = 'calidad-remote-caret'
    widget.title = name
    widget.style.setProperty('--calidad-caret', color)
    const label = document.createElement('span')
    label.className = 'calidad-remote-label'
    label.textContent = name
    label.style.background = color
    widget.append(label)
    remoteCaret = editor.setBookmark(editor.posFromIndex(tip), { widget, insertLeft: true })
  }
}

function clearRemoteCaret() {
  remoteSelection?.clear()
  remoteCaret?.clear()
  remoteSelection = null
  remoteCaret = null
}

function ensureRemoteStyles(color: string) {
  let style = document.getElementById('calidad-remote-caret-style') as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = 'calidad-remote-caret-style'
    document.head.append(style)
  }
  style.textContent = `
    .calidad-remote-selection { background-color: ${color}66 !important; }
    .CodeMirror-line .calidad-remote-selection { background-color: ${color}66 !important; }
    .calidad-remote-caret {
      border-left: 2px solid var(--calidad-caret, ${color});
      margin-left: -1px;
      height: 1.15em;
      display: inline-block;
      vertical-align: text-bottom;
      position: relative;
      z-index: 5;
    }
    .calidad-remote-label {
      position: absolute;
      top: -1.35em;
      left: -1px;
      color: #fff;
      font: 10px/1.2 Segoe UI, sans-serif;
      padding: 1px 4px;
      border-radius: 2px;
      white-space: nowrap;
      pointer-events: none;
      z-index: 6;
    }
  `
}

function bestCodeMirror5() {
  let best: { editor: CodeMirrorEditor; area: number } | null = null
  for (const wrapper of document.querySelectorAll<HTMLElement>('.CodeMirror')) {
    const editor = (wrapper as HTMLElement & { CodeMirror?: CodeMirrorEditor }).CodeMirror
    if (!editor || typeof editor.getValue !== 'function') continue
    const area = wrapper.clientWidth * wrapper.clientHeight
    if (!best || area > best.area) best = { editor, area }
  }
  return best?.editor ?? null
}

function readCodeMirror6(): Snapshot | null {
  const view = bestCodeMirror6()
  if (!view) return null
  const text = view.state.doc.toString()
  const range = view.state.selection?.main
  return {
    text,
    anchor: typeof range?.anchor === 'number' ? range.anchor : null,
    head: typeof range?.head === 'number' ? range.head : null,
    topLine: null,
    left: typeof view.scrollDOM?.scrollLeft === 'number' ? Math.max(0, Math.round(view.scrollDOM.scrollLeft)) : null,
  }
}

function writeCodeMirror6(text: string, anchor: number | null, head: number | null, _topLine: number | null, left: number | null) {
  const view = bestCodeMirror6()
  if (!view?.dispatch || !view.state?.doc) return false
  const current = view.state.doc.toString()
  const selection =
    anchor !== null && head !== null
      ? { anchor: Math.min(anchor, text.length), head: Math.min(head, text.length) }
      : head !== null
        ? { anchor: Math.min(head, text.length), head: Math.min(head, text.length) }
        : undefined
  if (current === text) {
    if (selection) view.dispatch({ selection })
  } else {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection,
    })
  }
  if (left !== null && view.scrollDOM && Date.now() - lastLocalScroll >= scrollGuardMs) {
    view.scrollDOM.scrollLeft = left
  }
  return true
}

function bestCodeMirror6() {
  let best: { view: CodeMirror6View; area: number } | null = null
  for (const root of document.querySelectorAll<HTMLElement>('.cm-editor')) {
    const view = editorViewFromDom(root)
    if (!view) continue
    const area = root.clientWidth * root.clientHeight
    if (!best || area > best.area) best = { view, area }
  }
  return best?.view ?? null
}

function editorViewFromDom(root: HTMLElement) {
  const content = root.querySelector<HTMLElement>('.cm-content') ?? root
  const marked = (element: HTMLElement) => (element as HTMLElement & { cmView?: unknown }).cmView
  const seeds = [marked(content), marked(root)]
  const queue: unknown[] = []
  for (const seed of seeds) if (seed) queue.push(seed)
  const seen = new Set<unknown>()
  while (queue.length > 0 && seen.size < 40) {
    const value = queue.shift()
    if (!value || typeof value !== 'object' || seen.has(value)) continue
    seen.add(value)
    const record = value as {
      state?: { doc?: { toString?: () => string; length?: number }; selection?: { main?: { anchor?: number; head?: number } } }
      dispatch?: (transaction: { changes: { from: number; to: number; insert: string } }) => void
      view?: unknown
      root?: unknown
      editor?: unknown
      parent?: unknown
    }
    if (record.state?.doc && typeof record.state.doc.toString === 'function' && typeof record.dispatch === 'function') {
      return record as CodeMirror6View
    }
    if (record.view) queue.push(record.view)
    if (record.root) queue.push(record.root)
    if (record.editor) queue.push(record.editor)
    if (record.parent) queue.push(record.parent)
  }
  return null
}

function readAce(): Snapshot | null {
  const editor = bestAce()
  if (!editor) return null
  const text = editor.getValue()
  const documentSession = editor.session
  const cursor = editor.getCursorPosition?.()
  const range = editor.getSelectionRange?.()
  const head = cursor && documentSession?.positionToIndex ? documentSession.positionToIndex(cursor) : null
  const anchor = range?.start && documentSession?.positionToIndex ? documentSession.positionToIndex(range.start) : head
  return { text, anchor, head, topLine: null, left: null }
}

function writeAce(text: string, anchor: number | null, head: number | null) {
  const editor = bestAce()
  if (!editor || typeof editor.setValue !== 'function') return false
  if (editor.getValue() !== text) editor.setValue(text, -1)
  const index = head ?? anchor
  if (index !== null && editor.session?.indexToPosition && editor.moveCursorToPosition) {
    editor.moveCursorToPosition(editor.session.indexToPosition(index))
  }
  return true
}

function bestAce() {
  const element = document.querySelector<HTMLElement>('.ace_editor')
  const editor = (element as (HTMLElement & { env?: { editor?: AceEditor } }) | null)?.env?.editor
  if (!editor || typeof editor.getValue !== 'function') return null
  return editor
}

function readMonaco(): Snapshot | null {
  const pair = bestMonaco()
  if (!pair) return null
  const { editor, model } = pair
  const text = model.getValue()
  const topLine = editor.getVisibleRanges?.()?.[0]?.startLineNumber ?? null
  const left = typeof editor.getScrollLeft === 'function' ? Math.max(0, Math.round(editor.getScrollLeft())) : null
  const selection = editor.getSelection()
  if (!selection) return { text, anchor: null, head: null, topLine, left }
  const start = model.getOffsetAt(selection.getStartPosition())
  const end = model.getOffsetAt(selection.getEndPosition())
  const backward = selection.getDirection?.() === 1 || selection.getDirection?.() === 'RTL'
  return { text, anchor: backward ? end : start, head: backward ? start : end, topLine, left }
}

function writeMonaco(text: string, anchor: number | null, head: number | null, topLine: number | null, left: number | null) {
  const pair = bestMonaco()
  if (!pair) return false
  if (pair.model.getValue() !== text) pair.model.setValue(text)
  if (anchor !== null && head !== null && pair.editor.setSelection && pair.model.getPositionAt) {
    const start = pair.model.getPositionAt(Math.min(anchor, head))
    const end = pair.model.getPositionAt(Math.max(anchor, head))
    pair.editor.setSelection({
      startLineNumber: start.lineNumber,
      startColumn: start.column,
      endLineNumber: end.lineNumber,
      endColumn: end.column,
    })
  }
  if (topLine !== null && Date.now() - lastLocalScroll >= scrollGuardMs && pair.editor.revealLineNearTop) {
    pair.editor.revealLineNearTop(topLine)
    if (left !== null && pair.editor.setScrollLeft) pair.editor.setScrollLeft(left)
  }
  return true
}

function bestMonaco() {
  const monaco = (window as Window & { monaco?: MonacoGlobal }).monaco
  if (!monaco?.editor || typeof monaco.editor.getEditors !== 'function') return null
  const editors = monaco.editor.getEditors()
  const editor = editors.find((item) => item.getModel())
  const model = editor?.getModel()
  if (!editor || !model) return null
  return { editor, model }
}

function readVisibleTextarea(): Snapshot | null {
  const textarea = bestTextarea()
  if (!textarea) return null
  return { text: textarea.value, anchor: textarea.selectionStart, head: textarea.selectionEnd, topLine: null, left: null }
}

function writeVisibleTextarea(text: string, anchor: number | null, head: number | null) {
  const textarea = bestTextarea()
  if (!textarea) return false
  if (textarea.value !== text) {
    textarea.value = text
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (anchor !== null && head !== null) {
    textarea.setSelectionRange(Math.min(anchor, text.length), Math.min(head, text.length))
  } else if (head !== null) {
    textarea.setSelectionRange(Math.min(head, text.length), Math.min(head, text.length))
  }
  return true
}

function bestTextarea() {
  if (document.querySelector('.CodeMirror, .cm-editor, .ace_editor, .monaco-editor')) return null
  let best: HTMLTextAreaElement | null = null
  let area = 0
  for (const textarea of document.querySelectorAll('textarea')) {
    const box = textarea.getBoundingClientRect()
    const size = box.width * box.height
    if (box.width < 200 || box.height < 100 || size <= area) continue
    best = textarea
    area = size
  }
  return best
}

function tick() {
  try {
    refreshRemotePaint()
    const snapshot = read()
    if (snapshot) {
      noteLocalScroll(snapshot)
      schedule(snapshot)
    }
  } catch {
    // The editor is still starting.
  }
}

function noteLocalScroll(snapshot: Snapshot) {
  if (snapshot.topLine === null) return
  const key = `${snapshot.topLine}:${snapshot.left ?? 0}`
  if (key === lastScrollKey) return
  lastScrollKey = key
  if (Date.now() >= suppressUntil) lastLocalScroll = Date.now()
}

function bindCodeMirrorScroll(editor: CodeMirrorEditor) {
  if (typeof editor.on !== 'function' || (editor as CodeMirrorEditor & { __calidadScrollBound?: boolean }).__calidadScrollBound) {
    return
  }
  ;(editor as CodeMirrorEditor & { __calidadScrollBound?: boolean }).__calidadScrollBound = true
  editor.on('scroll', () => {
    if (Date.now() < suppressUntil) return
    lastLocalScroll = Date.now()
  })
}

function refreshRemotePaint() {
  if (!lastRemote) return
  const editor = bestCodeMirror5()
  if (!editor) return
  const hasRange = lastRemote.anchor !== null && lastRemote.head !== null && lastRemote.anchor !== lastRemote.head
  const missingCaret = !document.querySelector('.calidad-remote-caret')
  const missingRange = hasRange && !document.querySelector('.calidad-remote-selection')
  if (!missingCaret && !missingRange) return
  paintRemoteCaret(editor, editor.getValue(), lastRemote.anchor, lastRemote.head, lastRemote.color, lastRemote.name)
}

window.addEventListener('message', (event: MessageEvent<{
  source?: string
  type?: string
  text?: unknown
  anchor?: unknown
  head?: unknown
  color?: unknown
  name?: unknown
  topLine?: unknown
  left?: unknown
}>) => {
  if (event.origin !== location.origin) return
  if (event.data?.source !== writer || event.data.type !== 'write') return
  if (typeof event.data.text !== 'string') return
  const anchor = typeof event.data.anchor === 'number' && Number.isInteger(event.data.anchor) ? event.data.anchor : null
  const head = typeof event.data.head === 'number' && Number.isInteger(event.data.head) ? event.data.head : null
  const color = typeof event.data.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(event.data.color) ? event.data.color : defaultColor
  const name = typeof event.data.name === 'string' && event.data.name.trim() ? event.data.name.trim().slice(0, 40) : 'Calidad'
  const topLine = typeof event.data.topLine === 'number' && Number.isInteger(event.data.topLine) && event.data.topLine >= 1 ? event.data.topLine : null
  const left = typeof event.data.left === 'number' && Number.isFinite(event.data.left) ? Math.max(0, Math.round(event.data.left)) : null
  applyWrite(event.data.text, anchor, head, color, name, topLine, left)
})

window.setInterval(() => {
  const raw = document.documentElement.dataset.calidadCodeshareWrite
  if (!raw) return
  try {
    const parsed = JSON.parse(raw) as {
      text?: unknown
      anchor?: unknown
      head?: unknown
      color?: unknown
      name?: unknown
      topLine?: unknown
      left?: unknown
    }
    if (typeof parsed.text !== 'string') return
    delete document.documentElement.dataset.calidadCodeshareWrite
    const anchor = typeof parsed.anchor === 'number' && Number.isInteger(parsed.anchor) ? parsed.anchor : null
    const head = typeof parsed.head === 'number' && Number.isInteger(parsed.head) ? parsed.head : null
    const color = typeof parsed.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.color) ? parsed.color : defaultColor
    const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 40) : 'Calidad'
    const topLine = typeof parsed.topLine === 'number' && Number.isInteger(parsed.topLine) && parsed.topLine >= 1 ? parsed.topLine : null
    const left = typeof parsed.left === 'number' && Number.isFinite(parsed.left) ? Math.max(0, Math.round(parsed.left)) : null
    applyWrite(parsed.text, anchor, head, color, name, topLine, left)
  } catch {
    delete document.documentElement.dataset.calidadCodeshareWrite
  }
}, 100)

window.setInterval(tick, 200)
tick()

type CodeMirrorMarker = { clear: () => void }

type CodeMirrorEditor = {
  getValue: () => string
  setValue?: (value: string) => void
  getCursor: (which: 'anchor' | 'head') => { line: number; ch: number }
  setCursor?: (position: { line: number; ch: number }) => void
  setSelection?: (anchor: { line: number; ch: number }, head: { line: number; ch: number }) => void
  indexFromPos: (position: { line: number; ch: number }) => number
  posFromIndex?: (index: number) => { line: number; ch: number }
  getScrollInfo?: () => { left: number; top: number }
  lineAtHeight?: (height: number, mode: 'local') => number
  heightAtLine?: (line: number, mode: 'local') => number
  scrollTo?: (x: number, y: number) => void
  on?: (event: 'scroll', handler: () => void) => void
  markText?: (
    from: { line: number; ch: number },
    to: { line: number; ch: number },
    options: { className: string; css?: string; inclusiveLeft?: boolean; inclusiveRight?: boolean },
  ) => CodeMirrorMarker
  setBookmark?: (
    position: { line: number; ch: number },
    options: { widget: HTMLElement; insertLeft?: boolean },
  ) => CodeMirrorMarker
}

type CodeMirror6View = {
  state: {
    doc: { toString: () => string; length: number }
    selection?: { main?: { anchor?: number; head?: number } }
  }
  dispatch: (transaction: {
    changes?: { from: number; to: number; insert: string }
    selection?: { anchor: number; head: number }
  }) => void
  scrollDOM?: { scrollLeft: number }
}

type AceEditor = {
  getValue: () => string
  setValue?: (value: string, cursorPos?: number) => void
  getCursorPosition?: () => { row: number; column: number }
  getSelectionRange?: () => { start: { row: number; column: number } }
  moveCursorToPosition?: (position: { row: number; column: number }) => void
  session?: {
    positionToIndex?: (position: { row: number; column: number }) => number
    indexToPosition?: (index: number) => { row: number; column: number }
  }
}

type MonacoGlobal = {
  editor: {
    getEditors: () => Array<{
      getModel: () => {
        getValue: () => string
        setValue: (value: string) => void
        getOffsetAt: (position: { lineNumber: number; column: number }) => number
        getPositionAt: (offset: number) => { lineNumber: number; column: number }
      } | null
      getSelection: () => {
        getStartPosition: () => { lineNumber: number; column: number }
        getEndPosition: () => { lineNumber: number; column: number }
        getDirection?: () => number | string
      } | null
      setSelection?: (selection: {
        startLineNumber: number
        startColumn: number
        endLineNumber: number
        endColumn: number
      }) => void
      getVisibleRanges?: () => Array<{ startLineNumber: number }>
      getScrollLeft?: () => number
      setScrollLeft?: (left: number) => void
      revealLineNearTop?: (lineNumber: number) => void
    }>
  }
}
