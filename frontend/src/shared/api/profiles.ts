import { withBase } from './base'
import { request } from './request'

type CameraProfileVersion = {
  id: string
  description: string
  /** Measured directly from photos of such cameras. */
  measured: boolean
}

export type CameraProfile = CameraProfileVersion & {
  name: string
  /** The camera of the photo has this look itself. */
  in_camera: boolean
  /** An earlier rendering still used by saved edits. */
  previous?: CameraProfileVersion | null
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
  /** The camera chose the look by itself, and does not say which. Unknown to older servers. */
  automatic?: boolean
  /** The standard profile comes first. */
  profiles: CameraProfile[]
}

export const fetchPhotoProfiles = (assetId: string, signal?: AbortSignal) =>
  request<PhotoProfiles>(`/v1/assets/${assetId}/profiles`, { signal })

/** The same at once, before the server has read the file. Older servers read it anyway. */
export const fetchProfileNames = (assetId: string, signal?: AbortSignal, selected?: string) => {
  const query = new URLSearchParams({ check: 'false', ...(selected && { selected }) })
  return request<PhotoProfiles>(`/v1/assets/${assetId}/profiles?${query}`, { signal })
}

/** With this profile, a photo looks the same as without one. */
const STANDARD = 'arciva-standard'

/** What saved edits say about the development. `developmentOf` does it for an open photo. */
export function developmentOfEdits(edits: unknown): Development | null {
  const { profile, ownProfile, calibration, neutral } = (edits ?? {}) as Development
  const development: Development = {
    ...(profile && !ownProfile?.look && { profile }),
    ...(ownProfile?.look && { ownProfile }),
    ...(calibration?.lights?.length && { calibration }),
    ...(neutral && { neutral }),
  }
  return Object.keys(development).length ? development : null
}

type Size = 'preview' | 'thumb'

/** Null if the photo is developed as always. */
export function profilePreviewPath(
  previewUrl: string | null | undefined,
  development: Development | null | undefined,
  size: Size = 'preview'
): string | null {
  const match = /^(.*\/v1\/assets\/[^/]+)\/[^?]*(\?.*)?$/.exec(previewUrl ?? '')
  if (!match || !development) return null
  const { profile = STANDARD, ...values } = development
  let query = match[2] ?? ''
  if (Object.keys(values).length) {
    // Browsers encode a ' themselves, and the app for phones looks for the same address again.
    const text = encodeURIComponent(JSON.stringify(values)).replace(/'/g, '%27')
    query += `${query ? '&' : '?'}values=${text}`
  }
  return `${match[1]}/developed/${encodeURIComponent(profile)}/${size}${query}`
}

/**
 * The preview of a RAW photo with a camera profile. `previewUrl` also names the content
 * and the orientation of the photo, so browsers can keep the image.
 */
export const profilePreviewUrl = (
  previewUrl: string | null | undefined,
  development: Development | null | undefined,
  size?: Size
): string | null =>
  withBase(profilePreviewPath(previewUrl, development, size)) ?? previewUrl ?? null
