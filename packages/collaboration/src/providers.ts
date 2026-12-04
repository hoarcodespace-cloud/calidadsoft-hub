import type { CollaborationProvider, ProviderCapabilities, ProviderConfig, Unsubscribe } from './types.ts'

export class ProviderError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderError'
  }
}

const live: ProviderCapabilities = {
  realtimeSync: true,
  importFiles: true,
  exportFiles: true,
  presence: true,
  cursors: true,
}

const externalOnly: ProviderCapabilities = {
  realtimeSync: false,
  importFiles: false,
  exportFiles: false,
  presence: false,
  cursors: false,
}

function unavailable(name: string, capabilities: ProviderCapabilities, reason: string): CollaborationProvider {
  return {
    id: name.toLowerCase().replace(/\s+/g, '-'),
    name,
    getCapabilities: () => capabilities,
    async connect(_config: ProviderConfig) {},
    async disconnect() {},
    async subscribe(): Promise<Unsubscribe> {
      throw new ProviderError(reason)
    },
    async pushChanges() {
      throw new ProviderError(reason)
    },
  }
}

export const nativeProvider: CollaborationProvider = {
  id: 'native',
  name: 'Native browser',
  getCapabilities: () => live,
  async connect(_config: ProviderConfig) {},
  async disconnect() {},
  async subscribe(): Promise<Unsubscribe> {
    throw new ProviderError('The open browser editor already subscribes through Monaco and Yjs.')
  },
  async pushChanges() {
    throw new ProviderError('Native sync applies incremental Yjs updates. It does not replace the whole file.')
  },
}

export const vscodeProvider: CollaborationProvider = {
  id: 'vscode',
  name: 'VS Code',
  getCapabilities: () => ({ ...live }),
  async connect() {},
  async disconnect() {},
  async subscribe(): Promise<Unsubscribe> {
    throw new ProviderError('The VS Code extension is not installed. It will use the same Yjs rooms as the browser.')
  },
  async pushChanges() {
    throw new ProviderError('The VS Code extension is not installed. It will use the same Yjs rooms as the browser.')
  },
}

const noLiveApi = 'This service has no official live document API. Real-time sync is not available.'

export const codeshareProvider = {
  ...unavailable('Codeshare', externalOnly, noLiveApi),
  id: 'codeshare',
  name: 'Codeshare',
}

export const codesandboxProvider = {
  ...unavailable('CodeSandbox', externalOnly, noLiveApi),
  id: 'codesandbox',
  name: 'CodeSandbox',
}

export const stackblitzProvider = {
  ...unavailable('StackBlitz', externalOnly, noLiveApi),
  id: 'stackblitz',
  name: 'StackBlitz',
}

export const githubProvider: CollaborationProvider = {
  id: 'github',
  name: 'GitHub',
  getCapabilities: () => externalOnly,
  async connect() {},
  async disconnect() {},
  async subscribe(): Promise<Unsubscribe> {
    throw new ProviderError('GitHub does not offer live document sync. Git import and export are not connected yet.')
  },
  async pushChanges() {
    throw new ProviderError('GitHub does not offer live document sync. Git import and export are not connected yet.')
  },
}

export const vscodeProtocol = {
  transport: 'y-websocket',
  auth: 'GET /api/projects/:projectId/collab returns a WebSocket URL and a signed token.',
  fileRoom: 'serverRoom(projectId, fileId)',
  treeRoom: 'treeRoom(projectId)',
  textField: 'monaco',
  treeField: 'tree',
} as const
