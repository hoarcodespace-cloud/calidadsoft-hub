import { canEdit, canManage, ROLES, type Role } from '@calidad/shared'
import { prisma } from './db'
import { HttpError } from './http'

export type Actor = {
  id: string
  name: string
  email: string
  avatar: string | null
}

let actorPromise: Promise<Actor> | null = null

export function getActor(): Promise<Actor> {
  actorPromise ??= loadActor()
  return actorPromise
}

async function loadActor(): Promise<Actor> {
  if (process.env.AUTH_MODE === 'session') {
    throw new HttpError(503, 'Sign-in is not configured yet.')
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_AUTH !== 'true') {
    throw new HttpError(503, 'This server is in production and still using local development access.')
  }
  const email = (process.env.DEV_USER_EMAIL ?? 'dev@localhost').trim().toLowerCase()
  const name = process.env.DEV_USER_NAME ?? 'You'
  const user = await prisma.user.upsert({
    where: { email },
    update: { name },
    create: { email, name },
  })
  return { id: user.id, name: user.name, email: user.email, avatar: user.avatar }
}

export async function authorize(projectId: string, permission: 'read' | 'edit' | 'manage') {
  const actor = await getActor()
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { members: true },
  })
  if (!project) throw new HttpError(404, 'That project does not exist.')
  const membership = project.members.find((member) => member.userId === actor.id)
  const role = (project.ownerId === actor.id ? 'OWNER' : membership?.role) as Role | undefined
  if (!role || !ROLES.includes(role)) throw new HttpError(403, 'You do not have access to this project.')
  if (permission === 'edit' && !canEdit(role)) {
    throw new HttpError(403, 'You can view this project, but not change it.')
  }
  if (permission === 'manage' && !canManage(role)) {
    throw new HttpError(403, 'Only the owner can manage collaborators.')
  }
  return { actor, project, role }
}
