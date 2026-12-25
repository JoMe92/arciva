import type { QuickFixState } from '../quickFixState'
import { DEFAULT_SENSITIVITY, isDust } from '../layers/dust'
import type { RetouchStep } from '../layers/types'
import type { LocalEdits, RetouchKind } from '../layers/useLocalEdits'
import { BrushControls } from './BrushControls'
import { SliderControl, type SliderEvents } from './QuickFixSlider'

const BUTTON =
  'min-h-9 rounded border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] px-2 py-1.5 text-xs font-medium text-[var(--text,#1F1E1B)] transition hover:bg-[var(--surface-muted,#F3EBDD)] disabled:opacity-60'
const CHOSEN = 'border-[var(--text,#1F1E1B)] bg-[var(--sand-100,#F3EBDD)]'

const KINDS: { type: RetouchKind; label: string; hint: string }[] = [
  {
    type: 'remove',
    label: 'Remove',
    hint: 'Paint over something, with its shadow, or tap it. What could be behind it takes its place.',
  },
  {
    type: 'heal',
    label: 'Heal',
    hint: 'Paint over spots and small things. A similar place replaces them and is fitted to the light around.',
  },
  {
    type: 'clone',
    label: 'Clone',
    hint: 'Paint over a place to cover it with an exact copy of another one.',
  },
  {
    type: 'dust',
    label: 'Dust',
    hint: 'Finds the spots that dust on the sensor leaves, and covers all of them. Tap a spot to change or delete it, and paint over one that was missed.',
  },
]
const NAMES: Record<RetouchStep['type'], string> = {
  heal: 'Healed place',
  clone: 'Copied place',
  patch: 'Removed object',
}

const dustText = (count: number, found: number) => {
  if (!count && !found) return 'No dust was found.'
  return count === 1 ? '1 spot covered' : `${count} spots covered`
}

export function RetouchTool({
  state,
  local,
  disabled,
  onSlide,
  sliderEvents,
  onReset,
}: {
  state: QuickFixState
  local: LocalEdits
  disabled: boolean
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents: SliderEvents
  onReset: () => void
}) {
  const kind = KINDS.find(({ type }) => type === local.tool?.type)
  const chosen = local.step === null ? null : state.retouch[local.step]
  const dustCount = state.retouch.filter(isDust).length
  return (
    <div className="space-y-3 text-[var(--text,#1F1E1B)]">
      <div role="group" aria-label="Retouch tools" className="grid grid-cols-4 gap-2">
        {KINDS.map(({ type, label }) => (
          <button
            key={type}
            type="button"
            disabled={disabled}
            aria-pressed={kind?.type === type}
            onClick={() => local.selectTool(kind?.type === type ? null : { type })}
            className={`${BUTTON} ${kind?.type === type ? CHOSEN : ''}`}
          >
            {label}
          </button>
        ))}
      </div>
      {kind ? (
        <>
          <p className="text-[11px] text-[var(--text-muted,#6B645B)]">{kind.hint}</p>
          {kind.type === 'remove' ? (
            <div role="group" aria-label="What to remove" className="grid grid-cols-2 gap-2">
              {(['paint', 'object'] as const).map((by) => (
                <button
                  key={by}
                  type="button"
                  aria-pressed={local.removeBy === by}
                  onClick={() => local.setRemoveBy(by)}
                  className={`${BUTTON} ${local.removeBy === by ? CHOSEN : ''}`}
                >
                  {by === 'paint' ? 'Paint' : 'Tap an object'}
                </button>
              ))}
            </div>
          ) : null}
          {kind.type === 'dust' ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={disabled || local.working}
                onClick={local.removeDust}
                className="btn btn--secondary btn--compact w-full"
              >
                {dustCount || local.dust ? 'Search again' : 'Remove dust'}
              </button>
              {local.dust || dustCount ? (
                <div className="flex min-h-9 items-center justify-between gap-2 text-xs">
                  <span role="status">{dustText(dustCount, local.dust?.spots.length ?? 0)}</span>
                  {dustCount ? (
                    <button
                      type="button"
                      disabled={disabled || local.working}
                      onClick={local.restoreDust}
                      className="btn btn--plain btn--compact"
                    >
                      Bring back
                    </button>
                  ) : null}
                </div>
              ) : null}
              {local.dust?.spots.length ? (
                <SliderControl
                  label="Sensitivity"
                  value={local.dust.sensitivity}
                  min={0}
                  max={1}
                  initial={DEFAULT_SENSITIVITY}
                  disabled={disabled || local.working}
                  onChange={(value) => onSlide(local.changeSensitivity(value))}
                  {...sliderEvents}
                />
              ) : null}
              <label className="flex min-h-9 items-center justify-between gap-2 text-xs">
                Show faint spots
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={local.showFaint}
                  onChange={(event) => local.setShowFaint(event.target.checked)}
                />
              </label>
            </div>
          ) : null}
          {kind.type === 'remove' && local.removeBy === 'object' ? null : (
            <BrushControls
              brush={local.brush}
              onChange={local.setBrush}
              withSoftness={kind.type !== 'remove'}
            />
          )}
        </>
      ) : null}
      {local.working ? (
        <p role="status" className="text-xs">
          {local.progress ?? 'Working…'}
        </p>
      ) : null}
      {local.error ? (
        <p role="alert" className="text-xs text-[var(--danger,#B42318)]">
          {local.error}
        </p>
      ) : null}
      {kind && chosen && local.step !== null ? (
        <div className="space-y-2 border-t border-[var(--border,#EDE1C6)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">
              {isDust(chosen) ? 'Dust' : NAMES[chosen.type]}
            </h4>
            <button
              type="button"
              disabled={disabled}
              onClick={() => local.removeStep(local.step!)}
              className={BUTTON}
            >
              Delete
            </button>
          </div>
          {chosen.type === 'patch' ? null : (
            <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
              Drag the source on the photo to use another place.
            </p>
          )}
          <SliderControl
            label="Opacity"
            value={chosen.opacity}
            min={0}
            max={1}
            initial={1}
            disabled={disabled}
            onChange={(opacity) =>
              onSlide((prev) => ({
                ...prev,
                retouch: prev.retouch.map((step, at) =>
                  at === local.step ? { ...step, opacity } : step
                ),
              }))
            }
            {...sliderEvents}
          />
        </div>
      ) : null}
      {state.retouch.length ? (
        <div className="flex items-center justify-between text-xs text-[var(--text-muted,#6B645B)]">
          <span>{state.retouch.length === 1 ? '1 repair' : `${state.retouch.length} repairs`}</span>
          <button
            type="button"
            disabled={disabled}
            onClick={onReset}
            className="font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
          >
            Delete all
          </button>
        </div>
      ) : null}
    </div>
  )
}
