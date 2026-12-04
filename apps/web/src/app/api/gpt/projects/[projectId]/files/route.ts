import type { FileKind } from '@calidad/shared'
import { authorizeGpt } from '@/lib/gpt-actions'
import { createFile, listFiles } from '@/lib/files'
import { asRecord, fail, readJson } from '@/lib/http'

export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId: rawId } = await context.params
    const { project } = await authorizeGpt(request, rawId, 'read')
    const files = await listFiles(project.id)
    return Response.json({
      projectId: project.id,
      files: files.map((file) => ({
        id: file.id,
        name: file.name,
        path: file.path,
        type: file.type,
        updatedAt: file.updatedAt,
      })),
    })
  } catch (error) {
    return fail(error)
  }
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId: rawId } = await context.params
    const { project } = await authorizeGpt(request, rawId, 'edit')
    const body = asRecord(await readJson(request))
    const name = typeof body?.name === 'string' ? body.name : ''
    const type = body?.type === 'FOLDER' ? 'FOLDER' : body?.type === 'FILE' ? 'FILE' : ''
    const parentPath = typeof body?.parentPath === 'string' ? body.parentPath : ''
    if (!type) return Response.json({ error: 'Choose a file or a folder.' }, { status: 400 })
    const file = await createFile(project.id, { name, type: type as FileKind, parentPath })
    return Response.json(
      {
        file: {
          id: file.id,
          name: file.name,
          path: file.path,
          type: file.type,
          updatedAt: file.updatedAt,
        },
      },
      { status: 201 },
    )
  } catch (error) {
    return fail(error)
  }
}
