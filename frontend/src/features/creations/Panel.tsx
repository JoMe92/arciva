import { useId, useState } from 'react'
import SegmentedChoice from '../../components/SegmentedChoice'
import SwitchRow from '../../components/SwitchRow'
import { SliderControl } from '../workspace/components/QuickFixSlider'
import type {
  CreationFilm,
  CreationItem,
  CreationPage,
  CreationPhoto,
  CreationSize,
  CreationText,
} from '../../shared/api/creations'
import type { Sound } from '../../shared/api/sounds'
import {
  FILM_SECONDS,
  filmLength,
  FORMAT_GROUPS,
  FORMATS,
  formatOf,
  LINE_HEIGHT,
  MAX_FILM_MINUTES,
  MAX_ZOOM,
  roundTo,
  SIZE_LIMITS,
  textHeight,
  timeLabel,
  USUAL_VOLUME,
  type Spacing,
} from './document'
import { t } from '../../shared/i18n'
import { formatPercent } from '../../shared/format'

const COLORS = [
  { color: '#ffffff', name: t('White') },
  { color: '#f3ebdd', name: t('Sand') },
  { color: '#1f1e1b', name: t('Charcoal') },
  { color: '#000000', name: t('Black') },
]

function ColorChoice({
  legend,
  value,
  onChange,
}: {
  legend: string
  value: string
  onChange: (color: string, step?: string) => void
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2.5">
      <legend className="field-label mb-1.5">{legend}</legend>
      {COLORS.map(({ color, name }) => (
        <button
          key={color}
          type="button"
          aria-label={name}
          title={name}
          aria-pressed={color === value.toLowerCase()}
          onClick={() => onChange(color)}
          className="color-swatch"
          style={{ backgroundColor: color }}
        />
      ))}
      <input
        type="color"
        aria-label={t('{legend}: own color', { legend })}
        title={t('Own color')}
        value={value}
        onChange={({ target }) => onChange(target.value, `color ${legend}`)}
        className="h-control w-12 flex-none cursor-pointer rounded-lg border border-border bg-transparent p-1"
      />
    </fieldset>
  )
}

/** Takes over every number that is possible, and keeps what is written meanwhile. */
function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}) {
  const [written, setWritten] = useState<string | null>(null)
  const number = Number(written)
  const wrong = written !== null && (!written.trim() || !(number >= min && number <= max))
  const errorId = useId()
  return (
    <div className="min-w-0">
      <label className="field-label">
        {label}
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          value={written ?? value}
          aria-invalid={wrong}
          aria-describedby={wrong ? errorId : undefined}
          onChange={({ target }) => {
            setWritten(target.value)
            const next = Number(target.value)
            if (target.value.trim() && next >= min && next <= max) onChange(next)
          }}
          onBlur={() => setWritten(null)}
          className="field"
        />
      </label>
      {wrong ? (
        <p id={errorId} className="field-error">
          {t('{min} to {max}', { min, max })}
        </p>
      ) : null}
    </div>
  )
}

function PlaceFields({
  item,
  size,
  onChange,
}: {
  item: CreationItem
  size: CreationSize
  onChange: (item: CreationItem, step: string) => void
}) {
  const { unit } = size
  const field = (key: 'x' | 'y' | 'width' | 'height', label: string) => (
    <NumberField
      key={key}
      label={`${label} (${unit})`}
      value={item[key]}
      min={key === 'x' || key === 'y' ? -20_000 : 1}
      max={20_000}
      step={unit === 'mm' ? 0.1 : 1}
      onChange={(value) => onChange({ ...item, [key]: roundTo(value, unit) }, `field ${key}`)}
    />
  )
  return (
    <div className="grid grid-cols-2 gap-3">
      {field('x', t('From left'))}
      {field('y', t('From top'))}
      {field('width', t('Width'))}
      {/* The height of a text comes from its lines. */}
      {item.type === 'photo' ? field('height', t('Height')) : null}
    </div>
  )
}

const FILL = [
  { value: 'whole', label: t('Whole photo') },
  { value: 'fill', label: t('Fill') },
]
const FILL_VIDEO = [{ value: 'whole', label: t('Whole video') }, FILL[1]]

const volumeLabel = (volume: number) => (volume ? formatPercent(volume) : t('Silent'))

function PhotoFields({
  item,
  video,
  onChange,
}: {
  item: CreationPhoto
  video: boolean
  onChange: (item: CreationItem, step?: string) => void
}) {
  return (
    <>
      {video ? (
        <>
          <NumberField
            label={t('Begins at (seconds)')}
            value={item.start ?? 0}
            min={0}
            max={86_400}
            step={0.5}
            onChange={(start) => onChange({ ...item, start }, 'video start')}
          />
          <div className="touch-panel">
            <SliderControl
              label={t('Volume')}
              value={item.volume ?? 1}
              min={0}
              max={1}
              initial={1}
              format={volumeLabel}
              disabled={false}
              onChange={(volume) => onChange({ ...item, volume }, 'video volume')}
            />
          </div>
        </>
      ) : null}
      <SegmentedChoice
        label={video ? t('Video in its place') : t('Photo in its place')}
        name="fill"
        options={video ? FILL_VIDEO : FILL}
        value={item.fill ? 'fill' : 'whole'}
        onChange={(value) => onChange({ ...item, fill: value === 'fill' })}
      />
      {item.fill ? (
        <div className="touch-panel space-y-2">
          <SliderControl
            label={t('Zoom')}
            value={item.zoom}
            min={1}
            max={MAX_ZOOM}
            steps={(MAX_ZOOM - 1) * 100}
            format={formatPercent}
            disabled={false}
            onChange={(zoom) => onChange({ ...item, zoom }, 'zoom')}
          />
          <SliderControl
            label={t('Left or right')}
            value={item.focus_x}
            min={0}
            max={1}
            center={0.5}
            disabled={false}
            onChange={(focus_x) => onChange({ ...item, focus_x }, 'focus x')}
          />
          <SliderControl
            label={t('Up or down')}
            value={item.focus_y}
            min={0}
            max={1}
            center={0.5}
            disabled={false}
            onChange={(focus_y) => onChange({ ...item, focus_y }, 'focus y')}
          />
        </div>
      ) : null}
    </>
  )
}

const ALIGN: { value: CreationText['align']; label: string }[] = [
  { value: 'left', label: t('Left') },
  { value: 'center', label: t('Center') },
  { value: 'right', label: t('Right') },
]

function TextFields({
  item,
  size,
  onChange,
}: {
  item: CreationText
  size: CreationSize
  onChange: (item: CreationItem, step?: string) => void
}) {
  const change = (patch: Partial<CreationText>, step?: string) => {
    const next = { ...item, ...patch }
    onChange({ ...next, height: Math.max(1, roundTo(textHeight(next), size.unit)) }, step)
  }
  return (
    <>
      <label className="field-label">
        {t('Text')}
        <textarea
          rows={3}
          maxLength={2000}
          value={item.text}
          onChange={({ target }) => change({ text: target.value }, 'text')}
          className="field"
        />
      </label>
      <NumberField
        label={t('Size of the letters ({unit})', { unit: size.unit })}
        value={item.size}
        min={1}
        max={Math.min(2000, Math.round(Math.max(size.width, size.height) / LINE_HEIGHT))}
        step={size.unit === 'mm' ? 0.1 : 1}
        onChange={(value) => change({ size: roundTo(value, size.unit) }, 'text size')}
      />
      <SegmentedChoice
        label={t('Alignment')}
        name="align"
        options={ALIGN}
        value={item.align}
        onChange={(align) => change({ align })}
      />
      <ColorChoice
        legend={t('Text color')}
        value={item.color}
        onChange={(color, step) => change({ color }, step)}
      />
    </>
  )
}

/** What can be changed on the chosen photo or text. */
export function ItemPanel({
  item,
  video = false,
  size,
  place,
  count,
  onChange,
  onMove,
  onRemove,
  onDone,
}: {
  item: CreationItem
  /** Whether it is a video, which only a film can play. */
  video?: boolean
  size: CreationSize
  /** Its position from the bottom, of `count`. */
  place: number
  count: number
  onChange: (item: CreationItem, step?: string) => void
  /** Moves it in front of the others, or behind them. */
  onMove: (to: number) => void
  onRemove: () => void
  onDone: () => void
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-body font-semibold">
          {item.type === 'text' ? t('Text') : video ? t('Video') : t('Photo')}
        </h2>
        <button type="button" onClick={onDone} className="btn btn--plain btn--compact">
          {t('Done')}
        </button>
      </div>
      {item.type === 'photo' ? (
        <PhotoFields item={item} video={video} onChange={onChange} />
      ) : (
        <TextFields item={item} size={size} onChange={onChange} />
      )}
      <PlaceFields item={item} size={size} onChange={onChange} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={place === count - 1}
          onClick={() => onMove(count - 1)}
          className="btn btn--secondary btn--compact"
        >
          {t('To the front')}
        </button>
        <button
          type="button"
          disabled={place === 0}
          onClick={() => onMove(0)}
          className="btn btn--secondary btn--compact"
        >
          {t('To the back')}
        </button>
        <button type="button" onClick={onRemove} className="btn btn--danger-plain btn--compact">
          {t('Remove')}
        </button>
      </div>
    </div>
  )
}

const TRANSITIONS: { value: CreationFilm['transition']; label: string }[] = [
  { value: 'fade', label: t('Fade') },
  { value: 'none', label: t('Cut') },
]

/** How the pages follow each other. */
export function FilmPanel({
  film,
  music,
  onChooseMusic,
  pages,
  current,
  onFilm,
  onSeconds,
}: {
  film: CreationFilm
  /** Null if the music of the film was deleted, undefined until it is known. */
  music?: Sound | null
  onChooseMusic: () => void
  pages: CreationPage[]
  current: number
  onFilm: (film: CreationFilm, step?: string) => void
  /** How long this page is shown. Null for as long as the others. */
  onSeconds: (seconds: number | null, step?: string) => void
}) {
  const length = filmLength(pages, film)
  const own = pages[current].seconds ?? null
  const [least, most] = FILM_SECONDS
  return (
    <div className="space-y-4 border-b border-border pb-4">
      <h2 className="flex justify-between gap-2 text-body font-semibold">
        <span>{t('Film')}</span>
        <span className="tabular-nums">{timeLabel(length)}</span>
      </h2>
      {length > MAX_FILM_MINUTES * 60 ? (
        <p role="alert" className="field-error">
          {t('Up to {MAX_FILM_MINUTES} minutes are possible.', { MAX_FILM_MINUTES })}
        </p>
      ) : null}
      <NumberField
        label={t('Seconds for each page')}
        value={film.seconds}
        min={least}
        max={most}
        step={0.5}
        onChange={(seconds) => onFilm({ ...film, seconds }, 'film seconds')}
      />
      <SwitchRow
        label={t('Another time for this page')}
        checked={own !== null}
        onChange={(on) => onSeconds(on ? film.seconds : null)}
      />
      {own !== null ? (
        <NumberField
          key={current}
          label={t('Seconds for this page')}
          value={own}
          min={least}
          max={most}
          step={0.5}
          onChange={(seconds) => onSeconds(seconds, 'page seconds')}
        />
      ) : null}
      <SegmentedChoice
        label={t('Transition')}
        name="transition"
        options={TRANSITIONS}
        value={film.transition}
        onChange={(transition) => onFilm({ ...film, transition })}
      />
      <SwitchRow
        label={t('Slow movement')}
        checked={film.motion}
        onChange={(motion) => onFilm({ ...film, motion })}
      />
      {film.music ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-body">
              <span className="field-label block">{t('Music')}</span>
              <span className="block truncate">
                {music ? music.title : music === null ? t('This music was deleted.') : '…'}
              </span>
            </p>
            <div className="flex flex-none">
              <button type="button" onClick={onChooseMusic} className="btn btn--plain btn--compact">
                {t('Change')}
              </button>
              <button
                type="button"
                aria-label={t('Remove the music')}
                onClick={() => onFilm({ ...film, music: null })}
                className="btn btn--danger-plain btn--compact"
              >
                {t('Remove')}
              </button>
            </div>
          </div>
          {music ? (
            <>
              <NumberField
                key={music.id}
                label={t('The music begins at (seconds)')}
                value={film.music.start}
                min={0}
                max={Math.max(0, Math.floor(music.seconds) - 1)}
                step={0.5}
                onChange={(start) =>
                  onFilm({ ...film, music: { ...film.music!, start } }, 'music start')
                }
              />
              <div className="touch-panel">
                <SliderControl
                  label={t('Volume of the music')}
                  value={film.music.volume}
                  min={0}
                  max={1}
                  initial={USUAL_VOLUME}
                  format={volumeLabel}
                  disabled={false}
                  onChange={(volume) =>
                    onFilm({ ...film, music: { ...film.music!, volume } }, 'music volume')
                  }
                />
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <button type="button" onClick={onChooseMusic} className="btn btn--secondary btn--compact">
          {t('Add music')}
        </button>
      )}
    </div>
  )
}

const OWN = 'own'

/** What can be changed on the page and the whole draft. */
export function PagePanel({
  size,
  page,
  spacing,
  safeShown,
  onSize,
  onBackground,
  onArrange,
  onSafeShown,
}: {
  size: CreationSize
  page: CreationPage
  spacing: Spacing
  /** Undefined if other apps cover nothing of this format. */
  safeShown?: boolean
  onSize: (size: CreationSize, step?: string) => void
  onBackground: (color: string, step?: string) => void
  /** Puts all photos in rows, with this space. */
  onArrange: (spacing: Spacing, step?: string) => void
  onSafeShown: (shown: boolean) => void
}) {
  const format = formatOf(size)
  const [own, setOwn] = useState(false)
  // Resetting leads back to it: a film has no space from the start, a collage has.
  const [before] = useState(spacing)
  const [least, most] = SIZE_LIMITS[size.unit]
  const photos = page.items.filter(({ type }) => type === 'photo').length
  return (
    <div className="space-y-4">
      <h2 className="text-body font-semibold">{t('Page')}</h2>
      {photos ? (
        <div className="touch-panel space-y-2">
          <SliderControl
            label={t('White space around the photos')}
            value={spacing.border}
            min={0}
            max={0.3}
            steps={30}
            initial={before.border}
            format={formatPercent}
            disabled={false}
            onChange={(border) => onArrange({ ...spacing, border }, 'spacing')}
          />
          {photos > 1 ? (
            <SliderControl
              label={t('Between the photos')}
              value={spacing.gap}
              min={0}
              max={0.1}
              steps={20}
              initial={before.gap}
              format={(gap) => formatPercent(gap, 1)}
              disabled={false}
              onChange={(gap) => onArrange({ ...spacing, gap }, 'spacing')}
            />
          ) : null}
          <button
            type="button"
            onClick={() => onArrange(spacing)}
            className="btn btn--secondary btn--compact"
          >
            {t('Arrange in rows')}
          </button>
          <p className="field-hint">
            {t('This puts all photos of the page in rows. Drag a photo to place it freely.')}
          </p>
        </div>
      ) : null}
      <ColorChoice legend={t('Background')} value={page.background} onChange={onBackground} />
      <label className="field-label">
        {t('Format')}
        <select
          value={format && !own ? format.id : OWN}
          onChange={({ target }) => {
            const next = FORMATS.find(({ id }) => id === target.value)
            setOwn(!next)
            if (next) onSize(next)
          }}
          className="field"
        >
          {FORMAT_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.formats.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={OWN}>{t('Own size')}</option>
        </select>
      </label>
      {!format || own ? (
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label={t('Width ({unit})', { unit: size.unit })}
            value={size.width}
            min={least}
            max={most}
            onChange={(width) => onSize({ ...size, width }, 'page size')}
          />
          <NumberField
            label={t('Height ({unit})', { unit: size.unit })}
            value={size.height}
            min={least}
            max={most}
            onChange={(height) => onSize({ ...size, height }, 'page size')}
          />
        </div>
      ) : null}
      {safeShown !== undefined ? (
        <SwitchRow
          label={t('Show what the apps cover')}
          checked={safeShown}
          onChange={onSafeShown}
        />
      ) : null}
    </div>
  )
}
