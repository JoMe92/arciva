import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { countLabel } from '../../hub/utils'
import { TAB_KEY, type ToolTab } from '../components/editTools'
import { rememberGroup } from '../components/openGroups'
import { QuickFixGroup } from '../components/QuickFixGroup'
import { SliderControl } from '../components/QuickFixSlider'
import { useHold } from '../components/useHold'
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

/**
 * Only what the tools after it cannot do: which part of the film becomes black and white.
 * Brightness, contrast and colors are in the parts "Light" and "Color", and only there.
 */
const ENDS: { end: 'black' | 'white'; pick: string; room: NumberKey; roomLabel: string }[] = [
  {
    end: 'black',
    pick: t('Pick black'),
    room: 'blacks',
    roomLabel: t('Room in the shadows'),
  },
  {
    end: 'white',
    pick: t('Pick white'),
    room: 'whites',
    roomLabel: t('Room in the highlights'),
  },
]

/** Earlier versions had sliders for them. The other values are also found in the scan. */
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
  countUndeveloped: () => number
  onDevelopAll: () => void
  onChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
  local: LocalEdits
  cropping: boolean
  /** How many other photos of the roll there are to give these values to. */
  countOthers: () => number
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
  try {
    window.localStorage.setItem(TAB_KEY, 'develop' satisfies ToolTab)
  } catch {
    // An open panel changes to it anyway.
  }
}

/** Turns the scan of a film into a photo. All other tools build on it. */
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
        defaultOpen={developed}
        wholePhotoOnly
      >
        {developed ? <Development {...props} /> : <Undeveloped {...props} />}
      </QuickFixGroup>
    </div>
  )
}

/** Crops a developed scan to its picture and straightens it. Undefined for any other photo. */
export function useFindFrame(): (() => void) | undefined {
  const props = useContext(FilmToolContext)
  const kind = props?.state?.film?.kind
  return props && kind ? () => props.onDevelop(kind, 'frame') : undefined
}

function Undeveloped(props: FilmToolProps) {
  const { busy, onDevelop, selectionCount, forSelection } = props
  const [kind, setKind] = useState<FilmKind | 'auto'>('auto')
  const several = forSelection && selectionCount > 1
  const undeveloped = several ? 0 : props.countUndeveloped()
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
      {undeveloped > 1 ? (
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
  const value = film.value
  if (!state || !value) return null
  const others = props.countOthers()

  return (
    <div className="space-y-4">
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
      <PickEnds local={local} cropping={cropping} film={film} value={value} />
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
            {t('Remove contrast and saturation')}
          </button>
        </div>
      ) : null}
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
          className={`${buttonClasses} px-2`}
        >
          {t('Back to the scan')}
        </button>
        {others ? (
          <button
            type="button"
            disabled={cropping || busy}
            onClick={props.onUseForOthers}
            title={t(
              'The same values for a whole roll keep its photos alike, for example in one light.'
            )}
            className={`${buttonClasses} col-span-2`}
          >
            {props.forSelection && props.selectionCount > 1
              ? count(
                  others,
                  'Use this development for {n} other',
                  'Use this development for {n} others'
                )
              : count(
                  others,
                  'Use for the whole roll ({n} other)',
                  'Use for the whole roll ({n} others)'
                )}
          </button>
        ) : null}
      </div>
      <p className="field-hint">
        {t('Exposure, contrast and colors follow in “Light” and “Color”.')}
      </p>
    </div>
  )
}

/** Which places of the film become black and white. */
function PickEnds({
  film,
  value,
  local,
  cropping,
}: {
  film: ReturnType<typeof useLiveFilm>
  value: FilmState
  local: LocalEdits
  cropping: boolean
}) {
  const picking = local.tool?.type === 'film' ? local.tool.end : null
  const stop = useRef(() => {})
  useEffect(() => {
    stop.current = () => picking && local.selectTool(null)
  })
  // Without the buttons, nobody could see which place is asked for.
  useEffect(() => () => stop.current(), [])
  const negative = value.kind !== 'slide'
  const hints = {
    black: negative
      ? t(
          'Choose a place in the photo that should be black: best the clear edge of the film, beside the picture.'
        )
      : t('Choose a place in the photo that should be black.'),
    white: t('Choose a place in the photo that should be white.'),
    none: negative
      ? t('For black, pick the clear edge of the film, beside the picture.')
      : t('The place you pick becomes neutral.'),
  }
  return (
    <section className="@container space-y-2">
      <h4 className={headingClasses}>{t('Black and white of the film')}</h4>
      {/* One below the other where a word would not fit in its line. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.25rem),1fr))] gap-2">
        {ENDS.map(({ end, pick }) => (
          <button
            key={end}
            type="button"
            aria-pressed={picking === end}
            disabled={cropping || local.working}
            onClick={() => local.selectTool(picking === end ? null : { type: 'film', end })}
            className={`${buttonClasses} px-1 aria-pressed:border-text aria-pressed:bg-surface-muted @min-[10rem]:px-2`}
          >
            {/* With large text, the words need its room. */}
            <DropperIcon className="hidden h-4 w-4 @min-[10rem]:block" />
            {pick}
          </button>
        ))}
      </div>
      {/* Room for two lines, so that nothing below moves with a longer one. */}
      <p className="min-h-8 text-xs text-text-muted" role="status">
        {hints[picking ?? 'none']}
      </p>
      {local.failure ? <p className="field-error">{local.failure.message}</p> : null}
      {ENDS.map(({ room, roomLabel }) => (
        <SliderControl
          key={room}
          label={roomLabel}
          value={value[room]}
          min={-1}
          max={1}
          disabled={cropping}
          onChange={(next) => film.change({ [room]: next })}
          {...film.events}
        />
      ))}
    </section>
  )
}

const buttonClasses = 'btn btn--secondary btn--compact'
const headingClasses = 'text-xs font-medium text-text'

const COMMIT_MS = 350

type Draft = {
  /** The state it was made on, so another photo starts without it. */
  of: QuickFixState
  changes: Partial<FilmState>
  /** Saves it for that photo, even if another one is open by then. */
  save: FilmToolProps['onChange']
}

/** The film with what a slider does at the moment. It is saved once the slider rests. */
function useLiveFilm({ state, onChange, onLive, local }: FilmToolProps) {
  const photoId = local.source?.assetId ?? null
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef(draft)
  const hold = useHold()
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
  useLayoutEffect(() => {
    latestCommit.current = commit
  })
  // Neither closing the panel nor another photo must lose the last change.
  useLayoutEffect(() => () => latestCommit.current(), [photoId])

  const release = (event: PointerEvent<HTMLElement>) => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    hold.end(event.pointerId)
    commit()
  }
  return {
    value: state?.film ? { ...state.film, ...changes } : null,
    change: (change: Partial<FilmState>) => {
      if (!state?.film || hold.isOfOther(photoId)) return
      const all = { ...changes, ...change }
      draftRef.current = { of: state, changes: all, save: onChange }
      setDraft(draftRef.current)
      onLive({ ...state, film: { ...state.film, ...all } })
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (!hold.isActive()) latestCommit.current()
      }, COMMIT_MS)
    },
    events: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        hold.start(event.pointerId, photoId, () => latestCommit.current())
        event.currentTarget.setPointerCapture?.(event.pointerId)
      },
      onPointerUp: release,
      onPointerCancel: release,
      onBlur: () => {
        if (!hold.isActive()) commit()
      },
    },
  }
}
