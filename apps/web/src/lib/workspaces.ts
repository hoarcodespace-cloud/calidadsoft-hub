import { prisma } from './db'
import { HttpError } from './http'

export type WorkspaceLink = {
  id: string
  provider: 'codeshare'
  url: string
  mode: 'external-link'
  createdAt: string
}

export function codeshareUrl(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new HttpError(400, 'Enter a CodeShare link.')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new HttpError(400, 'CodeShare links must be normal HTTPS addresses.')
  }
  const host = url.hostname.toLowerCase()
  if (host !== 'codeshare.io' && host !== 'www.codeshare.io') {
    throw new HttpError(400, 'Only a codeshare.io link can be attached.')
  }
  if (url.pathname === '/' || url.pathname === '') {
    throw new HttpError(400, 'Paste the CodeShare project link.')
  }
  return url.toString()
}

export async function listWorkspaces(projectId: string): Promise<WorkspaceLink[]> {
  const rows = await prisma.externalWorkspace.findMany({
    where: { projectId },
    orderBy: { createdAt: 'asc' },
  })
  return rows.flatMap((row) => {
    if (row.provider !== 'codeshare' || row.mode !== 'external-link') return []
    return [{ id: row.id, provider: 'codeshare' as const, url: row.url, mode: 'external-link' as const, createdAt: row.createdAt.toISOString() }]
  })
}

export async function attachCodeshare(projectId: string, rawUrl: string) {
  const url = codeshareUrl(rawUrl)
  const row = await prisma.externalWorkspace.upsert({
    where: { projectId_provider: { projectId, provider: 'codeshare' } },
    create: { projectId, provider: 'codeshare', url, mode: 'external-link' },
    update: { url, mode: 'external-link' },
  })
  return { id: row.id, provider: 'codeshare' as const, url: row.url, mode: 'external-link' as const, createdAt: row.createdAt.toISOString() }
}

export async function detachWorkspace(projectId: string, workspaceId: string) {
  const row = await prisma.externalWorkspace.findFirst({ where: { id: workspaceId, projectId } })
  if (!row) throw new HttpError(404, 'That external link is not on this project.')
  await prisma.externalWorkspace.delete({ where: { id: row.id } })
}
