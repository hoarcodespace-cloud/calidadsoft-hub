import type { FileKind } from '@calidad/shared'
import { authorize } from '@/lib/access'
import { createFile, listFiles } from '@/lib/files'
import { asRecord, fail, readJson } from '@/lib/http'

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'read')
    return Response.json({ files: await listFiles(projectId) })
  } catch (error) {
    return fail(error)
  }
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params
    await authorize(projectId, 'edit')
    const body = asRecord(await readJson(request))
    const name = typeof body?.name === 'string' ? body.name : ''
    const type = body?.type === 'FOLDER' ? 'FOLDER' : body?.type === 'FILE' ? 'FILE' : ''
    const parentPath = typeof body?.parentPath === 'string' ? body.parentPath : ''
    if (!type) return Response.json({ error: 'Choose a file or a folder.' }, { status: 400 })
    const file = await createFile(projectId, { name, type: type as FileKind, parentPath })
    return Response.json({ file }, { status: 201 })
  } catch (error) {
    return fail(error)
  }
}
