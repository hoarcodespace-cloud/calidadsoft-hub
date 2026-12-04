import { authorizeGpt, truncateContent } from '@/lib/gpt-actions'
import { getFile, updateFile } from '@/lib/files'
import { asRecord, fail, readJson } from '@/lib/http'

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; fileId: string }> },
) {
  try {
    const { projectId: rawId, fileId } = await context.params
    const { project } = await authorizeGpt(request, rawId, 'read')
    const file = await getFile(project.id, fileId)
    if (file.type !== 'FILE') {
      return Response.json({
        file: {
          id: file.id,
          name: file.name,
          path: file.path,
          type: file.type,
          updatedAt: file.updatedAt,
        },
      })
    }
    const body = truncateContent(file.content)
    return Response.json({
      file: {
        id: file.id,
        name: file.name,
        path: file.path,
        type: file.type,
        updatedAt: file.updatedAt,
        content: body.content,
        truncated: body.truncated,
        totalChars: body.totalChars,
      },
    })
  } catch (error) {
    return fail(error)
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string; fileId: string }> },
) {
  try {
    const { projectId: rawId, fileId } = await context.params
    const { project } = await authorizeGpt(request, rawId, 'edit')
    const body = asRecord(await readJson(request))
    const input: { name?: string; parentPath?: string; content?: string } = {}
    if (typeof body?.name === 'string') input.name = body.name
    if (typeof body?.parentPath === 'string') input.parentPath = body.parentPath
    if (typeof body?.content === 'string') input.content = body.content
    const result = await updateFile(project.id, fileId, input)
    const file = result.file
    const content =
      file.type === 'FILE' ? truncateContent(file.content) : { content: '', truncated: false, totalChars: 0 }
    return Response.json({
      file: {
        id: file.id,
        name: file.name,
        path: file.path,
        type: file.type,
        updatedAt: file.updatedAt,
        ...(file.type === 'FILE'
          ? { content: content.content, truncated: content.truncated, totalChars: content.totalChars }
          : {}),
      },
    })
  } catch (error) {
    return fail(error)
  }
}
