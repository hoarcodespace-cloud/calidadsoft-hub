import { ROLES, type Role } from '@calidad/shared'
import { authorize } from '@/lib/access'
import { asRecord, fail, readJson } from '@/lib/http'
import { changeMemberRole, removeMember } from '@/lib/members'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string; memberId: string }> },
) {
  try {
    const { projectId, memberId } = await context.params
    await authorize(projectId, 'manage')
    const body = asRecord(await readJson(request))
    const role = typeof body?.role === 'string' ? body.role : ''
    if (!ROLES.includes(role as Role)) {
      return Response.json({ error: 'Choose editor or viewer.' }, { status: 400 })
    }
    const member = await changeMemberRole(projectId, memberId, role as Role)
    return Response.json({ member })
  } catch (error) {
    return fail(error)
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string; memberId: string }> },
) {
  try {
    const { projectId, memberId } = await context.params
    await authorize(projectId, 'manage')
    await removeMember(projectId, memberId)
    return Response.json({ ok: true })
  } catch (error) {
    return fail(error)
  }
}
