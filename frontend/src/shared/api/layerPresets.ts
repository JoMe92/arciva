import { t } from '../i18n'
import { request } from './request'

/** How the user says where a new layer applies. */
export type LayerStart =
  'brush' | 'linear' | 'radial' | 'object' | 'background' | 'luma' | 'color' | 'whole'

/** What a new layer begins with. */
export type LayerPresetSettings = {
  /** From 0 to 1. */
  opacity: number
  /** Same format as those of a layer. */
  adjustments: Record<string, unknown>
  start: LayerStart
  /** Only gradients, brightness and color. The server leaves out all other parts. */
  mask: Record<string, unknown>[]
  /** `size` is a fraction of the long edge of the photo, the others go from 0 to 1. */
  brush?: { size: number; hardness: number; flow: number } | null
}

/** A template with several layers has them here, the lowest first. */
type WithGroup = { group?: ({ name: string } & LayerPresetSettings)[] | null }

export type LayerPreset = LayerPresetSettings &
  WithGroup & {
    id: string
    name: string
    /** In the list, from 0. */
    position: number
  }

export type NewLayerPreset = { name: string } & Partial<LayerPresetSettings> & WithGroup

const PATH = '/v1/layer-presets'

const isUnknown = (error: unknown) => (error as { status?: number }).status === 404

/** The own templates in their order. A server from before them has none. */
export async function fetchLayerPresets(): Promise<LayerPreset[]> {
  try {
    return await request<LayerPreset[]>(PATH)
  } catch (error) {
    if (isUnknown(error)) return []
    throw error
  }
}

/** Fails with 409 if there is one with this name. */
export async function addLayerPreset(preset: NewLayerPreset): Promise<LayerPreset> {
  try {
    return await request<LayerPreset>(PATH, { method: 'POST', body: JSON.stringify(preset) })
  } catch (error) {
    if (isUnknown(error))
      throw new Error(t('Update Arciva on the server to save templates for layers.'))
    throw error
  }
}

/** What is missing stays. A `position` moves it to this place in the list. */
export const updateLayerPreset = (
  id: string,
  changes: Partial<NewLayerPreset & Pick<LayerPreset, 'position'>>
) => request<LayerPreset>(`${PATH}/${id}`, { method: 'PATCH', body: JSON.stringify(changes) })

export const deleteLayerPreset = (id: string) =>
  request<void>(`${PATH}/${id}`, { method: 'DELETE' })
