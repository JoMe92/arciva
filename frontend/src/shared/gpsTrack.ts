import { t } from './i18n'
/** Seconds since 1970, latitude and longitude. */
export type TrackPoint = [number, number, number]

/** A point per second for more than half a day. */
const MOST_POINTS = 50_000

/** The points of a GPX file that have a time. Throws if it is something else. */
export function readGpx(text: string): TrackPoint[] {
  const file = new DOMParser().parseFromString(text, 'application/xml')
  if (file.querySelector('parsererror') || file.documentElement.localName !== 'gpx')
    throw new Error(t('This is not a GPX file.'))
  const points = [...file.getElementsByTagNameNS('*', 'trkpt')].flatMap((point): TrackPoint[] => {
    const time = point.getElementsByTagNameNS('*', 'time')[0]?.textContent?.trim()
    const seconds = time ? Date.parse(time) / 1000 : NaN
    const latitude = parseFloat(point.getAttribute('lat') ?? '')
    const longitude = parseFloat(point.getAttribute('lon') ?? '')
    const valid = Number.isFinite(seconds) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    return valid ? [[seconds, latitude, longitude]] : []
  })
  if (!points.length) throw new Error(t('The file has no track with times.'))
  return points
}

/** All points in order, or evenly chosen ones if there are too many. */
export function joinTracks(tracks: TrackPoint[][], most = MOST_POINTS): TrackPoint[] {
  const points = tracks.flat().sort((a, b) => a[0] - b[0])
  if (points.length <= most) return points
  const step = (points.length - 1) / (most - 1)
  return Array.from({ length: most }, (_, at) => points[Math.round(at * step)])
}

/** Coordinates as maps show them: "48.137, 11.575" or "48.137° N 11.575° E". */
export function readCoordinates(text: string) {
  const match =
    /^\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([EWO])?\s*$/i.exec(
      text
    )
  if (!match) return null
  const latitude = Number(match[1]) * (match[2]?.toUpperCase() === 'S' ? -1 : 1)
  const longitude = Number(match[3]) * (match[4]?.toUpperCase() === 'W' ? -1 : 1)
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}
