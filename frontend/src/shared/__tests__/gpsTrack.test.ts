import { expect, it } from 'vitest'
import { joinTracks, readCoordinates, readGpx } from '../gpsTrack'

const gpx = (points: string) =>
  `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`

it('reads the points of a track that have a time', () => {
  const text = gpx(`
    <trkpt lat="38.71" lon="-9.14"><ele>5</ele><time>2026-05-01T10:00:00Z</time></trkpt>
    <trkpt lat="38.72" lon="-9.15"><time>2026-05-01T12:00:30+02:00</time></trkpt>
    <trkpt lat="38.73" lon="-9.16"></trkpt>
    <trkpt lat="138" lon="0"><time>2026-05-01T10:01:00Z</time></trkpt>`)
  const start = Date.UTC(2026, 4, 1, 10) / 1000
  expect(readGpx(text)).toEqual([
    [start, 38.71, -9.14],
    [start + 30, 38.72, -9.15],
  ])
})

it('says what is wrong with a file', () => {
  expect(() => readGpx('no xml')).toThrow('not a GPX file')
  expect(() => readGpx('<kml/>')).toThrow('not a GPX file')
  expect(() => readGpx(gpx('<trkpt lat="1" lon="1"/>'))).toThrow('no track with times')
})

it('joins tracks in order and keeps the ends of long ones', () => {
  expect(joinTracks([[[5, 0, 0]], [[1, 0, 0]]]).map(([time]) => time)).toEqual([1, 5])
  const long = Array.from({ length: 100 }, (_, at): [number, number, number] => [at, 0, 0])
  const joined = joinTracks([long], 10)
  expect(joined).toHaveLength(10)
  expect([joined[0][0], joined[9][0]]).toEqual([0, 99])
})

it('understands coordinates', () => {
  expect(readCoordinates('38.71, -9.14')).toEqual({ latitude: 38.71, longitude: -9.14 })
  expect(readCoordinates('33.86° S 151.2° E')).toEqual({ latitude: -33.86, longitude: 151.2 })
  expect(readCoordinates('38.71 N, 9.14 W')).toEqual({ latitude: 38.71, longitude: -9.14 })
  for (const text of ['', 'Lisbon', '38.71', '91, 0', '0, 181'])
    expect(readCoordinates(text)).toBeNull()
})
