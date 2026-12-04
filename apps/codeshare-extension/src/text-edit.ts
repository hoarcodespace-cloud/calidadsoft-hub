import * as Y from 'yjs'

export const mirrorFileBytes = 512 * 1024
export const textField = 'monaco'

export function fitsMirror(text: string, limit = mirrorFileBytes) {
  return new TextEncoder().encode(text).length <= limit
}

export function normalizeBuffer(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function sameBuffer(left: string, right: string) {
  return normalizeBuffer(left) === normalizeBuffer(right)
}

export function textEdit(current: string, next: string) {
  if (current === next) return null
  let start = 0
  const shared = Math.min(current.length, next.length)
  while (start < shared && current[start] === next[start]) start += 1
  let end = 0
  while (
    end < current.length - start &&
    end < next.length - start &&
    current[current.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end += 1
  }
  return {
    index: start,
    remove: current.length - start - end,
    insert: next.slice(start, next.length - end),
  }
}

export function replaceText(text: Y.Text, next: string, origin: unknown = 'codeshare') {
  const edit = textEdit(text.toString(), next)
  if (!edit || !text.doc) return false
  text.doc.transact(() => {
    if (edit.remove > 0) text.delete(edit.index, edit.remove)
    if (edit.insert) text.insert(edit.index, edit.insert)
  }, origin)
  return true
}

/** Replace the whole shared document with the CodeShare buffer (source of truth on follow). */
export function adoptText(text: Y.Text, next: string, origin: unknown = 'codeshare') {
  if (!text.doc) return false
  const current = text.toString()
  if (sameBuffer(current, next)) return false
  text.doc.transact(() => {
    if (text.length > 0) text.delete(0, text.length)
    if (next) text.insert(0, next)
  }, origin)
  return true
}

export function selectionField(text: Y.Text, anchor: number | null, head: number | null) {
  if (anchor === null || head === null) return null
  if (!Number.isInteger(anchor) || !Number.isInteger(head)) return null
  if (anchor < 0 || head < 0 || anchor > text.length || head > text.length) return null
  return {
    anchor: Y.createRelativePositionFromTypeIndex(text, anchor),
    head: Y.createRelativePositionFromTypeIndex(text, head),
  }
}

export function absoluteSelection(
  doc: Y.Doc,
  selection: { anchor?: unknown; head?: unknown } | null | undefined,
): { anchor: number; head: number } | null {
  if (!selection?.anchor || !selection?.head) return null
  try {
    const anchor = Y.createAbsolutePositionFromRelativePosition(
      selection.anchor as Parameters<typeof Y.createAbsolutePositionFromRelativePosition>[0],
      doc,
    )
    const head = Y.createAbsolutePositionFromRelativePosition(
      selection.head as Parameters<typeof Y.createAbsolutePositionFromRelativePosition>[0],
      doc,
    )
    if (!anchor || !head) return null
    return { anchor: anchor.index, head: head.index }
  } catch {
    return null
  }
}
