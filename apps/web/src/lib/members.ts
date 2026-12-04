import { ROLES, type Role } from '@calidad/shared'
import { prisma } from './db'
import { HttpError } from './http'

export type MemberDto = {
  id: string
  role: Role
  user: { id: string; name: string; email: string; avatar: string | null }
}

export async function listMembers(projectId: string): Promise<MemberDto[]> {
  const members = await prisma.projectMember.findMany({
    where: { projectId },
    include: { user: true },
    orderBy: { createdAt: 'asc' },
  })
  return members.map((member) => ({
    id: member.id,
    role: member.role as Role,
    user: { id: member.user.id, name: member.user.name, email: member.user.email, avatar: member.user.avatar },
  }))
}

export async function inviteMember(projectId: string, ownerId: string, email: string, role: Role) {
  const normalized = email.trim().toLowerCase()
  if (!normalized || !normalized.includes('@') || normalized.length > 200) {
    throw new HttpError(400, 'Enter the email address of an existing account.')
  }
  if (!ROLES.includes(role) || role === 'OWNER') {
    throw new HttpError(400, 'Choose editor or viewer.')
  }
  const user = await prisma.user.findUnique({ where: { email: normalized } })
  if (!user) throw new HttpError(404, 'No account exists for that email yet.')
  if (user.id === ownerId) throw new HttpError(400, 'The owner is already on this project.')
  const member = await prisma.projectMember.upsert({
    where: { projectId_userId: { projectId, userId: user.id } },
    update: { role },
    create: { projectId, userId: user.id, role },
    include: { user: true },
  })
  return {
    id: member.id,
    role: member.role as Role,
    user: { id: member.user.id, name: member.user.name, email: member.user.email, avatar: member.user.avatar },
  } satisfies MemberDto
}

export async function changeMemberRole(projectId: string, memberId: string, role: Role) {
  if (!ROLES.includes(role) || role === 'OWNER') throw new HttpError(400, 'Choose editor or viewer.')
  const member = await prisma.projectMember.findFirst({ where: { id: memberId, projectId } })
  if (!member) throw new HttpError(404, 'That collaborator is not on this project.')
  if (member.role === 'OWNER') throw new HttpError(400, 'The owner role stays with the project owner.')
  const updated = await prisma.projectMember.update({
    where: { id: member.id },
    data: { role },
    include: { user: true },
  })
  return {
    id: updated.id,
    role: updated.role as Role,
    user: { id: updated.user.id, name: updated.user.name, email: updated.user.email, avatar: updated.user.avatar },
  } satisfies MemberDto
}

export async function removeMember(projectId: string, memberId: string) {
  const member = await prisma.projectMember.findFirst({ where: { id: memberId, projectId } })
  if (!member) throw new HttpError(404, 'That collaborator is not on this project.')
  if (member.role === 'OWNER') throw new HttpError(400, 'The owner cannot be removed.')
  await prisma.projectMember.delete({ where: { id: member.id } })
}
