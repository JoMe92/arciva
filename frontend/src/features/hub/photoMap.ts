import type { MapArea, PhotoPlace } from '../../shared/api/hub'
import { LANGUAGE } from '../../shared/language'

export type PlaceGroup = {
  latitude: number
  longitude: number
  count: number
  /** The part of the map that has all photos of the group. */
  area: MapArea
}

type Point = { x: number; y: number }

/** Places closer than this many pixels are one marker, so that fingers can hit it. */
const GROUP_PX = 56

/**
 * Joins places that are close on the screen. The largest place comes first and takes in
 * its neighbours, so that a marker stands where most of the photos are.
 */
export function groupPlaces(
  places: PhotoPlace[],
  toPixels: (place: PhotoPlace) => Point
): PlaceGroup[] {
  const groups: (PlaceGroup & Point)[] = []
  // Only the cells around a place can have a group that is near enough.
  const cells = new Map<string, (PlaceGroup & Point)[]>()
  for (const place of [...places].sort((a, b) => b.asset_count - a.asset_count)) {
    const { x, y } = toPixels(place)
    const [column, row] = [Math.floor(x / GROUP_PX), Math.floor(y / GROUP_PX)]
    let near: (PlaceGroup & Point) | undefined
    for (let i = -1; i <= 1 && !near; i++)
      for (let j = -1; j <= 1 && !near; j++)
        near = cells
          .get(`${column + i}/${row + j}`)
          ?.find((group) => Math.hypot(group.x - x, group.y - y) < GROUP_PX)
    const { latitude, longitude, asset_count: count } = place
    if (near) {
      near.count += count
      near.area = {
        south: Math.min(near.area.south, latitude),
        west: Math.min(near.area.west, longitude),
        north: Math.max(near.area.north, latitude),
        east: Math.max(near.area.east, longitude),
      }
      continue
    }
    const group = {
      latitude,
      longitude,
      count,
      area: { south: latitude, west: longitude, north: latitude, east: longitude },
      x,
      y,
    }
    groups.push(group)
    const key = `${column}/${row}`
    cells.set(key, [...(cells.get(key) ?? []), group])
  }
  return groups.map(({ latitude, longitude, count, area }) => ({
    latitude,
    longitude,
    count,
    area,
  }))
}

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))

/** The visible part of the map, which may show more than the world. */
export const clampArea = ({ south, west, north, east }: MapArea): MapArea => ({
  south: clamp(south, 90),
  west: clamp(west, 180),
  north: clamp(north, 90),
  east: clamp(east, 180),
})

/** Name, latitude, longitude, and the zoom from which the town is shown. */
/** Name, latitude, longitude, the zoom from which it is shown, and the German name if it differs. */
export type Town = [string, number, number, number, string?]

/** As the town is called in the language of the interface. */
export const townName = ([name, , , , german]: Town, language = LANGUAGE): string =>
  (language === 'de' && german) || name

/** The most important towns whose names do not cover each other. */
export function visibleTowns(
  towns: Town[],
  zoom: number,
  area: MapArea,
  toPixels: (latitude: number, longitude: number) => Point,
  most = 60
): Town[] {
  const shown: Town[] = []
  const boxes: { x: number; y: number; width: number }[] = []
  for (const town of towns) {
    const [, latitude, longitude, from] = town
    // The most important come first.
    if (from > zoom || shown.length >= most) break
    if (
      latitude < area.south ||
      latitude > area.north ||
      longitude < area.west ||
      longitude > area.east
    )
      continue
    const { x, y } = toPixels(latitude, longitude)
    const width = 16 + townName(town).length * 7
    if (boxes.some((box) => Math.abs(box.y - y) < 18 && x < box.x + box.width && box.x < x + width))
      continue
    boxes.push({ x, y, width })
    shown.push(town)
  }
  return shown
}
