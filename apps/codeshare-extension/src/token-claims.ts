export type TokenClaims = {
  role: 'OWNER' | 'EDITOR' | 'VIEWER'
  exp: number
}

export function readTokenClaims(token: string): TokenClaims | null {
  const body = token.split('.')[0]
  if (!body) return null
  try {
    const parsed = JSON.parse(decodeBase64Url(body)) as { role?: unknown; exp?: unknown }
    if (parsed.role !== 'OWNER' && parsed.role !== 'EDITOR' && parsed.role !== 'VIEWER') return null
    if (typeof parsed.exp !== 'number') return null
    return { role: parsed.role, exp: parsed.exp }
  } catch {
    return null
  }
}

function decodeBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return atob(padded)
}
