import { codeshareKey, sameCodeshare } from './codeshare-url.ts'
import { parseFollow, type FollowConfig } from './follow.ts'
import { hubOrigin } from './hub.ts'

export type ProjectMatch = {
  id: string
  name: string
  entryPath: string
  role: string
}

export type FileMatch = {
  id: string
  path: string
  type: string
}

export type WorkspaceMatch = {
  url: string
}

export type ProjectBundle = {
  project: ProjectMatch
  files: FileMatch[]
  workspaces: WorkspaceMatch[]
}

export type FollowChoice = { follow: FollowConfig } | { error: string }

export function chooseFollow(pageUrl: string, saved: FollowConfig | null, bundles: ProjectBundle[], hub: string): FollowChoice | null {
  if (!codeshareKey(pageUrl)) return null
  if (saved && sameCodeshare(saved.codeshareUrl, pageUrl)) return { follow: saved }
  let origin = ''
  try {
    origin = hubOrigin(hub)
  } catch {
    return null
  }
  const attached = bundles.find((bundle) => bundle.workspaces.some((item) => sameCodeshare(item.url, pageUrl)))
  const bundle = attached ?? (bundles.length === 1 ? bundles[0] : undefined)
  if (!bundle) return null
  if (bundle.project.role === 'VIEWER') return { error: 'This account can view the project, but not change it.' }
  const file =
    bundle.files.find((item) => item.type === 'FILE' && item.path === bundle.project.entryPath) ??
    bundle.files.find((item) => item.type === 'FILE')
  if (!file) return null
  const codeshareUrl = bundle.workspaces.find((item) => sameCodeshare(item.url, pageUrl))?.url ?? pageUrl
  const follow = parseFollow({
    hub: origin,
    projectId: bundle.project.id,
    projectName: bundle.project.name,
    fileId: file.id,
    filePath: file.path,
    codeshareUrl,
  })
  return follow ? { follow } : null
}
