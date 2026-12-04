import { signCollabToken } from '@calidad/shared/token'
import { authorize } from '@/lib/access'
import { fail } from '@/lib/http'

export const dynamic = 'force-dynamic'

const twelveHours = 12 * 60 * 60 * 1000

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    const { actor, role } = await authorize(projectId, 'read')
    const secret = process.env.COLLAB_SECRET
    if (!secret) {
      return Response.json({ error: 'Live collaboration is not configured.' }, { status: 503 })
    }
    const token = signCollabToken(
      {
        userId: actor.id,
        projectId,
        role,
        name: actor.name,
        exp: Date.now() + twelveHours,
      },
      secret,
    )
    return Response.json({
      url: process.env.COLLAB_PUBLIC_URL ?? 'ws://127.0.0.1:4001',
      token,
    })
  } catch (error) {
    return fail(error)
  }
}
