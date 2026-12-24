import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import MirrorIcon from '../../../components/MirrorIcon'
import SegmentedChoice from '../../../components/SegmentedChoice'
import TurnIcon from '../../../components/TurnIcon'
import FilmIcon from '../../../shared/icons/FilmIcon'
import { countLabel } from '../../hub/utils'
import KeyDataGrid from '../components/KeyDataGrid'
import { withChanges } from '../components/ChangeableFacts'
import { QuickFixGroup } from '../components/QuickFixGroup'
import { SliderControl } from '../components/QuickFixSlider'
import type { MirrorAxis } from '../cropUtils'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixState } from '../quickFixState'
import type { InspectorField } from '../types'
import DropperIcon from './DropperIcon'
import { ProfileChoice } from './ProfileChoice'
import { withProfile } from './profiles'
import type { FilmKind, FilmState } from './types'
import type { FilmPart } from './useFilmDeveloper'

const KINDS: { value: FilmKind; label: string }[] = [
  { value: 'color', label: 'Color' },
  { value: 'bw', label: 'B&W' },
  { value: 'slide', label: 'Positive' },
]
const KIND_HINTS: Record<FilmKind, string> = {
  color: 'A color negative, usually with an orange base.',
  bw: 'A black and white negative.',
  slide: 'A slide, or a scan that already is a positive.',
}

type NumberKey = {
  [K in keyof FilmState]: FilmState[K] extends number ? K : never
}[keyof FilmState]
type Slider = { key: NumberKey; label: string; min?: number; max?: number; center?: number }

const TONES: Slider[] = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'whites', label: 'Whites' },
  { key: 'blacks', label: 'Blacks' },
]
const COLORS: Slider[] = [
  { key: 'temperature', label: 'Temperature' },
  { key: 'tint', label: 'Tint' },
  { key: 'saturation', label: 'Saturation', min: 0, max: 2, center: 1 },
]

export type FilmPanelProps = {
  /** On phones, which have less room. */
  compact?: boolean
  /** The open photo, or null without one. */
  state: QuickFixState | null
  /** The preview of the scan. */
  source: string | null
  selectionCount: number
  /** Whether changes go to all selected photos. */
  forSelection: boolean
  busy: boolean
  onDevelop: (kind: FilmKind | null, part?: FilmPart) => void
  onChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
  local: LocalEdits
  cropping: boolean
  onStartCrop: () => void
  onTurn: (quarters: 1 | 3) => void
  onMirror: (axis: MirrorAxis) => void
  /** Opens the tool that removes dust and scratches. */
  onRetouch: () => void
  /** How many other photos of the roll there are to give these values to. */
  others: number
  onUseForOthers: () => void
  /** What is known about the photo. */
  facts: InspectorField[]
  onEditData: () => void
  onChangeDate?: () => void
  onChangePlace?: () => void
}

/** Turns the scan of a film into a photo. */
export function FilmPanel(props: FilmPanelProps) {
  const { compact, state, source, busy, onDevelop, onChange, cropping, local } = props
  const { selectionCount, forSelection } = props
  const film = useLiveFilm(props)
  const [kind, setKind] = useState<FilmKind | 'auto'>('auto')

  if (!state)
    return (
      <p className="px-4 py-3 text-xs text-[var(--text-muted,#6B645B)]">
        Select a photo to develop it.
      </p>
    )

  const several = forSelection && selectionCount > 1
  const data = (
    <QuickFixGroup title="Film data" subtitle="Camera, film and date, for the search and exports">
      <KeyDataGrid
        rows={withChanges(props.facts, {
          'Capture Date': props.onChangeDate,
          Place: props.onChangePlace,
        })}
      />
      <button type="button" onClick={props.onEditData} className={`${buttonClasses} mt-3 w-full`}>
        {selectionCount > 1 ? `Film data of ${selectionCount} photos` : 'Change film data'}
      </button>
    </QuickFixGroup>
  )
  const shell = (children: ReactNode) => (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden ${compact ? 'pb-4' : ''}`}
      data-testid="film-panel"
    >
      {children}
      {data}
    </div>
  )

  if (!film.value)
    return shell(
      <section
        aria-label="Develop film"
        className="space-y-4 border-b border-[var(--border,#EDE1C6)] px-4 py-4"
      >
        <div className="flex items-start gap-3">
          <FilmIcon className="mt-0.5 h-6 w-6 shrink-0 text-[var(--text-muted,#6B645B)]" />
          <p className="text-sm">
            Arciva finds the picture in the scan, crops it, and turns a negative into a photo. The
            scan itself does not change.
          </p>
        </div>
        <SegmentedChoice
          label="What is on the scan"
          name="film-kind-new"
          options={[{ value: 'auto', label: 'Auto' }, ...KINDS]}
          value={kind}
          onChange={setKind}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => onDevelop(kind === 'auto' ? null : kind)}
          className="btn btn--primary w-full"
        >
          {busy
            ? 'Developing…'
            : several
              ? `Develop ${countLabel(selectionCount)}`
              : 'Develop photo'}
        </button>
      </section>
    )

  const value = film.value
  const sliders = (list: Slider[]) => (
    <div className="space-y-2">
      {list.map(({ key, label, min = -1, max = 1, center = 0 }) => (
        <SliderControl
          key={key}
          label={label}
          value={value[key]}
          min={min}
          max={max}
          center={center}
          disabled={cropping}
          onChange={(next) => film.change({ [key]: next })}
          {...film.events}
        />
      ))}
    </div>
  )
  const ends = value.kind === 'slide' ? 'Values of the scan' : 'Film base'
  const picking = local.tool?.type === 'film' ? local.tool.end : null

  return shell(
    <>
      {several ? (
        <p className="border-b border-[var(--border,#EDE1C6)] px-4 py-2 text-xs text-[var(--text-muted,#6B645B)]">
          Changes go to {countLabel(selectionCount)}. Each scan keeps its other values.
        </p>
      ) : null}
      <QuickFixGroup title="Film" subtitle={KIND_HINTS[value.kind]}>
        <SegmentedChoice
          label="What is on the scan"
          name="film-kind"
          options={KINDS}
          value={value.kind}
          onChange={(next) => onDevelop(next)}
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy || cropping}
            onClick={() => onDevelop(value.kind)}
            title="Finds brightness and colors again"
            className={buttonClasses}
          >
            {busy ? 'Developing…' : 'Develop again'}
          </button>
          <button
            type="button"
            disabled={busy || cropping}
            onClick={() => onChange((prev) => ({ ...prev, film: null }), 'Show scan')}
            title="Removes the development. The crop stays."
            className={buttonClasses}
          >
            Back to the scan
          </button>
        </div>
      </QuickFixGroup>
      <QuickFixGroup title="Development profile">
        <ProfileChoice
          film={state.film ?? value}
          source={source}
          rect={state.crop.rect}
          disabled={cropping}
          onChange={(id) =>
            onChange(
              (prev) => (prev.film ? { ...prev, film: withProfile(prev.film, id) } : prev),
              'Development profile'
            )
          }
        />
      </QuickFixGroup>
      <QuickFixGroup title="Tones">{sliders(TONES)}</QuickFixGroup>
      {value.kind === 'bw' ? null : <QuickFixGroup title="Colors">{sliders(COLORS)}</QuickFixGroup>}
      <QuickFixGroup title="Frame" subtitle="The picture without the edge of the film">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy || cropping}
            onClick={() => onDevelop(value.kind, 'frame')}
            title="Finds the edges of the picture and straightens it"
            className={buttonClasses}
          >
            Find frame
          </button>
          <button
            type="button"
            disabled={cropping}
            onClick={props.onStartCrop}
            className={buttonClasses}
          >
            Change crop
          </button>
          {([3, 1] as const).map((quarters) => (
            <button
              key={quarters}
              type="button"
              disabled={cropping}
              title={quarters === 1 ? 'R' : 'Shift + R'}
              onClick={() => props.onTurn(quarters)}
              className={buttonClasses}
            >
              <TurnIcon left={quarters === 3} className="h-4 w-4" />
              {quarters === 1 ? 'Turn right' : 'Turn left'}
            </button>
          ))}
          <button
            type="button"
            disabled={cropping}
            title="For film that was scanned from the wrong side"
            onClick={() => props.onMirror('horizontal')}
            className={buttonClasses}
          >
            <MirrorIcon className="h-4 w-4" />
            Mirror
          </button>
          <button
            type="button"
            disabled={cropping}
            title="Covers dust and scratches with what is around them"
            onClick={props.onRetouch}
            className={buttonClasses}
          >
            Remove dust
          </button>
        </div>
      </QuickFixGroup>
      <QuickFixGroup
        title={ends}
        subtitle="Which places of the scan become black and white"
        defaultOpen={false}
      >
        <div className="grid grid-cols-2 gap-2">
          {(['black', 'white'] as const).map((end) => (
            <button
              key={end}
              type="button"
              aria-pressed={picking === end}
              disabled={cropping || local.working}
              onClick={() => local.selectTool(picking === end ? null : { type: 'film', end })}
              className={`${buttonClasses} aria-pressed:border-[var(--primary,#A56A4A)] aria-pressed:bg-[var(--sand-100,#F3EBDD)]`}
            >
              <DropperIcon className="h-4 w-4" />
              {end === 'black' ? 'Pick black' : 'Pick white'}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--text-muted,#6B645B)]" role="status">
          {picking
            ? `Choose a place in the photo that should be ${picking}.`
            : value.kind === 'slide'
              ? 'The place you pick becomes neutral.'
              : 'For black, pick the clear edge of the film, beside the picture.'}
        </p>
        {local.error ? <p className="field-error">{local.error}</p> : null}
        {props.others ? (
          <>
            <button
              type="button"
              disabled={cropping || busy}
              onClick={props.onUseForOthers}
              className={`${buttonClasses} mt-3 w-full`}
            >
              {`Use this development for ${props.others} other${props.others === 1 ? '' : 's'}`}
            </button>
            <p className="mt-2 text-xs text-[var(--text-muted,#6B645B)]">
              The same values for a whole roll keep its photos alike, for example in one light.
            </p>
          </>
        ) : null}
      </QuickFixGroup>
    </>
  )
}

const buttonClasses =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] px-3 py-2 text-xs font-semibold text-[var(--text,#1F1E1B)] transition hover:bg-[var(--surface-muted,#F3EBDD)] disabled:opacity-60 pointer-coarse:min-h-11'

const COMMIT_MS = 350

type Draft = {
  /** The state it was made on, so another photo starts without it. */
  of: QuickFixState
  changes: Partial<FilmState>
  /** Saves it for that photo, even if another one is open by then. */
  save: FilmPanelProps['onChange']
}

/** The film with what a slider does at the moment. It is saved once the slider rests. */
function useLiveFilm({ state, onChange, onLive }: FilmPanelProps) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef(draft)
  const dragging = useRef(false)
  const timer = useRef<number | null>(null)
  const changes = draft && draft.of === state ? draft.changes : null

  const commit = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    const last = draftRef.current
    if (!last) return
    draftRef.current = null
    setDraft(null)
    onLive(null)
    last.save(
      (prev) => (prev.film ? { ...prev, film: { ...prev.film, ...last.changes } } : prev),
      'Film development'
    )
  }, [onLive])
  const latestCommit = useRef(commit)
  useEffect(() => {
    latestCommit.current = commit
  })
  // Closing the panel must not lose the last change.
  useEffect(() => () => latestCommit.current(), [])

  const release = (event: PointerEvent<HTMLElement>) => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    dragging.current = false
    commit()
  }
  return {
    value: state?.film ? { ...state.film, ...changes } : null,
    change: (change: Partial<FilmState>) => {
      if (!state?.film) return
      const all = { ...changes, ...change }
      draftRef.current = { of: state, changes: all, save: onChange }
      setDraft(draftRef.current)
      onLive({ ...state, film: { ...state.film, ...all } })
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (!dragging.current) latestCommit.current()
      }, COMMIT_MS)
    },
    events: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        dragging.current = true
        event.currentTarget.setPointerCapture?.(event.pointerId)
      },
      onPointerUp: release,
      onPointerCancel: release,
      onBlur: () => {
        if (!dragging.current) commit()
      },
    },
  }
}
