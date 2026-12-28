import React, { useEffect, useRef, useState } from 'react'
import {
  chooseOwnRatio,
  chooseRatio,
  CROP_RATIO_OPTIONS,
  ratioLabel,
  MAX_CROP_ANGLE,
  ratioNumbers,
  resetCropDraft,
  turnFrame,
  type CropDraft,
} from '../cropUtils'
import { focusIfLost } from '../../../shared/focus'
import { t } from '../../../shared/i18n'
import { BarButton } from './BarButton'
import { CloseIcon } from './icons'
import { formatSigned, ResetIcon, SliderControl } from './QuickFixSlider'

const degrees = (angle: number) => `${formatSigned(angle, 1)}°`

type CropControlsProps = {
  draft: CropDraft
  onChange: (draft: CropDraft) => void
  onCancel: () => void
  onDone: () => void
  /**
   * In the panel with the other tools, where they are also seen before cropping: the first
   * change starts it. `CropBar` with "Done" is at the lower edge of the panel then.
   */
  panel?: {
    disabled: boolean
    narrow: boolean
    /** The way to what an angle cannot do. */
    onShowLines?: () => void
  }
}

/** Width and height of an own ratio. The frame follows while they are typed. */
function OwnRatio({ draft, onChange }: Pick<CropControlsProps, 'draft' | 'onChange'>) {
  const [typed, setTyped] = useState(() => ratioNumbers(draft.ratio ?? 1).map(String))
  const [width, height] = typed.map((text) => Number(text.replace(',', '.')))
  const usable = chooseOwnRatio(draft, width, height) !== draft
  const field = (index: 0 | 1, label: string) => (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={!usable}
      value={typed[index]}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const next = [...typed]
        next[index] = event.target.value
        setTyped(next)
        const numbers = next.map((text) => Number(text.replace(',', '.')))
        onChange(chooseOwnRatio(draft, numbers[0], numbers[1]))
      }}
      className="field w-20 text-center"
    />
  )
  return (
    <div role="group" aria-label={t('Own ratio')} className="flex items-center gap-2 text-[13px]">
      <span className="font-semibold">{t('Ratio')}</span>
      {field(0, t('Width of the ratio'))}
      <span aria-hidden="true">:</span>
      {field(1, t('Height of the ratio'))}
    </div>
  )
}

function CropActions({
  onCancel,
  onReset,
  onDone,
  className = '',
}: {
  onCancel: () => void
  onReset: () => void
  onDone: () => void
  className?: string
}) {
  return (
    <div className={`@container ${className}`}>
      <div className="flex items-center justify-between gap-1">
        <BarButton
          label={t('Cancel')}
          icon={<CloseIcon className="h-5 w-5" />}
          onClick={onCancel}
        />
        <BarButton
          label={t('Reset')}
          icon={<ResetIcon className="h-5 w-5" />}
          onClick={onReset}
          plain
        />
        <button type="button" onClick={onDone} className="btn btn--primary px-4">
          {t('Done')}
        </button>
      </div>
    </div>
  )
}

/**
 * How the crop starts and ends, at the lower edge of the panel, where it stays in sight while
 * the tools scroll. It is there before the frame is, so that nothing moves. Where it would take
 * the room of the tools, it follows after them.
 */
export function CropBar({
  draft,
  onChange,
  onCancel,
  onDone,
  active,
  disabled,
  cropped,
  fixed,
}: Omit<CropControlsProps, 'panel'> & {
  /** Whether the frame is on the photo. */
  active: boolean
  disabled: boolean
  cropped: boolean
  /** With little room, it scrolls along with the tools instead of covering them. */
  fixed: boolean
}) {
  const startRef = useRef<HTMLButtonElement>(null)
  const wasActive = useRef(active)
  useEffect(() => {
    // "Done", "Cancel" and the frame are gone.
    if (wasActive.current && !active) focusIfLost(startRef.current)
    wasActive.current = active
  }, [active])
  return (
    <div
      role="group"
      aria-label={t('Crop')}
      className={`wide-bar flex-shrink-0 border-t border-border bg-surface px-3 py-2 ${fixed ? 'sticky bottom-0 z-10' : ''}`}
    >
      {active ? (
        <CropActions
          onCancel={onCancel}
          onDone={onDone}
          onReset={() => onChange(resetCropDraft(draft))}
        />
      ) : (
        <button
          ref={startRef}
          type="button"
          disabled={disabled}
          onClick={() => onChange(draft)}
          className="btn btn--secondary w-full px-2"
        >
          {cropped ? t('Change crop') : t('Crop photo')}
        </button>
      )}
    </div>
  )
}

export function CropControls({ draft, onChange, onCancel, onDone, panel }: CropControlsProps) {
  const { angle, ratio, ratioId } = draft
  const [turns, setTurns] = useState(0)
  const reset = () => onChange(resetCropDraft(draft))
  const row = panel ? '' : 'lg:w-[640px]'
  const wraps = Boolean(panel && !panel.narrow)
  return (
    <section
      // In the panel, the tool around it has a name.
      aria-label={panel ? undefined : t('Crop')}
      className={
        panel
          ? 'flex flex-col gap-3'
          : 'touch-panel flex flex-shrink-0 flex-col gap-2 border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] border-t px-3 pb-[max(0.75rem,var(--safe-bottom))] pt-2 lg:items-center'
      }
    >
      {/* On a desktop, the button beside them is part of the last line, which saves one. */}
      <div className={`flex items-center ${wraps ? 'flex-wrap gap-1' : 'gap-2'} ${row}`}>
        <div
          role="group"
          aria-label={t('Aspect ratio')}
          className={
            wraps ? 'contents' : 'no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto py-0.5'
          }
        >
          {CROP_RATIO_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={ratioId === id}
              disabled={panel?.disabled}
              onClick={() => onChange(chooseRatio(draft, id))}
              className={`btn btn--secondary ${wraps ? 'px-2.5' : 'px-3'} ${panel ? 'btn--compact' : ''} ${
                ratioId === id ? 'border-text bg-surface-muted' : ''
              }`}
            >
              {ratioLabel(label, draft)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={t('Turn frame')}
          title={t('Turn frame')}
          disabled={panel?.disabled || (ratio !== null && Math.abs(ratio - 1) < 0.01)}
          onClick={() => {
            setTurns((count) => count + 1)
            onChange(turnFrame(draft))
          }}
          className="icon-button"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            className="h-5 w-5"
            aria-hidden="true"
          >
            <rect x="3" y="11" width="18" height="10" rx="1" />
            <path d="M5 8V3h8v5" strokeDasharray="2.5 2" />
          </svg>
        </button>
      </div>
      {ratioId === 'own' ? (
        // Turning the frame swaps the numbers, and another photo has its own.
        <OwnRatio key={`${draft.assetId} ${turns}`} draft={draft} onChange={onChange} />
      ) : null}
      <div className={row}>
        <SliderControl
          label={t('Angle')}
          value={angle}
          min={-MAX_CROP_ANGLE}
          max={MAX_CROP_ANGLE}
          steps={MAX_CROP_ANGLE * 20}
          format={degrees}
          aside={
            panel?.onShowLines ? (
              <button
                type="button"
                title={t('Straighten buildings with lines')}
                onClick={panel.onShowLines}
                className="btn btn--plain btn--compact min-h-8 min-w-0 shrink px-2 text-xs font-normal underline underline-offset-2"
              >
                {t('Leaning walls?')}
              </button>
            ) : null
          }
          disabled={panel?.disabled ?? false}
          onChange={(next) => onChange({ ...draft, angle: Math.round(next * 10) / 10 })}
        />
      </div>
      {panel ? null : (
        <CropActions onCancel={onCancel} onDone={onDone} onReset={reset} className={row} />
      )}
    </section>
  )
}
