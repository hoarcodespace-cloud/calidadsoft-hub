'use client'

import { useEffect, useMemo, useState, type ClipboardEvent } from 'react'
import {
  explanationWithoutImages,
  extractImageUrls,
  highlightLinesFromReview,
  hunkIndexAtOffset,
  imageUrlsFromHtml,
  parseChatGptReview,
  splitTextAndImages,
  stripEmbeddedLineNumbers,
  type ChatGptChange,
  type ChatGptReview,
} from '@/lib/code-diff'
import { copyText } from '@/lib/clipboard'

type Props = {
  open: boolean
  value: string
  onChange: (value: string) => void
  filePath: string | null
  fileContent: string | null
  onReview: (review: ChatGptReview | null) => void
  onSanitizeFile?: (content: string) => void
}

type Tab = 'review' | 'settings'

const PROMPT_STORAGE_KEY = 'calidad.chatgpt.reviewPrompt'

export const DEFAULT_CHATGPT_REVIEW_PROMPT = `Review this file for bugs, mistakes, and clear improvements.

Reply ONLY with change hunks — do not rewrite the whole file, and do not wrap the reply in markdown code fences.

For each change:
1. Show a small hunk using the same line numbers from the file below.
2. Include 1–2 context lines around the change.
3. Mark removals with "- " and additions with "+ " after the "|".
4. After the hunk, write one short explanation (1–3 sentences).
5. If a diagram or screenshot helps, include a markdown image on its own line after that explanation:
   ![short description](https://image-url)
6. Separate hunks with a blank line.

Example:
12 |   const x = 1
13 | - const y = x + 2
14 | + const y = x + 1
15 |   return y

Fixes the off-by-one error in y.
![flow](https://example.com/diagram.png)
`

function loadStoredPrompt(): string {
  if (typeof window === 'undefined') return DEFAULT_CHATGPT_REVIEW_PROMPT
  try {
    const stored = window.localStorage.getItem(PROMPT_STORAGE_KEY)
    if (stored != null && stored.trim()) return stored
  } catch {
    // ignore
  }
  return DEFAULT_CHATGPT_REVIEW_PROMPT
}

function withLineNumbers(path: string, content: string, prompt: string) {
  const plain = stripEmbeddedLineNumbers(content) ?? content
  const lines = plain.split('\n')
  const width = String(Math.max(lines.length, 1)).length
  const body = lines.map((line, index) => `${String(index + 1).padStart(width, ' ')} | ${line}`).join('\n')
  const intro = prompt.trimEnd()
  return `${intro}\n\nFile: ${path}\n\n${body}\n`
}

function mergeUnique(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing)
  const next = [...existing]
  for (const src of incoming) {
    if (!src || seen.has(src)) continue
    seen.add(src)
    next.push(src)
  }
  return next
}

type AttachedImage = { src: string; changeIndex: number }

function attachImages(prev: AttachedImage[], srcs: string[], changeIndex: number): AttachedImage[] {
  const seen = new Set(prev.map((item) => item.src))
  const next = [...prev]
  for (const src of srcs) {
    if (!src || seen.has(src)) continue
    seen.add(src)
    next.push({ src, changeIndex: Math.max(0, changeIndex) })
  }
  return next
}

export function ChatGptPanel({ open, value, onChange, filePath, fileContent, onReview, onSanitizeFile }: Props) {
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<Tab>('review')
  const [prompt, setPrompt] = useState(DEFAULT_CHATGPT_REVIEW_PROMPT)
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([])
  const [previewSrc, setPreviewSrc] = useState<string | null>(null)

  useEffect(() => {
    setPrompt(loadStoredPrompt())
  }, [])

  useEffect(() => {
    if (!filePath || !fileContent || !onSanitizeFile) return
    const stripped = stripEmbeddedLineNumbers(fileContent)
    if (stripped) onSanitizeFile(stripped)
  }, [filePath, fileContent, onSanitizeFile])

  useEffect(() => {
    const split = splitTextAndImages(value)
    if (split.images.length === 0) return
    if (split.text === value) return
    const index = hunkIndexAtOffset(split.text, split.text.length)
    setAttachedImages((prev) => attachImages(prev, split.images, index))
    onChange(split.text)
  }, [value, onChange])

  const reviewText = useMemo(() => splitTextAndImages(value).text.trimEnd(), [value])

  const review = useMemo(() => {
    if (!fileContent || !reviewText.trim()) return null
    const next = parseChatGptReview(reviewText, fileContent)
    return next.changes.length > 0 ? next : null
  }, [fileContent, reviewText])

  /** One card per change: code → explanation → images anchored to that change. */
  const changeCards = useMemo(() => {
    if (!review?.changes.length) return [] as ChatGptChange[]
    const cards = review.changes.map((change) => ({
      ...change,
      images: [...change.images],
    }))
    const claimed = new Set(cards.flatMap((change) => change.images))
    for (const item of attachedImages) {
      if (claimed.has(item.src)) continue
      const index = Math.min(item.changeIndex, cards.length - 1)
      const card = cards[index]
      if (!card) continue
      card.images = mergeUnique(card.images, [item.src])
      claimed.add(item.src)
    }
    return cards
  }, [review, attachedImages])

  /** Editor overlay uses byLine — keep explanation images there too. */
  const reviewForEditor = useMemo((): ChatGptReview | null => {
    if (!review) return null
    const byLine: Record<number, string> = { ...review.byLine }
    for (const change of changeCards) {
      if (change.images.length === 0 || change.lines.length === 0) continue
      for (const line of change.lines) {
        const current = byLine[line] ?? change.explanation
        const text = explanationWithoutImages(current)
        const have = new Set(extractImageUrls(current))
        const missing = change.images.filter((src) => !have.has(src))
        const imageBlock = missing.map((src) => `![image](${src})`).join('\n')
        byLine[line] = [text, imageBlock].filter(Boolean).join('\n\n')
      }
    }
    return { changes: changeCards, byLine }
  }, [review, changeCards])

  useEffect(() => {
    onReview(reviewForEditor)
  }, [reviewForEditor, onReview])

  const highlightCount = reviewForEditor ? highlightLinesFromReview(reviewForEditor).length : 0
  const imageCount = changeCards.reduce((sum, change) => sum + change.images.length, 0)

  if (!open) return null

  const canCopyFile = !!filePath && fileContent !== null

  function savePrompt(next: string) {
    setPrompt(next)
    try {
      window.localStorage.setItem(PROMPT_STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }

  function clearAll() {
    onChange('')
    setAttachedImages([])
    setPreviewSrc(null)
  }

  async function copyOpenFile() {
    if (!filePath || fileContent === null) return
    const ok = await copyText(withLineNumbers(filePath, fileContent, prompt))
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  async function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const data = event.clipboardData
    if (!data) return

    const html = data.getData('text/html')
    const plain = data.getData('text/plain')
    const urlsFromHtml = imageUrlsFromHtml(html)
    const splitPlain = splitTextAndImages(plain)

    const files: File[] = []
    for (const item of data.items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }

    const hasImages = urlsFromHtml.length > 0 || files.length > 0 || splitPlain.images.length > 0
    if (!hasImages) return

    const target = event.currentTarget
    const start = target.selectionStart ?? value.length
    const end = target.selectionEnd ?? value.length
    event.preventDefault()

    const fromFiles: string[] = []
    for (const file of files) {
      fromFiles.push(await readFileAsDataUrl(file))
    }

    const incomingImages = mergeUnique([], [...urlsFromHtml, ...splitPlain.images, ...fromFiles])
    const anchor = hunkIndexAtOffset(value, start)
    setAttachedImages((prev) => attachImages(prev, incomingImages, anchor))

    const textToInsert = splitPlain.text
    if (!textToInsert) return

    const before = value.slice(0, start)
    const after = value.slice(end)
    const padBefore = before.length === 0 || before.endsWith('\n') ? '' : '\n'
    const padAfter = after.length === 0 || after.startsWith('\n') ? '' : '\n'
    onChange(splitTextAndImages(`${before}${padBefore}${textToInsert}${padAfter}${after}`).text)
  }

  function handleChange(next: string) {
    const images = extractImageUrls(next)
    if (images.length === 0) {
      onChange(next)
      return
    }
    const anchor = hunkIndexAtOffset(next, next.length)
    setAttachedImages((prev) => attachImages(prev, images, anchor))
    onChange(
      explanationWithoutImages(next)
        .replace(/!\[([^\]]*)]\(\s*\)/g, '')
        .replace(/\n{3,}/g, '\n\n'),
    )
  }

  return (
    <aside className="flex h-full min-h-0 w-[min(40vw,420px)] min-w-[320px] shrink-0 flex-col overflow-hidden border-l border-[#3c3c3c] bg-[#252526]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#3c3c3c] px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">ChatGPT</div>
          <p className="truncate text-[11px] text-[#8a8a8a]" title={filePath ?? undefined}>
            {changeCards.length > 0
              ? `${changeCards.length} change${changeCards.length === 1 ? '' : 's'}${highlightCount ? ` · ${highlightCount} open` : ' · all applied'}${imageCount ? ` · ${imageCount} image${imageCount === 1 ? '' : 's'}` : ''}`
              : reviewText.trim()
                ? 'Paste did not match the open file'
                : filePath
                  ? `Open: ${filePath}`
                  : 'Paste ChatGPT line-numbered results here'}
          </p>
        </div>
        <button
          type="button"
          className="rounded px-2 py-1 text-[11px] text-[#cccccc] hover:bg-[#3c3c3c] disabled:opacity-40"
          disabled={!canCopyFile}
          title={canCopyFile ? 'Copy review prompt + open file with line numbers' : 'Open a file first'}
          onClick={() => void copyOpenFile()}
        >
          {copied ? 'Copied' : 'Copy for ChatGPT'}
        </button>
        <button
          type="button"
          className="rounded px-2 py-1 text-[11px] text-[#cccccc] hover:bg-[#3c3c3c] disabled:opacity-40"
          disabled={!value && attachedImages.length === 0}
          onClick={clearAll}
        >
          Clear
        </button>
        <a
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded bg-[#0e639c] px-2 py-1 text-[11px] text-white hover:bg-[#1177bb]"
        >
          Open ChatGPT
        </a>
      </div>

      <div className="flex border-b border-[#3c3c3c]">
        <button
          type="button"
          className={`flex-1 px-3 py-2 text-[11px] font-semibold tracking-wide uppercase ${tab === 'review' ? 'border-b-2 border-[#0e639c] text-white' : 'text-[#8a8a8a] hover:text-[#cccccc]'}`}
          onClick={() => setTab('review')}
        >
          Review
        </button>
        <button
          type="button"
          className={`flex-1 px-3 py-2 text-[11px] font-semibold tracking-wide uppercase ${tab === 'settings' ? 'border-b-2 border-[#0e639c] text-white' : 'text-[#8a8a8a] hover:text-[#cccccc]'}`}
          onClick={() => setTab('settings')}
        >
          Settings
        </button>
      </div>

      {tab === 'review' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col border-b border-[#3c3c3c]">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <p className="text-[11px] text-[#8a8a8a]">
                Edit reply — after an explanation, a new <span className="text-[#cccccc]">N |</span> line starts another change
              </p>
              {attachedImages.length > 0 ? (
                <span className="shrink-0 rounded bg-[#0e639c]/30 px-1.5 py-0.5 text-[10px] text-[#9cdcfe]">
                  {attachedImages.length} image{attachedImages.length === 1 ? '' : 's'} attached
                </span>
              ) : null}
            </div>
            <textarea
              value={value}
              onChange={(event) => handleChange(event.target.value)}
              onPaste={(event) => void handlePaste(event)}
              spellCheck={false}
              placeholder={'12 | context\n13 | - old\n13 | + new\n\nExplanation…\n\n20 | next change\n21 | + fixed'}
              className="min-h-[140px] flex-1 resize-none overflow-auto bg-[#1e1e1e] px-3 py-2 font-mono text-[12px] leading-relaxed text-[#d4d4d4] outline-none placeholder:text-[#6a6a6a]"
            />
            {attachedImages.length > 0 ? (
              <div className="border-t border-[#3c3c3c] bg-[#252526] px-3 py-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-wide text-[#8a8a8a] uppercase">Images in this reply</span>
                  <button
                    type="button"
                    className="text-[11px] text-[#cccccc] hover:text-white"
                    onClick={() => setAttachedImages([])}
                  >
                    Remove all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {attachedImages.map((item, index) => (
                    <div
                      key={`${index}-${item.src.slice(0, 40)}`}
                      className="group relative h-14 w-14 shrink-0 overflow-hidden rounded border border-[#3c3c3c] bg-[#1e1e1e]"
                      title={`Attached to change ${item.changeIndex + 1}`}
                    >
                      <button
                        type="button"
                        className="h-full w-full"
                        title={`Preview · change ${item.changeIndex + 1}`}
                        onClick={() => setPreviewSrc(item.src)}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      </button>
                      <span className="absolute bottom-0 left-0 rounded-tr bg-black/70 px-1 text-[9px] text-[#9cdcfe]">
                        C{item.changeIndex + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove image ${index + 1}`}
                        className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/70 text-[10px] text-white opacity-80 hover:opacity-100"
                        onClick={() =>
                          setAttachedImages((prev) => prev.filter((_, imageIndex) => imageIndex !== index))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="border-t border-[#3c3c3c] px-3 py-1.5 text-[10px] text-[#6a6a6a]">
                Paste an image with the explanation — it stays attached here (not as text).
              </p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {changeCards.length > 0 ? (
              <div className="flex flex-col gap-4 px-3 py-3">
                <div className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">Live preview</div>
                {changeCards.map((change, index) => (
                  <ChangeCard key={index} change={change} index={index} onPreview={setPreviewSrc} />
                ))}
              </div>
            ) : (
              <p className="px-3 py-3 text-[12px] leading-relaxed text-[#8a8a8a]">
                Changes appear here as you edit. Structure: code lines, then explanation, then optional image. Start the next change with a new line number.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[#3c3c3c] px-3 py-1.5">
            <p className="text-[11px] text-[#8a8a8a]">Prompt copied above the file — saved in this browser</p>
            <button
              type="button"
              className="rounded px-2 py-0.5 text-[11px] text-[#cccccc] hover:bg-[#3c3c3c]"
              onClick={() => savePrompt(DEFAULT_CHATGPT_REVIEW_PROMPT)}
            >
              Reset
            </button>
          </div>
          <textarea
            value={prompt}
            onChange={(event) => savePrompt(event.target.value)}
            spellCheck={false}
            className="min-h-0 flex-1 resize-none overflow-auto bg-[#1e1e1e] px-3 py-3 font-mono text-[12px] leading-relaxed text-[#d4d4d4] outline-none"
          />
        </div>
      )}

      {previewSrc ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={() => setPreviewSrc(null)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setPreviewSrc(null)
          }}
        >
          <button
            type="button"
            className="absolute top-4 right-4 rounded bg-[#3c3c3c] px-3 py-1 text-sm text-white hover:bg-[#505050]"
            onClick={() => setPreviewSrc(null)}
          >
            Close
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt="Explanation preview"
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full rounded object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}
    </aside>
  )
}

function ChangeCard({
  change,
  index,
  onPreview,
}: {
  change: ChatGptChange
  index: number
  onPreview: (src: string) => void
}) {
  const pending = change.lines.length > 0
  return (
    <article className="rounded border border-[#3c3c3c] bg-[#1e1e1e]">
      <div className="flex items-center justify-between gap-2 border-b border-[#3c3c3c] px-3 py-1.5">
        <span className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">Change {index + 1}</span>
        <span className={`text-[11px] ${pending ? 'text-[#cca700]' : 'text-[#89d185]'}`}>
          {pending ? 'Needs fix' : 'Applied'}
        </span>
      </div>

      <pre className="overflow-x-auto border-b border-[#3c3c3c] px-3 py-2 font-mono text-[12px] leading-5">
        {change.hunk.map((row, rowIndex) => (
          <div
            key={`${row.label}-${rowIndex}`}
            className={
              row.kind === 'add' ? 'text-[#89d185]' : row.kind === 'del' ? 'text-[#f14c4c]' : 'text-[#d4d4d4]'
            }
          >
            <span className="inline-block w-8 text-[#6a6a6a]">{row.label}</span>
            <span className="inline-block w-4">{row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' '}</span>
            <span>{row.text}</span>
          </div>
        ))}
      </pre>

      {(change.explanation || change.images.length > 0) ? (
        <div className="px-3 py-2">
          {change.explanation ? (
            <p className="text-[12px] leading-relaxed text-[#cccccc] whitespace-pre-wrap">{change.explanation}</p>
          ) : null}
          {change.images.length > 0 ? (
            <div className={`flex flex-col gap-2 ${change.explanation ? 'mt-2' : ''}`}>
              {change.images.map((src, imageIndex) => (
                <button
                  key={`${imageIndex}-${src.slice(0, 48)}`}
                  type="button"
                  className="block w-full overflow-hidden rounded border border-[#3c3c3c] bg-[#252526] text-left hover:border-[#0e639c]"
                  title="Click to preview"
                  onClick={() => onPreview(src)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`Change ${index + 1} explanation image ${imageIndex + 1}`}
                    referrerPolicy="no-referrer"
                    className="max-h-48 w-full object-contain"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="px-3 py-2 text-[12px] text-[#6a6a6a]">No explanation</p>
      )}
    </article>
  )
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'))
    reader.readAsDataURL(file)
  })
}

/** Shared by the editor overlay — text + images from an explanation. */
export function ExplanationMedia({ text, extraImages = [] }: { text: string; extraImages?: string[] }) {
  const images = mergeUnique(extractImageUrls(text), extraImages)
  const body = explanationWithoutImages(text)
  return (
    <div className="space-y-2">
      {body ? <div className="whitespace-pre-wrap">{body}</div> : null}
      {images.map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src.slice(0, 120)}
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="mt-1 max-h-40 w-full rounded border border-[#5a5a2a] object-contain bg-[#1e1e1e]"
        />
      ))}
    </div>
  )
}
