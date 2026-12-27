import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { countLabel } from '../../hub/utils'
import { rememberTool, TAB_KEY } from '../components/editTools'
import { ChevronRightIcon } from '../components/icons'
import { isGroupOpen, rememberGroup } from '../components/openGroups'
import { QuickFixGroup } from '../components/QuickFixGroup'
import { SliderControl } from '../components/QuickFixSlider'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixState } from '../quickFixState'
import DropperIcon from './DropperIcon'
import { ProfileChoice } from './ProfileChoice'
import { withProfile } from './profiles'
import type { FilmKind, FilmState } from './types'
import type { FilmPart } from './useFilmDeveloper'
import { count, t } from '../../../shared/i18n'

const KINDS: { value: FilmKind; label: string }[] = [
  { value: 'color', label: t('Color') },
  { value: 'bw', label: t('B&W') },
  { value: 'slide', label: t('Positive') },
]

type NumberKey = {
  [K in keyof FilmState]: FilmState[K] extends number ? K : never
}[keyof FilmState]
type Slider = { key: NumberKey; label: string }

/**
 * Only what the tools after it cannot do: which part of the film becomes black and white.
 * Brightness, contrast and colors are in the parts "Light" and "Color", and only there.
 */
const ENDS: { end: 'black' | 'white'; pick: string; slider: Slider }[] = [
  {
    end: 'black',
    pick: t('Pick black'),
    slider: { key: 'blacks', label: t('Room in the shadows') },
  },
  {
    end: 'white',
    pick: t('Pick white'),
    slider: { key: 'whites', label: t('Room in the highlights') },
  },
]

/** Earlier versions had sliders for them. */
const hasOldPrint = ({ contrast, saturation }: FilmState) =>
  contrast !== 0 || Math.abs(saturation - 1) > 1e-3

export type FilmToolProps = {
  /** The open photo, or null without one. */
  state: QuickFixState | null
  /** The preview of the scan. */
  source: string | null
  selectionCount: number
  /** Whether changes go to all selected photos. */
  forSelection: boolean
  busy: boolean
  onDevelop: (kind: FilmKind | null, part?: FilmPart) => void
  /** How many of the shown photos are not developed. */
  undeveloped: number
  onDevelopAll: () => void
  onChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
  local: LocalEdits
  cropping: boolean
  /** How many other photos of the roll there are to give these values to. */
  others: number
  onUseForOthers: () => void
  /** Counts how often the user asked for the tool with its key. */
  asked: number
}

/**
 * What the tool works with, or null if it is not offered. It changes with every step of a
 * slider, and as a context it does not draw all other tools again.
 */
export const FilmToolContext = createContext<FilmToolProps | null>(null)

/**
 * Under which the device remembers whether the tool is open. Whoever mixes film and digital
 * photos closes it for the digital ones only.
 */
const groupName = (state: QuickFixState | null) =>
  state?.film ? 'Film development' : 'Develop film'

/** The next drawing of the panel shows the tool and what is in it. */
export function openFilmTool(state: QuickFixState | null) {
  rememberGroup(groupName(state), true)
  rememberTool('develop', t('Film development'))
  try {
    window.localStorage.setItem(TAB_KEY, 'develop')
  } catch {
    // An open panel changes to it anyway.
  }
}

/** Turns the scan of a film into a photo. The first of the tools, as all others build on it. */
export function FilmTool() {
  const props = useContext(FilmToolContext)
  const place = useRef<HTMLDivElement | null>(null)
  const asked = props?.asked ?? 0
  useEffect(() => {
    if (asked) place.current?.scrollIntoView?.({ block: 'nearest' })
  }, [asked])
  if (!props?.state) return null
  const name = groupName(props.state)
  const developed = Boolean(props.state.film)
  return (
    <div ref={place} className="shrink-0 empty:hidden">
      <QuickFixGroup
        key={`${name} ${asked}`}
        name={name}
        title={t('Film development')}
        subtitle={developed ? undefined : t('Turns the scan of a negative into a photo')}
        defaultOpen
        wholePhotoOnly
      >
        {developed ? <Development {...props} /> : <Undeveloped {...props} />}
      </QuickFixGroup>
    </div>
  )
}

/** Finds the picture in a developed scan. For the tool that crops. */
export function FindFrameButton() {
  const props = useContext(FilmToolContext)
  const kind = props?.state?.film?.kind
  if (!props || !kind) return null
  return (
    <button
      type="button"
      disabled={props.busy || props.cropping}
      onClick={() => props.onDevelop(kind, 'frame')}
      title={t('Finds the edges of the picture and straightens it')}
      className={`${buttonClasses} mt-2 w-full`}
    >
      {t('Crop to the film frame')}
    </button>
  )
}

function Undeveloped(props: FilmToolProps) {
  const { busy, onDevelop, selectionCount, forSelection, undeveloped } = props
  const [kind, setKind] = useState<FilmKind | 'auto'>('auto')
  const several = forSelection && selectionCount > 1
  return (
    <div className="space-y-3">
      <p className="text-xs text-text-muted">
        {t(
          'Arciva finds the picture in the scan, crops it, and turns a negative into a photo. The scan itself does not change.'
        )}
      </p>
      <SegmentedChoice
        label={t('Kind of film')}
        labelled
        name="film-kind-new"
        options={[{ value: 'auto', label: t('Auto') }, ...KINDS]}
        value={kind}
        onChange={setKind}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => onDevelop(kind === 'auto' ? null : kind)}
        className={`${buttonClasses} w-full`}
      >
        {busy
          ? t('Developing…')
          : several
            ? t('Develop {selectionCount}', { selectionCount: countLabel(selectionCount) })
            : t('Develop photo')}
      </button>
      {!several && undeveloped > 1 ? (
        <button
          type="button"
          disabled={busy}
          onClick={props.onDevelopAll}
          title={t('Turns all scans that are not developed into photos')}
          className={`${buttonClasses} w-full`}
        >
          {t('Develop all {photos} shown', { photos: countLabel(undeveloped) })}
        </button>
      ) : null}
    </div>
  )
}

function Development(props: FilmToolProps) {
  const { state, source, busy, onDevelop, onChange, cropping, local } = props
  const film = useLiveFilm(props)
  const [adjusting, setAdjusting] = useState(() => isGroupOpen(PRINT, false))
  const value = film.value
  if (!state || !value) return null

  const picking = local.tool?.type === 'film' ? local.tool.end : null

  return (
    <div className="space-y-3">
      <SegmentedChoice
        label={t('Kind of film')}
        labelled
        name="film-kind"
        options={KINDS}
        value={value.kind}
        onChange={(next) => onDevelop(next)}
      />
      <ProfileChoice
        film={state.film ?? value}
        source={source}
        rect={state.crop.rect}
        disabled={cropping}
        onChange={(id) =>
          onChange(
            (prev) => (prev.film ? { ...prev, film: withProfile(prev.film, id) } : prev),
            t('Development profile')
          )
        }
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy || cropping}
          onClick={() => onDevelop(value.kind)}
          title={t('Finds brightness and colors again')}
          className={buttonClasses}
        >
          {busy ? t('Developing…') : t('Develop again')}
        </button>
        <button
          type="button"
          disabled={busy || cropping}
          onClick={() => onChange((prev) => ({ ...prev, film: null }), t('Show scan'))}
          title={t('Removes the development. The crop stays.')}
          className={buttonClasses}
        >
          {t('Back to the scan')}
        </button>
      </div>
      {props.others ? (
        <button
          type="button"
          disabled={cropping || busy}
          onClick={props.onUseForOthers}
          title={t(
            'The same values for a whole roll keep its photos alike, for example in one light.'
          )}
          className={`${buttonClasses} w-full`}
        >
          {count(
            props.others,
            'Use this development for {n} other',
            'Use this development for {n} others'
          )}
        </button>
      ) : null}
      <button
        type="button"
        aria-expanded={adjusting}
        onClick={() => {
          // Nobody could see which place is asked for.
          if (adjusting && picking) local.selectTool(null)
          setAdjusting(!adjusting)
          rememberGroup(PRINT, !adjusting)
        }}
        className="flex min-h-9 w-full items-center gap-2 text-left text-xs font-semibold text-text"
      >
        <ChevronRightIcon
          className={`h-4 w-4 text-text-muted transition-transform duration-200 ${adjusting ? 'rotate-90' : ''}`}
        />
        {t('Black and white of the film')}
      </button>
      {adjusting ? (
        <>
          {ENDS.map(({ end, pick, slider }) => (
            <div key={end} className="space-y-1">
              <button
                type="button"
                aria-pressed={picking === end}
                disabled={cropping || local.working}
                onClick={() => local.selectTool(picking === end ? null : { type: 'film', end })}
                className={`${buttonClasses} w-full aria-pressed:border-text aria-pressed:bg-surface-muted`}
              >
                <DropperIcon className="h-4 w-4" />
                {pick}
              </button>
              <SliderControl
                label={slider.label}
                value={value[slider.key]}
                min={-1}
                max={1}
                disabled={cropping}
                onChange={(next) => film.change({ [slider.key]: next })}
                {...film.events}
              />
            </div>
          ))}
          <p className="text-xs text-text-muted" role="status">
            {picking
              ? picking === 'black'
                ? t('Choose a place in the photo that should be black.')
                : t('Choose a place in the photo that should be white.')
              : value.kind === 'slide'
                ? t('The place you pick becomes neutral.')
                : t('For black, pick the clear edge of the film, beside the picture.')}
          </p>
          {local.error ? <p className="field-error">{local.error}</p> : null}
        </>
      ) : null}
      {hasOldPrint(value) ? (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <p className="text-xs text-text-muted">
            {t('This photo still has contrast or saturation from an earlier version of this tool.')}
          </p>
          <button
            type="button"
            disabled={cropping}
            onClick={() =>
              onChange(
                (prev) =>
                  prev.film
                    ? { ...prev, film: { ...prev.film, contrast: 0, saturation: 1 } }
                    : prev,
                t('Film development')
              )
            }
            className={`${buttonClasses} w-full`}
          >
            {t('Remove them')}
          </button>
        </div>
      ) : null}
      <p className="field-hint">
        {t('Exposure, contrast and colors follow in “Light” and “Color”.')}
      </p>
    </div>
  )
}

const PRINT = 'Film print'
const buttonClasses = 'btn btn--secondary btn--compact'

const COMMIT_MS = 350

type Draft = {
  /** The state it was made on, so another photo starts without it. */
  of: QuickFixState
  changes: Partial<FilmState>
  /** Saves it for that photo, even if another one is open by then. */
  save: FilmToolProps['onChange']
}

/** The film with what a slider does at the moment. It is saved once the slider rests. */
function useLiveFilm({ state, onChange, onLive }: FilmToolProps) {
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
      t('Film development')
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
