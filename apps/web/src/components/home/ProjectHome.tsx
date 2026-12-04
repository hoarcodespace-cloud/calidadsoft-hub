'use client'

import { LANGUAGE_LABELS, LANGUAGES, type ProjectLanguage } from '@calidad/shared'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { request } from '@/lib/api'
import type { ProjectDto } from '@/lib/types'

const PAGE_SIZE = 10

export function ProjectHome({ projects }: { projects: ProjectDto[] }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [language, setLanguage] = useState<ProjectLanguage>('javascript')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState(projects)
  const [pendingDelete, setPendingDelete] = useState<ProjectDto | null>(null)
  const [deleting, setDeleting] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? items.filter(
          (project) =>
            project.name.toLowerCase().includes(q) ||
            LANGUAGE_LABELS[project.language].toLowerCase().includes(q) ||
            project.role.toLowerCase().includes(q),
        )
      : items
    return [...list].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
  }, [items, query])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const rangeStart = filtered.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, filtered.length)

  useEffect(() => {
    setPage(1)
  }, [query])

  useEffect(() => {
    if (page > pageCount) setPage(pageCount)
  }, [page, pageCount])

  async function createProject(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await request<{ project: ProjectDto }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name, language }),
      })
      router.push(`/project/${result.project.id}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The project was not created.')
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    setError('')
    try {
      await request(`/api/projects/${pendingDelete.id}`, { method: 'DELETE' })
      setItems((current) => current.filter((item) => item.id !== pendingDelete.id))
      setPendingDelete(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The project was not deleted.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <main className="min-h-full bg-[#1e1e1e] text-[#cccccc]">
      <header className="flex h-14 items-center justify-between border-b border-[#3c3c3c] bg-[#323233] px-6">
        <div>
          <p className="text-sm font-semibold text-white">Calidad</p>
          <p className="text-xs text-[#8a8a8a]">Browser IDE</p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">Projects</h1>
            <p className="mt-1 text-sm text-[#8a8a8a]">
              {items.length === 0
                ? 'Create a project, then share its link with collaborators.'
                : `${items.length} project${items.length === 1 ? '' : 's'}`}
            </p>
          </div>
          <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => void createProject(event)}>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Project name"
              className="rounded border border-[#3c3c3c] bg-[#3c3c3c] px-3 py-2 text-sm text-white"
            />
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as ProjectLanguage)}
              className="rounded border border-[#3c3c3c] bg-[#3c3c3c] px-3 py-2 text-sm"
            >
              {LANGUAGES.map((item) => (
                <option key={item} value={item}>
                  {LANGUAGE_LABELS[item]}
                </option>
              ))}
            </select>
            <button
              disabled={busy}
              className="rounded bg-[#0e639c] px-3 py-2 text-sm text-white hover:bg-[#1177bb] disabled:opacity-60"
            >
              {busy ? 'Creating…' : 'New project'}
            </button>
          </form>
        </div>

        {error && <p className="mt-4 text-sm text-[#f14c4c]">{error}</p>}

        {items.length === 0 ? (
          <div className="mt-10 rounded border border-dashed border-[#3c3c3c] px-6 py-12 text-center">
            <p className="text-white">No projects yet</p>
            <p className="mt-2 text-sm text-[#8a8a8a]">
              Name a project above. It starts with one entry file you can edit immediately.
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search projects…"
                className="w-full max-w-sm rounded border border-[#3c3c3c] bg-[#252526] px-3 py-2 text-sm text-white placeholder:text-[#8a8a8a]"
                aria-label="Search projects"
              />
              {query.trim() && (
                <span className="text-xs text-[#8a8a8a]">
                  {filtered.length} match{filtered.length === 1 ? '' : 'es'}
                </span>
              )}
            </div>

            <div className="overflow-hidden rounded border border-[#3c3c3c] bg-[#252526]">
              <div className="hidden grid-cols-[minmax(0,1fr)_120px_160px_72px] gap-3 border-b border-[#3c3c3c] px-4 py-2 text-[11px] tracking-wide text-[#8a8a8a] uppercase sm:grid">
                <span>Name</span>
                <span>Language</span>
                <span>Updated</span>
                <span className="text-right"> </span>
              </div>
              {filtered.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#8a8a8a]">No projects match “{query.trim()}”.</p>
              ) : (
                <ul className="divide-y divide-[#3c3c3c]">
                  {pageItems.map((project) => (
                    <li
                      key={project.id}
                      className="grid grid-cols-1 gap-1 px-4 py-3 hover:bg-[#2a2a2b] sm:grid-cols-[minmax(0,1fr)_120px_160px_72px] sm:items-center sm:gap-3"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/project/${project.id}`}
                          className="block truncate text-sm font-medium text-white hover:underline"
                        >
                          {project.name}
                        </Link>
                        <p className="truncate text-[11px] text-[#8a8a8a] sm:hidden">
                          {LANGUAGE_LABELS[project.language]} · {project.role.toLowerCase()}
                        </p>
                      </div>
                      <span className="hidden text-xs text-[#8a8a8a] sm:block">{LANGUAGE_LABELS[project.language]}</span>
                      <span className="text-xs text-[#8a8a8a]" title={new Date(project.updatedAt).toLocaleString()}>
                        {formatRelative(project.updatedAt)}
                      </span>
                      <div className="flex justify-start sm:justify-end">
                        {project.role === 'OWNER' ? (
                          <button
                            className="text-xs text-[#f14c4c] hover:underline"
                            onClick={() => setPendingDelete(project)}
                          >
                            Delete
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#8a8a8a]">{project.role.toLowerCase()}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {filtered.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8a8a8a]">
                <span>
                  Showing {rangeStart}–{rangeEnd} of {filtered.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    className="rounded border border-[#3c3c3c] px-2 py-1 text-[#cccccc] hover:bg-[#3c3c3c] disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  {Array.from({ length: pageCount }, (_, index) => index + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-current={n === currentPage ? 'page' : undefined}
                      className={`min-w-8 rounded border px-2 py-1 ${
                        n === currentPage
                          ? 'border-[#0e639c] bg-[#0e639c] text-white'
                          : 'border-[#3c3c3c] text-[#cccccc] hover:bg-[#3c3c3c]'
                      }`}
                      onClick={() => setPage(n)}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={currentPage >= pageCount}
                    className="rounded border border-[#3c3c3c] px-2 py-1 text-[#cccccc] hover:bg-[#3c3c3c] disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {pendingDelete && (
        <div
          className="fixed inset-0 z-20 flex items-start justify-center bg-black/50 px-4 pt-24"
          onMouseDown={() => !deleting && setPendingDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-md border border-[#3c3c3c] bg-[#252526] shadow-2xl"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-project-title"
          >
            <div className="border-b border-[#3c3c3c] px-4 py-3">
              <h2 id="delete-project-title" className="text-sm font-semibold text-white">
                Delete project
              </h2>
            </div>
            <div className="space-y-4 px-4 py-4">
              <p className="text-sm text-[#cccccc]">
                Delete <span className="font-medium text-white">{pendingDelete.name}</span>? This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  className="rounded px-3 py-1.5 text-sm text-[#cccccc] hover:bg-[#3c3c3c] disabled:opacity-60"
                  onClick={() => setPendingDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  className="rounded bg-[#c72e0f] px-3 py-1.5 text-sm text-white hover:bg-[#e03e1a] disabled:opacity-60"
                  onClick={() => void confirmDelete()}
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function formatRelative(value: string) {
  const date = new Date(value)
  const diffMs = Date.now() - date.getTime()
  if (!Number.isFinite(diffMs) || diffMs < 0) return date.toLocaleString()
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 14) return `${days}d ago`
  return date.toLocaleDateString()
}
