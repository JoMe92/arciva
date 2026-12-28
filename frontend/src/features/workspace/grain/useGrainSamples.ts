import { useEffect, useMemo, useState } from 'react'
import { useHoldsBack } from '../../../shared/mobileData'
import type { ProfilePhoto } from '../components/ProfileTool'
import type { QuickFixGrainState } from '../edits/detail'
import { developmentOf, filmToPayload } from '../edits/develop'
import { needsPlainValues } from '../film/develop'
import { createDefaultQuickFixState, renderedPayload, type QuickFixState } from '../quickFixState'
import { renderPixels, type QuickFixAdjustments } from '../worker/client'
import { drawGrain, keepSampleWorker, type PhotoPart } from '../worker/grainSamples'
import { partOfPreview, sharpPart, type RawPart, type Size } from './photoPart'

/** Points on the screen. Enough for the widest tile, in which the middle of a part is shown. */
const WIDTH = 240
const HEIGHT = 160
/** Pixels, also on a phone with many of them for each point. */
const LARGEST = 640

const sizeOf = (photo: ProfilePhoto | null): Size | null =>
  photo?.pixelWidth && photo.aspectRatio
    ? { width: photo.pixelWidth, height: Math.round(photo.pixelWidth / photo.aspectRatio) }
    : null

/** The edits of the photo that a small part can show: without grain, and without what needs the
 * whole photo. */
function editsOfPart(state: QuickFixState, developed: boolean): QuickFixAdjustments | null {
  const plain = createDefaultQuickFixState()
  return renderedPayload({
    ...state,
    film: developed ? null : state.film,
    crop: plain.crop,
    geometry: plain.geometry,
    vignette: plain.vignette,
    detail: { ...state.detail, clarity: 0, dehaze: 0 },
    layers: [],
    retouch: [],
    // With a seed, it takes the place of the grain of a look.
    grain: { amount: 0, size: 'medium', seed: 0 },
  })
}

/** A part of the photo with its edits but without grain, one pixel for each pixel of the photo. */
export function useGrainPart(photo: ProfilePhoto | null, state: QuickFixState): PhotoPart | null {
  const [raw, setRaw] = useState<RawPart | null>(null)
  const [part, setPart] = useState<PhotoPart | null>(null)
  // Pixels of the original must not cost mobile data that nobody has asked for.
  const holdsBack = useHoldsBack()
  const size = sizeOf(photo)
  const url = photo?.previewSrc || photo?.thumbSrc
  const development = {
    ...(photo?.type === 'RAW' ? developmentOf(state) : null),
    ...filmToPayload(state.film),
  }
  const wanted =
    photo && size && url && photo.type !== 'VIDEO'
      ? JSON.stringify({
          id: photo.id,
          url,
          size,
          onlyPreview: Boolean(photo.onPhone) || holdsBack,
          plain: Boolean(needsPlainValues(state.film)),
          development: Object.keys(development).length ? development : null,
        })
      : ''

  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    const { signal } = controller
    const { id, url, size, onlyPreview, plain, development } = JSON.parse(wanted)
    const load = async () => {
      const dense = window.devicePixelRatio || 1
      const pixels = Math.min(dense, LARGEST / WIDTH)
      const patch = { width: Math.round(WIDTH * pixels), height: Math.round(HEIGHT * pixels) }
      const first = await partOfPreview(wanted, url, size, patch, plain, signal)
      signal.throwIfAborted()
      setRaw(first)
      if (!onlyPreview) setRaw(await sharpPart(id, first, development, signal))
    }
    load().catch((error) => {
      // Without the original, the part of the preview is good enough.
      if (!signal.aborted) console.warn('The part for the samples of grain is missing', error)
    })
    return () => controller.abort()
  }, [wanted])

  const known = raw?.key === wanted ? raw : null
  const edits = known ? JSON.stringify(editsOfPart(state, known.developed)) : ''
  useEffect(() => {
    if (!known) return
    const controller = new AbortController()
    const { id } = JSON.parse(wanted)
    renderPixels(known.image, id, JSON.parse(edits), controller.signal).then(
      (image) => {
        if (!controller.signal.aborted) setPart({ key: wanted, image, photo: known.photo })
      },
      (error) => {
        if (!controller.signal.aborted) console.error('Rendering a part failed:', error)
      }
    )
    return () => controller.abort()
  }, [edits, known, wanted])

  return part?.key === wanted ? part : null
}

/** The part with each of these grains, by the same names. They arrive one after the other. */
export function useGrainSamples(
  part: PhotoPart | null,
  grains: Record<string, QuickFixGrainState>
): Record<string, ImageData> {
  const [samples, setSamples] = useState<{ key: string; images: Record<string, ImageData> }>()
  const text = JSON.stringify(grains)
  const wanted = useMemo(() => Object.entries(JSON.parse(text) as typeof grains), [text])

  useEffect(() => keepSampleWorker(), [])
  useEffect(() => {
    if (!part) return
    const controller = new AbortController()
    for (const [name, grain] of wanted) {
      drawGrain(part, grain, controller.signal).then(
        (image) => {
          if (controller.signal.aborted) return
          setSamples((prev) => ({
            key: part.key,
            // Those with other edits stay until the new ones are there.
            images: { ...(prev?.key === part.key ? prev.images : null), [name]: image },
          }))
        },
        (error) => {
          if (!controller.signal.aborted) console.error('Drawing a sample of grain failed:', error)
        }
      )
    }
    return () => controller.abort()
  }, [part, wanted])

  return part && samples?.key === part.key ? samples.images : {}
}
