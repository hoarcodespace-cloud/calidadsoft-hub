import { timingSafeEqual } from 'crypto'
import { authorize, getActor, type Actor } from './access'
import { HttpError } from './http'

/** Cap ChatGPT Actions payloads so list/read stay within model context limits. */
export const GPT_CONTENT_MAX_CHARS = 60_000

export type GptAuth = {
  actor: Actor
}

function readBearer(request: Request): string | null {
  const header = request.headers.get('authorization')
  if (!header) return null
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim() || null
}

function secretsEqual(provided: string, expected: string): boolean {
  const left = Buffer.from(provided)
  const right = Buffer.from(expected)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

/**
 * Authenticate a ChatGPT Actions request with GPT_ACTIONS_SECRET (Bearer).
 * Uses the same local actor as the IDE so authorize() / membership checks apply.
 */
export async function requireGptActions(request: Request): Promise<GptAuth> {
  const expected = process.env.GPT_ACTIONS_SECRET?.trim() ?? ''
  if (!expected) {
    throw new HttpError(503, 'ChatGPT Actions are not configured. Set GPT_ACTIONS_SECRET.')
  }
  const provided = readBearer(request)
  if (!provided || !secretsEqual(provided, expected)) {
    throw new HttpError(401, 'Invalid or missing Bearer token.')
  }
  const actor = await getActor()
  return { actor }
}

/** Resolve a path projectId; "default" maps to GPT_ACTIONS_PROJECT_ID when set. */
export function resolveGptProjectId(projectId: string): string {
  if (projectId !== 'default') return projectId
  const fallback = process.env.GPT_ACTIONS_PROJECT_ID?.trim() ?? ''
  if (!fallback) {
    throw new HttpError(400, 'Set GPT_ACTIONS_PROJECT_ID or pass a real projectId (not "default").')
  }
  return fallback
}

export async function authorizeGpt(request: Request, projectId: string, permission: 'read' | 'edit') {
  await requireGptActions(request)
  return authorize(resolveGptProjectId(projectId), permission)
}

export function truncateContent(content: string): { content: string; truncated: boolean; totalChars: number } {
  const totalChars = content.length
  if (totalChars <= GPT_CONTENT_MAX_CHARS) {
    return { content, truncated: false, totalChars }
  }
  return {
    content: content.slice(0, GPT_CONTENT_MAX_CHARS),
    truncated: true,
    totalChars,
  }
}
