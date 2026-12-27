import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Disclosure from '../../../components/Disclosure'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import { useEditGroup, useEditPanel } from '../components/editContext'
import { SliderControl } from '../components/QuickFixSlider'
import {
  FILM_GRAIN_DEFAULTS,
  GRAIN_DEFAULTS,
  grainOfLook,
  withOwnSeed,
  type QuickFixGrainState,
} from '../edits/detail'
import { usePhotoZoom } from '../photoZoom'
import { FILM_GROUPS, filmOf, GRAIN_FILMS, grainName, SIMPLE_SIZES, type FilmGroup } from './films'
import { useGrainPart, useGrainSamples } from './useGrainSamples'

/** What a film gets if the photo had no grain. */
const START_AMOUNT = 0.35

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
      className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-surface-placeholder"
      aria-hidden="true"
    >
      {image ? <canvas ref={canvasRef} className="max-w-none shrink-0" /> : null}
    </span>
  )
}

/** Chooses a film whose grain the photo gets, and changes this grain. */
export function GrainFilms() {
  const { state, set, common } = useEditGroup('grain')
  const { saved, photo, disabled, change, whole } = useEditPanel()
  const own = saved.grain
  const ofLook = grainOfLook(whole)
  // Grain that was switched off here counts as well, and then that of the look does not.
  const isOwn = own.amount > 0 || own.seed !== undefined
  const shown = isOwn ? own : (ofLook?.grain ?? own)

  const [chosen, setChosen] = useState<Group | null>(null)
  const [seen, setSeen] = useState(photo?.id)
  if (seen !== photo?.id) {
    setSeen(photo?.id)
    setChosen(null)
  }
  const group = chosen ?? groupOf(shown) ?? lastGroup

  const part = useGrainPart(photo, saved)
  // Exactly what a tap on them gives.
  const choices = useMemo(() => {
    const amount = own.amount || START_AMOUNT
    if (group === 'simple')
      return SIMPLE_SIZES.map(({ value, label }) => ({
        id: value as string,
        name: label,
        grain: { amount, size: value, seed: own.seed } as QuickFixGrainState,
      }))
    // Each film has colors of its own.
    const { color: _color, ...rest } = own
    return GRAIN_FILMS.filter((film) => film.group === group).map(({ id, name }) => ({
      id,
      name,
      grain: { ...rest, amount, profile: id },
    }))
  }, [group, own])
  const samples = useGrainSamples(
    part,
    Object.fromEntries(choices.map(({ id, grain }) => [id, grain]))
  )

  const choose = (grain: QuickFixGrainState) => {
    rememberGroup(group)
    setChosen(null)
    change((prev) => ({
      ...prev,
      grain: withOwnSeed(
        grain,
        prev.grain.seed === undefined && ofLook ? ofLook.grain : prev.grain
      ),
    }))
  }
  const none = () =>
    choose(
      ofLook ? { ...GRAIN_DEFAULTS, seed: own.seed ?? ofLook.grain.seed ?? 0 } : GRAIN_DEFAULTS
    )

  const tile = (
    key: string,
    name: string,
    active: boolean,
    image: ImageData | null,
    onClick: () => void
  ) => (
    <button
      key={key}
      type="button"
      disabled={disabled}
      aria-pressed={active}
      title={name}
      onClick={onClick}
      className={`flex w-full min-w-0 flex-col overflow-hidden rounded-tile border text-left text-footnote font-semibold disabled:opacity-60 ${
        active ? 'border-primary bg-surface-muted ring-1 ring-primary' : 'border-border bg-surface'
      }`}
    >
      <Sample image={image} />
      <span className="flex min-h-8 w-full items-center px-2 pointer-coarse:min-h-control">
        <span className="truncate">{name}</span>
      </span>
    </button>
  )

  const film = filmOf(state)
  const value = { ...FILM_GRAIN_DEFAULTS, color: film?.color ?? 0, ...state }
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
          <p>
            {isOwn
              ? t('This photo has its own setting instead of the grain of the look “{name}”.', {
                  name: ofLook.name || t('Look'),
                })
              : t(
                  'The look “{name}” brings this grain: {grain}. What you choose here takes its place.',
                  { name: ofLook.name || t('Look'), grain: grainName(ofLook.grain) }
                )}
          </p>
          {isOwn ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => change((prev) => ({ ...prev, grain: GRAIN_DEFAULTS }))}
              className="btn btn--secondary btn--compact"
            >
              {t('Use the grain of the look')}
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        role="group"
        aria-label={t('Grain')}
        className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2"
      >
        {tile(
          'none',
          t('None', undefined, 'grain'),
          isOwn ? own.amount === 0 : !ofLook,
          part?.image ?? null,
          none
        )}
        {choices.map(({ id, name, grain }) =>
          tile(
            id,
            name,
            isOwn && own.amount > 0 && (own.profile ?? own.size) === id,
            samples[id] ?? part?.image ?? null,
            () => choose(grain)
          )
        )}
      </div>
      <JudgeHint />

      <SliderControl
        label={t('Amount')}
        value={state.amount}
        min={0}
        max={1}
        onChange={(amount) => set({ amount })}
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
                  name="grain-format"
                  options={[
                    { value: 'small', label: t('35 mm') },
                    { value: 'medium', label: t('Medium', undefined, 'film format') },
                    { value: 'large', label: t('Large', undefined, 'film format') },
                  ]}
                  value={value.format}
                  disabled={disabled}
                  onChange={(format) =>
                    change((prev) => ({ ...prev, grain: { ...prev.grain, format } }))
                  }
                />
                <p className="text-footnote text-text-muted">
                  {t('On a larger film, the same grain is smaller in the photo.')}
                </p>
              </div>
            ) : null}
            {share('color', t('Color share'))}
            {share('shadows', t('Shadows'))}
            {share('midtones', t('Middle'))}
            {share('highlights', t('Highlights'))}
          </Disclosure>
        </>
      ) : null}
    </div>
  )
}

/** Fine grain cannot be seen in a photo that is smaller than it really is. */
function JudgeHint() {
  const zoom = usePhotoZoom()
  return (
    <div className="flex min-h-control items-center gap-2">
      <p role="status" className="min-w-0 flex-1 text-footnote text-text-muted">
        {zoom?.showsPixels && zoom.loading
          ? t('Loading all pixels of the photo…')
          : t('Judge grain at {percent}. A smaller picture shows less of it.', {
              percent: formatPercent(1),
            })}
      </p>
      {zoom ? (
        <button
          type="button"
          onClick={() => zoom.show(!zoom.showsPixels)}
          title={
            zoom.showsPixels
              ? t('Fit the photo (Z)')
              : t('{action} (Z)', { action: t('Show at {percent}', { percent: formatPercent(1) }) })
          }
          className="btn btn--secondary btn--compact shrink-0"
        >
          {zoom.showsPixels
            ? t('Fit the photo')
            : t('Show at {percent}', { percent: formatPercent(1) })}
        </button>
      ) : null}
    </div>
  )
}
