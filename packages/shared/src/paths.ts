export const LIMITS = {
  name: 128,
  path: 512,
  depth: 12,
  fileBytes: 512 * 1024,
  projectName: 80,
} as const

export class PathError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PathError'
  }
}

export function validateEntryName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new PathError('A name is required.')
  if (trimmed.length > LIMITS.name) throw new PathError('That name is too long.')
  if (trimmed === '.' || trimmed === '..') throw new PathError('That name is not allowed.')
  if (/[\\/\0]/.test(trimmed)) throw new PathError('Names cannot contain slashes.')
  if (/[\u0000-\u001f]/.test(trimmed)) throw new PathError('That name contains hidden characters.')
  return trimmed
}

export function normalizePath(input: string): string {
  if (typeof input !== 'string') throw new PathError('A path is required.')
  if (input.includes('\0') || input.includes('\\')) throw new PathError('That path is not allowed.')
  if (input.startsWith('/') || /^[a-zA-Z]:/.test(input)) throw new PathError('Use a path inside the project.')
  const parts = input.split('/').filter((part) => part.length > 0)
  if (parts.some((part) => part === '.' || part === '..')) throw new PathError('That path is not allowed.')
  for (const part of parts) validateEntryName(part)
  const path = parts.join('/')
  if (path.length > LIMITS.path) throw new PathError('That path is too long.')
  if (parts.length > LIMITS.depth) throw new PathError('That folder is nested too deeply.')
  return path
}

export function joinPath(parent: string, name: string): string {
  const base = parent ? normalizePath(parent) : ''
  const entry = validateEntryName(name)
  return normalizePath(base ? `${base}/${entry}` : entry)
}

export function parentPath(path: string): string {
  const normalized = normalizePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? '' : normalized.slice(0, index)
}

export function baseName(path: string): string {
  const normalized = normalizePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? normalized : normalized.slice(index + 1)
}

export function isInside(path: string, folder: string): boolean {
  const file = normalizePath(path)
  const root = normalizePath(folder)
  return file === root || file.startsWith(`${root}/`)
}

export function replacePathPrefix(path: string, from: string, to: string): string {
  const current = normalizePath(path)
  const source = normalizePath(from)
  const target = to ? normalizePath(to) : ''
  if (current === source) return target
  if (!current.startsWith(`${source}/`)) throw new PathError('That path is outside the folder being moved.')
  const rest = current.slice(source.length + 1)
  return normalizePath(target ? `${target}/${rest}` : rest)
}

export function validateProjectName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new PathError('A project name is required.')
  if (trimmed.length > LIMITS.projectName) throw new PathError('That project name is too long.')
  if (/[\u0000-\u001f]/.test(trimmed)) throw new PathError('That project name contains hidden characters.')
  return trimmed
}

export function validateFileContent(content: string): string {
  if (typeof content !== 'string') throw new PathError('File content must be text.')
  if (new TextEncoder().encode(content).length > LIMITS.fileBytes) {
    throw new PathError('That file is larger than 512 KB.')
  }
  return content
}
