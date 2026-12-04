export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status })
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function fail(error: unknown) {
  if (error instanceof HttpError) return jsonError(error.status, error.message)
  console.error(error)
  return jsonError(500, 'Something went wrong while saving that change.')
}
