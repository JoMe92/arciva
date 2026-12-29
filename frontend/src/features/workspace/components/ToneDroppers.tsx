import { useEffect, useRef } from 'react'
import { t } from '../../../shared/i18n'
import DropperIcon from '../film/DropperIcon'
import type { ToneTarget } from '../layers/pickTone'
import type { LocalEdits } from '../layers/useLocalEdits'

/** Buttons that take a tone from a place in the photo. */
export function ToneDroppers({
  options,
  local,
  disabled,
}: {
  options: { target: ToneTarget; label: string; hint: string }[]
  local: LocalEdits
  disabled: boolean
}) {
  const active = local.tool?.type === 'tone' ? JSON.stringify(local.tool.target) : null
  const chosen = options.find(({ target }) => JSON.stringify(target) === active)
  // Closing Curves must leave a picker in Levels alone, and vice versa.
  const latest = useRef<LocalEdits | null>(null)
  useEffect(() => {
    latest.current = chosen ? local : null
  }, [chosen, local])
  useEffect(
    () => () => {
      latest.current?.selectTool(null)
    },
    []
  )
  return (
    <div className="space-y-1">
      <div className={`grid gap-2 ${options.length > 1 ? 'grid-cols-2' : ''}`}>
        {options.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={option === chosen}
            disabled={disabled || local.working}
            onClick={() =>
              local.selectTool(option === chosen ? null : { type: 'tone', target: option.target })
            }
            className="btn btn--secondary btn--compact aria-pressed:border-text aria-pressed:bg-surface-muted"
          >
            <DropperIcon className="h-4 w-4" />
            {option.label}
          </button>
        ))}
      </div>
      {chosen ? (
        <p role="status" className="field-hint">
          {chosen.hint}
        </p>
      ) : null}
      {local.failure ? <p className="field-error">{local.failure.message}</p> : null}
    </div>
  )
}
