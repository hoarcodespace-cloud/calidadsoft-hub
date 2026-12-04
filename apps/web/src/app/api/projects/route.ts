import { LANGUAGES, type ProjectLanguage } from '@calidad/shared'
import { getActor } from '@/lib/access'
import { fail, readJson, asRecord } from '@/lib/http'
import { createProject, listProjects } from '@/lib/projects'

export async function GET() {
  try {
    const actor = await getActor()
    const projects = await listProjects(actor.id)
    return Response.json({ projects, actor })
  } catch (error) {
    return fail(error)
  }
}

export async function POST(request: Request) {
  try {
    const body = asRecord(await readJson(request))
    const name = typeof body?.name === 'string' ? body.name : ''
    const language = typeof body?.language === 'string' ? body.language : ''
    if (!LANGUAGES.includes(language as ProjectLanguage)) {
      return Response.json({ error: 'Choose a language from the list.' }, { status: 400 })
    }
    const actor = await getActor()
    const project = await createProject(actor.id, { name, language: language as ProjectLanguage })
    return Response.json({ project }, { status: 201 })
  } catch (error) {
    return fail(error)
  }
}
