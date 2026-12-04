export type ChatGptHunkLine = {
  label: number
  text: string
  kind: 'keep' | 'add' | 'del'
}

export type ChatGptChange = {
  /** 1-based line numbers in the open file to highlight */
  lines: number[]
  /** Explanation that follows this hunk (images stripped) */
  explanation: string
  /** Original hunk rows for the structured Review UI */
  hunk: ChatGptHunkLine[]
  /** Images that belonged to this change's explanation */
  images: string[]
}

export type ChatGptReview = {
  changes: ChatGptChange[]
  /** line -> explanation for quick lookup */
  byLine: Record<number, string>
}

/** Markdown images, HTML img tags, data URIs, and common image / ChatGPT file URLs. */
const MARKDOWN_IMAGE = /!\[[^\]]*]\(\s*(<?)([^)\s>]+)(>?)\s*(?:"[^"]*")?\s*\)/g
const HTML_IMAGE_SRC = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi
const BARE_IMAGE_URL =
  /(?:https?:\/\/[^\s<>"']+\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s<>"']*)?|https?:\/\/(?:files\.oaiusercontent\.com|oaidalleapiprodscus\.blob\.core\.windows\.net|cdn\.openai\.com)[^\s<>"']+|data:image\/[a-zA-Z+]+;base64,[A-Za-z0-9+/=\s]+)/gi

/**
 * Collect image sources from ChatGPT explanation / paste text (markdown, HTML, bare URLs).
 */
export function extractImageUrls(text: string): string[] {
  if (!text.trim()) return []
  const found: string[] = []
  const seen = new Set<string>()

  const push = (raw: string) => {
    let src = raw.replace(/\s+/g, '').trim()
    if (!src || seen.has(src)) return
    // Ignore tiny placeholders / tracking pixels
    if (src.startsWith('data:image') && src.length < 64) return
    try {
      if (src.startsWith('//')) src = `https:${src}`
    } catch {
      // ignore
    }
    seen.add(src)
    found.push(src)
  }

  for (const match of text.matchAll(MARKDOWN_IMAGE)) {
    if (match[2]) push(match[2])
  }
  for (const match of text.matchAll(HTML_IMAGE_SRC)) {
    push(match[1] || match[2] || match[3] || '')
  }
  for (const match of text.matchAll(BARE_IMAGE_URL)) {
    if (match[0]) push(match[0])
  }

  return found
}

/** Explanation text with markdown / HTML / bare image references removed for plain display. */
export function explanationWithoutImages(text: string): string {
  return text
    .replace(MARKDOWN_IMAGE, '')
    .replace(HTML_IMAGE_SRC, '')
    .replace(BARE_IMAGE_URL, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Turn clipboard HTML from ChatGPT into image URL list (no markdown wrapping). */
export function imageUrlsFromHtml(html: string): string[] {
  if (!html.trim()) return []
  return extractImageUrls(html)
}

/**
 * Split paste text into review body (no data-URI / markdown images) and image URLs.
 * Keeps the textarea readable and stops base64 from breaking hunk parsing.
 * Does not trim leading/trailing newlines — that would block Enter while editing.
 */
export function splitTextAndImages(text: string): { text: string; images: string[] } {
  const images = extractImageUrls(text)
  const cleaned = explanationWithoutImages(text)
    .replace(/!\[([^\]]*)]\(\s*\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
  return { text: cleaned, images }
}

/**
 * Which change hunk the cursor is in (0-based), based on N | lines in the reply text.
 * Used to keep pasted images on that change when a later hunk is added.
 */
export function hunkIndexAtOffset(text: string, offset: number): number {
  const rows = text.slice(0, Math.max(0, offset)).replace(/\r\n/g, '\n').split('\n')
  let hunks = 0
  let inHunk = false
  let inExplanation = false

  for (const raw of rows) {
    const numbered = parseNumberedLine(raw)
    if (numbered) {
      if (!inHunk || inExplanation) {
        hunks += 1
        inHunk = true
        inExplanation = false
      }
      continue
    }
    if (!inHunk) continue
    if (raw.trim() !== '') inExplanation = true
    else if (!inExplanation) inExplanation = true
  }

  return Math.max(0, hunks - 1)
}

type NumberedLine = { line: number; text: string }

const NUMBERED =
  /^(?:[ \t]*(?:[Ll]ine[ \t]+)?)(\d+)[ \t]*(?:[|:.]|[)\]])?[ \t]*(.*)$/

function parseNumberedLine(raw: string): NumberedLine | null {
  const match = NUMBERED.exec(raw)
  if (!match) return null
  const line = Number(match[1])
  if (!Number.isInteger(line) || line < 1) return null
  return { line, text: match[2] ?? '' }
}

function normalize(line: string) {
  return line.replace(/\s+/g, ' ').trim()
}

type HunkItem = {
  label: number
  text: string
  kind: 'keep' | 'add' | 'del'
}

function parseHunkItem(row: NumberedLine): HunkItem {
  const raw = row.text
  if (/^\s*[-−]\s+/.test(raw) || /^\s*[-−]\s*$/.test(raw)) {
    return { label: row.line, text: raw.replace(/^\s*[-−]\s*/, ''), kind: 'del' }
  }
  if (/^\s*\+\s+/.test(raw)) {
    return { label: row.line, text: raw.replace(/^\s*\+\s*/, ''), kind: 'add' }
  }
  return { label: row.line, text: raw, kind: 'keep' }
}

/**
 * Remove ChatGPT / Copy-file prefixes like `60 | code` from file text.
 * Handles dumps pasted in the middle of a file (labels need not match editor line numbers).
 */
export function stripEmbeddedLineNumbers(content: string): string | null {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  if (lines.length === 0) return null

  const dumpPrefix = /^[ \t]*\d+[ \t]*\|[ \t]?(.*)$/
  let changed = false
  const out = lines.map((line) => {
    const match = dumpPrefix.exec(line)
    if (!match) return line
    changed = true
    return match[1] ?? ''
  })

  if (!changed) return null
  const next = out.join('\n')
  return next === content ? null : next
}

/**
 * Parse ChatGPT reviews shaped as:
 *   N | context
 *   N | changed…
 *   N | context
 *
 *   explanation paragraph
 *
 *   (next hunk…)
 *
 * Highlights are re-anchored by matching code text in the current file, so they
 * clear when the fix is applied and move when lines above are deleted.
 */
export function parseChatGptReview(paste: string, fileContent: string): ChatGptReview {
  const fileLines = fileContent.replace(/\r\n/g, '\n').split('\n')
  const rows = paste.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')

  type RawHunk = { numbered: NumberedLine[]; explanation: string[] }
  const hunks: RawHunk[] = []
  let current: RawHunk | null = null
  let inExplanation = false

  const flush = () => {
    if (!current || current.numbered.length === 0) {
      current = null
      inExplanation = false
      return
    }
    hunks.push(current)
    current = null
    inExplanation = false
  }

  for (const raw of rows) {
    const numbered = parseNumberedLine(raw)
    if (numbered) {
      if (!current || inExplanation) {
        flush()
        current = { numbered: [], explanation: [] }
        inExplanation = false
      }
      current.numbered.push(numbered)
      continue
    }

    const blank = raw.trim() === ''
    if (!current) continue

    if (current.numbered.length > 0) {
      if (!blank) {
        inExplanation = true
        current.explanation.push(raw.trimEnd())
      } else if (inExplanation && current.explanation.length > 0) {
        current.explanation.push('')
      } else if (!inExplanation) {
        inExplanation = true
      }
    }
  }
  flush()

  const changes: ChatGptChange[] = []
  const byLine: Record<number, string> = {}

  for (const hunk of hunks) {
    const rawExplanation = hunk.explanation.join('\n').trim()
    const changed = locateChangedLines(fileLines, hunk.numbered)
    const images = extractImageUrls(rawExplanation)
    const explanation = explanationWithoutImages(rawExplanation)
    changes.push({
      lines: changed,
      explanation,
      hunk: hunk.numbered.map(parseHunkItem),
      images,
    })
    if (rawExplanation && changed.length > 0) {
      for (const line of changed) {
        byLine[line] = byLine[line] ? `${byLine[line]}\n\n${rawExplanation}` : rawExplanation
      }
    }
  }

  return { changes, byLine }
}

function findBestWindow(fileLines: string[], needle: string[]): number {
  if (needle.length === 0) return -1
  if (needle.length > fileLines.length) {
    // Try matching a suffix/prefix of the needle against the whole file
    return findBestWindow(fileLines, needle.slice(0, fileLines.length))
  }

  let bestStart = -1
  let bestScore = Number.NEGATIVE_INFINITY
  const limit = fileLines.length - needle.length

  for (let start = 0; start <= limit; start++) {
    let score = 0
    for (let i = 0; i < needle.length; i++) {
      const file = fileLines[start + i] ?? ''
      const want = needle[i] ?? ''
      if (normalize(file) === normalize(want)) score += 4
      else if (normalize(file).includes(normalize(want)) || normalize(want).includes(normalize(file))) score += 1
      else score -= 2
    }
    // Prefer windows near original GPT labels when scores tie
    if (score > bestScore) {
      bestScore = score
      bestStart = start
    }
  }

  // Require a meaningful match (at least one solid line hit)
  if (bestScore < 4) return -1
  return bestStart
}

function findLineIndex(fileLines: string[], text: string, from: number, to: number): number {
  const want = normalize(text)
  if (!want) return -1
  const lo = Math.max(0, from)
  const hi = Math.min(fileLines.length - 1, to)
  for (let i = lo; i <= hi; i++) {
    if (normalize(fileLines[i] ?? '') === want) return i
  }
  for (let i = 0; i < fileLines.length; i++) {
    if (normalize(fileLines[i] ?? '') === want) return i
  }
  return -1
}

/**
 * Anchor the hunk by matching code text in the current file (not stale GPT line numbers).
 * Only highlight lines that still need the change; if the file already matches, return [].
 */
function locateChangedLines(fileLines: string[], numbered: NumberedLine[]): number[] {
  if (numbered.length === 0) return []

  const items = numbered.map(parseHunkItem)
  const needle = items.filter((item) => item.kind !== 'del').map((item) => item.text)
  let start = findBestWindow(fileLines, needle)

  // If the full needle failed (e.g. deletes removed a middle line), try context-only lines.
  if (start < 0) {
    const keepOnly = items.filter((item) => item.kind === 'keep').map((item) => item.text)
    if (keepOnly.length > 0) start = findBestWindow(fileLines, keepOnly)
  }

  const changed: number[] = []
  const hint = numbered[0]?.line ? numbered[0].line - 1 : 0

  if (start < 0) {
    // Fallback: locate each row by text; trust label only as a search hint
    for (const item of items) {
      if (item.kind === 'del') {
        const idx = findLineIndex(fileLines, item.text, hint - 5, hint + 30)
        if (idx >= 0) changed.push(idx + 1)
        continue
      }
      const idx = findLineIndex(fileLines, item.text, hint - 5, hint + 30)
      if (item.kind === 'add') {
        if (idx < 0 && hint >= 0 && hint < fileLines.length) changed.push(Math.min(hint + 1, fileLines.length))
        continue
      }
      // keep/replace: if exact text not found near hint, highlight the hinted line if present
      if (idx < 0) {
        const at = item.label - 1
        if (at >= 0 && at < fileLines.length && normalize(fileLines[at] ?? '') !== normalize(item.text)) {
          changed.push(item.label)
        }
      }
    }
    return [...new Set(changed)].sort((a, b) => a - b)
  }

  // Walk hunk against the anchored window; skip delete rows in the file cursor.
  let fileOffset = 0
  for (const item of items) {
    if (item.kind === 'del') {
      const idx = findLineIndex(fileLines, item.text, start - 2, start + needle.length + 8)
      if (idx >= 0) changed.push(idx + 1)
      continue
    }

    const fileIndex = start + fileOffset
    const current = fileLines[fileIndex]
    if (current === undefined) {
      // Expected line missing — point at end of window
      if (fileIndex > 0) changed.push(Math.min(fileIndex, fileLines.length))
      fileOffset += 1
      continue
    }

    if (normalize(current) !== normalize(item.text)) {
      changed.push(fileIndex + 1)
    }
    // Matching text → already correct, no highlight (and window stays aligned)
    fileOffset += 1
  }

  return [...new Set(changed)].sort((a, b) => a - b)
}

export function highlightLinesFromReview(review: ChatGptReview): number[] {
  return [...new Set(review.changes.flatMap((change) => change.lines))].sort((a, b) => a - b)
}
