import { ROLES, type Role } from '@calidad/shared'
import { authorize } from '@/lib/access'
import { asRecord, fail, readJson } from '@/lib/http'
import { inviteMember, listMembers } from '@/lib/members'

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'read')
    return Response.json({ members: await listMembers(projectId) })
  } catch (error) {
    return fail(error)
  }
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    const { project } = await authorize(projectId, 'manage')
    const body = asRecord(await readJson(request))
    const email = typeof body?.email === 'string' ? body.email : ''
    const role = typeof body?.role === 'string' ? body.role : ''
    if (!ROLES.includes(role as Role)) {
      return Response.json({ error: 'Choose editor or viewer.' }, { status: 400 })
    }
    const member = await inviteMember(projectId, project.ownerId, email, role as Role)
    return Response.json({ member }, { status: 201 })
  } catch (error) {
    return fail(error)
  }
}
