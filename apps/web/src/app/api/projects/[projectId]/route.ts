import { authorize } from '@/lib/access'

export const dynamic = 'force-dynamic'
import { listFiles } from '@/lib/files'
import { fail, readJson, asRecord } from '@/lib/http'
import { listMembers } from '@/lib/members'
import { deleteProject, renameProject, toProject } from '@/lib/projects'

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    const { actor, project, role } = await authorize(projectId, 'read')
    const [files, members] = await Promise.all([listFiles(projectId), listMembers(projectId)])
    return Response.json({ project: toProject(project, role, files.length), files, members, actor })
  } catch (error) {
    return fail(error)
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    const { role } = await authorize(projectId, 'manage')
    const body = asRecord(await readJson(request))
    if (typeof body?.name !== 'string') {
      return Response.json({ error: 'A project name is required.' }, { status: 400 })
    }
    const project = await renameProject(projectId, body.name)
    return Response.json({ project: toProject(project, role) })
  } catch (error) {
    return fail(error)
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'manage')
    await deleteProject(projectId)
    return Response.json({ ok: true })
  } catch (error) {
    return fail(error)
  }
}
