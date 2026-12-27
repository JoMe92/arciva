import React, { useState } from 'react'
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
import { t } from '../../../shared/i18n'
import { formatSigned, SliderControl } from './QuickFixSlider'

const degrees = (angle: number) => `${formatSigned(angle, 1)}°`

type CropControlsProps = {
  draft: CropDraft
  onChange: (draft: CropDraft) => void
  onCancel: () => void
  onDone: () => void
  /** Beside the photo instead of below it. */
  side?: boolean
  /**
   * In the panel with the other tools, where they are also seen before cropping: the first
   * change starts it. `active` says whether the frame is on the photo.
   */
  panel?: { active: boolean; disabled: boolean; cropped: boolean }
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

export function CropControls({
  draft,
  onChange,
  onCancel,
  onDone,
  side,
  panel,
}: CropControlsProps) {
  const { angle, ratio, ratioId } = draft
  const [turns, setTurns] = useState(0)
  const row = side || panel ? '' : 'lg:w-[640px]'
  return (
    <section
      aria-label={t('Crop')}
      className={
        panel
          ? 'flex flex-col gap-3'
          : `touch-panel flex flex-shrink-0 flex-col gap-2 border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] ${
              side
                ? 'w-[min(46%,380px)] justify-between overflow-y-auto border-l p-2'
                : 'border-t px-3 pb-[max(0.75rem,var(--safe-bottom))] pt-2 lg:items-center'
            }`
      }
    >
      <div className={`flex items-center gap-2 ${row}`}>
        <div
          role="group"
          aria-label={t('Aspect ratio')}
          className={`flex min-w-0 flex-1 gap-1 ${panel ? 'flex-wrap' : 'no-scrollbar overflow-x-auto py-0.5'}`}
        >
          {CROP_RATIO_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={ratioId === id}
              disabled={panel?.disabled}
              onClick={() => onChange(chooseRatio(draft, id))}
              className={`btn btn--secondary px-3 ${panel ? 'btn--compact' : ''} ${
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
          disabled={panel?.disabled ?? false}
          onChange={(next) => onChange({ ...draft, angle: Math.round(next * 10) / 10 })}
        />
      </div>
      {panel && !panel.active ? (
        <button
          type="button"
          disabled={panel.disabled}
          onClick={() => onChange(draft)}
          className="btn btn--secondary btn--compact w-full"
        >
          {panel.cropped ? t('Change crop') : t('Show the frame on the photo')}
        </button>
      ) : (
        // The panel is too narrow for three buttons side by side, so "Reset" gets its own row.
        <div className={panel ? 'grid grid-cols-2 gap-2' : `flex items-center gap-2 ${row}`}>
          <button type="button" onClick={onCancel} className="btn btn--secondary">
            {t('Cancel')}
          </button>
          <button
            type="button"
            onClick={() => onChange(resetCropDraft(draft))}
            className={`btn btn--plain ${panel ? 'order-last col-span-2' : 'mx-auto'}`}
          >
            {t('Reset')}
          </button>
          <button type="button" onClick={onDone} className="btn btn--primary">
            {t('Done')}
          </button>
        </div>
      )}
    </section>
  )
}
