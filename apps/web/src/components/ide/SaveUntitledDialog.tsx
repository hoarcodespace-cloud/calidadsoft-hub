'use client'

import {
  LANGUAGE_LABELS,
  LANGUAGES,
  languageForEditor,
  withLanguageExtension,
  type ProjectLanguage,
} from '@calidad/shared'
import { useMemo, useState, type FormEvent } from 'react'
import type { FileDto } from '@/lib/types'

type Props = {
  file: FileDto
  onCancel: () => void
  onSave: (name: string) => Promise<void>
  onDiscard: () => Promise<void>
}

function asProjectLanguage(value: string): ProjectLanguage | 'plaintext' {
  if (value === 'plaintext') return 'plaintext'
  return (LANGUAGES as readonly string[]).includes(value) ? (value as ProjectLanguage) : 'plaintext'
}

export function SaveUntitledDialog({ file, onCancel, onSave, onDiscard }: Props) {
  const detected = languageForEditor(file.path, file.content)
  const [language, setLanguage] = useState(() => asProjectLanguage(detected))
  const [stem, setStem] = useState(() => {
    const name = file.name.replace(/\.txt$/i, '')
    return name || 'untitled'
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const previewName = useMemo(() => withLanguageExtension(stem, language), [stem, language])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onSave(previewName)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The file was not saved.')
      setBusy(false)
    }
  }

  async function discard() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onDiscard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The file was not discarded.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/50 px-4 pt-24" onMouseDown={onCancel}>
      <form
        className="w-full max-w-md rounded-md border border-[#3c3c3c] bg-[#252526] shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => void save(event)}
      >
        <div className="border-b border-[#3c3c3c] px-4 py-3">
          <h2 className="text-sm font-semibold text-white">Save new file</h2>
          <p className="mt-1 text-xs text-[#8a8a8a]">Confirm the file name and type before closing.</p>
        </div>
        <div className="space-y-3 px-4 py-4">
          <label className="block text-xs text-[#cccccc]">
            File name
            <input
              autoFocus
              value={stem}
              onChange={(event) => setStem(event.target.value)}
              className="mt-1 w-full rounded border border-[#3c3c3c] bg-[#3c3c3c] px-2 py-1.5 text-sm text-white outline-none focus:border-[#007acc]"
              placeholder="file-name"
            />
          </label>
          <label className="block text-xs text-[#cccccc]">
            File type
            <select
              value={language}
              onChange={(event) => setLanguage(asProjectLanguage(event.target.value))}
              className="mt-1 w-full rounded border border-[#3c3c3c] bg-[#3c3c3c] px-2 py-1.5 text-sm text-white outline-none focus:border-[#007acc]"
            >
              <option value="plaintext">Plain Text</option>
              {LANGUAGES.map((item) => (
                <option key={item} value={item}>
                  {LANGUAGE_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-[#8a8a8a]">
            Will save as <span className="text-[#cccccc]">{previewName}</span>
          </p>
          {error && <p className="text-xs text-[#f48771]">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[#3c3c3c] px-4 py-3">
          <button
            type="button"
            disabled={busy}
            className="rounded px-3 py-1.5 text-sm text-[#cccccc] hover:bg-[#3c3c3c] disabled:opacity-50"
            onClick={() => void discard()}
          >
            Don&apos;t save
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded px-3 py-1.5 text-sm text-[#cccccc] hover:bg-[#3c3c3c] disabled:opacity-50"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !stem.trim()}
            className="rounded bg-[#0e639c] px-3 py-1.5 text-sm text-white hover:bg-[#1177bb] disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
