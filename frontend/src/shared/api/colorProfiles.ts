import { requireBase } from './base'
import type { LookupTable } from './lookupTables'
import type { LookNumbers } from './profiles'
import { request } from './request'

export type Triple = [number, number, number]
export type Place = [number, number]
/** The corners of the patches in the upright photo, clockwise from dark skin. */
export type Corners = [Place, Place, Place, Place]
/** The colors of the chart changed in November 2014. */
export type ChartEdition = 'current' | 'before2014'

export type ChartWarning = {
  kind: 'too-bright' | 'too-dark' | 'too-small' | 'uneven' | 'reflections' | 'covered'
  /** Which ones, from 0 for dark skin. */
  patches: number[]
  stops: number | null
}

/** All lists have 24 entries and begin with dark skin. */
export type ChartReading = {
  colors: Triple[]
  calibrated: Triple[]
  used: boolean[]
  matrix: number[]
  /** Differences to the chart as CIEDE2000. Null for patches that were not used. */
  differences: (number | null)[]
  average: number
  worst: number
  /** The average with the white balance alone. */
  before: number
  warnings: ChartWarning[]
  /** In sRGB from 0 to 1. */
  shown_wanted: Triple[]
  shown_measured: Triple[]
  shown_calibrated: Triple[]
}

export type ColorChart = {
  /** Why no chart was found. */
  miss: 'nothing' | 'other-chart' | null
  corners: Corners | null
  reading: ChartReading | null
  /** Read in a RAW file. Only these can calibrate a camera. */
  raw: boolean
  camera: string | null
  /** Of the light on the chart. */
  kelvin: number | null
  /** What the sensor saw for gray. */
  neutral: Triple | null
  from_xyz: Triple[] | null
  to_rec2020: Triple[] | null
}

export type ChartQuestion = {
  edition?: ChartEdition
  corners?: Corners | null
  /** Looks for a small chart as well, which takes longer. */
  closer?: boolean
  /** What the sensor saw, or the finished picture, for example a scan of film. */
  role?: 'camera' | 'picture'
  film?: object | null
}

export const readColorChart = (assetId: string, question: ChartQuestion, signal?: AbortSignal) =>
  request<ColorChart>(`/v1/assets/${assetId}/color-chart`, {
    method: 'POST',
    body: JSON.stringify(question),
    signal,
  })

export type CalibrationLight = {
  kelvin: number
  matrix: number[]
  label?: string | null
  edition?: ChartEdition
  average?: number | null
  worst?: number | null
  before?: number | null
}

export type CalibrationDocument = {
  lights: CalibrationLight[]
  from_xyz?: Triple[] | null
  to_rec2020?: Triple[] | null
}

/** The same chart in the same light, once by the camera and once on film. */
export type ChartPair = {
  camera?: Triple[] | null
  picture?: Triple[] | null
  /** False for patches that are covered or too bright. */
  camera_used?: boolean[]
  picture_used?: boolean[]
  camera_photo?: string | null
  picture_photo?: string | null
}

export type FilmDocument = {
  film: string
  light: string
  /** Profiles from finished pictures are only useful as a lookup table. */
  source: 'raw' | 'picture'
  charts: ChartPair[]
  /** Missing until the profile is finished. */
  look?: LookNumbers | null
  exposure: number
  color: boolean
  average?: number | null
  worst?: number | null
  before?: number | null
}

export type ColorProfile = {
  id: string
  name: string
  kind: 'calibration' | 'film'
  camera: string | null
  calibration: CalibrationDocument | null
  film: FilmDocument | null
  created_at: string
}

export type ColorProfileDraft = Pick<ColorProfile, 'name' | 'kind'> &
  Partial<Pick<ColorProfile, 'camera' | 'calibration' | 'film'>>

const PATH = '/v1/color-profiles'

export const fetchColorProfiles = () => request<ColorProfile[]>(PATH)

export const addColorProfile = (profile: ColorProfileDraft) =>
  request<ColorProfile>(PATH, { method: 'POST', body: JSON.stringify(profile) })

export const changeColorProfile = (
  id: string,
  change: Partial<Pick<ColorProfile, 'name' | 'calibration' | 'film'>>
) => request<ColorProfile>(`${PATH}/${id}`, { method: 'PATCH', body: JSON.stringify(change) })

export const deleteColorProfile = (id: string) =>
  request<void>(`${PATH}/${id}`, { method: 'DELETE' })

export type FilmFit = {
  look: LookNumbers
  color: boolean
  average: number
  worst: number
  /** The average with the standard profile. */
  before: number
  /** How many stops brighter each picture is than the photo of the camera. */
  exposures: number[]
  exposure: number
  /** In sRGB, for each chart and each patch that was used. */
  wanted: Triple[][]
  shown: Triple[][]
}

export const fitFilm = (charts: ChartPair[], source: FilmDocument['source']) =>
  request<FilmFit>(`${PATH}/film:fit`, {
    method: 'POST',
    body: JSON.stringify({ charts, source }),
  })

/** `cube` is for finished pictures, `footage` for videos in ACEScct, `dcp` for RAW programs. */
export const profileFile = (id: string, format: 'cube' | 'footage' | 'dcp') =>
  requireBase(`${PATH}/${id}/file?format=${format}`)

export const lookupTableOfFilm = (id: string, name: string) =>
  request<LookupTable>(`${PATH}/${id}/lookup-table`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
