'use client'

import type { Role } from '@calidad/shared'
import { useState, type FormEvent } from 'react'
import { request } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import type { MemberDto } from '@/lib/types'

const labels = { OWNER: 'Owner', EDITOR: 'Editor', VIEWER: 'Viewer' }

type Props = {
  projectId: string
  actorId: string
  canManage: boolean
  members: MemberDto[]
  onClose: () => void
  onMembers: (members: MemberDto[]) => void
}

export function ShareDialog({ projectId, actorId, canManage, members, onClose, onMembers }: Props) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Exclude<Role, 'OWNER'>>('EDITOR')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/project/${projectId}`

  async function copy() {
    const ok = await copyText(link)
    if (!ok) return
    setCopied(true)
  }

  async function invite(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    try {
      const result = await request<{ member: MemberDto }>(`/api/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      })
      const next = members.some((member) => member.id === result.member.id)
        ? members.map((member) => (member.id === result.member.id ? result.member : member))
        : [...members, result.member]
      onMembers(next)
      setEmail('')
      setMessage(`${result.member.user.name} can ${role === 'EDITOR' ? 'edit' : 'view'} this project.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The invite failed.')
    }
  }

  async function changeRole(member: MemberDto, nextRole: string) {
    if (nextRole !== 'EDITOR' && nextRole !== 'VIEWER') return
    setMessage('')
    try {
      const result = await request<{ member: MemberDto }>(`/api/projects/${projectId}/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      })
      onMembers(members.map((item) => (item.id === result.member.id ? result.member : item)))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The role was not changed.')
    }
  }

  async function remove(member: MemberDto) {
    setMessage('')
    try {
      await request(`/api/projects/${projectId}/members/${member.id}`, { method: 'DELETE' })
      onMembers(members.filter((item) => item.id !== member.id))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That collaborator was not removed.')
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center bg-black/50 px-4 pt-20" onMouseDown={onClose}>
      <div className="w-full max-w-lg rounded-md border border-[#3c3c3c] bg-[#252526] shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#3c3c3c] px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Share project</h2>
          <button aria-label="Close share dialog" className="text-[#cccccc]" onClick={onClose}>×</button>
        </div>
        <div className="space-y-4 px-4 py-4">
          <label className="block text-xs text-[#8a8a8a]">
            Project link
            <div className="mt-1 flex gap-2">
              <input readOnly value={link} className="min-w-0 flex-1 rounded bg-[#3c3c3c] px-2 py-1.5 text-sm text-white" />
              <button className="rounded bg-[#0e639c] px-3 py-1.5 text-sm text-white hover:bg-[#1177bb]" onClick={() => void copy()}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </label>
          <div>
            <h3 className="text-xs text-[#8a8a8a]">Collaborators</h3>
            <ul className="mt-2 divide-y divide-[#3c3c3c]">
              {members.map((member) => {
                const self = member.user.id === actorId
                const email = member.user.email.endsWith('@localhost') ? null : member.user.email
                return (
                  <li key={member.id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{self ? 'You' : member.user.name}</span>
                      {email && <span className="block truncate text-xs text-[#8a8a8a]">{email}</span>}
                    </span>
                    {member.role === 'OWNER' || !canManage ? (
                      <span className="text-xs text-[#8a8a8a]">{labels[member.role]}</span>
                    ) : (
                      <>
                        <select
                          value={member.role}
                          onChange={(event) => void changeRole(member, event.target.value)}
                          className="rounded bg-[#3c3c3c] px-2 py-1 text-xs"
                        >
                          <option value="EDITOR">Editor</option>
                          <option value="VIEWER">Viewer</option>
                        </select>
                        <button className="text-xs text-[#f14c4c]" onClick={() => void remove(member)}>
                          Remove
                        </button>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
          {canManage && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void invite(event)}>
              <label className="min-w-48 flex-1 text-xs text-[#8a8a8a]">
                Invite by email
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  className="mt-1 w-full rounded bg-[#3c3c3c] px-2 py-1.5 text-sm text-white"
                />
              </label>
              <select value={role} onChange={(event) => setRole(event.target.value as Exclude<Role, 'OWNER'>)} className="rounded bg-[#3c3c3c] px-2 py-1.5 text-sm">
                <option value="EDITOR">Editor</option>
                <option value="VIEWER">Viewer</option>
              </select>
              <button className="rounded bg-[#0e639c] px-3 py-1.5 text-sm text-white hover:bg-[#1177bb]">Invite</button>
            </form>
          )}
          {message && <p className="text-sm text-[#cccccc]">{message}</p>}
        </div>
      </div>
    </div>
  )
}
