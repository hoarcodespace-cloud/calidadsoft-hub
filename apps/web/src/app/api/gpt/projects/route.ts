import { requireGptActions } from '@/lib/gpt-actions'
import { fail } from '@/lib/http'
import { listProjects } from '@/lib/projects'

export async function GET(request: Request) {
  try {
    const { actor } = await requireGptActions(request)
    const projects = await listProjects(actor.id)
    return Response.json({
      projects: projects.map((project) => ({
        id: project.id,
        name: project.name,
        language: project.language,
        entryPath: project.entryPath,
        role: project.role,
        fileCount: project.fileCount ?? 0,
        updatedAt: project.updatedAt,
      })),
    })
  } catch (error) {
    return fail(error)
  }
}
