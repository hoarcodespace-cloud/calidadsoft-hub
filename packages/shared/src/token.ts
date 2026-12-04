import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Role } from './roles.ts'

export type CollabToken = {
  userId: string
  projectId: string
  role: Role
  name: string
  exp: number
}

export function signCollabToken(payload: CollabToken, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${signature}`
}

export function verifyCollabToken(token: string, secret: string): CollabToken | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [body, signature] = parts
  if (!body || !signature) return null
  const expected = createHmac('sha256', secret).update(body).digest('base64url')
  const actualBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<CollabToken>
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null
    if (typeof parsed.userId !== 'string' || typeof parsed.projectId !== 'string' || typeof parsed.name !== 'string') return null
    if (parsed.role !== 'OWNER' && parsed.role !== 'EDITOR' && parsed.role !== 'VIEWER') return null
    return {
      userId: parsed.userId,
      projectId: parsed.projectId,
      role: parsed.role,
      name: parsed.name,
      exp: parsed.exp,
    }
  } catch {
    return null
  }
}
