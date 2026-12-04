import { entryFile, LANGUAGES, type ProjectLanguage, type Role } from '@calidad/shared'
import { PathError, validateProjectName } from '@calidad/shared'
import type { Project } from '@prisma/client'
import { prisma } from './db'
import { HttpError } from './http'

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

function asLanguage(language: string): ProjectLanguage {
  if (!LANGUAGES.includes(language as ProjectLanguage)) {
    throw new HttpError(500, 'This project has an unknown language.')
  }
  return language as ProjectLanguage
}

export function toProject(project: Project, role: Role, fileCount?: number): ProjectDto {
  return {
    id: project.id,
    name: project.name,
    language: asLanguage(project.language),
    entryPath: project.entryPath,
    role,
    fileCount,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }
}

export async function listProjects(userId: string) {
  const projects = await prisma.project.findMany({
    where: { members: { some: { userId } } },
    include: { members: { where: { userId } }, _count: { select: { files: true } } },
    orderBy: { updatedAt: 'desc' },
  })
  return projects.map((project) => {
    const role = (project.ownerId === userId ? 'OWNER' : project.members[0]?.role) as Role
    return toProject(project, role, project._count.files)
  })
}

export async function createProject(ownerId: string, input: { name: string; language: ProjectLanguage }) {
  let name = ''
  try {
    name = validateProjectName(input.name)
  } catch (error) {
    if (error instanceof PathError) throw new HttpError(400, error.message)
    throw error
  }
  if (!LANGUAGES.includes(input.language)) throw new HttpError(400, 'Choose a language from the list.')
  const starter = entryFile(input.language)
  const project = await prisma.project.create({
    data: {
      name,
      ownerId,
      language: input.language,
      entryPath: starter.name,
      members: { create: { userId: ownerId, role: 'OWNER' } },
      files: { create: { path: starter.name, name: starter.name, type: 'FILE', content: starter.content } },
    },
  })
  return toProject(project, 'OWNER', 1)
}

export async function renameProject(projectId: string, name: string) {
  let next = ''
  try {
    next = validateProjectName(name)
  } catch (error) {
    if (error instanceof PathError) throw new HttpError(400, error.message)
    throw error
  }
  return prisma.project.update({ where: { id: projectId }, data: { name: next } })
}

export async function deleteProject(projectId: string) {
  await prisma.project.delete({ where: { id: projectId } })
}
