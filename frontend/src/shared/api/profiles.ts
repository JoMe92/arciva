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

type Size = 'preview' | 'thumb'

/** Null without a camera profile. */
export function profilePreviewPath(
  previewUrl: string | null | undefined,
  profile: string | null | undefined,
  size: Size = 'preview'
): string | null {
  const match = /^(.*\/v1\/assets\/[^/]+)\/[^?]*(\?.*)?$/.exec(previewUrl ?? '')
  if (!match || !profile) return null
  return `${match[1]}/developed/${encodeURIComponent(profile)}/${size}${match[2] ?? ''}`
}

/**
 * The preview of a RAW photo with a camera profile. `previewUrl` also names the content
 * and the orientation of the photo, so browsers can keep the image.
 */
export const profilePreviewUrl = (
  previewUrl: string | null | undefined,
  profile: string | null | undefined,
  size?: Size
): string | null => withBase(profilePreviewPath(previewUrl, profile, size)) ?? previewUrl ?? null
