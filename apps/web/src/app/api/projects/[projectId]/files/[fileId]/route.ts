import { authorize } from '@/lib/access'
import { deleteFile, updateFile } from '@/lib/files'
import { asRecord, fail, readJson } from '@/lib/http'

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string; fileId: string }> }) {
  try {
    const { projectId, fileId } = await context.params
    await authorize(projectId, 'edit')
    const body = asRecord(await readJson(request))
    const input: { name?: string; parentPath?: string; content?: string } = {}
    if (typeof body?.name === 'string') input.name = body.name
    if (typeof body?.parentPath === 'string') input.parentPath = body.parentPath
    if (typeof body?.content === 'string') input.content = body.content
    const result = await updateFile(projectId, fileId, input)
    return Response.json(result)
  } catch (error) {
    return fail(error)
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ projectId: string; fileId: string }> }) {
  try {
    const { projectId, fileId } = await context.params
    await authorize(projectId, 'edit')
    return Response.json(await deleteFile(projectId, fileId))
  } catch (error) {
    return fail(error)
  }
}
