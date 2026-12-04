'use client'

import { createProviderRegistry, type ProviderStatus } from '@calidad/collaboration'

const registry = createProviderRegistry()

const capabilityLabels = [
  ['realtimeSync', 'Live sync'],
  ['cursors', 'Remote cursors'],
  ['presence', 'Presence'],
] as const

export function ConnectDialog({
  link,
  onClose,
}: {
  link: 'connecting' | 'live' | 'offline'
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center bg-black/50 px-4 pt-16" onMouseDown={onClose}>
      <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-md border border-[#3c3c3c] bg-[#252526] shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#3c3c3c] px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Connect editor</h2>
          <button aria-label="Close connect dialog" className="text-[#cccccc]" onClick={onClose}>×</button>
        </div>
        <ul className="space-y-3 px-4 py-4">
          {registry.list().map((provider) => {
            const capabilities = provider.getCapabilities()
            const status = providerStatus(provider.id, capabilities.realtimeSync, link)
            return (
              <li key={provider.id} className="rounded border border-[#3c3c3c] px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-white">{provider.name}</span>
                  <span className={`text-xs ${status === 'connected' ? 'text-[#89d185]' : 'text-[#8a8a8a]'}`}>{statusLabel[status]}</span>
                </div>
                <ul className="mt-2 space-y-1">
                  {capabilityLabels.map(([key, label]) => (
                    <li key={key} className="text-xs text-[#cccccc]">
                      {label} {capabilities[key] ? 'yes' : 'no'}
                    </li>
                  ))}
                </ul>
                {provider.id === 'codeshare' && (
                  <p className="mt-2 text-xs leading-4 text-[#8a8a8a]">
                    CodeShare has no document API. The Calidad extension keeps the open CodeShare tab and one project file in sync.
                  </p>
                )}
                {!capabilities.realtimeSync && provider.id !== 'codeshare' && (
                  <p className="mt-2 text-xs leading-4 text-[#8a8a8a]">
                    Live sync stays off until this provider has an official document API. The shared document remains this project.
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function providerStatus(id: string, realtime: boolean, link: 'connecting' | 'live' | 'offline'): ProviderStatus {
  if (!realtime) return 'external-only'
  if (id === 'vscode') return 'not-connected'
  if (link === 'live') return 'connected'
  if (link === 'connecting') return 'reconnecting'
  return 'offline'
}

const statusLabel: Record<ProviderStatus, string> = {
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
  'read-only': 'Read only',
  'not-connected': 'Not connected',
  'external-only': 'External only',
  unsupported: 'Provider unsupported',
}
