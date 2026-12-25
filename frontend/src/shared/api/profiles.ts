import { withBase } from './base'
import { request } from './request'

export type CameraProfile = {
  id: string
  name: string
  description: string
  /** Made from photos of such cameras, not from what the maker says about the look. */
  measured: boolean
  /** The camera of the photo has this look itself. */
  in_camera: boolean
}

/** The numbers of a profile, as `LookValues` of the server. */
export type LookNumbers = { curve: number[] } & Record<string, unknown>

/** The values are part of the edits, so a photo stays as it is when the profile is deleted. */
export type OwnProfile = { id?: string; name: string; look: LookNumbers }

export type CalibrationValues = {
  id?: string
  name: string
  lights: { kelvin: number; matrix: number[] }[]
}

/** How a RAW photo is developed, before all other edits. */
export type Development = {
  profile?: string
  ownProfile?: OwnProfile
  calibration?: CalibrationValues
  neutral?: [number, number, number]
}

export type PhotoProfiles = {
  /** RAW files whose compression cannot be read only have the picture of the camera. */
  available: boolean
  /** Not for new cameras, which borrow the colors of a similar one. */
  colors_known: boolean
  camera: string | null
  /** The look the camera was set to. */
  used: string | null
  /** The standard profile comes first. */
  profiles: CameraProfile[]
}

export const fetchPhotoProfiles = (assetId: string, signal?: AbortSignal) =>
  request<PhotoProfiles>(`/v1/assets/${assetId}/profiles`, { signal })

/** With this profile, a photo looks the same as without one. */
const STANDARD = 'arciva-standard'

/**
 * The preview of a RAW photo with a camera profile. `previewUrl` also names the content
 * and the orientation of the photo, so browsers can keep the image.
 */
export function profilePreviewUrl(
  previewUrl: string | null | undefined,
  development: Development | null | undefined,
  size: 'preview' | 'thumb' = 'preview'
): string | null {
  const match = /^(.*\/v1\/assets\/[^/]+)\/[^?]*(\?.*)?$/.exec(previewUrl ?? '')
  if (!match || !development) return previewUrl ?? null
  const { profile = STANDARD, ...values } = development
  let query = match[2] ?? ''
  if (Object.keys(values).length)
    query += `${query ? '&' : '?'}values=${encodeURIComponent(JSON.stringify(values))}`
  return withBase(`${match[1]}/developed/${encodeURIComponent(profile)}/${size}${query}`)
}
