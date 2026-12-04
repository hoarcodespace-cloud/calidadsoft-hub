'use client'

import { canEdit, canManage, isUntitledFile, parentPath } from '@calidad/shared'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { request } from '@/lib/api'
import { stripEmbeddedLineNumbers } from '@/lib/code-diff'
import type { CollabSession, FileDto, FilePatch, MemberDto, Peer, Workspace } from '@/lib/types'
import { defaultEditorSettings, EditorPane, type EditorSettings } from './EditorPane'
import { ConnectDialog } from './ConnectDialog'
import { PeoplePanel } from './PeoplePanel'
import { SaveUntitledDialog } from './SaveUntitledDialog'
import { ShareDialog } from './ShareDialog'

const settingsKey = 'calidad.editor.settings'

export function IdeShell({ workspace }: { workspace: Workspace }) {
  const [projectName, setProjectName] = useState(workspace.project.name)
  const [entryPath, setEntryPath] = useState(workspace.project.entryPath)
  const [files, setFiles] = useState(workspace.files)
  const [members, setMembers] = useState(workspace.members)
  const [links] = useState(workspace.links)
  const [deviceLabel, setDeviceLabel] = useState('This computer')
  const [tabs, setTabs] = useState<string[]>(() => {
    const first = workspace.files.find((file) => file.type === 'FILE')
    return first ? [first.id] : []
  })
  const [activeId, setActiveId] = useState<string | null>(() => workspace.files.find((file) => file.type === 'FILE')?.id ?? null)
  const [selectedId, setSelectedId] = useState<string | null>(activeId)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [notice, setNotice] = useState('')
  const [shareOpen, setShareOpen] = useState(false)
  const [connectOpen, setConnectOpen] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [editorInject, setEditorInject] = useState<{ fileId: string; content: string; nonce: number } | null>(null)
  const [closingUntitled, setClosingUntitled] = useState<FileDto | null>(null)
  const [settings, setSettings] = useState<EditorSettings>(defaultEditorSettings)
  const [renamingProject, setRenamingProject] = useState(false)
  const [session, setSession] = useState<CollabSession | null>(null)
  const [link, setLink] = useState<'connecting' | 'live' | 'offline'>('connecting')
  const [peers, setPeers] = useState<Peer[]>([])
  const pending = useRef(new Map<string, string>())
  const timers = useRef(new Map<string, number>())
  const liveRef = useRef(false)
  const publishTree = useRef<(() => void) | null>(null)
  const publishOpen = useRef<((fileId: string) => void) | null>(null)
  const treeRequest = useRef(0)
  const treeWaiting = useRef(false)
  const openWaiting = useRef<string | null>(null)
  const filesRef = useRef(files)
  filesRef.current = files
  const editable = canEdit(workspace.project.role)
  const manager = canManage(workspace.project.role)
  const active = files.find((file) => file.id === activeId && file.type === 'FILE') ?? null

  useEffect(() => {
    const palette = ['#ef3b7d', '#3794ff', '#89d185', '#cca700', '#c586c0', '#4ec9b0']
    const storedColor = window.sessionStorage.getItem('calidad.cursor.color')
    const color = storedColor && /^#[0-9a-fA-F]{6}$/.test(storedColor) ? storedColor : palette[Math.floor(Math.random() * palette.length)]
    window.sessionStorage.setItem('calidad.cursor.color', color)
    let cancelled = false
    request<{ url: string; token: string }>(`/api/projects/${workspace.project.id}/collab`)
      .then((result) => {
        if (!cancelled) setSession({ url: result.url, token: result.token, name: workspace.actor.name, color, device: deviceLabel })
      })
      .catch(() => {
        if (!cancelled) setLink('offline')
      })
    return () => {
      cancelled = true
    }
  }, [deviceLabel, workspace.actor.name, workspace.project.id])

  useEffect(() => {
    const stored = window.localStorage.getItem('calidad.device.label')?.trim()
    if (stored) setDeviceLabel(stored.slice(0, 40))
  }, [])

  function saveDevice(label: string) {
    const next = label.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'This computer'
    setDeviceLabel(next)
    window.localStorage.setItem('calidad.device.label', next)
  }

  const refreshTree = useCallback(async () => {
    const ticket = ++treeRequest.current
    const result = await request<Workspace>(`/api/projects/${workspace.project.id}`)
    if (ticket === treeRequest.current) {
      const ids = new Set(result.files.map((file) => file.id))
      setFiles((current) => {
        const local = new Map(current.map((file) => [file.id, file]))
        return result.files
          .map((file) => {
            const existing = local.get(file.id)
            return existing ? { ...file, content: existing.content } : file
          })
          .sort((left, right) => left.path.localeCompare(right.path))
      })
      setEntryPath(result.project.entryPath)
      setProjectName(result.project.name)
      setTabs((current) => current.filter((id) => ids.has(id)))
      setActiveId((current) => (current && ids.has(current) ? current : null))
      setSelectedId((current) => (current && ids.has(current) ? current : null))
    }
    return result.files
  }, [workspace.project.id])

  const followOpen = useCallback(
    async (fileId: string) => {
      let list = filesRef.current
      if (!list.some((file) => file.id === fileId && file.type === 'FILE')) list = await refreshTree()
      if (!list.some((file) => file.id === fileId && file.type === 'FILE')) return
      setSelectedId(fileId)
      setActiveId(fileId)
      setTabs((current) => (current.includes(fileId) ? current : [...current, fileId]))
    },
    [refreshTree],
  )

  useEffect(() => {
    if (!session) return
    let cancelled = false
    let close = () => {}
    void (async () => {
      const Y = await import('yjs')
      const { WebsocketProvider } = await import('y-websocket')
      if (cancelled) return
      const doc = new Y.Doc()
      const revisions = doc.getMap<string>('tree')
      const provider = new WebsocketProvider(session.url, `${workspace.project.id}/tree`, doc, {
        connect: false,
        params: { token: session.token },
      })
      const onRevision = (event: { transaction: { origin: unknown }; keysChanged: Set<string> }) => {
        if (event.transaction.origin === 'local') return
        const opened = event.keysChanged.has('open') ? revisions.get('open') : undefined
        if (event.keysChanged.has('rev')) void refreshTree().catch(() => {})
        if (typeof opened === 'string' && opened) void followOpen(opened).catch(() => {})
      }
      revisions.observe(onRevision)
      const publish = () => {
        doc.transact(() => {
          revisions.set('rev', `${Date.now()}`)
        }, 'local')
      }
      const publishFile = (fileId: string) => {
        doc.transact(() => {
          revisions.set('open', fileId)
        }, 'local')
      }
      publishTree.current = publish
      publishOpen.current = publishFile
      if (treeWaiting.current) {
        treeWaiting.current = false
        publish()
      }
      if (openWaiting.current) {
        const fileId = openWaiting.current
        openWaiting.current = null
        publishFile(fileId)
      }
      provider.connect()
      close = () => {
        if (publishTree.current === publish) publishTree.current = null
        if (publishOpen.current === publishFile) publishOpen.current = null
        revisions.unobserve(onRevision)
        provider.disconnect()
        provider.destroy()
        doc.destroy()
      }
    })()
    return () => {
      cancelled = true
      close()
    }
  }, [followOpen, refreshTree, session, workspace.project.id])

  const setLive = useCallback((live: boolean) => {
    liveRef.current = live
    setLink(live ? 'live' : 'connecting')
    if (!live) return
    for (const timer of timers.current.values()) window.clearTimeout(timer)
    timers.current.clear()
    pending.current.clear()
    setSaveState('saved')
  }, [])

  useEffect(() => {
    const stored = window.localStorage.getItem(settingsKey)
    if (!stored) return
    try {
      setSettings({ ...defaultEditorSettings, ...JSON.parse(stored) })
    } catch {
      window.localStorage.removeItem(settingsKey)
    }
  }, [])

  function updateSettings(next: EditorSettings) {
    setSettings(next)
    window.localStorage.setItem(settingsKey, JSON.stringify(next))
  }

  const applyPatches = useCallback((changed: FilePatch[]) => {
    setFiles((current) =>
      current.map((file) => {
        const patch = changed.find((item) => item.id === file.id)
        return patch ? { ...file, ...patch } : file
      }),
    )
  }, [])

  const persist = useCallback(
    async (fileId: string, content: string) => {
      if (liveRef.current) return
      try {
        const result = await request<{ file: FileDto; changed: FilePatch[] }>(
          `/api/projects/${workspace.project.id}/files/${fileId}`,
          { method: 'PATCH', body: JSON.stringify({ content }) },
        )
        applyPatches(result.changed)
        if (pending.current.get(fileId) === content) {
          pending.current.delete(fileId)
          setSaveState(pending.current.size > 0 ? 'saving' : 'saved')
        }
      } catch (error) {
        setSaveState('error')
        setNotice(error instanceof Error ? error.message : 'The file was not saved.')
      }
    },
    [applyPatches, workspace.project.id],
  )

  function scheduleSave(fileId: string, content: string) {
    if (!editable) return
    setFiles((current) => current.map((file) => (file.id === fileId ? { ...file, content } : file)))
    if (liveRef.current) return
    pending.current.set(fileId, content)
    setSaveState('saving')
    const existing = timers.current.get(fileId)
    if (existing) window.clearTimeout(existing)
    timers.current.set(
      fileId,
      window.setTimeout(() => {
        timers.current.delete(fileId)
        void persist(fileId, content)
      }, 500),
    )
  }

  function sanitizeOpenFile(content: string) {
    if (!editable || !active) return
    scheduleSave(active.id, content)
    setEditorInject({ fileId: active.id, content, nonce: Date.now() })
  }

  useEffect(() => {
    if (!editable || !active) return
    const stripped = stripEmbeddedLineNumbers(active.content)
    if (stripped) sanitizeOpenFile(stripped)
    // intentional: only when this file's text changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.content, editable])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      for (const [fileId, timer] of timers.current) {
        window.clearTimeout(timer)
        const content = pending.current.get(fileId)
        if (content !== undefined) void persist(fileId, content)
      }
      timers.current.clear()
    }
    function onLeave(event: BeforeUnloadEvent) {
      if (pending.current.size === 0) return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('beforeunload', onLeave)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('beforeunload', onLeave)
    }
  }, [persist])

  function openFile(file: FileDto) {
    if (file.type !== 'FILE') {
      setSelectedId(file.id)
      return
    }
    setSelectedId(file.id)
    setActiveId(file.id)
    setTabs((current) => (current.includes(file.id) ? current : [...current, file.id]))
    announceOpen(file.id)
  }

  function closeTab(fileId: string) {
    const next = tabs.filter((id) => id !== fileId)
    setTabs(next)
    if (activeId === fileId) setActiveId(next.at(-1) ?? null)
  }

  function requestCloseTab(fileId: string) {
    const target = files.find((item) => item.id === fileId)
    if (editable && target && isUntitledFile(target.name)) {
      setClosingUntitled(target)
      setActiveId(target.id)
      setSelectedId(target.id)
      return
    }
    closeTab(fileId)
  }

  async function createEntry(type: 'FILE' | 'FOLDER', name: string, parent: string) {
    setNotice('')
    const result = await request<{ file: FileDto }>(`/api/projects/${workspace.project.id}/files`, {
      method: 'POST',
      body: JSON.stringify({ type, name, parentPath: parent }),
    }).catch((error: unknown) => {
      setNotice(error instanceof Error ? error.message : 'The file was not created.')
      throw error
    })
    setFiles((current) => [...current, result.file].sort((a, b) => a.path.localeCompare(b.path)))
    openFile(result.file)
    shareTree()
  }

  async function createUntitledFile() {
    if (!editable) return
    const selected = files.find((file) => file.id === selectedId) ?? null
    const parent = !selected ? '' : selected.type === 'FOLDER' ? selected.path : parentPath(selected.path)
    const used = new Set(files.filter((file) => parentPath(file.path) === parent).map((file) => file.name))
    let name = 'untitled.txt'
    let index = 1
    while (used.has(name)) {
      name = `untitled-${index}.txt`
      index += 1
    }
    try {
      await createEntry('FILE', name, parent)
    } catch {
      // createEntry already surfaces the notice.
    }
  }

  async function renameFile(file: FileDto, name: string) {
    setNotice('')
    const result = await request<{ changed: FilePatch[] }>(`/api/projects/${workspace.project.id}/files/${file.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    })
    applyPatches(result.changed)
    shareTree()
  }

  async function deleteEntry(file: FileDto) {
    setNotice('')
    const result = await request<{ deletedIds: string[]; entryPath: string }>(`/api/projects/${workspace.project.id}/files/${file.id}`, {
      method: 'DELETE',
    })
    const removed = new Set(result.deletedIds)
    setFiles((current) => current.filter((item) => !removed.has(item.id)))
    setTabs((current) => current.filter((id) => !removed.has(id)))
    if (activeId && removed.has(activeId)) setActiveId(null)
    if (selectedId && removed.has(selectedId)) setSelectedId(null)
    setEntryPath(result.entryPath)
    shareTree()
  }

  function shareTree() {
    treeRequest.current += 1
    if (publishTree.current) publishTree.current()
    else treeWaiting.current = true
  }

  function announceOpen(fileId: string) {
    if (publishOpen.current) publishOpen.current(fileId)
    else openWaiting.current = fileId
  }

  async function saveProjectName(name: string) {
    setNotice('')
    const result = await request<{ project: { name: string } }>(`/api/projects/${workspace.project.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    })
    setProjectName(result.project.name)
    setRenamingProject(false)
  }

  const initial = workspace.actor.name.slice(0, 1).toUpperCase()

  return (
    <div className="flex h-dvh flex-col bg-[#1e1e1e] text-[#cccccc]">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[#3c3c3c] bg-[#323233] px-3">
        <Link href="/" className="text-sm font-semibold text-white">
          Calidad
        </Link>
        {renamingProject ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              void saveProjectName(String(data.get('name') ?? '')).catch((error: unknown) => {
                setNotice(error instanceof Error ? error.message : 'The project was not renamed.')
              })
            }}
          >
            <input
              name="name"
              autoFocus
              defaultValue={projectName}
              onBlur={() => setRenamingProject(false)}
              className="rounded bg-[#3c3c3c] px-2 py-1 text-sm text-white"
            />
          </form>
        ) : (
          <button
            className="truncate text-sm text-white"
            onClick={() => manager && setRenamingProject(true)}
            title={manager ? 'Rename project' : projectName}
          >
            {projectName}
          </button>
        )}
        <span className="flex-1" />
        <button className="rounded px-2 py-1 text-sm hover:bg-[#3c3c3c]" onClick={() => setShareOpen(true)}>
          Share
        </button>
        <button
          className="rounded px-2 py-1 text-sm hover:bg-[#3c3c3c]"
          onClick={() => setPeopleOpen((open) => !open)}
          aria-pressed={peopleOpen}
        >
          People
        </button>
        <span
          title={workspace.actor.email}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0e639c] text-xs text-white"
        >
          {initial}
        </span>
      </header>
      {notice && (
        <div className="flex items-center justify-between bg-[#5a1d1d] px-3 py-1 text-sm text-white">
          <span>{notice}</span>
          <button onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <EditorPane
            projectId={workspace.project.id}
            file={active}
            files={files}
            tabs={tabs}
            readOnly={!editable}
            settings={settings}
            session={session}
            onSettings={updateSettings}
            onLive={setLive}
            onPeers={setPeers}
            onActivate={(fileId) => {
              setActiveId(fileId)
              setSelectedId(fileId)
              announceOpen(fileId)
            }}
            onClose={requestCloseTab}
            onNewFile={editable ? () => void createUntitledFile() : undefined}
            onChange={scheduleSave}
            onProblems={() => undefined}
            inject={editorInject}
          />
        </div>
        {peopleOpen && (
          <PeoplePanel
            members={members}
            actorId={workspace.actor.id}
            peers={peers}
            open={peopleOpen}
            activePath={active?.path ?? null}
            link={link}
            deviceLabel={deviceLabel}
            onDevice={saveDevice}
            onConnect={() => setConnectOpen(true)}
          />
        )}
      </div>
      {connectOpen && <ConnectDialog link={link} onClose={() => setConnectOpen(false)} />}
      {shareOpen && (
        <ShareDialog
          projectId={workspace.project.id}
          actorId={workspace.actor.id}
          canManage={manager}
          members={members}
          onClose={() => setShareOpen(false)}
          onMembers={setMembers}
        />
      )}
      {closingUntitled && (
        <SaveUntitledDialog
          file={files.find((item) => item.id === closingUntitled.id) ?? closingUntitled}
          onCancel={() => setClosingUntitled(null)}
          onSave={async (name) => {
            const target = closingUntitled
            const pendingContent = pending.current.get(target.id)
            if (pendingContent !== undefined) {
              const timer = timers.current.get(target.id)
              if (timer) window.clearTimeout(timer)
              timers.current.delete(target.id)
              await persist(target.id, pendingContent)
            }
            await renameFile(target, name)
            setClosingUntitled(null)
            closeTab(target.id)
          }}
          onDiscard={async () => {
            const target = closingUntitled
            await deleteEntry(target)
            setClosingUntitled(null)
          }}
        />
      )}
    </div>
  )
}
