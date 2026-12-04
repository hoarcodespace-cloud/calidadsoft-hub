import { authorize } from './access'
import { listFiles } from './files'
import { listMembers } from './members'
import { toProject } from './projects'
import type { Workspace } from './types'
import { listWorkspaces } from './workspaces'

export async function loadWorkspace(projectId: string): Promise<Workspace> {
  const { actor, project, role } = await authorize(projectId, 'read')
  const [files, members, links] = await Promise.all([listFiles(projectId), listMembers(projectId), listWorkspaces(projectId)])
  return {
    actor,
    project: toProject(project, role, files.length),
    files,
    members,
    links,
  }
}
