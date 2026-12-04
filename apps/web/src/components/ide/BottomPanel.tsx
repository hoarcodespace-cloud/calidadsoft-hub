'use client'

import type { LogLine, Problem } from '@/lib/types'

type Props = {
  open: boolean
  tab: 'output' | 'problems'
  lines: LogLine[]
  problems: Problem[]
  onTab: (tab: 'output' | 'problems') => void
  onToggle: () => void
  onClear: () => void
}

export function BottomPanel({ open, tab, lines, problems, onTab, onToggle, onClear }: Props) {
  return (
    <section className="border-t border-[#3c3c3c] bg-[#1e1e1e]">
      <div className="flex items-center gap-1 px-2 py-1 text-xs">
        <button className={tab === 'output' ? 'rounded bg-[#37373d] px-2 py-1' : 'px-2 py-1 text-[#8a8a8a]'} onClick={() => { onTab('output'); if (!open) onToggle() }}>
          Output
        </button>
        <button className={tab === 'problems' ? 'rounded bg-[#37373d] px-2 py-1' : 'px-2 py-1 text-[#8a8a8a]'} onClick={() => { onTab('problems'); if (!open) onToggle() }}>
          Problems{problems.length > 0 ? ` (${problems.length})` : ''}
        </button>
        <span className="flex-1" />
        {tab === 'output' && (
          <button className="px-2 py-1 text-[#cccccc] hover:bg-[#3c3c3c]" onClick={onClear}>Clear</button>
        )}
        <button className="px-2 py-1 text-[#cccccc] hover:bg-[#3c3c3c]" onClick={onToggle}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <div className="h-40 overflow-auto px-3 pb-3 font-mono text-[13px] leading-5">
          {tab === 'output' && lines.length === 0 && <p className="text-[#8a8a8a]">Run output will appear here. Execution stays in the isolated runner.</p>}
          {tab === 'output' &&
            lines.map((line) => (
              <p key={line.id} className={line.stream === 'stderr' ? 'text-[#f14c4c]' : line.stream === 'system' ? 'text-[#dcdcaa]' : 'text-[#cccccc]'}>
                {line.text}
              </p>
            ))}
          {tab === 'problems' && problems.length === 0 && <p className="text-[#8a8a8a]">No problems in the open file.</p>}
          {tab === 'problems' &&
            problems.map((problem, index) => (
              <p key={`${problem.line}-${index}`} className={problem.severity === 'error' ? 'text-[#f14c4c]' : 'text-[#cca700]'}>
                Line {problem.line}: {problem.message}
              </p>
            ))}
        </div>
      )}
    </section>
  )
}
