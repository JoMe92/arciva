import type React from 'react'

export type KeyDataRow = { label: string; value: React.ReactNode }

export default function KeyDataGrid({ rows }: { rows: KeyDataRow[] }) {
  return (
    <dl className="space-y-3">
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="flex items-start gap-4 text-sm">
          <dt className="w-32 flex-shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            {row.label}
          </dt>
          <dd className="flex-1 min-w-0 break-words text-right text-sm font-semibold text-[var(--text,#1F1E1B)]">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
