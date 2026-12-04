export type ScrollPos = {
  topLine: number
  left: number
}

export function parseScroll(value: unknown): ScrollPos | null {
  if (!value || typeof value !== 'object') return null
  const row = value as { topLine?: unknown; left?: unknown }
  if (typeof row.topLine !== 'number' || !Number.isInteger(row.topLine) || row.topLine < 1) return null
  const left = typeof row.left === 'number' && Number.isFinite(row.left) ? Math.max(0, Math.round(row.left)) : 0
  return { topLine: row.topLine, left }
}

export function scrollKey(scroll: ScrollPos | null | undefined) {
  if (!scroll) return ''
  return `${scroll.topLine}:${scroll.left}`
}
