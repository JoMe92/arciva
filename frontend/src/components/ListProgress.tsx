import { useEffect, useState } from 'react'
import { useSeconds } from '../shared/hooks/useSeconds'
import { t } from '../shared/i18n'

type Props = {
  label: string
  loaded?: number
  total?: number | null
  count?: string
}

/** Keep short waits quiet. Once visible, count what has actually arrived. */
export default function ListProgress({ label, loaded = 0, total, count }: Props) {
  const [since] = useState(() => Date.now())
  const seconds = useSeconds(since)
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), 400)
    return () => window.clearTimeout(timer)
  }, [])
  if (!late) return null
  return (
    <div className="safe-x shrink-0 border-b border-border bg-surface text-footnote text-text-muted">
      <div className="flex flex-col gap-1 px-4 py-2">
        {total != null && total > loaded ? (
          <progress aria-label={label} max={total} value={loaded} />
        ) : (
          <div className="progress-unknown" role="progressbar" aria-label={label} />
        )}
        <div className="flex items-center justify-between gap-2">
          <span role="status">{count ?? label}</span>
          {seconds >= 2 ? (
            <span className="shrink-0 tabular-nums" aria-hidden="true">
              {t('{value} s', { value: seconds })}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}
