'use client'

import { buildTree, parentPath, type TreeNode } from '@calidad/shared'
import { useMemo, useRef, useState } from 'react'
import type { FileDto } from '@/lib/types'

type Props = {
  files: FileDto[]
  selectedId: string | null
  canEdit: boolean
  onOpen: (file: FileDto) => void
  onSelect: (file: FileDto) => void
  onCreate: (type: 'FILE' | 'FOLDER', name: string, parentPath: string) => Promise<void>
  onRename: (file: FileDto, name: string) => Promise<void>
  onDelete: (file: FileDto) => Promise<void>
  onMove: (file: FileDto) => void
}

export function FileTree({ files, selectedId, canEdit, onOpen, onSelect, onCreate, onRename, onDelete, onMove }: Props) {
  const tree = useMemo(() => buildTree(files), [files])
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({})
  const [draft, setDraft] = useState<'FILE' | 'FOLDER' | null>(null)
  const [draftName, setDraftName] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const selected = files.find((file) => file.id === selectedId) ?? null
  const createParent = !selected ? '' : selected.type === 'FOLDER' ? selected.path : parentPath(selected.path)

  async function submitCreate() {
    if (!draft || busy) return
    setBusy(true)
    try {
      await onCreate(draft, draftName, createParent)
      setDraft(null)
      setDraftName('')
    } catch {
      // The IDE shell shows the error.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#252526]">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wide text-[#bbbbbb] uppercase">Explorer</span>
        {canEdit && (
          <div className="flex gap-1">
            <IconButton label="New file" onClick={() => { setDraft('FILE'); setDraftName('') }}>
              +
            </IconButton>
            <IconButton label="New folder" onClick={() => { setDraft('FOLDER'); setDraftName('') }}>
              ▢
            </IconButton>
          </div>
        )}
      </div>
      {draft && (
        <form
          className="px-3 pb-2"
          onSubmit={(event) => {
            event.preventDefault()
            void submitCreate()
          }}
        >
          <p className="mb-1 text-[11px] text-[#8a8a8a]">
            New {draft === 'FOLDER' ? 'folder' : 'file'} in {createParent || 'the project root'}
          </p>
          <input
            autoFocus
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDraft(null)
            }}
            placeholder={draft === 'FOLDER' ? 'folder-name' : 'file-name.js'}
            className="w-full rounded border border-[#3c3c3c] bg-[#3c3c3c] px-2 py-1 text-sm outline-none"
          />
        </form>
      )}
      <div className="min-h-0 flex-1 overflow-auto pb-3">
        {tree.length === 0 && <p className="px-3 py-2 text-sm text-[#8a8a8a]">This project has no files yet.</p>}
        {tree.map((node) => (
          <NodeRow
            key={node.id}
            node={node}
            depth={0}
            selectedId={selectedId}
            openFolders={openFolders}
            canEdit={canEdit}
            renamingId={renamingId}
            renameValue={renameValue}
            confirmId={confirmId}
            onToggle={(path) => setOpenFolders((current) => ({ ...current, [path]: current[path] === false }))}
            onOpen={onOpen}
            onSelect={onSelect}
            onRenameValue={setRenameValue}
            onStartRename={(file) => {
              setRenamingId(file.id)
              setRenameValue(file.name)
              setConfirmId(null)
            }}
            onCancelRename={() => setRenamingId(null)}
            onCommitRename={async (file) => {
              try {
                await onRename(file, renameValue)
                setRenamingId(null)
              } catch {
                // The IDE shell shows the error.
              }
            }}
            onAskDelete={(file) => setConfirmId(file.id)}
            onCancelDelete={() => setConfirmId(null)}
            onDelete={onDelete}
            onMove={onMove}
          />
        ))}
      </div>
    </div>
  )
}

function NodeRow({
  node,
  depth,
  selectedId,
  openFolders,
  canEdit,
  renamingId,
  renameValue,
  confirmId,
  onToggle,
  onOpen,
  onSelect,
  onRenameValue,
  onStartRename,
  onCancelRename,
  onCommitRename,
  onAskDelete,
  onCancelDelete,
  onDelete,
  onMove,
}: {
  node: TreeNode
  depth: number
  selectedId: string | null
  openFolders: Record<string, boolean>
  canEdit: boolean
  renamingId: string | null
  renameValue: string
  confirmId: string | null
  onToggle: (path: string) => void
  onOpen: (file: FileDto) => void
  onSelect: (file: FileDto) => void
  onRenameValue: (value: string) => void
  onStartRename: (file: FileDto) => void
  onCancelRename: () => void
  onCommitRename: (file: FileDto) => Promise<void>
  onAskDelete: (file: FileDto) => void
  onCancelDelete: () => void
  onDelete: (file: FileDto) => Promise<void>
  onMove: (file: FileDto) => void
}) {
  const renameLock = useRef(false)
  const file = node as TreeNode & { content?: string }
  const asFile: FileDto = {
    id: node.id,
    name: node.name,
    path: node.path,
    type: node.type,
    content: file.content ?? '',
    updatedAt: '',
  }
  const expanded = openFolders[node.path] !== false
  const selected = selectedId === node.id
  return (
    <div>
      <div
        className={`group flex items-center gap-1 pr-2 text-sm ${selected ? 'bg-[#37373d]' : 'hover:bg-[#2a2d2e]'}`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {node.type === 'FOLDER' ? (
          <button className="w-4 text-[#cccccc]" aria-label={expanded ? 'Collapse folder' : 'Expand folder'} onClick={() => onToggle(node.path)}>
            {expanded ? '▾' : '▸'}
          </button>
        ) : (
          <span className="w-4" />
        )}
        {renamingId === node.id ? (
            <form
            className="min-w-0 flex-1 py-1"
            onSubmit={(event) => {
              event.preventDefault()
              if (renameLock.current) return
              renameLock.current = true
              void onCommitRename(asFile).finally(() => {
                renameLock.current = false
              })
            }}
          >
            <input
              autoFocus
              value={renameValue}
              onChange={(event) => onRenameValue(event.target.value)}
              onBlur={() => {
                if (renameLock.current) return
                renameLock.current = true
                void onCommitRename(asFile).finally(() => {
                  renameLock.current = false
                })
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  renameLock.current = true
                  onCancelRename()
                }
              }}
              className="w-full rounded border border-[#0078d4] bg-[#3c3c3c] px-1 py-0.5 text-sm outline-none"
            />
          </form>
        ) : (
          <button
            className="min-w-0 flex-1 truncate py-1 text-left"
            onClick={() => {
              onSelect(asFile)
              if (node.type === 'FOLDER') onToggle(node.path)
              else onOpen(asFile)
            }}
          >
            <span className="mr-1.5 text-[#8a8a8a]">{node.type === 'FOLDER' ? '▣' : '·'}</span>
            {node.name}
          </button>
        )}
        {canEdit && renamingId !== node.id && (
          <span className="hidden shrink-0 gap-1 group-hover:flex">
            <Tiny label="Rename" onClick={() => onStartRename(asFile)}>✎</Tiny>
            <Tiny label="Move" onClick={() => onMove(asFile)}>↗</Tiny>
            <Tiny label="Delete" onClick={() => onAskDelete(asFile)}>✕</Tiny>
          </span>
        )}
      </div>
      {confirmId === node.id && (
        <div className="flex items-center gap-2 px-3 py-1 text-xs text-[#cccccc]" style={{ paddingLeft: 28 + depth * 14 }}>
          <span>Delete {node.name}?</span>
          <button className="text-[#f14c4c]" onClick={() => void onDelete(asFile)}>Delete</button>
          <button className="text-[#8a8a8a]" onClick={onCancelDelete}>Cancel</button>
        </div>
      )}
      {node.type === 'FOLDER' && expanded &&
        node.children.map((child) => (
          <NodeRow
            key={child.id}
            node={child}
            depth={depth + 1}
            selectedId={selectedId}
            openFolders={openFolders}
            canEdit={canEdit}
            renamingId={renamingId}
            renameValue={renameValue}
            confirmId={confirmId}
            onToggle={onToggle}
            onOpen={onOpen}
            onSelect={onSelect}
            onRenameValue={onRenameValue}
            onStartRename={onStartRename}
            onCancelRename={onCancelRename}
            onCommitRename={onCommitRename}
            onAskDelete={onAskDelete}
            onCancelDelete={onCancelDelete}
            onDelete={onDelete}
            onMove={onMove}
          />
        ))}
    </div>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="h-6 w-6 rounded text-sm hover:bg-[#3c3c3c]">
      {children}
    </button>
  )
}

function Tiny({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="h-5 w-5 rounded text-[11px] text-[#cccccc] hover:bg-[#3c3c3c]">
      {children}
    </button>
  )
}
