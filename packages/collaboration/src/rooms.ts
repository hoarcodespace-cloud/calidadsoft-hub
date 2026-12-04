export function logicalRoom(projectId: string, filePath: string) {
  const path = filePath.replace(/^\/+/, '')
  if (!projectId || !path || path.split('/').some((part) => part === '..' || part === '')) {
    throw new Error('That file path is not valid.')
  }
  return `project:${projectId}:file/${path}`
}

export function serverRoom(projectId: string, fileId: string) {
  return `${projectId}/${fileId}`
}

export function treeRoom(projectId: string) {
  return `${projectId}/tree`
}
