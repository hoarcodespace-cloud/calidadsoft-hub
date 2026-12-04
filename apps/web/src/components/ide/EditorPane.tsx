'use client'

import { languageForEditor } from '@calidad/shared'
import type { OnMount } from '@monaco-editor/react'
import dynamic from 'next/dynamic'

const Editor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <div className="p-4 text-sm text-[#8a8a8a]">Loading editor…</div>,
})
import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react'
import type { CollabSession, FileDto, Peer, Problem } from '@/lib/types'
import { ExplanationMedia } from './ChatGptPanel'

export type EditorSettings = {
  fontSize: number
  tabSize: number
  wordWrap: boolean
  minimap: boolean
  autocomplete: boolean
}

export const defaultEditorSettings: EditorSettings = {
  fontSize: 14,
  tabSize: 2,
  wordWrap: false,
  minimap: false,
  autocomplete: false,
}

type Props = {
  projectId: string
  file: FileDto | null
  files: FileDto[]
  tabs: string[]
  readOnly: boolean
  settings: EditorSettings
  session: CollabSession | null
  onSettings: (settings: EditorSettings) => void
  onActivate: (fileId: string) => void
  onClose: (fileId: string) => void
  onNewFile?: () => void
  onChange: (fileId: string, content: string) => void
  onProblems: (problems: Problem[]) => void
  onLive: (live: boolean) => void
  onPeers: (peers: Peer[]) => void
  highlightLines?: number[]
  explanations?: Record<number, string>
  inject?: { fileId: string; content: string; nonce: number } | null
}

export function EditorPane({
  projectId,
  file,
  files,
  tabs,
  readOnly,
  settings,
  session,
  onSettings,
  onActivate,
  onClose,
  onNewFile,
  onChange,
  onProblems,
  onLive,
  onPeers,
  highlightLines = [],
  explanations = {},
  inject = null,
}: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  void files
  void tabs
  void onActivate
  void onClose
  void onNewFile

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#1e1e1e]">
      <div className="flex items-center justify-end bg-[#252526]">
        <button className="px-3 py-1.5 text-xs text-[#cccccc] hover:bg-[#3c3c3c]" onClick={() => setSettingsOpen((open) => !open)}>
          Settings
        </button>
      </div>
      {settingsOpen && (
        <div className="flex flex-wrap items-center gap-4 border-b border-[#3c3c3c] bg-[#252526] px-3 py-2 text-xs">
          <label className="flex items-center gap-2">
            Font
            <input
              type="number"
              min={12}
              max={22}
              value={settings.fontSize}
              onChange={(event) => onSettings({ ...settings, fontSize: Number(event.target.value) })}
              className="w-14 rounded bg-[#3c3c3c] px-1 py-0.5"
            />
          </label>
          <label className="flex items-center gap-2">
            Tab
            <input
              type="number"
              min={1}
              max={8}
              value={settings.tabSize}
              onChange={(event) => onSettings({ ...settings, tabSize: Number(event.target.value) })}
              className="w-14 rounded bg-[#3c3c3c] px-1 py-0.5"
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.wordWrap} onChange={(event) => onSettings({ ...settings, wordWrap: event.target.checked })} />
            Word wrap
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.minimap} onChange={(event) => onSettings({ ...settings, minimap: event.target.checked })} />
            Minimap
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.autocomplete}
              onChange={(event) => onSettings({ ...settings, autocomplete: event.target.checked })}
            />
            Autocomplete
          </label>
        </div>
      )}
      {file ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {isImageFile(file) ? (
            <ImageSurface file={file} readOnly={readOnly} onChange={onChange} />
          ) : (
            <CodeSurface
              key={file.id}
              projectId={projectId}
              file={file}
              readOnly={readOnly}
              settings={settings}
              session={session}
              highlightLines={highlightLines}
              explanations={explanations}
              inject={inject?.fileId === file.id ? inject : null}
              onChange={onChange}
              onProblems={onProblems}
              onLive={onLive}
              onPeers={onPeers}
            />
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-sm text-[#8a8a8a]">No file is open.</div>
      )}
    </div>
  )
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i

function isImageFile(file: FileDto) {
  if (IMAGE_EXT.test(file.name) || IMAGE_EXT.test(file.path)) return true
  const content = file.content.trim()
  return content.startsWith('data:image/') || /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp|svg|ico)(\?|$)/i.test(content)
}

function imageSrc(content: string) {
  const trimmed = content.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('data:image/') || /^https?:\/\//i.test(trimmed)) return trimmed
  if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed) && trimmed.length > 64) return `data:image/png;base64,${trimmed.replace(/\s+/g, '')}`
  return null
}

function imagesStorageKey(projectId: string, fileId: string) {
  return `calidad.editor.line-images.${projectId}.${fileId}`
}

type LineImage = { id: string; line: number; src: string }
type PendingLineImage = { id: string; line: number; previewUrl: string }

/** Keep collab payloads usable for invited peers (~400KB decoded). */
const MAX_LINE_IMAGE_CHARS = 550_000

function loadLineImages(key: string): LineImage[] {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is LineImage => {
        if (!item || typeof item !== 'object') return false
        const row = item as LineImage
        return typeof row.id === 'string' && typeof row.line === 'number' && typeof row.src === 'string' && row.src.startsWith('data:image/')
      })
      .slice(0, 30)
  } catch {
    return []
  }
}

function saveLineImages(key: string, images: LineImage[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(images.slice(0, 30)))
  } catch {
    // quota — ignore
  }
}

function newImageId() {
  try {
    return crypto.randomUUID()
  } catch {
    return `img-${Date.now()}-${Math.random().toString(16).slice(2)}`
  }
}

function parseLineImageEntry(id: string, value: unknown): LineImage | null {
  try {
    const raw = typeof value === 'string' ? JSON.parse(value) : value
    if (!raw || typeof raw !== 'object') return null
    const row = raw as { line?: unknown; src?: unknown }
    if (typeof row.line !== 'number' || !Number.isFinite(row.line) || row.line < 1) return null
    if (typeof row.src !== 'string' || !row.src.startsWith('data:image/')) return null
    return { id, line: Math.floor(row.line), src: row.src }
  } catch {
    return null
  }
}

function lineImagesFromMap(map: { forEach: (fn: (value: unknown, key: string) => void) => void }): LineImage[] {
  const next: LineImage[] = []
  map.forEach((value, id) => {
    const item = parseLineImageEntry(id, value)
    if (item) next.push(item)
  })
  return next.sort((left, right) => left.line - right.line || left.id.localeCompare(right.id)).slice(0, 30)
}

async function compressImageForShare(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob)
  try {
    let width = bitmap.width
    let height = bitmap.height
    const maxSide = 1280
    const scale = Math.min(1, maxSide / Math.max(width, height, 1))
    width = Math.max(1, Math.round(width * scale))
    height = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not prepare that image.')

    let quality = 0.84
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = width
      canvas.height = height
      ctx.fillStyle = '#1e1e1e'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bitmap, 0, 0, width, height)
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= MAX_LINE_IMAGE_CHARS) return dataUrl
      quality = Math.max(0.45, quality - 0.12)
      width = Math.max(160, Math.round(width * 0.78))
      height = Math.max(160, Math.round(height * 0.78))
    }
    throw new Error('That image is still too large after compression.')
  } finally {
    bitmap.close()
  }
}

function ensureLineImageStyle() {
  let style = document.getElementById('calidad-line-image-style')
  if (!style) {
    style = document.createElement('style')
    style.id = 'calidad-line-image-style'
    document.head.appendChild(style)
  }
  style.textContent = [
    '@keyframes calidad-spin{to{transform:rotate(360deg)}}',
    '.calidad-line-image-spinner{width:22px;height:22px;border:2px solid #3c3c3c;border-top-color:#0e639c;border-radius:50%;animation:calidad-spin .8s linear infinite}',
    '.monaco-editor .view-zones .calidad-line-image-zone{pointer-events:auto !important;user-select:none !important;-webkit-user-select:none !important}',
    '.monaco-editor .view-zones .calidad-line-image-zone img{pointer-events:none !important}',
    '.monaco-editor .view-zones .calidad-line-image-zone button{pointer-events:auto !important;cursor:pointer !important}',
    '.calidad-line-image-preview-btn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2;border:0;border-radius:4px;padding:6px 14px;background:rgba(14,99,156,.95);color:#fff;font:12px Consolas,monospace;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.45)}',
    '.calidad-line-image-preview-btn:hover{background:#1177bb}',
  ].join('')
}

function openImagePreview(src: string) {
  const existing = document.getElementById('calidad-image-preview')
  existing?.remove()

  const backdrop = document.createElement('div')
  backdrop.id = 'calidad-image-preview'
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-label', 'Image preview')
  backdrop.style.cssText =
    'position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(0,0,0,.88);padding:24px;cursor:zoom-out;'

  const img = document.createElement('img')
  img.src = src
  img.alt = 'Image preview'
  img.style.cssText =
    'max-width:min(1100px,96vw);max-height:min(900px,88vh);object-fit:contain;border-radius:6px;box-shadow:0 16px 48px rgba(0,0,0,.55);background:#111;cursor:default;'

  const hint = document.createElement('div')
  hint.textContent = 'Click anywhere or press Esc to close'
  hint.style.cssText = 'color:#bbbbbb;font:12px Consolas,monospace;'

  const close = () => {
    window.removeEventListener('keydown', onKey, true)
    backdrop.remove()
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  // Use click (not mousedown) so opening from an image click does not instantly close.
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target === hint) close()
  })
  img.addEventListener('click', (event) => event.stopPropagation())
  window.addEventListener('keydown', onKey, true)
  backdrop.appendChild(img)
  backdrop.appendChild(hint)
  document.body.appendChild(backdrop)
}

function createPreviewButton(src: string) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'calidad-line-image-preview-btn'
  btn.textContent = 'Preview'
  btn.title = 'Preview image'
  btn.setAttribute('aria-label', 'Preview image')
  const open = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
    openImagePreview(src)
  }
  btn.addEventListener('mousedown', open, true)
  btn.addEventListener('click', open, true)
  return btn
}

function ImageSurface({
  file,
  readOnly,
  onChange,
}: {
  file: FileDto
  readOnly: boolean
  onChange: (fileId: string, content: string) => void
}) {
  const src = imageSrc(file.content)

  async function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (readOnly) return
    const items = event.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (!item.type.startsWith('image/')) continue
      event.preventDefault()
      const blob = item.getAsFile()
      if (!blob) return
      const dataUrl = await readFileAsDataUrl(blob)
      onChange(file.id, dataUrl)
      return
    }
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const blob = event.target.files?.[0]
    event.target.value = ''
    if (!blob || readOnly) return
    const dataUrl = await readFileAsDataUrl(blob)
    onChange(file.id, dataUrl)
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col items-center justify-center gap-3 overflow-auto bg-[#1e1e1e] p-4"
      onPaste={onPaste}
      tabIndex={0}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={file.name} className="max-h-full max-w-full object-contain" />
      ) : (
        <p className="text-sm text-[#8a8a8a]">
          {readOnly ? 'This image file is empty.' : 'Paste an image here, or choose a file below.'}
        </p>
      )}
      {!readOnly && (
        <label className="cursor-pointer rounded bg-[#0e639c] px-3 py-1.5 text-sm text-white hover:bg-[#1177bb]">
          Choose image
          <input type="file" accept="image/*" className="hidden" onChange={(event) => void onPick(event)} />
        </label>
      )}
    </div>
  )
}

function readFileAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read that image.'))
    reader.readAsDataURL(file)
  })
}

function CodeSurface({
  projectId,
  file,
  readOnly,
  settings,
  session,
  highlightLines,
  explanations,
  inject,
  onChange,
  onProblems,
  onLive,
  onPeers,
}: {
  projectId: string
  file: FileDto
  readOnly: boolean
  settings: EditorSettings
  session: CollabSession | null
  highlightLines: number[]
  explanations: Record<number, string>
  inject: { fileId: string; content: string; nonce: number } | null
  onChange: (fileId: string, content: string) => void
  onProblems: (problems: Problem[]) => void
  onLive: (live: boolean) => void
  onPeers: (peers: Peer[]) => void
}) {
  const [editor, setEditor] = useState<Parameters<OnMount>[0] | null>(null)
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null)
  const [language, setLanguage] = useState(() => languageForEditor(file.path, file.content))
  const [narrowScreen, setNarrowScreen] = useState(false)
  const highlightRef = useRef<string[]>([])
  const highlightKeyRef = useRef('')
  const [overlay, setOverlay] = useState<{ line: number; text: string; top: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const explanationsRef = useRef(explanations)
  explanationsRef.current = explanations
  const imagesKey = imagesStorageKey(projectId, file.id)
  const [lineImages, setLineImages] = useState<LineImage[]>(() => (typeof window === 'undefined' ? [] : loadLineImages(imagesKey)))
  const [pendingImages, setPendingImages] = useState<PendingLineImage[]>([])
  const zoneIdsRef = useRef<string[]>([])
  const lineImagesMapRef = useRef<{
    set: (key: string, value: string) => void
    delete: (key: string) => void
    size: number
    forEach: (fn: (value: unknown, key: string) => void) => void
    observe: (fn: () => void) => void
    unobserve: (fn: () => void) => void
  } | null>(null)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)')
    const sync = () => setNarrowScreen(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (lineImagesMapRef.current) return
    setPendingImages((current) => {
      for (const item of current) URL.revokeObjectURL(item.previewUrl)
      return []
    })
    setLineImages(loadLineImages(imagesKey))
  }, [imagesKey])

  function attachImageAtLine(src: string, line: number, id = newImageId()) {
    const payload = JSON.stringify({ line: Math.max(1, line), src })
    const map = lineImagesMapRef.current
    if (map) {
      map.set(id, payload)
      return
    }
    setLineImages((current) => {
      const next = [...current.filter((item) => item.id !== id), { id, line: Math.max(1, line), src }].slice(0, 30)
      saveLineImages(imagesKey, next)
      return next
    })
  }

  function removeLineImage(id: string) {
    const map = lineImagesMapRef.current
    if (map) {
      map.delete(id)
      return
    }
    setLineImages((current) => {
      const next = current.filter((item) => item.id !== id)
      saveLineImages(imagesKey, next)
      return next
    })
  }

  async function beginShareImage(blob: Blob, line: number) {
    const id = newImageId()
    const safeLine = Math.max(1, line)
    const previewUrl = URL.createObjectURL(blob)
    setPendingImages((current) => [...current, { id, line: safeLine, previewUrl }])
    try {
      const src = await compressImageForShare(blob)
      attachImageAtLine(src, safeLine, id)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'That image could not be shared.')
    } finally {
      setPendingImages((current) => {
        const next = current.filter((item) => item.id !== id)
        URL.revokeObjectURL(previewUrl)
        return next
      })
    }
  }

  useEffect(() => {
    if (readOnly) return
    function onPaste(event: globalThis.ClipboardEvent) {
      const items = event.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (!item.type.startsWith('image/')) continue
        event.preventDefault()
        event.stopPropagation()
        const blob = item.getAsFile()
        if (!blob) return
        const line = editor?.getPosition()?.lineNumber ?? 1
        void beginShareImage(blob, line)
        return
      }
    }
    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, imagesKey, editor])

  useEffect(() => {
    if (!editor) return
    ensureLineImageStyle()
    const IMAGE_ZONE_HEIGHT = 148
    editor.changeViewZones((accessor) => {
      for (const id of zoneIdsRef.current) accessor.removeZone(id)
      zoneIdsRef.current = []

      for (const item of pendingImages) {
        const root = document.createElement('div')
        root.className = 'calidad-line-image-zone'
        root.style.cssText =
          'box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:8px 12px 8px 48px;background:#1e1e1e;border-bottom:1px solid #3c3c3c;pointer-events:auto;user-select:none;'

        const frame = document.createElement('div')
        frame.style.cssText =
          'position:relative;display:inline-block;max-width:min(480px,70vw);max-height:128px;vertical-align:top;pointer-events:auto;'

        const img = document.createElement('img')
        img.src = item.previewUrl
        img.alt = 'Preparing image'
        img.draggable = false
        img.style.cssText =
          'display:block;max-height:128px;max-width:min(480px,70vw);object-fit:contain;border:1px solid #3c3c3c;border-radius:4px;background:#252526;opacity:.72;pointer-events:none;'

        const veil = document.createElement('div')
        veil.style.cssText =
          'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:rgba(0,0,0,.35);border-radius:4px;color:#fff;font:12px Consolas,monospace;pointer-events:none;'
        const spinner = document.createElement('div')
        spinner.className = 'calidad-line-image-spinner'
        spinner.setAttribute('aria-hidden', 'true')
        const label = document.createElement('span')
        label.textContent = 'Preparing…'
        veil.appendChild(spinner)
        veil.appendChild(label)

        frame.appendChild(img)
        frame.appendChild(veil)
        root.appendChild(frame)

        zoneIdsRef.current.push(
          accessor.addZone({
            afterLineNumber: item.line,
            heightInPx: IMAGE_ZONE_HEIGHT,
            domNode: root,
            suppressMouseDown: true,
          }),
        )
      }

      for (const item of lineImages) {
        const root = document.createElement('div')
        root.className = 'calidad-line-image calidad-line-image-zone'
        root.style.cssText =
          'box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:8px 12px 8px 48px;background:#1e1e1e;border-bottom:1px solid #3c3c3c;pointer-events:auto;user-select:none;'

        const frame = document.createElement('div')
        frame.style.cssText =
          'position:relative;display:inline-block;max-width:min(480px,70vw);max-height:128px;vertical-align:top;pointer-events:auto;'

        const img = document.createElement('img')
        img.src = item.src
        img.alt = `Image on line ${item.line}`
        img.draggable = false
        img.style.cssText =
          'display:block;max-height:128px;max-width:min(480px,70vw);object-fit:contain;border:1px solid #3c3c3c;border-radius:4px;background:#252526;pointer-events:none;'
        frame.appendChild(img)
        frame.appendChild(createPreviewButton(item.src))

        if (!readOnly) {
          const remove = document.createElement('button')
          remove.type = 'button'
          remove.textContent = '×'
          remove.title = 'Remove image'
          remove.setAttribute('aria-label', 'Remove image')
          remove.style.cssText =
            'position:absolute;top:4px;right:4px;z-index:3;border:0;background:rgba(0,0,0,.75);color:#fff;border-radius:4px;width:22px;height:22px;cursor:pointer;line-height:20px;padding:0;font-size:14px;pointer-events:auto;'
          remove.addEventListener(
            'mousedown',
            (event) => {
              event.preventDefault()
              event.stopPropagation()
              removeLineImage(item.id)
            },
            true,
          )
          remove.addEventListener(
            'click',
            (event) => {
              event.preventDefault()
              event.stopPropagation()
            },
            true,
          )
          frame.appendChild(remove)
        }

        root.appendChild(frame)

        const zoneId = accessor.addZone({
          afterLineNumber: item.line,
          heightInPx: IMAGE_ZONE_HEIGHT,
          domNode: root,
          suppressMouseDown: true,
        })
        zoneIdsRef.current.push(zoneId)
      }
    })
    return () => {
      if (!editor) return
      editor.changeViewZones((accessor) => {
        for (const id of zoneIdsRef.current) accessor.removeZone(id)
        zoneIdsRef.current = []
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, lineImages, pendingImages, readOnly])

  useEffect(() => {
    editor?.updateOptions({ readOnly })
  }, [editor, readOnly])

  useEffect(() => {
    if (!editor || !inject || inject.fileId !== file.id) return
    const model = editor.getModel()
    if (!model) return
    if (model.getValue() !== inject.content) {
      model.setValue(inject.content)
    }
  }, [editor, file.id, inject])

  useEffect(() => {
    if (!editor) return
    const monaco = monacoRef.current
    if (!monaco) return
    const lines = highlightLines.filter((line) => line >= 1)
    const key = lines.join(',')
    ensureHighlightStyle()
    highlightRef.current = editor.deltaDecorations(
      highlightRef.current,
      lines.map((line) => ({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'calidad-chatgpt-change',
          linesDecorationsClassName: 'calidad-chatgpt-change-gutter',
          overviewRuler: {
            color: '#cca700',
            position: monaco.editor.OverviewRulerLane.Center,
          },
        },
      })),
    )
    // Only jump once when the highlighted set changes — re-centering on every
    // parent re-render (new array identity) was fighting the user's scroll.
    if (lines.length > 0 && key !== highlightKeyRef.current) {
      highlightKeyRef.current = key
      editor.revealLineInCenter(lines[0]!)
    } else if (lines.length === 0) {
      highlightKeyRef.current = ''
    }
  }, [editor, highlightLines])

  useEffect(() => {
    if (!editor) return
    const syncOverlay = () => {
      const position = editor.getPosition()
      const line = position?.lineNumber
      const text = line ? explanationsRef.current[line] : undefined
      if (!line || !text) {
        setOverlay(null)
        return
      }
      const topForLine = editor.getTopForLineNumber(line)
      const scrollTop = editor.getScrollTop()
      const top = Math.max(8, topForLine - scrollTop + 28)
      setOverlay({ line, text, top })
    }
    syncOverlay()
    const cursorSub = editor.onDidChangeCursorPosition(() => syncOverlay())
    const scrollSub = editor.onDidScrollChange(() => syncOverlay())
    return () => {
      cursorSub.dispose()
      scrollSub.dispose()
    }
  }, [editor, explanations, highlightLines])

  useEffect(() => {
    onProblems([])
  }, [file.id, onProblems])

  useEffect(() => {
    const next = languageForEditor(file.path, file.content)
    setLanguage(next)
  }, [file.id, file.path, file.content])

  useEffect(() => {
    const model = editor?.getModel()
    const monaco = monacoRef.current
    if (!model || !monaco) return
    if (model.getLanguageId() !== language) {
      monaco.editor.setModelLanguage(model, language)
    }
  }, [editor, language])

  useEffect(() => {
    if (!editor) return
    const model = editor.getModel()
    if (!model) return
    let timer = 0
    const sniff = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = 0
        const next = languageForEditor(file.path, model.getValue())
        setLanguage((prev) => (prev === next ? prev : next))
      }, 150)
    }
    sniff()
    const sub = model.onDidChangeContent(() => sniff())
    return () => {
      if (timer) window.clearTimeout(timer)
      sub.dispose()
    }
  }, [editor, file.id, file.path])

  useEffect(() => {
    if (!editor || !session) return
    const model = editor.getModel()
    if (!model) return
    let cancelled = false
    let release = () => {}

    void (async () => {
      const Y = await import('yjs')
      const { WebsocketProvider } = await import('y-websocket')
      const { MonacoBinding } = await import('y-monaco')
      if (cancelled) return
      const doc = new Y.Doc()
      const provider = new WebsocketProvider(session.url, `${projectId}/${file.id}`, doc, {
        connect: false,
        params: { token: session.token },
      })
      provider.awareness.setLocalStateField('user', { name: session.name, color: session.color, device: session.device })
      let binding: InstanceType<typeof MonacoBinding> | null = null
      let cursorSub: { dispose: () => void } | null = null
      let scrollSub: { dispose: () => void } | null = null
      let preferredScrollPeer: number | null = null
      let lastLocalScroll = 0
      let suppressScrollPublishUntil = 0
      let lastPublishedScroll = ''
      let lastFollowedScroll = ''
      let lastSeenScrollByPeer = new Map<number, string>()
      let scrollPublishTimer = 0
      let applyScrollTimer = 0

      const scrollSnapshot = () => {
        const topLine = editor.getVisibleRanges()[0]?.startLineNumber ?? 1
        const top = Math.max(0, Math.round(editor.getScrollTop()))
        const left = Math.max(0, Math.round(editor.getScrollLeft()))
        return { topLine, top, left, key: `${top}:${left}` }
      }

      const parsePeerScroll = (value: unknown) => {
        if (!value || typeof value !== 'object') return null
        const row = value as { topLine?: unknown; top?: unknown; left?: unknown }
        const top =
          typeof row.top === 'number' && Number.isFinite(row.top) ? Math.max(0, Math.round(row.top)) : null
        const topLine =
          typeof row.topLine === 'number' && Number.isInteger(row.topLine) && row.topLine >= 1 ? row.topLine : null
        if (top === null && topLine === null) return null
        const left =
          typeof row.left === 'number' && Number.isFinite(row.left) ? Math.max(0, Math.round(row.left)) : 0
        return {
          top,
          topLine,
          left,
          key: top !== null ? `${top}:${left}` : `line:${topLine}:${left}`,
        }
      }

      const publishPeers = () => {
        const next: Peer[] = []
        provider.awareness.getStates().forEach((state, clientId) => {
          const user = state.user as { name?: unknown; color?: unknown; device?: unknown; source?: unknown } | undefined
          if (!user || typeof user.name !== 'string' || user.name.length === 0) return
          const color = typeof user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color) ? user.color : '#3794ff'
          const device = typeof user.device === 'string' && user.device.trim() ? user.device.trim().slice(0, 40) : 'This computer'
          const source = user.source === 'codeshare' ? 'codeshare' : undefined
          next.push({ clientId, name: user.name, color, device, self: clientId === doc.clientID, source })
        })
        onPeers(next)
        paintCursors(provider.awareness)
      }

      const publishScroll = () => {
        if (Date.now() < suppressScrollPublishUntil) return
        const next = scrollSnapshot()
        if (next.key === lastPublishedScroll) return
        // Only the focused Calidad window is the scroll driver (arrows, wheel, scrollbar).
        if (editor.hasTextFocus()) lastLocalScroll = Date.now()
        lastPublishedScroll = next.key
        provider.awareness.setLocalStateField('scroll', {
          topLine: next.topLine,
          top: next.top,
          left: next.left,
        })
      }

      const schedulePublishScroll = () => {
        if (scrollPublishTimer) window.clearTimeout(scrollPublishTimer)
        scrollPublishTimer = window.setTimeout(() => {
          scrollPublishTimer = 0
          publishScroll()
        }, 16)
      }

      const lockFollowedScroll = () => {
        const actual = scrollSnapshot()
        lastFollowedScroll = actual.key
        lastPublishedScroll = actual.key
      }

      const followRemoteScroll = () => {
        if (editor.hasTextFocus() && Date.now() - lastLocalScroll < 200) return
        const clientId = preferredScrollPeer
        if (clientId === null) return
        const peerScroll = parsePeerScroll(provider.awareness.getStates().get(clientId)?.scroll)
        if (!peerScroll) return
        if (peerScroll.key === lastFollowedScroll) return
        const current = scrollSnapshot()
        if (peerScroll.top !== null && Math.abs(current.top - peerScroll.top) <= 1 && current.left === peerScroll.left) {
          lastFollowedScroll = peerScroll.key
          lastPublishedScroll = current.key
          return
        }
        lastFollowedScroll = peerScroll.key
        suppressScrollPublishUntil = Date.now() + 400
        if (peerScroll.top !== null) {
          editor.setScrollTop(peerScroll.top)
        } else if (peerScroll.topLine !== null) {
          editor.revealLineNearTop(peerScroll.topLine)
        }
        editor.setScrollLeft(peerScroll.left)
        if (applyScrollTimer) window.clearTimeout(applyScrollTimer)
        applyScrollTimer = window.setTimeout(() => {
          applyScrollTimer = 0
          lockFollowedScroll()
          suppressScrollPublishUntil = Date.now() + 50
        }, 40)
      }

      const onAwareness = ({ added, updated }: { added: number[]; updated: number[]; removed: number[] }) => {
        publishPeers()
        let scrollChanged = false
        for (const clientId of [...added, ...updated]) {
          if (clientId === doc.clientID) continue
          const state = provider.awareness.getStates().get(clientId)
          const peerScroll = parsePeerScroll(state?.scroll)
          if (!peerScroll) continue
          if (lastSeenScrollByPeer.get(clientId) === peerScroll.key) continue
          lastSeenScrollByPeer.set(clientId, peerScroll.key)
          const source = (state?.user as { source?: unknown } | undefined)?.source
          // Prefer another Calidad window over the CodeShare bridge peer.
          if (source === 'codeshare') {
            if (preferredScrollPeer === null) preferredScrollPeer = clientId
          } else {
            preferredScrollPeer = clientId
          }
          scrollChanged = true
        }
        if (scrollChanged) followRemoteScroll()
      }

      const onSync = (synced: boolean) => {
        if (cancelled || !synced || binding) return
        binding = new MonacoBinding(doc.getText('monaco'), model, new Set([editor]), provider.awareness)

        const imagesMap = doc.getMap<string>('lineImages')
        lineImagesMapRef.current = imagesMap
        const applySharedImages = () => {
          const shared = lineImagesFromMap(imagesMap)
          setLineImages(shared)
          saveLineImages(imagesKey, shared)
        }
        // Seed shared doc from this browser once if peers have nothing yet.
        if (imagesMap.size === 0) {
          for (const item of loadLineImages(imagesKey)) {
            if (item.src.length > MAX_LINE_IMAGE_CHARS) continue
            imagesMap.set(item.id, JSON.stringify({ line: item.line, src: item.src }))
          }
        }
        applySharedImages()
        imagesMap.observe(applySharedImages)

        const publishOffset = () => {
          const current = editor.getModel()
          const sel = editor.getSelection()
          if (!current || !sel) return
          const start = current.getOffsetAt(sel.getStartPosition())
          const end = current.getOffsetAt(sel.getEndPosition())
          const backward = sel.getDirection() === 1 || sel.getDirection() === ('RTL' as unknown as number)
          provider.awareness.setLocalStateField('offset', {
            anchor: backward ? end : start,
            head: backward ? start : end,
          })
        }
        cursorSub = editor.onDidChangeCursorSelection(() => {
          publishOffset()
          // Arrow keys move the caret and often the viewport with it.
          if (editor.hasTextFocus()) schedulePublishScroll()
        })
        const mouseSub = editor.onMouseUp(() => publishOffset())
        scrollSub = editor.onDidScrollChange(() => schedulePublishScroll())
        publishOffset()
        publishScroll()
        onLive(true)
        publishPeers()
        const previousCursor = cursorSub
        cursorSub = {
          dispose() {
            previousCursor.dispose()
            mouseSub.dispose()
            imagesMap.unobserve(applySharedImages)
            if (lineImagesMapRef.current === imagesMap) lineImagesMapRef.current = null
          },
        }
      }

      provider.on('sync', onSync)
      provider.awareness.on('change', onAwareness)
      provider.connect()
      if (provider.synced) onSync(true)

      release = () => {
        if (scrollPublishTimer) window.clearTimeout(scrollPublishTimer)
        if (applyScrollTimer) window.clearTimeout(applyScrollTimer)
        cursorSub?.dispose()
        scrollSub?.dispose()
        binding?.destroy()
        lineImagesMapRef.current = null
        provider.awareness.setLocalState(null)
        provider.awareness.off('change', onAwareness)
        provider.disconnect()
        provider.destroy()
        doc.destroy()
        onLive(false)
        onPeers([])
      }
    })()

    return () => {
      cancelled = true
      release()
    }
  }, [editor, file.id, imagesKey, onLive, onPeers, projectId, session])

  const handleMount: OnMount = (mounted, monaco) => {
    monacoRef.current = monaco
    setEditor(mounted)
    const root = mounted.getDomNode()
    root?.setAttribute('spellcheck', 'false')
    root?.querySelectorAll('textarea').forEach((node) => node.setAttribute('spellcheck', 'false'))
    const report = () => {
      const model = mounted.getModel()
      if (!model) return
      const markers = monaco.editor.getModelMarkers({ resource: model.uri })
      onProblems(
        markers.map((marker: { startLineNumber: number; message: string; severity: number }) => ({
          line: marker.startLineNumber,
          message: marker.message,
          severity: marker.severity === monaco.MarkerSeverity.Error ? 'error' : marker.severity === monaco.MarkerSeverity.Warning ? 'warning' : 'info',
        })),
      )
    }
    const subscription = monaco.editor.onDidChangeMarkers(() => report())
    mounted.onDidDispose(() => subscription.dispose())
  }

  return (
    <div ref={wrapRef} className="relative h-full min-h-0" spellCheck={false}>
      <Editor
        defaultValue={file.content}
        language={language}
        theme="vs-dark"
        onMount={handleMount}
        onChange={(value) => onChange(file.id, value ?? '')}
        options={{
          readOnly,
          fontSize: settings.fontSize,
          tabSize: settings.tabSize,
          wordWrap: settings.wordWrap || narrowScreen ? 'on' : 'off',
          minimap: { enabled: settings.minimap },
          automaticLayout: true,
          scrollBeyondLastLine: false,
          padding: { top: 12 },
          fontFamily: 'Consolas, "Cascadia Mono", monospace',
          quickSuggestions: settings.autocomplete,
          suggestOnTriggerCharacters: settings.autocomplete,
          wordBasedSuggestions: settings.autocomplete ? 'currentDocument' : 'off',
          parameterHints: { enabled: settings.autocomplete },
          snippetSuggestions: settings.autocomplete ? 'inline' : 'none',
          acceptSuggestionOnEnter: settings.autocomplete ? 'on' : 'off',
          tabCompletion: settings.autocomplete ? 'on' : 'off',
          suggest: { showWords: settings.autocomplete },
          renderValidationDecorations: 'off',
          hover: { enabled: false },
        }}
      />
      {overlay && (
        <div
          className="pointer-events-auto absolute right-3 z-10 max-w-sm rounded border border-[#cca700] bg-[#2a2a1a] px-3 py-2 text-xs leading-relaxed text-[#e6e1c5] shadow-lg"
          style={{ top: overlay.top }}
        >
          <div className="mb-1 text-[10px] font-semibold tracking-wide text-[#cca700] uppercase">
            ChatGPT · line {overlay.line}
          </div>
          <ExplanationMedia text={overlay.text} />
        </div>
      )}
    </div>
  )
}

function ensureHighlightStyle() {
  let style = document.getElementById('calidad-chatgpt-highlight')
  if (!style) {
    style = document.createElement('style')
    style.id = 'calidad-chatgpt-highlight'
    document.head.appendChild(style)
  }
  style.textContent = [
    '.calidad-chatgpt-change{background-color:#cca70033}',
    '.calidad-chatgpt-change-gutter{background:#cca700;width:3px !important;margin-left:3px}',
  ].join('\n')
}

function paintCursors(awareness: { getStates: () => Map<number, { user?: { color?: string } }> }) {
  const rules: string[] = []
  awareness.getStates().forEach((state, clientId) => {
    const color = state.user?.color && /^#[0-9a-fA-F]{6}$/.test(state.user.color) ? state.user.color : '#3794ff'
    rules.push(`.yRemoteSelection-${clientId}{background-color:${color}33}`)
    rules.push(`.yRemoteSelectionHead-${clientId}{border-left:2px solid ${color};height:100%;position:absolute;box-sizing:border-box}`)
  })
  let style = document.getElementById('calidad-cursors')
  if (!style) {
    style = document.createElement('style')
    style.id = 'calidad-cursors'
    document.head.appendChild(style)
  }
  style.textContent = rules.join('\n')
}
