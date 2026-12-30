import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  createDefaultQuickFixState,
  createLayerLook,
  focusLayer,
  MAX_POINT_COLORS,
  NEW_POINT_COLOR,
  renderedPayload,
  resetLayerValues,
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
  type PortraitPart,
} from '../../../shared/api/editTools'
import { answersBySize, bestAnswer, exactMask } from '../models/objectMask'
import { findObject, prepareFilling, prepareFinding } from '../models/objectModels'
import { removeFromPhoto, type Unwanted } from '../models/removal'
import { findHealSource, renderColor, renderLayerMask, type PhotoSource } from '../worker/client'
import { avoidDust, coverDust, DEFAULT_SENSITIVITY, isDust, isRetouchTool } from './dust'
import {
  createMaskPart,
  emptyMask,
  freeName,
  invertMask,
  isReversed,
  MAX_LAYERS,
  moveLayer,
  newId,
  paintMask,
  partFor,
  partOfTool,
  placeForPart,
  placeLayer,
  plainName,
  START_NAMES,
  withPartAt,
  type LayerStart,
} from './layerState'
import { useMaskDisplay } from './maskDisplay'
import { isEmpty, isInside, storedMask, withObject } from './objectPlaces'
import { toneIn, withCurvePoint, withLevelEnd, type PickedTone, type ToneTarget } from './pickTone'
import { hslOf, stepsBefore } from './pointColor'
import {
  BURN,
  DODGE,
  isTone,
  isToneLimit,
  LAYER_TEMPLATES,
  layersFrom,
  withFirstPart,
  withTones,
  type LayerTemplate,
  type Tones,
} from './templates'
import { colorAt, loadPixels, photoPixels } from './photoPixels'
import { portraitName } from './portrait'
import type { ImageMask, Layer, MaskPart, MaskType, Position, RetouchStep, Stroke } from './types'
import { useBrushes } from './useBrushes'
import { NothingFound, useEditWork, type Job } from './useEditWork'
import { t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'

export type RetouchKind = 'heal' | 'clone' | 'remove' | 'dust'
/** What a finger or the mouse does on the photo. */
export type PhotoTool =
  /** `draft` is a part that is only tried. It is not in the mask before it is used. */
  | { type: 'mask'; part: number; draft?: MaskPart }
  /** Chooses an object for a new layer, or for a new part of the chosen one. */
  | {
      type: 'object'
      op: MaskPart['op'] | null
      background?: boolean
      /** The layer is from a template and waits for it. */
      first?: boolean
    }
  /** Draws the first part of a layer from a template, which applies nowhere until then. */
  | { type: 'place'; shape: 'linear' | 'radial'; feather?: number }
  /** Takes a color for a new point color, or for the one at `index`. */
  | { type: 'point'; index: number | null }
  /** Takes the value of a scan of film that becomes black or white. */
  | { type: 'film'; end: 'black' | 'white' }
  /** Takes the brightness of a place for the levels or a curve. */
  | { type: 'tone'; target: ToneTarget }
  | { type: RetouchKind }

/** How an object was found, as long as its mask is the same. */
type Finding = {
  /** The name of the mask. */
  image: string
  /** The mask itself, as large as the photo is looked at. */
  mask: Uint8Array
  /** Where was tapped, and whether that added something. */
  points: ObjectPoint[]
  /** What the last tap has found: answers of different size. */
  found: FoundObject
  /** The one that is used, and the one that the model likes most. */
  answer: number
  best: number
  /** The mask before the last tap. */
  before: Uint8Array | null
}
/** How much of an object the last tap means. */
export type ObjectReach = 'part' | 'whole'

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
  /** The user does not want to see it until they ask for it again, not even while painting. */
  hideMask: boolean
  /** The user has asked for it. Only then it covers what Dodge & Burn does. */
  askMask?: boolean
}

/** What an undo says it takes back. */
const added = (name: string) => t('Add layer “{name}”', { name: plainName(name) })
const maskChanged = (layer: Layer | null) =>
  layer
    ? t('Change mask of “{name}”', { name: plainName(layer.name) || t('Layer') })
    : t('Change mask')

/** Gives back the step of the history, for a notice with "Undo". */
type Change = (
  updater: (prev: QuickFixState) => QuickFixState,
  description?: string,
  scope?: 'each'
) => unknown
const PREVIEW_EDGE = 1024
/** Who only looks through photos with an open tool does not prepare each of them. */
const PREPARE_AFTER_MS = 300

const probe: Stroke = { points: [0, 0], radius: 0, hardness: 0, opacity: 0, erase: false }

const inPhoto = (value: number) => value >= 0 && value <= 1

const NO_ROOM = t('No room for more areas in this mask. Delete one under “More”, or add a layer.')

/** Whether a layer applies at a place of the photo. */
async function covers(
  { url, assetId }: PhotoSource,
  state: QuickFixState,
  layer: Layer,
  place: Position,
  signal: AbortSignal
): Promise<boolean> {
  // Without them, a place in the photo is the same place in the mask.
  const { crop, geometry } = createDefaultQuickFixState()
  const whole = { ...layer, enabled: true, opacity: 1 }
  const payload = renderedPayload({ ...state, crop, geometry, layers: [whole] })
  if (!payload) return false
  const mask = await renderLayerMask({ url, assetId }, payload, 0, signal)
  return isInside(mask.data, mask, place)
}

/** A layer on top of the others that changes nothing yet. */
const newLayer = (name: string, mask: MaskPart[], { layers }: QuickFixState): Layer => ({
  id: newId(),
  name: freeName(name, layers),
  enabled: true,
  opacity: 1,
  look: createLayerLook(),
  mask,
})

/** Null if there is only one answer. Neither, if it is one between them. */
function reachOf(finding: Finding | null): ObjectReach | 'between' | null {
  if (!finding) return null
  const sizes = answersBySize(finding.found)
  if (sizes.length < 2) return null
  const at = sizes.indexOf(finding.answer)
  return at === 0 ? 'part' : at === sizes.length - 1 ? 'whole' : 'between'
}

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
  onNotice,
}: {
  source: PhotoSource | null
  state: QuickFixState | null
  onChange: Change
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
  /** Says something. If a `step` was taken, the notice can take it back. */
  onNotice?: (message: string, step?: unknown) => void
}) {
  const assetId = source?.assetId ?? null
  const [stored, setSession] = useState<Session | null>(null)
  const [erase, setErase] = useState(false)
  /** The other one of brush and eraser, as long as a key is held. */
  const [swapped, setSwapped] = useState(false)
  const [display, setDisplay] = useMaskDisplay()
  const { works, working, failure, outcome, work, cancel, forgetFailure } = useEditWork(
    assetId,
    onChange
  )
  const [finding, setFinding] = useState<Finding | null>(null)
  const [searched, setSearched] = useState<DustSearch | null>(null)
  const dust = searched?.assetId === assetId ? searched : null
  /** The tone that was taken last for a curve. */
  const [picked, setPicked] = useState<PickedTone | null>(null)
  const [faintShown, setFaintShown] = useState(false)
  /** Removes what is painted over, or the object at a place. */
  const [removeBy, setRemoveBy] = useState<'paint' | 'object'>('paint')

  const session = useMemo<Session>(
    () =>
      stored && stored.assetId === assetId
        ? stored
        : { assetId, layerId: null, tool: null, step: null, showMask: false, hideMask: false },
    [assetId, stored]
  )
  const layer = state?.layers.find(({ id }) => id === session.layerId) ?? null
  const tool =
    session.tool?.type === 'mask' && !(layer && partOfTool(layer.mask, session.tool))
      ? null
      : session.tool
  const { brush, firstBrush, brushOf, setBrush, offerBrush } = useBrushes(
    layer?.preset,
    tool?.type === 'mask' && erase !== swapped
  )

  // What takes a while continues with the state of that time.
  const latest = useRef({ state })
  useLayoutEffect(() => {
    latest.current = { state }
  })

  const chosenPart = tool?.type === 'mask' ? partOfTool(layer?.mask, tool) : undefined
  const currentFinding =
    chosenPart?.type === 'image' && chosenPart.image === finding?.image ? finding : null

  /** Whether a finger on the photo paints. */
  const paints =
    chosenPart?.type === 'brush' ||
    (isRetouchTool(tool) && !(tool?.type === 'remove' && removeBy === 'object'))

  const findsObjects = tool?.type === 'object' || (tool?.type === 'remove' && removeBy === 'object')
  const fillsGaps = tool?.type === 'remove'
  // The models are loaded while the user still looks for the place.
  useEffect(() => {
    if (!source || !(findsObjects || fillsGaps)) return
    const control = new AbortController()
    const { signal } = control
    const timer = setTimeout(() => {
      // If that fails, the tool says so once it is used.
      if (fillsGaps) prepareFilling(signal).catch(() => undefined)
      if (findsObjects) prepareFinding(source, signal).catch(() => undefined)
    }, PREPARE_AFTER_MS)
    return () => {
      clearTimeout(timer)
      control.abort()
    }
  }, [source, findsObjects, fillsGaps])

  const update = useCallback(
    (change: Partial<Session>) => {
      forgetFailure()
      setSession({ ...session, ...change })
    },
    [forgetFailure, session]
  )

  /** Leaves the chosen layer as it is. What was drawn is saved already. */
  const endTool = useCallback(
    () => setSession((prev) => (prev?.tool ? { ...prev, tool: null, showMask: false } : prev)),
    []
  )
  // Otherwise it would be on again as soon as somebody comes back to its photo.
  const [openedPhoto, setOpenedPhoto] = useState(assetId)
  if (assetId && openedPhoto !== assetId) {
    setOpenedPhoto(assetId)
    endTool()
  }

  const changeLayer = useCallback(
    (id: string, change: (layer: Layer) => Layer, description = t('Change layer'), scope?: 'each') =>
      onChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((entry) => (entry.id === id ? change(entry) : entry)),
        }),
        description,
        scope
      ),
    [onChange]
  )

  /** What is dragged on the photo right now, and what saves it for that photo. */
  const dragged = useRef<(() => void) | null>(null)
  const saveDragged = useCallback(() => {
    const save = dragged.current
    dragged.current = null
    if (!save) return
    onLive(null)
    save()
  }, [onLive])
  // The tools leave with the photo, and nobody would hear that they are let go.
  useLayoutEffect(() => saveDragged, [assetId, saveDragged])

  return useMemo(() => {
    /** Adds a layer that is ready to be used. One for an object is made once it is found. */
    const addLayer = (start: LayerStart) => {
      if (!state || state.layers.length >= MAX_LAYERS) return
      setErase(false)
      if (start === 'object' || start === 'background')
        return update({
          layerId: null,
          tool: { type: 'object', op: null, background: start === 'background' },
          step: null,
          hideMask: false,
        })
      const created = newLayer(
        START_NAMES[start],
        start === 'whole' ? [] : [createMaskPart(start)],
        state
      )
      onChange((prev) => ({ ...prev, layers: [...prev.layers, created] }), added(created.name))
      update({
        layerId: created.id,
        tool: start === 'whole' ? null : { type: 'mask', part: 0 },
        step: null,
        showMask: start !== 'whole',
        hideMask: false,
      })
    }

    /** Add the entire template as one undo step. Only a mask that needs a gesture starts a tool. */
    const addTemplate = (template: LayerTemplate) => {
      if (!state) return
      const { layers } = state
      const tones = template === LAYER_TEMPLATES[0]
      // There is no use in a second pair.
      const known = tones && layers.filter(({ preset }) => preset === DODGE).at(-1)
      if (known) return paintTone(known)
      if (layers.length + template.layers.length > MAX_LAYERS) return
      const made = layersFrom(template, layers)
      onChange((prev) => ({ ...prev, layers: [...prev.layers, ...made] }), added(template.name))
      const { start, preset, feather } = template.layers.at(-1)!
      for (const { preset, brush } of template.layers) if (brush) offerBrush(preset, brush)
      const chosen = made.at(-1)!
      setErase(false)
      const part = chosen.mask[0]
      const next: PhotoTool | null =
        start === 'object' || start === 'background'
          ? { type: 'object', op: 'add', background: start === 'background', first: true }
          : (start === 'linear' || start === 'radial') && part?.type === 'brush'
            ? { type: 'place', shape: start, feather }
            : part
              ? { type: 'mask', part: 0 }
              : null
      update({
        layerId: chosen.id,
        tool: next,
        step: null,
        showMask: next?.type === 'mask' && !isTone({ preset }),
        hideMask: false,
        askMask: false,
      })
    }

    /** The brush for one half of Dodge & Burn. */
    const paintTone = ({ id }: Layer) => {
      setErase(false)
      update({
        ...{ layerId: id, tool: { type: 'mask', part: 0 }, step: null, showMask: true },
        // It was asked for on another kind of layer.
        ...(!isTone(layer) && { hideMask: false, askMask: false }),
      })
    }

    /** From lightening to darkening and back. A half that was deleted comes back. */
    const swapTone = () => {
      if (!state || !layer || !isTone(layer)) return
      const wanted = layer.preset === DODGE ? BURN : DODGE
      const from = state.layers.indexOf(layer)
      const others = state.layers.filter(({ preset }) => preset === wanted)
      const near = (entry: Layer) => Math.abs(state.layers.indexOf(entry) - from)
      if (others.length) return paintTone(others.reduce((a, b) => (near(b) < near(a) ? b : a)))
      if (state.layers.length >= MAX_LAYERS) return
      const [made] = layersFrom(LAYER_TEMPLATES[0], state.layers).filter(
        ({ preset }) => preset === wanted
      )
      made.mask = [...made.mask, ...layer.mask.filter(isToneLimit)]
      onChange((prev) => {
        const at = prev.layers.findIndex(({ id }) => id === layer.id) + (wanted === DODGE ? 1 : 0)
        return { ...prev, layers: [...prev.layers.slice(0, at), made, ...prev.layers.slice(at)] }
      }, added(made.name))
      paintTone(made)
    }

    /** Limits both halves of Dodge & Burn to a part of the tones. */
    const setTones = (tones: Tones) =>
      onChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((entry) =>
            isTone(entry) && entry.mask[0]?.type === 'brush'
              ? { ...entry, mask: withTones(entry.mask, tones) }
              : entry
          ),
        }),
        t('Change mask')
      )

    const draftOf = (type: Exclude<MaskType, 'image'>, op: MaskPart['op']): MaskPart => ({
      ...createMaskPart(type),
      op,
    })

    /** A tool for one more area. The mask gets it once it is used. */
    const addPart = (type: MaskType, op: MaskPart['op']) => {
      const place = layer && placeForPart(layer.mask)
      if (!place) return
      setErase(op === 'subtract')
      if (type === 'image') return update({ tool: { type: 'object', op }, step: null })
      const tool: PhotoTool = { type: 'mask', part: place.at, draft: draftOf(type, op) }
      update({ tool, step: null, showMask: true })
    }

    /** Goes on with a part of this kind that adds or takes away, or tries a new one. */
    const startMask = (type: MaskType, remove = erase) => {
      if (!layer) return
      if (type === 'image') {
        // Each tap decides by itself whether it adds.
        const found = partFor(layer.mask, 'image', false)
        if (!found) return
        setErase(false)
        return found.isNew
          ? update({ tool: { type: 'object', op: 'add' }, step: null })
          : update({ tool: { type: 'mask', part: found.at }, step: null, showMask: true })
      }
      const op = remove ? 'subtract' : 'add'
      if (type === 'brush') {
        setErase(remove)
        // Without room for the stroke, the photo says so.
        const part = paintMask(layer.mask, probe, remove)?.at ?? layer.mask.length
        const tool: PhotoTool = { type: 'mask', part, draft: draftOf('brush', op) }
        return update({ tool, step: null, showMask: true })
      }
      const found = partFor(layer.mask, type, remove)
      if (!found) return
      setErase(remove)
      update({
        tool: {
          type: 'mask',
          part: found.at,
          ...(found.isNew && { draft: draftOf(type, op) }),
        },
        step: null,
        showMask: true,
      })
    }

    /** What the tools do from now on: they add to the mask, or take away from it. */
    const setRemoving = (remove: boolean) => {
      if (chosenPart?.type === 'brush') {
        // An area that limits the others gets both kinds of strokes itself.
        return chosenPart.op === 'intersect' ? setErase(remove) : startMask('brush', remove)
      }
      setErase(remove)
      if (!chosenPart || tool?.type !== 'mask') return
      if (chosenPart === tool.draft && chosenPart.op !== 'intersect') {
        const draft: MaskPart = { ...chosenPart, op: remove ? 'subtract' : 'add' }
        update({ tool: { ...tool, draft } })
      }
      // A gradient that is there stays what it is. The next tool that is chosen takes away.
      else if ((chosenPart.op === 'subtract') !== remove) update({ tool: null })
    }
    const setMask = (id: string, change: (mask: MaskPart[]) => MaskPart[], description: string) =>
      changeLayer(id, (prev) => ({ ...prev, mask: change(prev.mask) }), description)

    const withPart = (index: number, part: MaskPart) => (prev: QuickFixState) => ({
      ...prev,
      layers: prev.layers.map((entry) =>
        entry.id === layer?.id ? { ...entry, mask: withPartAt(entry.mask, index, part) } : entry
      ),
    })
    /** The part that a layer from a template has waited for. */
    const withFirst = (part: MaskPart) => (prev: QuickFixState) => ({
      ...prev,
      layers: prev.layers.map((entry) =>
        entry.id === layer?.id ? { ...entry, mask: withFirstPart(entry.mask, part) } : entry
      ),
    })
    const chosenArea = tool?.type === 'mask' ? { at: tool.part, part: chosenPart } : undefined
    const withStep = (index: number, step: RetouchStep) => (prev: QuickFixState) => ({
      ...prev,
      retouch: prev.retouch.map((old, at) => (at === index ? step : old)),
    })
    /** Stores the mask with what a tap has found, or without it. */
    const storeObject = async (
      { points, found, before, best }: Omit<Finding, 'image' | 'mask' | 'answer'>,
      answers: number[],
      signal: AbortSignal
    ): Promise<string> => {
      const photo = await photoPixels(source!.url, PREVIEW_EDGE, source!.film)
      const adds = points.at(-1)?.keep ?? true
      for (const answer of answers) {
        const mask = withObject(before, await exactMask(found.masks[answer], photo), adds)
        signal.throwIfAborted()
        if (isEmpty(mask)) continue
        const png = await encodePng(mask, photo.width, photo.height)
        const image = await storeEditImage(source!.assetId, png)
        signal.throwIfAborted()
        setFinding({ image, mask, points, found, before, best, answer })
        return image
      }
      throw new NothingFound(t('Nothing would be left of the object. Please tap another place.'))
    }
    /** Shows a change while it is being made, and saves it once it is `done`. */
    const change = (
      updater: (prev: QuickFixState) => QuickFixState,
      done: boolean,
      description: string
    ) => {
      if (!state) return
      if (done) {
        dragged.current = null
        onChange(updater, description)
        onLive(null)
      } else {
        dragged.current = () => onChange(updater, description)
        onLive(updater(state))
      }
    }

    return {
      layer,
      tool,
      /** What the tool for the mask changes. It may be a draft that no mask has yet. */
      part: chosenPart,
      /** Why the brush cannot paint, or null if it can. */
      limit:
        layer &&
        chosenPart?.type === 'brush' &&
        !paintMask(layer.mask, probe, erase !== swapped, chosenArea)
          ? NO_ROOM
          : null,
      step: state && session.step !== null && state.retouch[session.step] ? session.step : null,
      /** Whether the photo shows where the layer applies. */
      showMask:
        Boolean(layer?.mask.length) &&
        !session.hideMask &&
        (display.view === 'always' ||
          (display.view === 'painting' &&
            session.showMask &&
            // It would hide the light that is being painted.
            (Boolean(session.askMask) || !isTone(layer)))),
      display,
      setDisplay,
      /** The photo and its saved edits, for the small pictures of the masks. */
      source,
      saved: state,
      paints,
      brush,
      firstBrush,
      brushOf,
      erase: erase !== swapped,
      setSwapped,
      working,
      /** What the photo shows as being worked on. The first one runs. */
      works,
      /** What did not work. The photo shows it if it has a `place`. */
      failure,
      forgetFailure,
      outcome,
      cancelWork: cancel,
      picked,
      removeBy,
      setRemoveBy,
      /** Where the chosen object was tapped. */
      points: currentFinding?.points ?? [],
      setBrush,
      setRemoving,
      setShowMask: (showMask: boolean) => {
        if (showMask !== session.showMask) update({ showMask })
      },
      /** What the user asks for counts, whatever is chosen under "When to show the mask". */
      toggleMask: (show: boolean) => {
        if (show && display.view === 'never') setDisplay({ view: 'painting' })
        update({ showMask: show, hideMask: !show, askMask: show })
      },
      selectLayer: (layerId: string | null) => {
        // Again on the photo: the object that was looked for is not wanted any more.
        const again = layerId === session.layerId
        if (again && tool && tool.type !== 'object') return
        // Light is painted, so both halves of Dodge & Burn are chosen with their brush.
        const next = state?.layers.find(({ id }) => id === layerId)
        if (next && isTone(next) && next.mask[0]?.type === 'brush') return paintTone(next)
        if (again && !tool) return
        setErase(false)
        update({ layerId, tool: null, showMask: false, hideMask: false, askMask: false })
      },
      selectTool: (next: PhotoTool | null) => {
        if (next?.type === 'mask') setErase(partOfTool(layer?.mask, next)?.op === 'subtract')
        update({
          tool: next,
          step:
            next && ['mask', 'object', 'point', 'tone'].includes(next.type) ? null : session.step,
          showMask: next?.type === 'mask' || (next?.type === 'object' && session.showMask),
        })
      },
      /** One step back: ends what is being worked on, and otherwise the tool. */
      leave: () => (works.length ? cancel() : update({ tool: null })),
      endTool,
      selectStep: (step: number | null) => update({ step }),
      addLayer,
      /** Keep the selection together in history, even if an upload needs another try. */
      addPortrait: (parts: PortraitPart[], person: number | null) => {
        if (!source || source.onPhone || !state || working || !parts.length) return
        if (state.layers.length + parts.length > MAX_LAYERS) return
        work(
          async ({ signal }) => {
            const masks: ImageMask[] = []
            for (const { png } of parts) {
              signal.throwIfAborted()
              const pixels = Uint8Array.from(atob(png), (char) => char.charCodeAt(0))
              const file = new Blob([pixels], { type: 'image/png' })
              const image = await storeEditImage(source.assetId, file, signal)
              masks.push({ type: 'image', image, quarters: 0, feather: 0 })
            }
            signal.throwIfAborted()
            const current = latest.current.state
            if (!current || current.layers.length + masks.length > MAX_LAYERS)
              throw new NothingFound(t('No room for more layers'))
            const made = parts.map(({ kind }, at) => {
              const area = portraitName(kind)
              const name =
                person === null
                  ? area
                  : t('Person {number} · {area}', { area, number: formatNumber(person) })
              return newLayer(name, [masks[at]], current)
            })
            setErase(false)
            update({
              layerId: made.at(-1)!.id,
              tool: { type: 'mask', part: 0 },
              step: null,
              showMask: true,
              hideMask: false,
              askMask: false,
            })
            return (prev) => ({ ...prev, layers: [...prev.layers, ...made] })
          },
          t('Adding portrait layers'),
          { title: t('Adding portrait layers…'), place: 'photo' }
        )
      },
      addTemplate,
      swapTone,
      setTones,
      changeLayer,
      notify: onNotice,
      resetLayer: (entry: Layer) => {
        const name = entry.name || t('Layer')
        // A copy has the same id. Never replace another photo's stack to reset one layer.
        const step = changeLayer(
          entry.id,
          resetLayerValues,
          t('Reset values of layer “{name}”', { name }),
          'each'
        )
        onNotice?.(t('Values of layer “{name}” reset.', { name }), step)
      },
      removeLayer: (id: string) => {
        const name = state?.layers.find((entry) => entry.id === id)?.name || t('Layer')
        const step = onChange(
          (prev) => ({ ...prev, layers: prev.layers.filter((entry) => entry.id !== id) }),
          t('Delete layer')
        )
        onNotice?.(t('Layer “{name}” deleted.', { name }), step)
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
      /** The mask is shown, as nothing else says what has changed. */
      invertMask: (id: string) => {
        setMask(id, invertMask, t('Invert mask'))
        update({ layerId: id, tool: id === layer?.id ? tool : null, showMask: true })
      },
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
      cancel: () => {
        dragged.current = null
        onLive(null)
      },
      /** Shows the first part of a layer from a template while it is drawn, and keeps it. */
      placePart: (part: MaskPart, done: boolean) => {
        change(withFirst(part), done, maskChanged(layer))
        if (done) update({ tool: { type: 'mask', part: 0 }, showMask: true })
      },
      changePart: (index: number, part: MaskPart, done = true) => {
        // A slider has hidden it.
        if (!session.showMask) update({ showMask: true })
        change(withPart(index, part), done, maskChanged(layer))
      },
      /** Changes a tool that is only tried, without using it. */
      changeDraft: (draft: MaskPart) => {
        if (tool?.type === 'mask') update({ tool: { ...tool, draft } })
      },
      /** Paints on the mask. Returns false if there is no room for it. */
      paint: (stroke: Stroke, remove: boolean, done = true) => {
        const painted = layer && paintMask(layer.mask, stroke, remove, chosenArea)
        if (!painted) return false
        if (tool?.type === 'mask' && (!session.showMask || (done && painted.at !== tool.part)))
          update({ showMask: true, tool: done ? { ...tool, part: painted.at } : tool })
        const { id } = layer
        change(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((entry) =>
              entry.id === id ? { ...entry, mask: painted.mask } : entry
            ),
          }),
          done,
          maskChanged(layer)
        )
        return true
      },
      removePart: (index: number) => {
        if (!layer) return
        const step = changeLayer(
          layer.id,
          (prev) => {
            const mask = prev.mask.filter((_, at) => at !== index)
            // Without any part, the layer would suddenly change the whole photo.
            return { ...prev, mask: mask.length ? mask : emptyMask() }
          },
          maskChanged(layer)
        )
        onNotice?.(t('Part of the mask deleted.'), step)
        update({ tool: null, showMask: false })
      },
      /** Takes the color at a place for a part of the mask. */
      pickColor: (index: number, place: Position) => {
        if (!source || chosenPart?.type !== 'color' || !place.every(inPhoto)) return
        const part = chosenPart
        work(async () => {
          const color = colorAt(await photoPixels(source.url, 1024, source.film), place)
          return withPart(index, { ...part, color })
        }, t('Choosing a color'))
      },
      /** Takes the color at a place for a point color, as it is where they are applied. */
      pickPointColor: (place: Position) => {
        if (!source || !state || tool?.type !== 'point' || !place.every(inPhoto)) return
        const { index } = tool
        const layerId = layer?.id ?? null
        update({ tool: null })
        work(async ({ signal }) => {
          const original = colorAt(await photoPixels(source.url, 1024, source.film), place)
          const steps = stepsBefore('pointColors', latest.current.state ?? state, layerId)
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
      /** Takes the brightness of a place, as the levels or the curve get it. */
      pickTone: (place: Position) => {
        if (!source || !state || tool?.type !== 'tone' || !place.every(inPhoto)) return
        const { target } = tool
        const layerId = layer?.id ?? null
        update({ tool: null })
        work(async ({ signal }) => {
          const original = colorAt(await photoPixels(source.url, 1024, source.film), place)
          const steps = stepsBefore(target, latest.current.state ?? state, layerId)
          const color = await renderColor(original, steps, signal)
          const tone = toneIn(target.channel, color)
          if (target.group === 'curves') setPicked({ channel: target.channel, tone })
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
      /** Takes the value at a place of the scan, such as the edge of the film, as an end. */
      pickFilmEnd: (place: Position) => {
        if (!source || tool?.type !== 'film' || !place.every(inPhoto)) return
        const { end } = tool
        update({ tool: null })
        work(async () => {
          const plain = needsPlainValues(state?.film)
          const value = colorAt(await loadPixels(source.url, 1024, plain), place)
          return (prev) => (prev.film ? { ...prev, film: withEnd(prev.film, end, value) } : prev)
        }, t('Choosing a value'))
      },
      /**
       * Finds the object at a place. What the layer covers there is taken away, and what it does
       * not cover is added, so nobody has to say which of both they mean.
       */
      pickObject: (place: Position) => {
        if (!source || !state || working || !place.every(inPhoto)) return
        const chosen = tool?.type === 'mask' ? tool.part : null
        if (chosen === null ? tool?.type !== 'object' : chosenPart?.type !== 'image') return
        const asked = tool?.type === 'object' ? tool : null
        const { op: wanted = null, background = false, first = false } = asked ?? {}
        const job: Job = async ({ signal, report }) => {
          const photo = await photoPixels(source.url, PREVIEW_EDGE, source.film)
          const maskOf = async (at: number | null) => {
            const part = at === null ? undefined : layer?.mask[at]
            if (part?.type !== 'image') return null
            return at === chosen && currentFinding
              ? currentFinding.mask
              : storedMask(source.assetId, part, photo, signal)
          }
          let [index, op, before] = [chosen, wanted, await maskOf(chosen)]
          // Of several areas, the last one decides what is seen.
          if (layer && op !== 'intersect' && layer.mask.length > (chosen === null ? 0 : 1)) {
            const inside = before !== null && isInside(before, photo, place)
            const isCovered = !inside && (await covers(source, state, layer, place, signal))
            const limits = chosenPart?.op === 'intersect'
            const does = chosenPart?.type === 'image' && isReversed(chosenPart) === isCovered
            if (!inside && !limits && !does) {
              op = isCovered ? 'subtract' : 'add'
              const top = layer.mask.length - 1
              const { type, op: topOp = 'add', invert } = layer.mask[top]
              index = type === 'image' && topOp === op && !invert ? top : null
              before = await maskOf(index)
            }
          }
          const old = index === null ? undefined : (layer?.mask[index] as ImageMask)
          const at = layer && op ? placeForPart(layer.mask)?.at : 0
          if (!old && at === undefined) throw new NothingFound(NO_ROOM)
          const [x, y] = place
          const point = { x, y, keep: !before || !isInside(before, photo, place) }
          const found = await findObject(source, [{ x, y, keep: true }], report, signal)
          const best = bestAnswer(found)
          if (best === null)
            throw new NothingFound(t('Nothing was found here. Please tap another place.'))
          const sizes = answersBySize(found)
          const smaller = sizes.slice(0, sizes.indexOf(best)).reverse()
          const known = index === chosen ? (currentFinding?.points ?? []) : []
          const points = [...known.slice(-39), point]
          // If all of the object would go, a part of it was meant.
          const answers = point.keep ? [best] : [best, ...smaller]
          const image = await storeObject({ points, found, before, best }, answers, signal)
          const show = (change: Partial<Session>) =>
            setSession((prev) => ({
              ...(prev?.assetId === assetId ? prev : session),
              showMask: true,
              ...change,
            }))
          if (old && index !== null) {
            if (index !== chosen) show({ tool: { type: 'mask', part: index } })
            return withPart(index, { ...old, image, quarters: 0 })
          }
          const part: MaskPart = {
            type: 'image',
            image,
            quarters: 0,
            feather: 0,
            ...(background && { invert: true }),
          }
          if (first && layer) {
            show({ tool: { type: 'mask', part: 0 } })
            return withFirst(part)
          }
          if (op && layer && at !== undefined) {
            show({ tool: { type: 'mask', part: at } })
            return withPart(at, { ...part, op })
          }
          const created = newLayer(START_NAMES[background ? 'background' : 'object'], [part], state)
          show({ layerId: created.id, tool: { type: 'mask', part: 0 } })
          return (prev) => ({ ...prev, layers: [...prev.layers, created] })
        }
        work(job, t('Finding the object'), {
          title: t('Finding the object…'),
          place: { point: place },
        })
      },
      /** Whether the last tap took only a part or all of it, if there is a difference. */
      reach: reachOf(currentFinding),
      /** Takes the smallest or the largest answer, or the best one if it was that already. */
      setReach: (reach: ObjectReach) => {
        if (!source || !currentFinding || tool?.type !== 'mask' || working) return
        const { found, answer, best } = currentFinding
        const wanted = answersBySize(found).at(reach === 'part' ? 0 : -1)
        const { part: index } = tool
        if (wanted === undefined || chosenPart?.type !== 'image') return
        const next = wanted === answer ? best : wanted
        if (next === answer) return
        work(async ({ signal }) => {
          const image = await storeObject(currentFinding, [next], signal)
          return withPart(index, { ...chosenPart, image, quarters: 0 })
        }, t('Changing the object'))
      },
      /** Removes what a stroke covers, or the object at a place. */
      remove: (what: Stroke | Position) => {
        if (!source || !state) return
        if (Array.isArray(what) && !what.every(inPhoto)) return
        const job: Job = async ({ signal, report }) => {
          const photo = await photoPixels(source.url, PREVIEW_EDGE, source.film)
          let unwanted: Unwanted
          if (Array.isArray(what)) {
            const [x, y] = what
            const found = await findObject(source, [{ x, y, keep: true }], report, signal)
            const answer = bestAnswer(found)
            if (answer === null)
              throw new NothingFound(t('Nothing was found here. Please paint over it.'))
            const { width, height } = photo
            unwanted = { mask: await exactMask(found.masks[answer], photo), width, height }
          } else unwanted = { strokes: [what] }
          const current = latest.current.state ?? state
          const ratio = photo.width / photo.height
          const patch = await removeFromPhoto(source, current, unwanted, ratio, report, signal)
          signal.throwIfAborted()
          if (!patch) return null
          setSession((prev) => ({
            ...(prev?.assetId === assetId ? prev : session),
            step: latest.current.state?.retouch.length ?? null,
          }))
          return (prev) => ({ ...prev, retouch: [...prev.retouch, patch] })
        }
        work(job, t('Removing'), {
          title: t('Removing the object…'),
          place: Array.isArray(what) ? { point: what } : { stroke: what },
        })
      },
      /** What was found, or null before the photo was searched. */
      dust,
      /** Shows the photo so that dust is clearly seen, as long as the tool for it is open. */
      showFaint: faintShown && tool?.type === 'dust',
      setShowFaint: setFaintShown,
      /** Finds the dust in the photo and covers all of it. */
      removeDust: () => {
        if (!source || !state || working) return
        const job: Job = async ({ signal }) => {
          const [spots, photo] = await Promise.all([
            findDust(source.assetId, signal),
            photoPixels(source.url, PREVIEW_EDGE, source.film),
          ])
          signal.throwIfAborted()
          const ratio = photo.width / photo.height
          const sensitivity = dust?.sensitivity ?? DEFAULT_SENSITIVITY
          setSearched({ assetId: source.assetId, spots, ratio, sensitivity })
          setSession((prev) => ({ ...(prev?.assetId === assetId ? prev : session), step: null }))
          return (prev) => coverDust(prev, spots, sensitivity, ratio)
        }
        work(job, t('Removing dust'), { title: t('Looking for dust…'), place: 'photo' })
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
        work(
          async ({ signal }) => {
            let offset = (await findHealSource(source, [stroke], signal)) ?? placeBeside(stroke)
            if (type === 'heal' && dust?.spots.length) {
              const photo = await photoPixels(source.url, PREVIEW_EDGE, source.film)
              offset = avoidDust(stroke, offset, dust.spots, photo)
            }
            signal.throwIfAborted()
            setSession((prev) => {
              const base = prev?.assetId === assetId ? prev : session
              // The marks of a chosen repair would cover the next spot of dust to paint.
              const step = base.tool?.type === 'dust' ? null : latest.current.state?.retouch.length
              return { ...base, step: step ?? null }
            })
            const step: RetouchStep = { type, strokes: [stroke], offset: [...offset], opacity: 1 }
            return (prev) => ({ ...prev, retouch: [...prev.retouch, step] })
          },
          type === 'heal' ? t('Healing') : t('Copying'),
          {
            title: type === 'heal' ? t('Healing the place…') : t('Copying…'),
            place: { stroke },
          }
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
    brushOf,
    cancel,
    changeLayer,
    chosenPart,
    currentFinding,
    display,
    dust,
    erase,
    failure,
    picked,
    faintShown,
    firstBrush,
    forgetFailure,
    layer,
    offerBrush,
    onChange,
    onNotice,
    onLive,
    outcome,
    paints,
    removeBy,
    session,
    setBrush,
    setDisplay,
    source,
    state,
    swapped,
    tool,
    update,
    work,
    working,
    works,
  ])
}

export type LocalEdits = ReturnType<typeof useLocalEdits>
