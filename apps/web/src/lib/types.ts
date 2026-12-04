import type { FileKind, ProjectLanguage, Role } from '@calidad/shared'

export type Actor = {
  id: string
  name: string
  email: string
  avatar: string | null
}

export type ProjectDto = {
  id: string
  name: string
  language: ProjectLanguage
  entryPath: string
  role: Role
  fileCount?: number
  createdAt: string
  updatedAt: string
}

export type FileDto = {
  id: string
  name: string
  path: string
  type: FileKind
  content: string
  updatedAt: string
}

export type FilePatch = {
  id: string
  name: string
  path: string
  type: FileKind
  updatedAt: string
}

export type MemberDto = {
  id: string
  role: Role
  user: Actor
}

export type ExternalLink = {
  id: string
  provider: 'codeshare'
  url: string
  mode: 'external-link'
  createdAt: string
}

export type Workspace = {
  project: ProjectDto
  files: FileDto[]
  members: MemberDto[]
  links: ExternalLink[]
  actor: Actor
}

export type Problem = {
  line: number
  message: string
  severity: 'error' | 'warning' | 'info'
}

export type LogLine = {
  id: string
  stream: 'system' | 'stdout' | 'stderr'
  text: string
}

export type CollabSession = {
  url: string
  token: string
  name: string
  color: string
  device: string
}

export type Peer = {
  clientId: number
  name: string
  color: string
  device: string
  self: boolean
  source?: 'codeshare'
}
