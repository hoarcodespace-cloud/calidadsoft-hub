import {
  isInside,
  joinPath,
  normalizePath,
  parentPath,
  PathError,
  replacePathPrefix,
  validateEntryName,
  validateFileContent,
  type FileKind,
} from '@calidad/shared'
import type { ProjectFile } from '@prisma/client'
import { prisma } from './db'
import { HttpError } from './http'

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

function asKind(type: string): FileKind {
  if (type !== 'FILE' && type !== 'FOLDER') throw new HttpError(500, 'A project file has an unknown type.')
  return type
}

export function toFile(file: ProjectFile): FileDto {
  return {
    id: file.id,
    name: file.name,
    path: file.path,
    type: asKind(file.type),
    content: file.content,
    updatedAt: file.updatedAt.toISOString(),
  }
}

function toPatch(file: ProjectFile): FilePatch {
  return {
    id: file.id,
    name: file.name,
    path: file.path,
    type: asKind(file.type),
    updatedAt: file.updatedAt.toISOString(),
  }
}

function pathFailure(error: unknown): never {
  if (error instanceof PathError) throw new HttpError(400, error.message)
  throw error
}

async function requireFolder(projectId: string, folderPath: string) {
  if (!folderPath) return
  const folder = await prisma.projectFile.findUnique({
    where: { projectId_path: { projectId, path: folderPath } },
  })
  if (!folder || folder.type !== 'FOLDER') throw new HttpError(400, 'Choose a folder inside this project.')
}

export async function listFiles(projectId: string) {
  const files = await prisma.projectFile.findMany({
    where: { projectId },
    orderBy: { path: 'asc' },
  })
  return files.map(toFile)
}

export async function getFile(projectId: string, fileId: string) {
  const file = await prisma.projectFile.findFirst({ where: { id: fileId, projectId } })
  if (!file) throw new HttpError(404, 'That file does not exist.')
  return toFile(file)
}

export async function createFile(projectId: string, input: { parentPath?: string; name: string; type: FileKind }) {
  let parent = ''
  let path = ''
  try {
    parent = input.parentPath ? normalizePath(input.parentPath) : ''
    path = joinPath(parent, input.name)
  } catch (error) {
    pathFailure(error)
  }
  if (input.type !== 'FILE' && input.type !== 'FOLDER') throw new HttpError(400, 'Choose a file or a folder.')
  await requireFolder(projectId, parent)
  const clash = await prisma.projectFile.findUnique({ where: { projectId_path: { projectId, path } } })
  if (clash) throw new HttpError(409, 'Something with that name is already there.')
  const created = await prisma.$transaction(async (tx) => {
    const file = await tx.projectFile.create({
      data: { projectId, path, name: path.slice(path.lastIndexOf('/') + 1), type: input.type, content: '' },
    })
    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } })
    return file
  })
  return toFile(created)
}

export async function updateFile(
  projectId: string,
  fileId: string,
  input: { name?: string; parentPath?: string; content?: string },
) {
  const current = await prisma.projectFile.findFirst({ where: { id: fileId, projectId } })
  if (!current) throw new HttpError(404, 'That file does not exist.')
  const moving = input.name !== undefined || input.parentPath !== undefined
  const editing = input.content !== undefined
  if (!moving && !editing) throw new HttpError(400, 'Nothing to change.')
  if (editing && current.type !== 'FILE') throw new HttpError(400, 'Folders do not store text.')

  let content = current.content
  if (editing) {
    try {
      content = validateFileContent(input.content ?? '')
    } catch (error) {
      pathFailure(error)
    }
  }

  if (!moving) {
    const saved = await prisma.$transaction(async (tx) => {
      const file = await tx.projectFile.update({ where: { id: current.id }, data: { content } })
      await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } })
      return file
    })
    return { file: toFile(saved), changed: [toPatch(saved)] }
  }

  let nextPath = current.path
  let nextName = current.name
  try {
    nextName = input.name !== undefined ? validateEntryName(input.name) : current.name
    const nextParent = input.parentPath !== undefined ? (input.parentPath ? normalizePath(input.parentPath) : '') : parentPath(current.path)
    if (current.type === 'FOLDER' && nextParent && isInside(nextParent, current.path)) {
      throw new HttpError(400, 'A folder cannot be moved into itself.')
    }
    await requireFolder(projectId, nextParent)
    nextPath = joinPath(nextParent, nextName)
  } catch (error) {
    if (error instanceof HttpError) throw error
    pathFailure(error)
  }

  if (nextPath !== current.path) {
    const clash = await prisma.projectFile.findUnique({
      where: { projectId_path: { projectId, path: nextPath } },
    })
    if (clash) throw new HttpError(409, 'Something with that name is already there.')
  }

  const changed = await prisma.$transaction(async (tx) => {
    const updated: ProjectFile[] = []
    if (current.type === 'FOLDER' && nextPath !== current.path) {
      const children = await tx.projectFile.findMany({
        where: { projectId, path: { startsWith: `${current.path}/` } },
        orderBy: { path: 'desc' },
      })
      for (const child of children) {
        const rewritten = replacePathPrefix(child.path, current.path, nextPath)
        updated.push(await tx.projectFile.update({ where: { id: child.id }, data: { path: rewritten } }))
      }
    }
    const file = await tx.projectFile.update({
      where: { id: current.id },
      data: { name: nextName, path: nextPath, ...(editing ? { content } : {}) },
    })
    updated.push(file)
    const project = await tx.project.findUniqueOrThrow({ where: { id: projectId } })
    const entryMoved =
      project.entryPath === current.path || project.entryPath.startsWith(`${current.path}/`)
    await tx.project.update({
      where: { id: projectId },
      data: {
        updatedAt: new Date(),
        ...(entryMoved ? { entryPath: replacePathPrefix(project.entryPath, current.path, nextPath) } : {}),
      },
    })
    return updated
  })

  const saved = changed.find((file) => file.id === current.id) ?? current
  return { file: toFile(saved), changed: changed.map(toPatch) }
}

export async function deleteFile(projectId: string, fileId: string) {
  const current = await prisma.projectFile.findFirst({ where: { id: fileId, projectId } })
  if (!current) throw new HttpError(404, 'That file does not exist.')
  const deleted = await prisma.$transaction(async (tx) => {
    const victims =
      current.type === 'FOLDER'
        ? await tx.projectFile.findMany({
            where: { projectId, OR: [{ id: current.id }, { path: { startsWith: `${current.path}/` } }] },
          })
        : [current]
    await tx.projectFile.deleteMany({ where: { id: { in: victims.map((file) => file.id) } } })
    const project = await tx.project.findUniqueOrThrow({ where: { id: projectId } })
    const entryGone = victims.some((file) => file.path === project.entryPath)
    const replacement = entryGone
      ? await tx.projectFile.findFirst({ where: { projectId, type: 'FILE' }, orderBy: { path: 'asc' } })
      : null
    await tx.project.update({
      where: { id: projectId },
      data: {
        updatedAt: new Date(),
        ...(entryGone ? { entryPath: replacement?.path ?? '' } : {}),
      },
    })
    const nextEntry = entryGone ? (replacement?.path ?? '') : project.entryPath
    return { deletedIds: victims.map((file) => file.id), entryPath: nextEntry }
  })
  return deleted
}
