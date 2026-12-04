'use client'

import { useEffect, useState } from 'react'
import type { MemberDto, Peer } from '@/lib/types'

const labels = { OWNER: 'Owner', EDITOR: 'Editor', VIEWER: 'Viewer' }

type Tab = 'people' | 'settings'

export function PeoplePanel({
  members,
  actorId,
  peers,
  open,
  activePath,
  link,
  deviceLabel,
  onDevice,
  onConnect,
}: {
  members: MemberDto[]
  actorId: string
  peers: Peer[]
  open: boolean
  activePath: string | null
  link: 'connecting' | 'live' | 'offline'
  deviceLabel: string
  onDevice: (label: string) => void
  onConnect: () => void
}) {
  const [computer, setComputer] = useState(deviceLabel)
  const [tab, setTab] = useState<Tab>('people')
  useEffect(() => setComputer(deviceLabel), [deviceLabel])
  if (!open) return null
  const others = peers.filter((peer) => !peer.self)
  return (
    <aside className="flex h-full min-h-0 w-64 shrink-0 flex-col overflow-hidden border-l border-[#3c3c3c] bg-[#252526]">
      <div className="flex border-b border-[#3c3c3c]">
        <button
          type="button"
          className={`flex-1 px-3 py-2 text-[11px] font-semibold tracking-wide uppercase ${tab === 'people' ? 'border-b-2 border-[#0e639c] text-white' : 'text-[#8a8a8a] hover:text-[#cccccc]'}`}
          onClick={() => setTab('people')}
        >
          People
        </button>
        <button
          type="button"
          className={`flex-1 px-3 py-2 text-[11px] font-semibold tracking-wide uppercase ${tab === 'settings' ? 'border-b-2 border-[#0e639c] text-white' : 'text-[#8a8a8a] hover:text-[#cccccc]'}`}
          onClick={() => setTab('settings')}
        >
          Settings
        </button>
      </div>

      {tab === 'people' ? (
        <>
          <ul className="min-h-0 flex-1 overflow-auto">
            {others.length === 0 ? (
              <li className="px-3 py-3 text-[11px] leading-4 text-[#8a8a8a]">
                No other windows are live on this file yet. Open the project elsewhere to collaborate.
              </li>
            ) : (
              others.map((peer) => (
                <li key={peer.clientId} className="flex items-center gap-2 px-3 py-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: peer.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{peer.name}</span>
                    <span className="block truncate text-[11px] text-[#8a8a8a]">{peer.device}</span>
                    <span className="block truncate text-[11px] text-[#8a8a8a]">{activePath ?? 'No file open'}</span>
                  </span>
                </li>
              ))
            )}
          </ul>
          <p className="border-t border-[#3c3c3c] px-3 py-3 text-[11px] leading-4 text-[#8a8a8a]">
            {others.length > 0
              ? 'Edits and cursors in this file are shared with the other windows.'
              : 'Project members and editor connections are under Settings.'}
          </p>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="border-b border-[#3c3c3c] px-3 py-3">
            <div className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">This computer</div>
            <input
              value={computer}
              onChange={(event) => setComputer(event.target.value)}
              onBlur={() => onDevice(computer)}
              className="mt-2 w-full rounded border border-[#3c3c3c] bg-[#3c3c3c] px-2 py-1 text-xs text-white"
              aria-label="Name for this computer"
            />
          </div>
          <div className="border-b border-[#3c3c3c] px-3 py-3">
            <div className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">Project members</div>
            <ul className="mt-2">
              {members.map((member) => {
                const here = member.user.id === actorId
                return (
                  <li key={member.id} className="flex items-center gap-2 py-1.5">
                    <span className={`h-2 w-2 rounded-full ${here ? 'bg-[#89d185]' : 'bg-[#5a5a5a]'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{here ? 'You' : member.user.name}</span>
                      <span className="block text-[11px] text-[#8a8a8a]">{labels[member.role]}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="px-3 py-3">
            <div className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">Connections</div>
            <p className="mt-2 text-xs text-[#cccccc]">
              Native live sync — {link === 'live' ? 'Connected' : link === 'connecting' ? 'Reconnecting' : 'Offline'}
            </p>
            <p className="mt-1 text-xs text-[#8a8a8a]">VS Code — Not connected</p>
            <p className="mt-1 text-xs text-[#8a8a8a]">
              CodeShare — {peers.some((peer) => peer.source === 'codeshare') ? 'Live with this file' : 'Extension follow'}
            </p>
            <button className="mt-3 rounded bg-[#0e639c] px-2 py-1 text-xs text-white hover:bg-[#1177bb]" onClick={onConnect}>
              Connect editor
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
