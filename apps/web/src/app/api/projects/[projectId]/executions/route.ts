import { canRun } from '@calidad/shared'
import { authorize } from '@/lib/access'
import { fail } from '@/lib/http'
import { runProjectExecution } from '@/lib/runner'

export async function POST(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    const { actor, project, role } = await authorize(projectId, 'read')
    if (!canRun(role)) {
      return Response.json({ error: 'Viewers can watch output, but cannot run this project.' }, { status: 403 })
    }

    const result = await runProjectExecution({
      projectId,
      userId: actor.id,
      language: project.language,
      entryPath: project.entryPath,
    })

    return Response.json(result)
  } catch (error) {
    return fail(error)
  }
}
