export { ProviderError, vscodeProtocol } from './providers.ts'
export { createProviderRegistry, defaultProviders } from './registry.ts'
export { logicalRoom, serverRoom, treeRoom } from './rooms.ts'
export type {
  CollaborationProvider,
  ProviderCapabilities,
  ProviderConfig,
  ProviderStatus,
  Unsubscribe,
} from './types.ts'
