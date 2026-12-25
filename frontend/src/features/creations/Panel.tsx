import { useId, useState } from 'react'
import SegmentedChoice from '../../components/SegmentedChoice'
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
  type Spacing,
} from './document'

const COLORS = [
  { color: '#ffffff', name: 'White' },
  { color: '#f3ebdd', name: 'Sand' },
  { color: '#1f1e1b', name: 'Charcoal' },
  { color: '#000000', name: 'Black' },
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
        aria-label={`${legend}: own color`}
        title="Own color"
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
          {min} to {max}
        </p>
      ) : null}
    </div>
  )
}

function Slider({
  label,
  text,
  ...props
}: {
  label: string
  /** The value as it is shown. */
  text: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="field-label">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums">{text}</span>
      </span>
      <input
        type="range"
        {...props}
        onChange={({ target }) => props.onChange(Number(target.value))}
        className="h-control w-full accent-primary"
      />
    </label>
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
      {field('x', 'From left')}
      {field('y', 'From top')}
      {field('width', 'Width')}
      {/* The height of a text comes from its lines. */}
      {item.type === 'photo' ? field('height', 'Height') : null}
    </div>
  )
}

const FILL = [
  { value: 'fill', label: 'Fill' },
  { value: 'whole', label: 'Whole photo' },
]
const FILL_VIDEO = [FILL[0], { value: 'whole', label: 'Whole video' }]

const volumeLabel = (volume: number) => (volume ? `${Math.round(volume * 100)} %` : 'Silent')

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
            label="Begins at (seconds)"
            value={item.start ?? 0}
            min={0}
            max={86_400}
            step={0.5}
            onChange={(start) => onChange({ ...item, start }, 'video start')}
          />
          <Slider
            label="Volume"
            text={volumeLabel(item.volume ?? 1)}
            min={0}
            max={100}
            value={Math.round((item.volume ?? 1) * 100)}
            onChange={(value) => onChange({ ...item, volume: value / 100 }, 'video volume')}
          />
        </>
      ) : null}
      <SegmentedChoice
        label={video ? 'Video in its place' : 'Photo in its place'}
        name="fill"
        options={video ? FILL_VIDEO : FILL}
        value={item.fill ? 'fill' : 'whole'}
        onChange={(value) => onChange({ ...item, fill: value === 'fill' })}
      />
      {item.fill ? (
        <div>
          <Slider
            label="Zoom"
            text={`${Math.round(item.zoom * 100)} %`}
            min={100}
            max={MAX_ZOOM * 100}
            value={Math.round(item.zoom * 100)}
            onChange={(value) => onChange({ ...item, zoom: value / 100 }, 'zoom')}
          />
          <Slider
            label="Left or right"
            text={`${Math.round(item.focus_x * 100)} %`}
            min={0}
            max={100}
            value={Math.round(item.focus_x * 100)}
            onChange={(value) => onChange({ ...item, focus_x: value / 100 }, 'focus x')}
          />
          <Slider
            label="Up or down"
            text={`${Math.round(item.focus_y * 100)} %`}
            min={0}
            max={100}
            value={Math.round(item.focus_y * 100)}
            onChange={(value) => onChange({ ...item, focus_y: value / 100 }, 'focus y')}
          />
        </div>
      ) : null}
    </>
  )
}

const ALIGN: { value: CreationText['align']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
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
        Text
        <textarea
          rows={3}
          maxLength={2000}
          value={item.text}
          onChange={({ target }) => change({ text: target.value }, 'text')}
          className="field"
        />
      </label>
      <NumberField
        label={`Size of the letters (${size.unit})`}
        value={item.size}
        min={1}
        max={Math.min(2000, Math.round(Math.max(size.width, size.height) / LINE_HEIGHT))}
        step={size.unit === 'mm' ? 0.1 : 1}
        onChange={(value) => change({ size: roundTo(value, size.unit) }, 'text size')}
      />
      <SegmentedChoice
        label="Alignment"
        name="align"
        options={ALIGN}
        value={item.align}
        onChange={(align) => change({ align })}
      />
      <ColorChoice
        legend="Text color"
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
          {item.type === 'text' ? 'Text' : video ? 'Video' : 'Photo'}
        </h2>
        <button type="button" onClick={onDone} className="btn btn--plain btn--compact">
          Done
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
          To the front
        </button>
        <button
          type="button"
          disabled={place === 0}
          onClick={() => onMove(0)}
          className="btn btn--secondary btn--compact"
        >
          To the back
        </button>
        <button type="button" onClick={onRemove} className="btn btn--danger-plain btn--compact">
          Remove
        </button>
      </div>
    </div>
  )
}

const TRANSITIONS: { value: CreationFilm['transition']; label: string }[] = [
  { value: 'fade', label: 'Fade' },
  { value: 'none', label: 'Cut' },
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
        <span>Film</span>
        <span className="tabular-nums">{timeLabel(length)}</span>
      </h2>
      {length > MAX_FILM_MINUTES * 60 ? (
        <p role="alert" className="field-error">
          Up to {MAX_FILM_MINUTES} minutes are possible.
        </p>
      ) : null}
      <NumberField
        label="Seconds for each page"
        value={film.seconds}
        min={least}
        max={most}
        step={0.5}
        onChange={(seconds) => onFilm({ ...film, seconds }, 'film seconds')}
      />
      <label className="flex min-h-control items-center justify-between gap-3 text-body">
        Another time for this page
        <input
          type="checkbox"
          role="switch"
          checked={own !== null}
          onChange={({ target }) => onSeconds(target.checked ? film.seconds : null)}
          className="switch"
        />
      </label>
      {own !== null ? (
        <NumberField
          key={current}
          label="Seconds for this page"
          value={own}
          min={least}
          max={most}
          step={0.5}
          onChange={(seconds) => onSeconds(seconds, 'page seconds')}
        />
      ) : null}
      <SegmentedChoice
        label="Transition"
        name="transition"
        options={TRANSITIONS}
        value={film.transition}
        onChange={(transition) => onFilm({ ...film, transition })}
      />
      <label className="flex min-h-control items-center justify-between gap-3 text-body">
        Slow movement
        <input
          type="checkbox"
          role="switch"
          checked={film.motion}
          onChange={({ target }) => onFilm({ ...film, motion: target.checked })}
          className="switch"
        />
      </label>
      {film.music ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-body">
              <span className="field-label block">Music</span>
              <span className="block truncate">
                {music ? music.title : music === null ? 'This music was deleted.' : '…'}
              </span>
            </p>
            <div className="flex flex-none">
              <button type="button" onClick={onChooseMusic} className="btn btn--plain btn--compact">
                Change
              </button>
              <button
                type="button"
                aria-label="Remove the music"
                onClick={() => onFilm({ ...film, music: null })}
                className="btn btn--danger-plain btn--compact"
              >
                Remove
              </button>
            </div>
          </div>
          {music ? (
            <>
              <NumberField
                key={music.id}
                label="The music begins at (seconds)"
                value={film.music.start}
                min={0}
                max={Math.max(0, Math.floor(music.seconds) - 1)}
                step={0.5}
                onChange={(start) =>
                  onFilm({ ...film, music: { ...film.music!, start } }, 'music start')
                }
              />
              <Slider
                label="Volume of the music"
                text={volumeLabel(film.music.volume)}
                min={0}
                max={100}
                value={Math.round(film.music.volume * 100)}
                onChange={(value) =>
                  onFilm(
                    { ...film, music: { ...film.music!, volume: value / 100 } },
                    'music volume'
                  )
                }
              />
            </>
          ) : null}
        </div>
      ) : (
        <button type="button" onClick={onChooseMusic} className="btn btn--secondary btn--compact">
          Add music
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
  const [least, most] = SIZE_LIMITS[size.unit]
  const photos = page.items.filter(({ type }) => type === 'photo').length
  return (
    <div className="space-y-4">
      <h2 className="text-body font-semibold">Page</h2>
      {photos ? (
        <div>
          <Slider
            label="White space around the photos"
            text={`${Math.round(spacing.border * 100)} %`}
            min={0}
            max={30}
            value={Math.round(spacing.border * 100)}
            onChange={(value) => onArrange({ ...spacing, border: value / 100 }, 'spacing')}
          />
          {photos > 1 ? (
            <Slider
              label="Between the photos"
              text={`${Math.round(spacing.gap * 200) / 2} %`}
              min={0}
              max={20}
              value={Math.round(spacing.gap * 200)}
              onChange={(value) => onArrange({ ...spacing, gap: value / 200 }, 'spacing')}
            />
          ) : null}
          <button
            type="button"
            onClick={() => onArrange(spacing)}
            className="btn btn--secondary btn--compact"
          >
            Arrange in rows
          </button>
          <p className="field-hint mt-1.5">
            This puts all photos of the page in rows. Drag a photo to place it freely.
          </p>
        </div>
      ) : null}
      <ColorChoice legend="Background" value={page.background} onChange={onBackground} />
      <label className="field-label">
        Format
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
          <option value={OWN}>Own size</option>
        </select>
      </label>
      {!format || own ? (
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label={`Width (${size.unit})`}
            value={size.width}
            min={least}
            max={most}
            onChange={(width) => onSize({ ...size, width }, 'page size')}
          />
          <NumberField
            label={`Height (${size.unit})`}
            value={size.height}
            min={least}
            max={most}
            onChange={(height) => onSize({ ...size, height }, 'page size')}
          />
        </div>
      ) : null}
      {safeShown !== undefined ? (
        <label className="flex min-h-control items-center justify-between gap-3 text-body">
          Show what the apps cover
          <input
            type="checkbox"
            role="switch"
            checked={safeShown}
            onChange={({ target }) => onSafeShown(target.checked)}
            className="switch"
          />
        </label>
      ) : null}
    </div>
  )
}
