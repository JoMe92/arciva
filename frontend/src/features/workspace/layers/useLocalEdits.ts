import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  createLayerLook,
  focusLayer,
  MAX_POINT_COLORS,
  NEW_POINT_COLOR,
  unfocusLayer,
  type QuickFixState,
} from '../quickFixState'
import { encodePng } from '../../../shared/png'
import { storeEditImage } from '../../../shared/api/editImages'
import { needsPlainValues } from '../film/develop'
import { withEnd } from '../film/profiles'
import {
  findDust,
  type FoundDust,
  type FoundObject,
  type ObjectPoint,
} from '../../../shared/api/editTools'
import { answersBySize, bestAnswer, exactMask } from '../models/objectMask'
import { findObject } from '../models/objectModels'
import { removeFromPhoto, type Unwanted } from '../models/removal'
import { findHealSource, renderColor, type PhotoSource } from '../worker/client'
import type { BrushSettings } from './brush'
import { avoidDust, coverDust, DEFAULT_SENSITIVITY, isDust } from './dust'
import {
  createMaskPart,
  emptyMask,
  freeName,
  invertMask,
  MASK_NAMES,
  MAX_LAYERS,
  MAX_MASK_PARTS,
  moveLayer,
  newId,
  placeLayer,
  withNewPart,
} from './layerState'
import { useMaskDisplay } from './maskDisplay'
import { alignWithGuides, type Framing, type Guide } from './guides'
import { toneIn, withCurvePoint, withLevelEnd, type ToneTarget } from './pickTone'
import { hslOf, stepsBefore } from './pointColor'
import { colorAt, loadPixels, photoPixels } from './photoPixels'
import type { ImageMask, Layer, MaskPart, MaskType, Position, RetouchStep, Stroke } from './types'
import { t } from '../../../shared/i18n'

export type RetouchKind = 'heal' | 'clone' | 'remove' | 'dust'
/** What a finger or the mouse does on the photo. */
export type PhotoTool =
  | { type: 'mask'; part: number }
  /** Chooses an object for a new layer, or for a new part of the chosen one. */
  | { type: 'object'; op: MaskPart['op'] | null }
  /** Takes a color for a new point color, or for the one at `index`. */
  | { type: 'point'; index: number | null }
  /** Takes the value of a scan of film that becomes black or white. */
  | { type: 'film'; end: 'black' | 'white' }
  /** Takes the brightness of a place for the levels or a curve. */
  | { type: 'tone'; target: ToneTarget }
  /** Draws lines along edges that should be upright or level. */
  | { type: 'guides' }
  | { type: RetouchKind }

/** How an object was found, as long as its mask is the same. */
type Finding = {
  /** The name of the mask. */
  image: string
  points: ObjectPoint[]
  found: FoundObject
  answer: number
}

/** The dust in a photo, as long as it is open. */
type DustSearch = { assetId: string; spots: FoundDust[]; ratio: number; sensitivity: number }

type Session = {
  assetId: string | null
  layerId: string | null
  tool: PhotoTool | null
  /** The chosen repair. */
  step: number | null
  /** The mask is being changed, so the photo shows where the layer applies. */
  showMask: boolean
  /** The lines along edges, and what the photo was like before them. */
  guides?: { lines: Guide[]; start: Framing } | null
}

/** Tools that belong to one place of the panel, and are of no use once it is not shown. */
export const isPicking = (tool: PhotoTool | null) =>
  tool !== null && ['point', 'film', 'tone', 'guides'].includes(tool.type)

/** Gives back the step of the history, for a notice with "Undo". */
type Change = (updater: (prev: QuickFixState) => QuickFixState, description?: string) => unknown
type NewPart = Exclude<MaskType, 'image'>
const PREVIEW_EDGE = 1024

const inPhoto = (value: number) => value >= 0 && value <= 1

/** Without a similar place nearby, the one beside it. */
function placeBeside({ points, radius }: Stroke): Position {
  const xs = points.filter((_, index) => index % 2 === 0)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const distance = right - left + 2.5 * radius
  return [inPhoto(right + distance) ? distance : -distance, 0]
}

/** Layers, masks and repairs of the open photo, for the panel and for the photo itself. */
export function useLocalEdits({
  source,
  state,
  onChange,
  onLive,
  onDeleted,
}: {
  source: PhotoSource | null
  state: QuickFixState | null
  onChange: Change
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
  /** Something is gone, and `step` brings it back. */
  onDeleted?: (message: string, step: unknown) => void
}) {
  const assetId = source?.assetId ?? null
  const [stored, setSession] = useState<Session | null>(null)
  const [brush, setBrush] = useState<BrushSettings>({ size: 0.55, softness: 0.5, opacity: 1 })
  const [erase, setErase] = useState(false)
  /** The other one of brush and eraser, as long as a key is held. */
  const [swapped, setSwapped] = useState(false)
  const [display, setDisplay] = useMaskDisplay()
  const [working, setWorking] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [finding, setFinding] = useState<Finding | null>(null)
  const [searched, setSearched] = useState<DustSearch | null>(null)
  const dust = searched?.assetId === assetId ? searched : null
  const [faintShown, setFaintShown] = useState(false)
  /** Removes what is painted over, or the object at a place. */
  const [removeBy, setRemoveBy] = useState<'paint' | 'object'>('paint')

  const session = useMemo<Session>(
    () =>
      stored && stored.assetId === assetId
        ? stored
        : { assetId, layerId: null, tool: null, step: null, showMask: false },
    [assetId, stored]
  )
  const layer = state?.layers.find(({ id }) => id === session.layerId) ?? null
  const tool =
    session.tool?.type === 'mask' && !layer?.mask[session.tool.part] ? null : session.tool

  // What takes a while continues with the state of that time.
  const latest = useRef({ assetId, state, onChange })
  useLayoutEffect(() => {
    latest.current = { assetId, state, onChange }
  })
  const jobs = useRef<Promise<unknown>>(Promise.resolve())

  const chosenPart = tool?.type === 'mask' ? layer?.mask[tool.part] : undefined
  const currentFinding =
    chosenPart?.type === 'image' && chosenPart.image === finding?.image ? finding : null

  /** Whether a finger on the photo paints. */
  const paints =
    chosenPart?.type === 'brush' ||
    (tool !== null &&
      ['heal', 'clone', 'remove', 'dust'].includes(tool.type) &&
      !(tool.type === 'remove' && removeBy === 'object'))

  const update = useCallback(
    (change: Partial<Session>) => {
      setError(null)
      setSession({ ...session, ...change })
    },
    [session]
  )

  const changeLayer = useCallback(
    (id: string, change: (layer: Layer) => Layer, description = t('Change layer')) =>
      onChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((entry) => (entry.id === id ? change(entry) : entry)),
        }),
        description
      ),
    [onChange]
  )

  /** Runs one after another, and not at all once another photo is open. */
  const work = useCallback(
    (job: () => Promise<((prev: QuickFixState) => QuickFixState) | null>, description: string) => {
      const forAsset = assetId
      setWorking((count) => count + 1)
      setError(null)
      const run = jobs.current.then(async () => {
        try {
          const change = await job()
          if (change && latest.current.assetId === forAsset)
            latest.current.onChange(change, description)
          // The next job needs the state with this change.
          await new Promise((done) => setTimeout(done, 30))
        } catch (reason) {
          console.error(`${description} failed`, reason)
          if (latest.current.assetId === forAsset)
            setError(
              // The server lacks something and says what.
              (reason as { status?: number }).status === 503 && reason instanceof Error
                ? reason.message
                : t('{description} did not work. Please try again.', { description })
            )
        } finally {
          setWorking((count) => count - 1)
          setProgress(null)
        }
      })
      jobs.current = run
      return run
    },
    [assetId]
  )

  return useMemo(() => {
    /** `null` covers the whole photo, and `empty` nothing until something is painted. */
    const addLayer = (type: MaskType | 'empty' | null) => {
      if (!state || state.layers.length >= MAX_LAYERS) return
      if (type === 'image') {
        setErase(false)
        // The layer is made once there is an object.
        return update({ layerId: null, tool: { type: 'object', op: null }, step: null })
      }
      const created: Layer = {
        id: newId(),
        name: freeName(type && type !== 'empty' ? MASK_NAMES[type] : t('Layer'), state.layers),
        enabled: true,
        opacity: 1,
        look: createLayerLook(),
        mask: type === 'empty' ? emptyMask() : type ? [createMaskPart(type)] : [],
      }
      onChange((prev) => ({ ...prev, layers: [...prev.layers, created] }), t('Add layer'))
      setErase(false)
      update({
        layerId: created.id,
        tool: type ? { type: 'mask', part: 0 } : null,
        step: null,
        showMask: Boolean(type),
      })
    }

    const addPart = (type: MaskType, op: MaskPart['op']) => {
      if (!layer || layer.mask.length >= MAX_MASK_PARTS) return
      if (type === 'image') {
        setErase(false)
        return update({ tool: { type: 'object', op } })
      }
      const part = { ...createMaskPart(type), op }
      const mask = withNewPart(layer.mask, part)
      changeLayer(layer.id, (prev) => ({ ...prev, mask }), t('Change mask'))
      setErase(op === 'subtract')
      update({ tool: { type: 'mask', part: mask.length - 1 }, showMask: true })
    }

    /** Goes on with a part of this kind, or makes one. The eraser is a brush as well. */
    const startMask = (kind: MaskType | 'eraser') => {
      if (!layer) return
      const type = kind === 'eraser' ? 'brush' : kind
      const own = layer.mask.flatMap((part, at) => (part.type === type ? at : []))
      const open = tool?.type === 'mask' ? tool.part : -1
      const adding = own.filter((at) => layer.mask[at].op !== 'subtract')
      const at = own.includes(open) ? open : (kind === 'brush' ? adding : own).at(-1)
      if (at === undefined) return addPart(type, kind === 'eraser' ? 'subtract' : 'add')
      update({ tool: { type: 'mask', part: at }, step: null, showMask: true })
      setErase(kind === 'eraser')
    }
    const setMask = (id: string, change: (mask: MaskPart[]) => MaskPart[], description: string) =>
      changeLayer(id, (prev) => ({ ...prev, mask: change(prev.mask) }), description)

    const withPart = (index: number, part: MaskPart) => (prev: QuickFixState) => ({
      ...prev,
      layers: prev.layers.map((entry) =>
        entry.id === layer?.id
          ? { ...entry, mask: entry.mask.map((old, at) => (at === index ? part : old)) }
          : entry
      ),
    })
    const withStep = (index: number, step: RetouchStep) => (prev: QuickFixState) => ({
      ...prev,
      retouch: prev.retouch.map((old, at) => (at === index ? step : old)),
    })
    const storeMask = async (found: FoundObject, answer: number): Promise<string> => {
      const photo = await photoPixels(source!.url, PREVIEW_EDGE, source!.film)
      const mask = await exactMask(found.masks[answer], photo)
      return storeEditImage(source!.assetId, await encodePng(mask, photo.width, photo.height))
    }
    /** Shows a change while it is being made, and saves it once it is `done`. */
    const change = (
      updater: (prev: QuickFixState) => QuickFixState,
      done: boolean,
      description: string
    ) => {
      if (!state) return
      if (done) {
        onChange(updater, description)
        onLive(null)
      } else onLive(updater(state))
    }

    return {
      layer,
      tool,
      step: state && session.step !== null && state.retouch[session.step] ? session.step : null,
      /** Whether the photo shows where the layer applies. */
      showMask:
        Boolean(layer?.mask.length) &&
        (display.view === 'always' || (display.view === 'painting' && session.showMask)),
      display,
      setDisplay,
      /** The photo and its saved edits, for the small pictures of the masks. */
      source,
      saved: state,
      paints,
      brush,
      erase: erase !== swapped,
      setSwapped,
      working: working > 0,
      /** What is being waited for, if that takes long. */
      progress,
      error,
      removeBy,
      setRemoveBy,
      /** Where the chosen object was tapped. */
      points: currentFinding?.points ?? [],
      setBrush,
      setErase,
      setShowMask: (showMask: boolean) => {
        if (showMask !== session.showMask) update({ showMask })
      },
      selectLayer: (layerId: string | null) => {
        if (layerId !== session.layerId) update({ layerId, tool: null, showMask: false })
      },
      selectTool: (next: PhotoTool | null) =>
        update({
          tool: next,
          guides:
            next?.type === 'guides' && state
              ? { lines: [], start: { crop: state.crop, geometry: state.geometry } }
              : null,
          step:
            next && ['mask', 'object', 'point', 'tone', 'guides'].includes(next.type)
              ? null
              : session.step,
          showMask: next?.type === 'mask' || (next?.type === 'object' && session.showMask),
        }),
      selectStep: (step: number | null) => update({ step }),
      addLayer,
      changeLayer,
      removeLayer: (id: string) => {
        const step = onChange(
          (prev) => ({ ...prev, layers: prev.layers.filter((entry) => entry.id !== id) }),
          t('Delete layer')
        )
        onDeleted?.(t('Layer deleted.'), step)
        if (id === session.layerId) update({ layerId: null, tool: null, showMask: false })
      },
      duplicateLayer: (id: string) => {
        const original = state?.layers.find((entry) => entry.id === id)
        if (!state || !original || state.layers.length >= MAX_LAYERS) return
        const copy = { ...original, id: newId(), name: freeName(original.name, state.layers) }
        onChange((prev) => {
          const at = prev.layers.findIndex((entry) => entry.id === id) + 1
          return { ...prev, layers: [...prev.layers.slice(0, at), copy, ...prev.layers.slice(at)] }
        }, t('Duplicate layer'))
        update({ layerId: copy.id, tool: null, showMask: false })
      },
      moveLayer: (id: string, by: 1 | -1) =>
        onChange((prev) => ({ ...prev, layers: moveLayer(prev.layers, id, by) }), t('Move layer')),
      /** `to` counts from the bottom of the stack. */
      placeLayer: (id: string, to: number) =>
        onChange((prev) => ({ ...prev, layers: placeLayer(prev.layers, id, to) }), t('Move layer')),
      invertMask: (id: string) => setMask(id, invertMask, t('Invert mask')),
      /** Leaves a layer that applies nowhere, ready to be painted. */
      clearMask: (id: string) => {
        setMask(id, emptyMask, t('Clear mask'))
        setErase(false)
        update({ layerId: id, tool: { type: 'mask', part: 0 }, step: null, showMask: true })
      },
      copyMask: (id: string, from: string) => {
        const original = state?.layers.find((entry) => entry.id === from)
        if (!original) return
        setMask(id, () => original.mask, t('Copy mask'))
        update({ layerId: id, tool: null, showMask: false })
      },
      addPart,
      startMask,
      /** Forgets a change that was only shown. */
      cancel: () => onLive(null),
      changePart: (index: number, part: MaskPart, done = true) => {
        // A slider has hidden it.
        if (!session.showMask) update({ showMask: true })
        change(withPart(index, part), done, t('Change mask'))
      },
      removePart: (index: number) => {
        if (!layer) return
        const step = changeLayer(
          layer.id,
          (prev) => ({ ...prev, mask: prev.mask.filter((_, at) => at !== index) }),
          t('Change mask')
        )
        onDeleted?.(t('Part of the mask deleted.'), step)
        update({ tool: null, showMask: false })
      },
      /** Takes the color at a place for a part of the mask. */
      pickColor: (index: number, place: Position) => {
        if (!source || layer?.mask[index]?.type !== 'color' || !place.every(inPhoto)) return
        const part = layer.mask[index]
        void work(async () => {
          const color = colorAt(await photoPixels(source.url, 1024, source.film), place)
          return withPart(index, { ...part, color } as MaskPart)
        }, t('Choosing a color'))
      },
      /** Takes the color at a place for a point color, as it is where they are applied. */
      pickPointColor: (place: Position) => {
        if (!source || !state || tool?.type !== 'point' || !place.every(inPhoto)) return
        const { index } = tool
        const layerId = layer?.id ?? null
        update({ tool: null })
        void work(async () => {
          const original = colorAt(await photoPixels(source.url, 1024, source.film), place)
          const steps = stepsBefore('pointColors', latest.current.state ?? state, layerId)
          const signal = new AbortController().signal
          const color = hslOf(await renderColor(original, steps, signal))
          return (prev) => {
            const focused = focusLayer(prev, layerId)
            const points = focused.pointColors
            const pointColors =
              index !== null && points[index]
                ? points.map((point, at) => (at === index ? { ...point, ...color } : point))
                : [...points, { ...NEW_POINT_COLOR, ...color }].slice(0, MAX_POINT_COLORS)
            return unfocusLayer(prev, layerId, { ...focused, pointColors })
          }
        }, t('Choosing a color'))
      },
      /** Takes the brightness of a place, as the tool gets it. */
      pickTone: (place: Position) => {
        if (!source || !state || tool?.type !== 'tone' || !place.every(inPhoto)) return
        const { target } = tool
        const layerId = layer?.id ?? null
        update({ tool: null })
        void work(async () => {
          const original = colorAt(await photoPixels(source.url, 1024, source.film), place)
          const steps = stepsBefore(target.group, latest.current.state ?? state, layerId)
          const color = await renderColor(original, steps, new AbortController().signal)
          const tone = toneIn(target.channel, color)
          return (prev) => {
            const focused = focusLayer(prev, layerId)
            const change =
              target.group === 'levels'
                ? { levels: withLevelEnd(focused.levels, target, tone) }
                : {
                    curves: {
                      ...focused.curves,
                      [target.channel]: withCurvePoint(focused.curves[target.channel], tone),
                    },
                  }
            return unfocusLayer(prev, layerId, { ...focused, ...change })
          }
        }, t('Choosing a value'))
      },
      guides: session.guides?.lines ?? [],
      /** `ratio` is that of the whole photo. The photo follows once a line is `done`. */
      setGuides: (lines: Guide[], ratio: number, done = true) => {
        const { guides } = session
        if (!guides) return
        setSession({ ...session, guides: { ...guides, lines } })
        if (!done) return
        const framing = alignWithGuides(lines, guides.start, ratio)
        onChange((prev) => ({ ...prev, ...framing }), t('Align with lines'))
      },
      /** Takes the value at a place of the scan, such as the edge of the film, as an end. */
      pickFilmEnd: (place: Position) => {
        if (!source || tool?.type !== 'film' || !place.every(inPhoto)) return
        const { end } = tool
        update({ tool: null })
        void work(async () => {
          const plain = needsPlainValues(state?.film)
          const value = colorAt(await loadPixels(source.url, 1024, plain), place)
          return (prev) => (prev.film ? { ...prev, film: withEnd(prev.film, end, value) } : prev)
        }, t('Choosing a value'))
      },
      /** Finds the object at a place, or adds the place to the chosen object. */
      pickObject: (place: Position) => {
        if (!source || !state || working || !place.every(inPhoto)) return
        const index = tool?.type === 'mask' ? tool.part : null
        const old = index === null ? null : layer?.mask[index]
        if (index === null ? tool?.type !== 'object' : old?.type !== 'image') return
        const op = tool?.type === 'object' ? tool.op : null
        void work(async () => {
          const before = currentFinding?.points ?? []
          const [x, y] = place
          const points = [...before.slice(-39), { x, y, keep: !erase || !before.length }]
          const found = await findObject(source, points, setProgress)
          const answer = bestAnswer(found)
          if (answer === null) {
            setError(t('Nothing was found here. Please tap another place.'))
            return null
          }
          const image = await storeMask(found, answer)
          setFinding({ image, points, found, answer })
          if (index !== null) return withPart(index, { ...(old as ImageMask), image })
          const part: MaskPart = { type: 'image', image, quarters: 0, feather: 0 }
          const show = (change: Partial<Session>) =>
            setSession((prev) => ({
              ...(prev?.assetId === assetId ? prev : session),
              showMask: true,
              ...change,
            }))
          if (op && layer) {
            const added = { ...part, op }
            show({ tool: { type: 'mask', part: withNewPart(layer.mask, added).length - 1 } })
            return (prev) => ({
              ...prev,
              layers: prev.layers.map((entry) =>
                entry.id === layer.id ? { ...entry, mask: withNewPart(entry.mask, added) } : entry
              ),
            })
          }
          const created: Layer = {
            id: newId(),
            name: freeName(MASK_NAMES.image, state.layers),
            enabled: true,
            opacity: 1,
            look: createLayerLook(),
            mask: [part],
          }
          show({ layerId: created.id, tool: { type: 'mask', part: 0 } })
          return (prev) => ({ ...prev, layers: [...prev.layers, created] })
        }, t('Finding the object'))
      },
      /** If there is an answer that is smaller (-1) or larger (1) than the chosen one. */
      canResize: (by: 1 | -1) => {
        if (!currentFinding) return false
        const answers = answersBySize(currentFinding.found)
        return answers[answers.indexOf(currentFinding.answer) + by] !== undefined
      },
      resizeObject: (by: 1 | -1) => {
        if (!source || !currentFinding || tool?.type !== 'mask' || working) return
        const answers = answersBySize(currentFinding.found)
        const answer = answers[answers.indexOf(currentFinding.answer) + by]
        const { part: index } = tool
        if (answer === undefined || chosenPart?.type !== 'image') return
        void work(async () => {
          const image = await storeMask(currentFinding.found, answer)
          setFinding({ ...currentFinding, image, answer })
          return withPart(index, { ...chosenPart, image })
        }, t('Changing the object'))
      },
      /** Removes what a stroke covers, or the object at a place. */
      remove: (what: Stroke | Position) => {
        if (!source || !state) return
        if (Array.isArray(what) && !what.every(inPhoto)) return
        void work(async () => {
          const photo = await photoPixels(source.url, PREVIEW_EDGE, source.film)
          let unwanted: Unwanted
          if (Array.isArray(what)) {
            const [x, y] = what
            const found = await findObject(source, [{ x, y, keep: true }], setProgress)
            const answer = bestAnswer(found)
            if (answer === null) {
              setError(t('Nothing was found here. Please paint over it.'))
              return null
            }
            const { width, height } = photo
            unwanted = { mask: await exactMask(found.masks[answer], photo), width, height }
          } else unwanted = { strokes: [what] }
          const current = latest.current.state ?? state
          const ratio = photo.width / photo.height
          const patch = await removeFromPhoto(source, current, unwanted, ratio, setProgress)
          if (!patch) return null
          setSession((prev) => ({
            ...(prev?.assetId === assetId ? prev : session),
            step: latest.current.state?.retouch.length ?? null,
          }))
          return (prev) => ({ ...prev, retouch: [...prev.retouch, patch] })
        }, t('Removing'))
      },
      /** What was found, or null before the photo was searched. */
      dust,
      /** Shows the photo so that dust is clearly seen, as long as the tool for it is open. */
      showFaint: faintShown && tool?.type === 'dust',
      setShowFaint: setFaintShown,
      /** Finds the dust in the photo and covers all of it. */
      removeDust: () => {
        if (!source || !state || working) return
        void work(async () => {
          setProgress(t('Looking for dust…'))
          const [spots, photo] = await Promise.all([
            findDust(source.assetId),
            photoPixels(source.url, PREVIEW_EDGE, source.film),
          ])
          const ratio = photo.width / photo.height
          const sensitivity = dust?.sensitivity ?? DEFAULT_SENSITIVITY
          setSearched({ assetId: source.assetId, spots, ratio, sensitivity })
          setSession((prev) => ({ ...(prev?.assetId === assetId ? prev : session), step: null }))
          return (prev) => coverDust(prev, spots, sensitivity, ratio)
        }, t('Removing dust'))
      },
      /** Takes more or fewer of the spots that were found, for `onSlide`. */
      changeSensitivity: (sensitivity: number) => {
        if (!dust) return (prev: QuickFixState) => prev
        setSearched({ ...dust, sensitivity })
        setSession({ ...session, step: null })
        return (prev: QuickFixState) => coverDust(prev, dust.spots, sensitivity, dust.ratio)
      },
      restoreDust: () => {
        onChange(
          (prev) => ({ ...prev, retouch: prev.retouch.filter((step) => !isDust(step)) }),
          t('Delete dust repairs')
        )
        update({ step: null })
      },
      addRepair: (type: 'heal' | 'clone', stroke: Stroke) => {
        if (!source || !state) return
        void work(
          async () => {
            const signal = new AbortController().signal
            let offset = (await findHealSource(source, [stroke], signal)) ?? placeBeside(stroke)
            if (type === 'heal' && dust?.spots.length) {
              const photo = await photoPixels(source.url, PREVIEW_EDGE, source.film)
              offset = avoidDust(stroke, offset, dust.spots, photo)
            }
            setSession((prev) => {
              const base = prev?.assetId === assetId ? prev : session
              // The marks of a chosen repair would cover the next spot of dust to paint.
              const step = base.tool?.type === 'dust' ? null : latest.current.state?.retouch.length
              return { ...base, step: step ?? null }
            })
            const step: RetouchStep = { type, strokes: [stroke], offset: [...offset], opacity: 1 }
            return (prev) => ({ ...prev, retouch: [...prev.retouch, step] })
          },
          type === 'heal' ? t('Healing') : t('Copying')
        )
      },
      changeStep: (index: number, step: RetouchStep, done = true) =>
        change(withStep(index, step), done, t('Change repair')),
      removeStep: (index: number) => {
        const step = state?.retouch[index]
        if (dust && step && isDust(step)) {
          // It is no dust, so the slider must not bring it back.
          const place = JSON.stringify(step.strokes)
          const spots = dust.spots.filter(({ repair }) => JSON.stringify(repair.strokes) !== place)
          setSearched({ ...dust, spots })
        }
        onChange(
          (prev) => ({ ...prev, retouch: prev.retouch.filter((_, at) => at !== index) }),
          t('Delete repair')
        )
        update({ step: null })
      },
    }
  }, [
    assetId,
    brush,
    changeLayer,
    chosenPart,
    currentFinding,
    display,
    dust,
    erase,
    error,
    faintShown,
    layer,
    onChange,
    onDeleted,
    onLive,
    paints,
    progress,
    removeBy,
    session,
    setDisplay,
    source,
    state,
    swapped,
    tool,
    update,
    work,
    working,
  ])
}

export type LocalEdits = ReturnType<typeof useLocalEdits>
