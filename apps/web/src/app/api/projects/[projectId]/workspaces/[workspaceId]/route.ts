import { authorize } from '@/lib/access'
import { fail } from '@/lib/http'
import { detachWorkspace } from '@/lib/workspaces'

export async function DELETE(_request: Request, context: { params: Promise<{ projectId: string; workspaceId: string }> }) {
  try {
    const { projectId, workspaceId } = await context.params
    await authorize(projectId, 'edit')
    await detachWorkspace(projectId, workspaceId)
    return Response.json({ ok: true })
  } catch (error) {
    return fail(error)
  }
}
