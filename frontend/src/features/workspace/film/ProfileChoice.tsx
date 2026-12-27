import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadPixels } from '../layers/photoPixels'
import type { CropRect } from '../types'
import { developFilm, needsPlainValues } from './develop'
import { profilesFor, withProfile } from './profiles'
import type { FilmState } from './types'
import { t } from '../../../shared/i18n'

const EDGE = 220

/** The part of the scan that shows the picture. */
function cut({ data, width, height }: ImageData, rect: CropRect | null): ImageData {
  if (!rect) return new ImageData(new Uint8ClampedArray(data), width, height)
  const left = Math.round(rect.x * width)
  const top = Math.round(rect.y * height)
  const across = Math.max(1, Math.min(width - left, Math.round(rect.width * width)))
  const down = Math.max(1, Math.min(height - top, Math.round(rect.height * height)))
  const part = new ImageData(across, down)
  for (let row = 0; row < down; row += 1) {
    const from = ((top + row) * width + left) * 4
    part.data.set(data.subarray(from, from + across * 4), row * across * 4)
  }
  return part
}

const Preview = memo(function Preview({ scan, film }: { scan: ImageData | null; film: FilmState }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || !scan) return
    canvas.width = scan.width
    canvas.height = scan.height
    const photo = new Uint8ClampedArray(developFilm(scan.data, film).buffer)
    canvas.getContext('2d')?.putImageData(new ImageData(photo, scan.width, scan.height), 0, 0)
  }, [film, scan])
  return (
    <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
  )
})

/** How the photo is printed, each shown with the photo itself. */
export function ProfileChoice({
  film,
  source,
  rect,
  disabled,
  onChange,
}: {
  film: FilmState
  source: string | null
  rect: CropRect | null
  disabled: boolean
  onChange: (id: string) => void
}) {
  const plain = needsPlainValues(film)
  const wanted = `${plain}${source}`
  const [loaded, setLoaded] = useState<{ of: string; scan: ImageData } | null>(null)
  useEffect(() => {
    if (!source) return
    let current = true
    loadPixels(source, EDGE, plain).then(
      (scan) => current && setLoaded({ of: wanted, scan }),
      (error) => console.error('The scan could not be read', error)
    )
    return () => {
      current = false
    }
  }, [plain, source, wanted])
  const scan = useMemo(
    () => (loaded?.of === wanted ? cut(loaded.scan, rect) : null),
    [loaded, rect, wanted]
  )
  const profiles = useMemo(
    () => profilesFor(film.kind).map((entry) => ({ ...entry, film: withProfile(film, entry.id) })),
    [film]
  )
  const chosen = profiles.find(({ id }) => id === film.profile)
  const parts = [
    { label: t('Film'), profiles: profiles.filter(({ stock }) => stock) },
    { label: t('Print style'), profiles: profiles.filter(({ stock }) => !stock) },
  ]

  return (
    <div>
      <div role="radiogroup" aria-label={t('Development profile')} className="space-y-3">
        {parts.map((part) => (
          <div key={part.label}>
            <h4 className="mb-2 text-xs font-medium text-text">{part.label}</h4>
            <div className="grid grid-cols-3 gap-2">
              {part.profiles.map(({ id, name, description, film: printed }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={id === film.profile}
                  title={`${name}: ${description}`}
                  disabled={disabled}
                  onClick={() => onChange(id)}
                  className={`flex min-w-0 flex-col overflow-hidden rounded-xl border text-left disabled:opacity-60 ${
                    id === film.profile
                      ? 'border-[var(--primary,#A56A4A)] bg-[var(--sand-100,#F3EBDD)] ring-1 ring-[var(--primary,#A56A4A)]'
                      : 'border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)]'
                  }`}
                >
                  <span className="relative block aspect-[3/2] w-full bg-[var(--surface-muted,#F3EBDD)]">
                    <Preview scan={scan} film={printed} />
                  </span>
                  {/* The space is around the text: inside of it, a third line would be seen. */}
                  <span className="block px-1.5 py-1.5">
                    <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-[var(--text,#1F1E1B)]">
                      {name}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--text-muted,#6B645B)]">
        {chosen ? (
          <>
            <span className="font-semibold">{chosen.name}:</span> {chosen.description}.{' '}
          </>
        ) : null}
        {t(
          'The films and styles are approximations by Arciva, not measurements, and not made by the makers of the films.'
        )}
      </p>
    </div>
  )
}
