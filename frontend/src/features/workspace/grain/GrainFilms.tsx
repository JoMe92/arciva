import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Disclosure from '../../../components/Disclosure'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import { useEditPanel, useWholeEdits } from '../components/editContext'
import { SliderControl } from '../components/QuickFixSlider'
import { isBlackWhite } from '../edits/blackWhite'
import {
  FILM_GRAIN_DEFAULTS,
  GRAIN_DEFAULTS,
  grainNow,
  grainOfLook,
  isOwnGrain,
  withGrainValues,
  withOwnSeed,
  type QuickFixGrainState,
} from '../edits/detail'
import { usePhotoZoom } from '../photoZoom'
import { FILM_GROUPS, filmOf, GRAIN_FILMS, grainName, SIMPLE_SIZES, type FilmGroup } from './films'
import { isGray } from './photoPart'
import { useGrainPart, useGrainSamples } from './useGrainSamples'

/** What the simple grain gets if the photo had none. Each film has an amount of its own. */
const START_AMOUNT = 0.35
const startAmountOf = (grain: QuickFixGrainState) => filmOf(grain)?.amount ?? START_AMOUNT

type Group = FilmGroup | 'simple'
const GROUPS: { value: Group; label: string }[] = [
  ...FILM_GROUPS,
  { value: 'simple', label: t('Simple', undefined, 'grain') },
]
/** Kept while the application runs, for photos without grain. */
let lastGroup: Group = 'blackWhite'
const rememberGroup = (group: Group) => {
  lastGroup = group
}

/** The grain that a photo had before it was taken away, by the id of the photo. */
const takenAway = new Map<string, QuickFixGrainState>()

const groupOf = (grain: QuickFixGrainState): Group | null =>
  filmOf(grain)?.group ?? (grain.amount > 0 ? 'simple' : null)

/** One pixel of the photo for each pixel of the screen, so only the middle may be seen. */
function Sample({ image }: { image: ImageData | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    canvas.style.width = `${image.width / (window.devicePixelRatio || 1)}px`
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return (
    <span
      className="flex aspect-[3/2] w-full items-center justify-center overflow-hidden bg-surface-muted"
      aria-hidden="true"
    >
      {image ? <canvas ref={canvasRef} className="max-w-none shrink-0" /> : null}
    </span>
  )
}

/** Shows one of these and keeps the room for the longest, so that nothing below moves. */
function OneOf({ shown, children }: { shown: number; children: ReactNode[] }) {
  return (
    <span className="grid items-center">
      {children.map((child, index) => (
        <span
          key={index}
          aria-hidden={index !== shown || undefined}
          className={`col-start-1 row-start-1 ${index === shown ? '' : 'invisible'}`}
        >
          {child}
        </span>
      ))}
    </span>
  )
}

/** Chooses a film whose grain the photo gets, and changes this grain. */
export function GrainFilms() {
  const { saved, photo, disabled, change, slideWhole, sliderEvents } = useEditPanel()
  const common = { disabled, ...sliderEvents }
  const photoId = photo?.id ?? ''
  const ofLook = grainOfLook(saved)
  const isOwn = isOwnGrain(saved.grain)
  // What the photo has now, also from a look (EDIT-17).
  const grain = useWholeEdits((whole) => whole.grain)
  const look = useWholeEdits((whole) => whole.look)
  const now = grainNow({ grain, look })
  const kept = grainNow(saved)
  const amountOfLook = ofLook ? grainNow({ ...saved, grain: GRAIN_DEFAULTS }).amount : 0

  const [chosen, setChosen] = useState<Group | null>(null)
  /** Where something was chosen for this photo, so that "None" does not lead to another kind. */
  const [usedHere, setUsedHere] = useState<Group | null>(null)
  /** The simple grain is at 0 because of its slider, which has to stay for that. */
  const [atZero, setAtZero] = useState(false)
  const [seen, setSeen] = useState(photoId)
  if (seen !== photoId) {
    setSeen(photoId)
    setChosen(null)
    setUsedHere(null)
    setAtZero(false)
  }
  const hasGrain = now.amount > 0 || now.profile !== undefined || atZero

  const part = useGrainPart(photo, saved)
  const grayPart = useMemo(() => Boolean(part && isGray(part.image)), [part])
  const grayEdits = isBlackWhite(saved)
  const suitable = grayEdits || grayPart ? 'blackWhite' : lastGroup
  const group = chosen ?? groupOf(now) ?? (atZero ? 'simple' : (usedHere ?? suitable))
  // Exactly what a tap on them gives.
  const choices = useMemo(() => {
    const before = takenAway.get(photoId)
    const from = kept.amount > 0 || kept.profile ? kept : (before ?? kept)
    // As long as nobody changed the amount, the next film has its own.
    const set = [from.amount, before?.amount].find(Boolean)
    const differs = (standard: number) => set !== undefined && Math.abs(set - standard) > 1e-3
    // That of the look was not chosen by the user either.
    const changed = differs(startAmountOf(from)) && !(amountOfLook && !differs(amountOfLook))
    const amountOr = (standard: number) => (changed && set ? set : standard)
    const seed = from.seed ?? kept.seed
    if (group === 'simple')
      return SIMPLE_SIZES.map(({ value, label }) => ({
        id: value as string,
        name: label,
        note: undefined,
        grain: {
          amount: !from.profile && from.size === value && set ? set : amountOr(START_AMOUNT),
          size: value,
          seed,
        } as QuickFixGrainState,
      }))
    // Each film has colors of its own.
    const { color: _color, ...rest } = from
    return GRAIN_FILMS.filter((film) => film.group === group).map(
      ({ id, name, note, color, amount }) => ({
        id,
        name,
        note,
        grain:
          id === from.profile
            ? { ...from, amount: set ?? amount, seed }
            : {
                ...rest,
                amount: amountOr(amount),
                seed,
                profile: id,
                ...(grayPart && color > 0 && { color: 0 }),
              },
      })
    )
  }, [group, kept, photoId, grayPart, amountOfLook])
  const samples = useGrainSamples(
    part,
    Object.fromEntries(
      choices.map(({ id, grain }) => [
        id,
        // As the photo will show it: edits without colors have gray grain only.
        grayEdits && grain.profile ? { ...grain, color: 0 } : grain,
      ])
    )
  )

  const choose = (grain: QuickFixGrainState) => {
    rememberGroup(group)
    setUsedHere(group)
    setChosen(null)
    setAtZero(false)
    change((prev) => ({ ...prev, grain: withOwnSeed(grain, grain) }))
  }
  const none = () => {
    if (photoId && now.amount > 0) takenAway.set(photoId, now)
    choose(ofLook ? { ...GRAIN_DEFAULTS, seed: kept.seed ?? 0 } : GRAIN_DEFAULTS)
  }

  const tile = (
    key: string,
    name: string,
    active: boolean,
    image: ImageData | null,
    onClick: () => void,
    note?: string
  ) => (
    <button
      key={key}
      type="button"
      disabled={disabled}
      aria-pressed={active}
      title={note ? `${name}: ${note}` : name}
      onClick={onClick}
      className="choice-tile text-footnote font-semibold"
    >
      <Sample image={image} />
      <span className="flex min-h-9 w-full flex-1 items-center px-1.5 py-0.5 leading-tight pointer-coarse:min-h-control">
        <span className="min-w-0 break-words">{name}</span>
      </span>
    </button>
  )

  const set = (values: Partial<QuickFixGrainState>) =>
    slideWhole((prev) => withGrainValues(prev, values))
  const isSimple = hasGrain ? !now.profile : group === 'simple'
  // Without grain, the sliders of a film keep their room, so that nothing moves when one is chosen.
  const film = filmOf(now) ?? (isSimple ? undefined : GRAIN_FILMS[0])
  const value = {
    ...FILM_GRAIN_DEFAULTS,
    color: film?.color ?? 0,
    ...now,
    ...(grayEdits && { color: 0 }),
  }
  const note = choices.find(({ id }) => id === now.profile)?.note
  const colorsStay = group === 'blackWhite' && !grayEdits && !grayPart
  const notes = [
    ...(colorsStay ? [t('Only the grain. The colors stay.')] : []),
    ...new Set(choices.flatMap(({ note }) => note ?? [])),
  ]
  const share = (
    key: 'roughness' | 'color' | 'shadows' | 'midtones' | 'highlights',
    label: string
  ) => (
    <SliderControl
      label={label}
      value={value[key]}
      min={0}
      max={1}
      initial={key === 'color' ? (film?.color ?? 0) : FILM_GRAIN_DEFAULTS[key]}
      onChange={(next) => set({ [key]: next })}
      {...common}
      disabled={disabled || (key === 'color' && grayEdits)}
    />
  )

  return (
    <div className="space-y-4">
      <div role="group" aria-label={t('Kinds of film')} className="flex flex-wrap gap-1.5">
        {GROUPS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={group === value}
            onClick={() => setChosen(value)}
            className="chip"
          >
            {label}
          </button>
        ))}
      </div>

      {ofLook ? (
        <div className="message space-y-2">
          <OneOf shown={isOwn ? 1 : 0}>
            {[
              t(
                'The look “{name}” brings this grain: {grain}. What you choose or change here takes its place.',
                { name: ofLook.name || t('Look'), grain: grainName(ofLook.grain) }
              ),
              t('This photo has its own setting instead of the grain of the look “{name}”.', {
                name: ofLook.name || t('Look'),
              }),
            ]}
          </OneOf>
          <button
            type="button"
            disabled={disabled}
            onClick={() => choose(GRAIN_DEFAULTS)}
            aria-hidden={!isOwn || undefined}
            className={`btn btn--secondary btn--compact ${isOwn ? '' : 'invisible'}`}
          >
            {t('Use the grain of the look')}
          </button>
        </div>
      ) : null}

      <div
        role="group"
        aria-label={t('Grain')}
        className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2"
      >
        {tile('none', t('None', undefined, 'grain'), !hasGrain, part?.image ?? null, none)}
        {choices.map(({ id, name, note, grain }) =>
          tile(
            id,
            name,
            hasGrain && (now.profile ?? now.size) === id,
            samples[id] ?? null,
            () => choose(grain),
            note
          )
        )}
      </div>

      {/* A phone cannot hover over a tile. The room is kept, so that choosing moves nothing. */}
      {notes.length ? (
        <p className="text-footnote text-text-muted">
          <OneOf shown={note ? notes.indexOf(note) : colorsStay ? 0 : -1}>{notes}</OneOf>
        </p>
      ) : null}

      <div className="grid">
        {hasGrain ? null : (
          <p className="col-start-1 row-start-1 text-footnote text-text-muted">
            {t('Choose a grain, then set its strength here.')}
          </p>
        )}
        <div
          inert={!hasGrain}
          aria-hidden={!hasGrain || undefined}
          className={`col-start-1 row-start-1 min-w-0 space-y-4 ${hasGrain ? '' : 'invisible'}`}
        >
          <SliderControl
            label={t('Amount')}
            value={now.amount}
            min={0}
            max={1}
            initial={amountOfLook || startAmountOf(now)}
            onChange={(amount) => {
              if (isSimple) setAtZero(true)
              set({ amount })
            }}
            {...common}
          />
          {film ? (
            <>
              <SliderControl
                label={t('Size')}
                value={value.scale}
                min={0.5}
                max={2}
                center={1}
                format={(scale) => formatPercent(scale)}
                onChange={(scale) => set({ scale })}
                {...common}
              />
              <Disclosure title={t('More')}>
                {share('roughness', t('Roughness'))}
                {film.formats ? (
                  <div className="space-y-1">
                    <SegmentedChoice
                      label={t('Film format')}
                      labelled
                      wraps
                      name="grain-format"
                      options={[
                        { value: 'small', label: t('35 mm') },
                        { value: 'medium', label: t('Medium', undefined, 'film format') },
                        { value: 'large', label: t('Large', undefined, 'film format') },
                      ]}
                      value={value.format}
                      disabled={disabled}
                      onChange={(format) => change((prev) => withGrainValues(prev, { format }))}
                    />
                    <p className="text-footnote text-text-muted">
                      {t('On a larger film, the same grain is smaller in the photo.')}
                    </p>
                  </div>
                ) : null}
                {share('color', t('Color share'))}
                {share('shadows', t('Shadows'))}
                {share('midtones', t('Midtones'))}
                {share('highlights', t('Highlights'))}
              </Disclosure>
            </>
          ) : null}
        </div>
      </div>
      <JudgeHint simple={group === 'simple'} hasGrain={hasGrain} />
    </div>
  )
}

/** Fine grain cannot be seen in a photo that is smaller than it really is. */
function JudgeHint({ simple, hasGrain }: { simple: boolean; hasGrain: boolean }) {
  const zoom = usePhotoZoom()
  const percent = formatPercent(1)
  const show = t('Show at {percent}', { percent })
  return (
    <div className="flex min-h-control flex-wrap items-center gap-2">
      <div role="status" className="min-w-[7rem] flex-1 text-footnote text-text-muted">
        <OneOf shown={!zoom?.showsPixels ? 0 : zoom.loading ? 1 : hasGrain ? 2 : 3}>
          {[
            simple
              ? t('Judge grain at {percent}.', { percent })
              : t('Judge grain at {percent}. A smaller picture shows less of it.', { percent }),
            t('Loading all pixels of the photo…'),
            t('An export in full size has this grain.'),
            t('This photo has no grain.'),
          ]}
        </OneOf>
      </div>
      {zoom ? (
        <button
          type="button"
          onClick={() => zoom.show(!zoom.showsPixels)}
          title={zoom.showsPixels ? t('Fit the photo (Z)') : t('{action} (Z)', { action: show })}
          className="btn btn--secondary btn--compact shrink-0"
        >
          <OneOf shown={zoom.showsPixels ? 1 : 0}>{[show, t('Fit the photo')]}</OneOf>
        </button>
      ) : null}
    </div>
  )
}
