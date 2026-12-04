import { authorize } from '@/lib/access'
import { asRecord, fail, readJson } from '@/lib/http'
import { attachCodeshare, listWorkspaces } from '@/lib/workspaces'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'read')
    return Response.json({ workspaces: await listWorkspaces(projectId) })
  } catch (error) {
    return fail(error)
  }
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'edit')
    const body = asRecord(await readJson(request))
    const url = typeof body?.url === 'string' ? body.url : ''
    const workspace = await attachCodeshare(projectId, url)
    return Response.json({ workspace }, { status: 201 })
  } catch (error) {
    return fail(error)
  }
}
