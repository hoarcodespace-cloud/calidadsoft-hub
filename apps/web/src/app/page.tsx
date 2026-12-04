import { ProjectHome } from '@/components/home/ProjectHome'
import { SetupError } from '@/components/SetupError'
import { getActor } from '@/lib/access'
import { listProjects } from '@/lib/projects'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  try {
    const actor = await getActor()
    const projects = await listProjects(actor.id)
    return <ProjectHome projects={projects} />
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The database could not be reached.'
    return <SetupError detail={detail} />
  }
}
