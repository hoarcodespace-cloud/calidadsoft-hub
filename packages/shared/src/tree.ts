export type FileKind = 'FILE' | 'FOLDER'

export type TreeNode = {
  id: string
  name: string
  path: string
  type: FileKind
  children: TreeNode[]
}

export type FlatEntry = {
  id: string
  name: string
  path: string
  type: FileKind
}

export function buildTree(entries: FlatEntry[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>()
  const roots: TreeNode[] = []
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path))
  for (const entry of sorted) {
    nodes.set(entry.path, { ...entry, children: [] })
  }
  for (const entry of sorted) {
    const node = nodes.get(entry.path)
    if (!node) continue
    const slash = entry.path.lastIndexOf('/')
    const parent = slash === -1 ? '' : entry.path.slice(0, slash)
    const parentNode = parent ? nodes.get(parent) : undefined
    if (parentNode && parentNode.type === 'FOLDER') parentNode.children.push(node)
    else roots.push(node)
  }
  const byTypeThenName = (a: TreeNode, b: TreeNode) => {
    if (a.type !== b.type) return a.type === 'FOLDER' ? -1 : 1
    return a.name.localeCompare(b.name)
  }
  const sortNodes = (list: TreeNode[]) => {
    list.sort(byTypeThenName)
    for (const node of list) sortNodes(node.children)
  }
  sortNodes(roots)
  return roots
}
