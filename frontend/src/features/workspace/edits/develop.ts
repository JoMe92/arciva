import type { CalibrationValues, Development, OwnProfile } from '../../../shared/api/profiles'
import type { FilmKind, FilmPaper, FilmState, Rgb } from '../film/types'
import { withNumbers } from './values'

/** How a RAW file or a scan of film becomes a picture, before all other edits. */

/** How the RAW file becomes a picture, before all other edits. */
export type QuickFixProfileState = {
  /** Null for the standard profile. */
  id: string | null
  /** A profile that the user made, which counts instead of `id`. */
  own?: OwnProfile
}

/** What was measured with a color chart. It belongs to the camera and to the light. */
export type QuickFixCalibrationState = {
  camera: CalibrationValues | null
  /** What the sensor saw for gray, which replaces the white balance of the camera. */
  neutral: Rgb | null
}

export const PROFILE_DEFAULTS: QuickFixProfileState = { id: null }
export const CALIBRATION_DEFAULTS: QuickFixCalibrationState = { camera: null, neutral: null }

const isRgb = (value: unknown): value is Rgb =>
  Array.isArray(value) && value.length === 3 && value.every((entry) => Number.isFinite(entry))

export function filmToPayload(state: FilmState | null) {
  if (!state) return {}
  const { profile, paper, ...film } = state
  return { film: { ...film, ...(profile && { profile }), ...(paper && { paper }) } }
}

/** The roll and the list of undeveloped scans only need the kind. */
export function filmKindFromPayload(payload: any): FilmKind | null {
  const kind = payload?.kind
  return (kind === 'color' || kind === 'bw' || kind === 'slide') &&
    isRgb(payload.black) &&
    isRgb(payload.white)
    ? kind
    : null
}

export function filmFromPayload(payload: any): FilmState | null {
  const kind = filmKindFromPayload(payload)
  if (!kind) return null
  const paper = payload.paper ?? null
  const plain = { contrast: 0, saturation: 1 }
  return {
    kind,
    black: payload.black,
    white: payload.white,
    ...withNumbers(payload, {
      brightness: 0,
      contrast: 0,
      blacks: 0,
      whites: 0,
      temperature: 0,
      tint: 0,
      saturation: 1,
    }),
    profile: typeof payload.profile === 'string' ? payload.profile : null,
    paper:
      paper &&
      ({
        ...withNumbers(paper, plain),
        curve: isRgb(paper.curve) ? paper.curve : [1, 1, 1],
        low: isRgb(paper.low) ? paper.low : [0, 0, 0],
        high: isRgb(paper.high) ? paper.high : [1, 1, 1],
      } satisfies FilmPaper | null),
  }
}

/** How the server develops the RAW file, or null for the standard. */
export function developmentOf(
  state: { profile: QuickFixProfileState; calibration: QuickFixCalibrationState } | null | undefined
): Development | null {
  if (!state) return null
  const { profile, calibration } = state
  const development: Development = {
    ...(profile.id && !profile.own && { profile: profile.id }),
    ...(profile.own && { ownProfile: profile.own }),
    ...(calibration.camera && { calibration: calibration.camera }),
    ...(calibration.neutral && { neutral: calibration.neutral }),
  }
  return Object.keys(development).length ? development : null
}

export function profileFromPayload(payload: any): QuickFixProfileState {
  if (payload.ownProfile?.look) return { id: null, own: payload.ownProfile }
  const { profile } = payload
  return typeof profile === 'string' && profile ? { id: profile } : { id: null }
}

export const calibrationFromPayload = (payload: any): QuickFixCalibrationState => ({
  camera: payload.calibration?.lights?.length ? payload.calibration : null,
  neutral: isRgb(payload.neutral) ? payload.neutral : null,
})
