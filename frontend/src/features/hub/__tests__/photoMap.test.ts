import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { clampArea, groupPlaces, townName, visibleTowns, type Town } from '../photoMap'
import { buildFilters, createDefaultFilters, filtersOfAlbum, sameFilters } from '../utils'

const place = (latitude: number, longitude: number, asset_count = 1) => ({
  latitude,
  longitude,
  asset_count,
})
/** Ten pixels per degree. */
const toPixels = ({ latitude, longitude }: { latitude: number; longitude: number }) => ({
  x: longitude * 10,
  y: -latitude * 10,
})
const world = { south: -90, west: -180, north: 90, east: 180 }

describe('groupPlaces', () => {
  it('joins what is close on the screen where most of the photos are', () => {
    const groups = groupPlaces([place(47, 8, 2), place(46, 9, 5), place(0, 0)], toPixels)
    expect(groups).toEqual([
      {
        latitude: 46,
        longitude: 9,
        count: 7,
        area: { south: 46, west: 8, north: 47, east: 9 },
      },
      {
        latitude: 0,
        longitude: 0,
        count: 1,
        area: { south: 0, west: 0, north: 0, east: 0 },
      },
    ])
  })

  it('shows every photo once, however many places there are', () => {
    const places = Array.from({ length: 5000 }, (_, i) => place((i * 7) % 80, (i * 13) % 170))
    const groups = groupPlaces(places, toPixels)
    expect(groups.reduce((sum, group) => sum + group.count, 0)).toBe(5000)
    expect(groups.length).toBeLessThan(1000)
  })
})

it('leaves out towns that are small, outside or covered', () => {
  const towns: Town[] = [
    ['Bern', 47, 7, 3],
    ['Next to Bern', 47.5, 7.5, 3],
    ['Sydney', -33, 151, 3],
    ['Village', 40, 0, 9],
  ]
  const pixels = (latitude: number, longitude: number) => toPixels({ latitude, longitude })
  expect(visibleTowns(towns, 5, world, pixels).map(([name]) => name)).toEqual(['Bern', 'Sydney'])
  expect(visibleTowns(towns, 9, { ...world, south: 0 }, pixels).map(([name]) => name)).toEqual([
    'Bern',
    'Village',
  ])
})

it('has the towns in the language of the interface', () => {
  const { towns } = JSON.parse(readFileSync('src/assets/world-map.json', 'utf8')) as {
    towns: Town[]
  }
  const german = (name: string) =>
    townName(
      towns.find(([own]) => own === name)!,
      'de'
    )
  expect(['Rome', 'Munich', 'Prague', 'Berlin', 'New York'].map(german)).toEqual([
    'Rom',
    'München',
    'Prag',
    'Berlin',
    'New York',
  ])
  expect(townName(['Rome', 42, 12, 2, 'Rom'], 'en')).toBe('Rome')
})

it('keeps the area within the world', () => {
  expect(clampArea({ south: -95, west: -200, north: 40, east: 190 })).toEqual({
    south: -90,
    west: -180,
    north: 40,
    east: 180,
  })
})

it('filters the library by an area, also in smart albums', () => {
  const area = { south: 1, west: 2, north: 3, east: 4 }
  const filters = buildFilters({ ...createDefaultFilters(), area }, '')
  expect(filters).toEqual({ area })
  expect(filtersOfAlbum(filters!).area).toEqual(area)
  expect(sameFilters(filters, { area: { east: 4, north: 3, west: 2, south: 1 } })).toBe(true)
  expect(sameFilters(filters, { area: { ...area, north: 5 } })).toBe(false)
})
