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
import { fixed } from '../../../shared/language'

type CropControlsProps = {
  draft: CropDraft
  onChange: (draft: CropDraft) => void
  onCancel: () => void
  onDone: () => void
  /** Beside the photo instead of below it. */
  side?: boolean
}

const BUTTON =
  'h-11 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-[13px] font-semibold disabled:opacity-40'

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

export function CropControls({ draft, onChange, onCancel, onDone, side }: CropControlsProps) {
  const { angle, ratio, ratioId } = draft
  const [turns, setTurns] = useState(0)
  const setAngle = (next: number) => onChange({ ...draft, angle: next })
  return (
    <section
      aria-label={t('Crop')}
      className={`touch-panel flex flex-shrink-0 flex-col gap-2 border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] ${
        side
          ? 'w-[min(46%,380px)] justify-between overflow-y-auto border-l p-2'
          : 'border-t px-3 pb-[max(0.75rem,var(--safe-bottom))] pt-2 lg:items-center'
      }`}
    >
      <div className={`flex items-center gap-2 ${side ? '' : 'lg:w-[640px]'}`}>
        <div
          role="group"
          aria-label={t('Aspect ratio')}
          className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto py-0.5"
        >
          {CROP_RATIO_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={ratioId === id}
              onClick={() => onChange(chooseRatio(draft, id))}
              className={`h-11 flex-shrink-0 rounded-full border px-2.5 text-[13px] font-semibold ${
                ratioId === id
                  ? 'border-[var(--text,#1F1E1B)] bg-[var(--sand-100,#F3EBDD)]'
                  : 'border-[var(--border,#E1D3B9)]'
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
          disabled={ratio !== null && Math.abs(ratio - 1) < 0.01}
          onClick={() => {
            setTurns((count) => count + 1)
            onChange(turnFrame(draft))
          }}
          className={`${BUTTON} w-11 flex-shrink-0 !px-0`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            className="mx-auto h-5 w-5"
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
      <label className={`flex items-center gap-3 text-[13px] ${side ? '' : 'lg:w-[640px]'}`}>
        <span className="font-semibold">{t('Angle')}</span>
        <input
          type="range"
          min={-MAX_CROP_ANGLE}
          max={MAX_CROP_ANGLE}
          step={0.1}
          value={angle}
          onChange={(event) => setAngle(Number(event.target.value))}
          onDoubleClick={() => setAngle(0)}
          className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--border,#EDE1C6)] accent-[var(--focus-ring,#1A73E8)]"
        />
        <span className="w-12 text-right tabular-nums">{fixed(angle, 1)}°</span>
      </label>
      <div className={`flex items-center gap-2 ${side ? '' : 'lg:w-[640px]'}`}>
        <button type="button" onClick={onCancel} className={BUTTON}>
          {t('Cancel')}
        </button>
        <button
          type="button"
          onClick={() => onChange(resetCropDraft(draft))}
          className={`${BUTTON} mx-auto`}
        >
          {t('Reset')}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="h-11 rounded-full bg-[var(--primary,#A56A4A)] px-6 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)]"
        >
          {t('Done')}
        </button>
      </div>
    </section>
  )
}
