import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../../components/modals/ModalShell'
import { triggerBrowserDownload } from '../../../shared/downloads'
import { canShare, prefersSharing } from '../../../shared/share'
import { renderedPayload, type QuickFixState } from '../quickFixState'
import { SOCIAL_TEMPLATES, calculateCanvasDimensions, renderToCanvas } from '../socialCanvas'
import type { Photo } from '../types'
import { developedPreview } from '../utils'
import { renderPhoto } from '../worker/client'

const BACKGROUNDS = [
  { color: '#ffffff', name: 'White' },
  { color: '#f3ebdd', name: 'Sand' },
  { color: '#1f1e1b', name: 'Charcoal' },
  { color: '#000000', name: 'Black' },
]

type Props = {
  isOpen: boolean
  onClose: () => void
  photo: Photo | null
  /** The saved adjustments of the photo. */
  adjustments: QuickFixState | null
}

async function loadPhoto(
  url: string,
  assetId: string,
  adjustments: QuickFixState | null,
  signal: AbortSignal
): Promise<ImageBitmap> {
  const payload = adjustments && renderedPayload(adjustments)
  if (payload) return createImageBitmap(await renderPhoto({ url, assetId }, payload, signal))
  const response = await fetch(url, { credentials: 'include', signal })
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  return createImageBitmap(await response.blob())
}

export function SocialMediaExportModal({ isOpen, photo, ...props }: Props) {
  // Each photo starts afresh.
  return isOpen && photo
    ? createPortal(<SocialImage key={photo.id} photo={photo} {...props} />, document.body)
    : null
}

function SocialImage({
  photo,
  adjustments,
  onClose,
}: Omit<Props, 'isOpen' | 'photo'> & { photo: Photo }) {
  const [template, setTemplate] = useState(SOCIAL_TEMPLATES[0])
  const [background, setBackground] = useState(BACKGROUNDS[0].color)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sharing = prefersSharing()

  // The preview has up to 2048 px, more than the formats need.
  const sourceUrl = developedPreview(photo, adjustments) || photo.thumbSrc || ''

  useEffect(() => {
    const controller = new AbortController()
    loadPhoto(sourceUrl, photo.id, adjustments, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setBitmap(loaded)
      },
      (error) => {
        if (controller.signal.aborted) return
        console.error('Failed to load the photo for the social media image', error)
        setProblem('Could not load the photo. Close this window and try again.')
      }
    )
    return () => controller.abort()
  }, [sourceUrl, photo.id, adjustments])

  useEffect(() => {
    if (!canvasRef.current || !bitmap) return
    const size = calculateCanvasDimensions(bitmap, template.ratio)
    renderToCanvas(bitmap, canvasRef.current, size, background)
  }, [bitmap, template, background])

  const save = async () => {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvasRef.current!.toBlob(resolve, 'image/jpeg', 0.95)
    )
    if (!blob) {
      setProblem('Could not create the image.')
      return
    }
    const name = (photo.name ?? 'photo').replace(/\.[^.]+$/, '')
    const file = new File([blob], `${name}-${template.label.toLowerCase()}.jpg`, {
      type: blob.type,
    })
    if (sharing && canShare([file])) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (error) {
        // Closing the share sheet is not a failure.
        if ((error as Error)?.name === 'AbortError') return
      }
    }
    const url = URL.createObjectURL(blob)
    triggerBrowserDownload(url, file.name)
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <ModalShell
      title="Social media image"
      onClose={onClose}
      onPrimary={() => void save()}
      primaryLabel={sharing ? 'Share or save' : 'Download'}
      primaryDisabled={!bitmap}
    >
      <div className="flex flex-col gap-4 short:flex-row sm:flex-row">
        <div className="flex h-[38dvh] min-w-0 flex-none items-center justify-center rounded-2xl bg-[var(--surface-subtle,#FBF7EF)] p-2 short:h-auto short:min-h-[36dvh] short:flex-1 sm:h-[50dvh] sm:flex-1">
          {problem ? (
            <p role="alert" className="text-center text-[13px]">
              {problem}
            </p>
          ) : null}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${photo.name ?? 'Photo'} as ${template.label}, ${template.description}`}
            className={`max-h-full max-w-full border border-[var(--border,#E1D3B9)] short:max-h-[36dvh] ${bitmap ? '' : 'hidden'}`}
          />
        </div>

        <div className="flex flex-none flex-col gap-4 short:w-64 sm:w-56">
          <fieldset className="grid grid-cols-4 gap-1.5 short:grid-cols-2 sm:grid-cols-2">
            <legend className="mb-1.5 text-[13px] font-medium">Format</legend>
            {SOCIAL_TEMPLATES.map((item) => (
              <label
                key={item.id}
                className="flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-xl border border-[var(--border,#E1D3B9)] px-1 py-1.5 text-center has-checked:border-[var(--primary,#A56A4A)] has-checked:bg-[var(--surface-subtle,#FBF7EF)] has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-[var(--focus-ring,#1A73E8)]"
              >
                <input
                  type="radio"
                  name="format"
                  className="sr-only"
                  checked={item.id === template.id}
                  onChange={() => setTemplate(item)}
                />
                <span className="text-[12px] font-semibold">{item.label}</span>
                <span className="text-[11px] text-[var(--text-muted,#6B645B)]">
                  {item.description}
                </span>
              </label>
            ))}
          </fieldset>

          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="mb-1.5 text-[13px] font-medium short:sr-only">Background</legend>
            {BACKGROUNDS.map(({ color, name }) => (
              <button
                key={color}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={color === background}
                onClick={() => setBackground(color)}
                className="h-9 w-9 flex-none rounded-full border border-[var(--border-strong,#B9A88A)] aria-pressed:ring-2 aria-pressed:ring-[var(--primary,#A56A4A)] aria-pressed:ring-offset-2"
                style={{ backgroundColor: color }}
              />
            ))}
            <input
              type="color"
              aria-label="Own color"
              title="Own color"
              value={background}
              onChange={(event) => setBackground(event.target.value)}
              className="h-9 w-12 flex-none cursor-pointer rounded-lg border border-[var(--border,#E1D3B9)] bg-transparent p-1 short:w-9"
            />
          </fieldset>
        </div>
      </div>
    </ModalShell>
  )
}
