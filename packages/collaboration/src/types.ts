export type ProviderCapabilities = {
  realtimeSync: boolean
  importFiles: boolean
  exportFiles: boolean
  presence: boolean
  cursors: boolean
}

export type ProviderConfig = {
  url: string
  token: string
  projectId: string
  fileId?: string
  filePath?: string
}

export type Unsubscribe = () => void

export interface CollaborationProvider {
  id: string
  name: string
  connect(config: ProviderConfig): Promise<void>
  disconnect(): Promise<void>
  getCapabilities(): ProviderCapabilities
  subscribe(projectId: string, filePath: string, onChange: (content: string) => void): Promise<Unsubscribe>
  pushChanges(projectId: string, filePath: string, content: string): Promise<void>
}

export type ProviderStatus = 'connected' | 'reconnecting' | 'offline' | 'read-only' | 'not-connected' | 'external-only' | 'unsupported'
