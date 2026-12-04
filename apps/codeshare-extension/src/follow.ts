import { codeshareKey } from './codeshare-url.ts'
import { hubOrigin } from './hub.ts'

export const followStorageKey = 'follow'

const idPattern = /^[a-z0-9]{10,40}$/i

export type FollowConfig = {
  hub: string
  projectId: string
  projectName: string
  fileId: string
  filePath: string
  codeshareUrl: string
}

export function parseFollow(value: unknown): FollowConfig | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.hub !== 'string' || typeof row.projectId !== 'string' || typeof row.fileId !== 'string') return null
  if (typeof row.projectName !== 'string' || typeof row.filePath !== 'string' || typeof row.codeshareUrl !== 'string') return null
  let hub = ''
  try {
    hub = hubOrigin(row.hub)
  } catch {
    return null
  }
  if (hub !== row.hub) return null
  if (!idPattern.test(row.projectId) || !idPattern.test(row.fileId)) return null
  if (!row.projectName.trim() || row.projectName.length > 120) return null
  if (!row.filePath || row.filePath.length > 240 || row.filePath.split('/').some((part) => part === '..' || part === '')) return null
  if (!codeshareKey(row.codeshareUrl)) return null
  return {
    hub,
    projectId: row.projectId,
    projectName: row.projectName.trim(),
    fileId: row.fileId,
    filePath: row.filePath,
    codeshareUrl: row.codeshareUrl.trim(),
  }
}
