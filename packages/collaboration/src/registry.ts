import {
  codesandboxProvider,
  codeshareProvider,
  githubProvider,
  nativeProvider,
  stackblitzProvider,
  vscodeProvider,
} from './providers.ts'
import type { CollaborationProvider } from './types.ts'

export function createProviderRegistry(providers: CollaborationProvider[] = defaultProviders()) {
  const byId = new Map(providers.map((provider) => [provider.id, provider]))
  return {
    list: () => [...byId.values()],
    get(id: string) {
      const provider = byId.get(id)
      if (!provider) throw new Error(`Unknown collaboration provider: ${id}`)
      return provider
    },
  }
}

export function defaultProviders(): CollaborationProvider[] {
  return [nativeProvider, vscodeProvider, codeshareProvider, codesandboxProvider, stackblitzProvider, githubProvider]
}
