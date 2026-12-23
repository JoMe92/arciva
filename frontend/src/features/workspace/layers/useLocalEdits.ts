import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createLayerLook, type QuickFixState } from '../quickFixState'
import { findHealSource, type PhotoSource } from '../worker/client'
import type { BrushSettings } from './brush'
import {
  createMaskPart,
  freeName,
  MASK_NAMES,
  MAX_LAYERS,
  MAX_MASK_PARTS,
  moveLayer,
  newId,
} from './layerState'
import { colorAt, photoPixels } from './photoPixels'
import type { Layer, MaskPart, MaskType, Position, RetouchStep, Stroke } from './types'

export type RetouchKind = 'heal' | 'clone'
/** What a finger or the mouse does on the photo. */
export type PhotoTool = { type: 'mask'; part: number } | { type: RetouchKind }

type Session = {
  assetId: string | null
  layerId: string | null
  tool: PhotoTool | null
  /** The chosen repair. */
  step: number | null
  /** Shows in red where the layer applies. */
  showMask: boolean
}

type Change = (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
type NewPart = Exclude<MaskType, 'image'>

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
}: {
  source: PhotoSource | null
  state: QuickFixState | null
  onChange: Change
  /** Shows a state that is not saved yet, or the saved one again. */
  onLive: (state: QuickFixState | null) => void
}) {
  const assetId = source?.assetId ?? null
  const [stored, setSession] = useState<Session | null>(null)
  const [brush, setBrush] = useState<BrushSettings>({ size: 0.55, softness: 0.5, opacity: 1 })
  const [erase, setErase] = useState(false)
  const [working, setWorking] = useState(0)
  const [error, setError] = useState<string | null>(null)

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

  const update = useCallback(
    (change: Partial<Session>) => {
      setError(null)
      setSession({ ...session, ...change })
    },
    [session]
  )

  const changeLayer = useCallback(
    (id: string, change: (layer: Layer) => Layer, description = 'Change layer') =>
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
            setError(`${description} did not work. Please try again.`)
        } finally {
          setWorking((count) => count - 1)
        }
      })
      jobs.current = run
      return run
    },
    [assetId]
  )

  return useMemo(() => {
    const addLayer = (type: NewPart | null) => {
      if (!state || state.layers.length >= MAX_LAYERS) return
      const created: Layer = {
        id: newId(),
        name: freeName(type ? MASK_NAMES[type] : 'Layer', state.layers),
        enabled: true,
        opacity: 1,
        look: createLayerLook(),
        mask: type ? [createMaskPart(type)] : [],
      }
      onChange((prev) => ({ ...prev, layers: [...prev.layers, created] }), 'Add layer')
      setErase(false)
      update({
        layerId: created.id,
        tool: type ? { type: 'mask', part: 0 } : null,
        step: null,
        showMask: Boolean(type),
      })
    }

    const addPart = (type: NewPart, op: MaskPart['op']) => {
      if (!layer || layer.mask.length >= MAX_MASK_PARTS) return
      const part = { ...createMaskPart(type), op }
      changeLayer(layer.id, (prev) => ({ ...prev, mask: [...prev.mask, part] }), 'Change mask')
      setErase(false)
      update({ tool: { type: 'mask', part: layer.mask.length }, showMask: true })
    }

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
      showMask: session.showMask && Boolean(layer),
      brush,
      erase,
      working: working > 0,
      error,
      setBrush,
      setErase,
      setShowMask: (showMask: boolean) => update({ showMask }),
      selectLayer: (layerId: string | null) => {
        if (layerId !== session.layerId) update({ layerId, tool: null, showMask: false })
      },
      selectTool: (next: PhotoTool | null) =>
        update({
          tool: next,
          step: next?.type === 'mask' ? null : session.step,
          showMask: next?.type === 'mask' || session.showMask,
        }),
      selectStep: (step: number | null) => update({ step }),
      addLayer,
      changeLayer,
      removeLayer: (id: string) => {
        onChange(
          (prev) => ({ ...prev, layers: prev.layers.filter((entry) => entry.id !== id) }),
          'Delete layer'
        )
        if (id === session.layerId) update({ layerId: null, tool: null, showMask: false })
      },
      duplicateLayer: (id: string) => {
        const original = state?.layers.find((entry) => entry.id === id)
        if (!state || !original || state.layers.length >= MAX_LAYERS) return
        const copy = { ...original, id: newId(), name: freeName(original.name, state.layers) }
        onChange((prev) => {
          const at = prev.layers.findIndex((entry) => entry.id === id) + 1
          return { ...prev, layers: [...prev.layers.slice(0, at), copy, ...prev.layers.slice(at)] }
        }, 'Duplicate layer')
        update({ layerId: copy.id, tool: null })
      },
      moveLayer: (id: string, by: 1 | -1) =>
        onChange((prev) => ({ ...prev, layers: moveLayer(prev.layers, id, by) }), 'Move layer'),
      addPart,
      /** Forgets a change that was only shown. */
      cancel: () => onLive(null),
      changePart: (index: number, part: MaskPart, done = true) =>
        change(withPart(index, part), done, 'Change mask'),
      removePart: (index: number) => {
        if (!layer) return
        changeLayer(
          layer.id,
          (prev) => ({ ...prev, mask: prev.mask.filter((_, at) => at !== index) }),
          'Change mask'
        )
        update({ tool: null })
      },
      /** Takes the color at a place for a part of the mask. */
      pickColor: (index: number, place: Position) => {
        if (!source || layer?.mask[index]?.type !== 'color' || !place.every(inPhoto)) return
        const part = layer.mask[index]
        void work(async () => {
          const color = colorAt(await photoPixels(source.url, 1024), place)
          return withPart(index, { ...part, color } as MaskPart)
        }, 'Choosing a color')
      },
      addRepair: (type: RetouchKind, stroke: Stroke) => {
        if (!source || !state) return
        void work(
          async () => {
            const signal = new AbortController().signal
            const offset = (await findHealSource(source, [stroke], signal)) ?? placeBeside(stroke)
            setSession((prev) => {
              const base = prev?.assetId === assetId ? prev : session
              return { ...base, step: latest.current.state?.retouch.length ?? null }
            })
            const step: RetouchStep = { type, strokes: [stroke], offset: [...offset], opacity: 1 }
            return (prev) => ({ ...prev, retouch: [...prev.retouch, step] })
          },
          type === 'heal' ? 'Healing' : 'Copying'
        )
      },
      changeStep: (index: number, step: RetouchStep, done = true) =>
        change(withStep(index, step), done, 'Change repair'),
      removeStep: (index: number) => {
        onChange(
          (prev) => ({ ...prev, retouch: prev.retouch.filter((_, at) => at !== index) }),
          'Delete repair'
        )
        update({ step: null })
      },
    }
  }, [
    assetId,
    brush,
    changeLayer,
    erase,
    error,
    layer,
    onChange,
    onLive,
    session,
    source,
    state,
    tool,
    update,
    work,
    working,
  ])
}

export type LocalEdits = ReturnType<typeof useLocalEdits>
