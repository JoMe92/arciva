import React from 'react'
import {
  chooseRatio,
  CROP_RATIO_OPTIONS,
  MAX_CROP_ANGLE,
  resetCropDraft,
  turnFrame,
  type CropDraft,
} from '../cropUtils'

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

export function CropControls({ draft, onChange, onCancel, onDone, side }: CropControlsProps) {
  const { angle, ratio, ratioId } = draft
  const setAngle = (next: number) => onChange({ ...draft, angle: next })
  return (
    <section
      aria-label="Crop"
      className={`touch-panel flex flex-shrink-0 flex-col gap-2 border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] ${
        side
          ? 'w-[min(46%,380px)] justify-between overflow-y-auto border-l p-2'
          : 'border-t px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 lg:items-center'
      }`}
    >
      <div className={`flex items-center gap-2 ${side ? '' : 'lg:w-[640px]'}`}>
        <div
          role="group"
          aria-label="Aspect ratio"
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
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Turn frame"
          title="Turn frame"
          disabled={!ratio || Math.abs(ratio - 1) < 0.01}
          onClick={() => onChange(turnFrame(draft))}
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
      <label className={`flex items-center gap-3 text-[13px] ${side ? '' : 'lg:w-[640px]'}`}>
        <span className="font-semibold">Angle</span>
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
        <span className="w-12 text-right tabular-nums">{angle.toFixed(1)}°</span>
      </label>
      <div className={`flex items-center gap-2 ${side ? '' : 'lg:w-[640px]'}`}>
        <button type="button" onClick={onCancel} className={BUTTON}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onChange(resetCropDraft(draft))}
          className={`${BUTTON} mx-auto`}
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onDone}
          className="h-11 rounded-full bg-[var(--primary,#A56A4A)] px-6 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)]"
        >
          Done
        </button>
      </div>
    </section>
  )
}
