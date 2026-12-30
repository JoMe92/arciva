import { useEffect, useRef, useState, type RefObject } from 'react'
import L from 'leaflet'
import './PlacesMap.css'
import worldMapUrl from '../../../assets/world-map.json?url'
import type { MapArea, PhotoPlaces } from '../../../shared/api/hub'
import { clampArea, townName, visibleTowns, type Town } from '../photoMap'
import { t } from '../../../shared/i18n'
import { loadFile } from '../../../shared/api/files'

export type WorldMap = {
  land: L.LatLngTuple[][][]
  lakes: L.LatLngTuple[][][]
  borders: L.LatLngTuple[][]
  towns: Town[]
}

const WORLD: L.LatLngBoundsLiteral = [
  [-85, -180],
  [85, 180],
]
/** The coasts that come with Arciva are too coarse to look closer. */
const MAX_ZOOM = 11
const MAX_TILE_ZOOM = 19
/** Shows the surroundings of a single place. */
export const PLACE_ZOOM = 9

const escapeHtml = (text: string) => {
  const element = document.createElement('span')
  element.textContent = text
  return element.innerHTML
}

/** Leaflet draws on a canvas, which knows no CSS variables. */
function mapColors() {
  const style = getComputedStyle(document.documentElement)
  const color = (name: string) => style.getPropertyValue(name).trim()
  return {
    land: { fillColor: color('--surface-muted'), color: color('--border-strong') },
    lakes: { fillColor: color('--river-100'), color: color('--border-strong') },
    borders: { color: color('--border-strong') },
  }
}

/** Coasts, borders and towns that are part of Arciva, so that nobody else is asked. */
function addWorldMap(map: L.Map, world: WorldMap): () => void {
  const renderer = L.canvas({ padding: 0.5 })
  const filled = { renderer, weight: 0.8, fillOpacity: 1, interactive: false }
  const land = L.polygon(world.land, filled).addTo(map)
  const lakes = L.polygon(world.lakes, filled).addTo(map)
  const borders = L.polyline(world.borders, {
    renderer,
    weight: 1,
    dashArray: '4 3',
    interactive: false,
  }).addTo(map)
  const paint = () => {
    const colors = mapColors()
    land.setStyle(colors.land)
    lakes.setStyle(colors.lakes)
    borders.setStyle(colors.borders)
  }
  paint()
  const theme = new MutationObserver(paint)
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })

  const names = L.layerGroup().addTo(map)
  const showTowns = () => {
    names.clearLayers()
    const zoom = map.getZoom()
    const towns = visibleTowns(world.towns, zoom, areaOf(map), (latitude, longitude) =>
      map.project([latitude, longitude], zoom)
    )
    for (const town of towns)
      L.marker([town[1], town[2]], {
        interactive: false,
        keyboard: false,
        // Under the photos.
        zIndexOffset: -1000,
        icon: L.divIcon({
          className: 'photo-map-town',
          iconSize: [0, 0],
          html: `<span>${escapeHtml(townName(town))}</span>`,
        }),
      }).addTo(names)
  }
  showTowns()
  map.on('moveend', showTowns)
  return () => {
    theme.disconnect()
    map.off('moveend', showTowns)
  }
}

export const areaOf = (map: L.Map): MapArea => {
  const bounds = map.getBounds()
  return clampArea({
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  })
}

export async function fetchWorldMap(signal?: AbortSignal): Promise<WorldMap> {
  const answer = await loadFile(worldMapUrl, { signal })
  if (!answer.ok) throw new Error(String(answer.status))
  return answer.json()
}

/** A map in an element. `start` chooses what it shows first. */
export function useMap(
  elementRef: RefObject<HTMLElement | null>,
  tiles: PhotoPlaces['tiles'],
  start: (map: L.Map) => void
): { map: L.Map | null; failed: boolean } {
  const [map, setMap] = useState<L.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const startRef = useRef(start)
  const tileUrl = tiles?.url
  const attribution = tiles?.attribution ?? ''

  useEffect(() => {
    const element = elementRef.current
    if (!element) return
    const created = L.map(element, {
      maxBounds: WORLD,
      maxBoundsViscosity: 1,
      maxZoom: tileUrl ? MAX_TILE_ZOOM : MAX_ZOOM,
      zoomControl: false,
    })
    L.control
      .zoom({
        position: 'bottomright',
        zoomInTitle: t('Zoom in'),
        zoomOutTitle: t('Zoom out'),
      })
      .addTo(created)
    created.attributionControl.setPrefix(false)
    // The world is about as wide as the map, also on a large screen.
    const limitZoom = () =>
      created.setMinZoom(Math.max(0, Math.round(Math.log2(element.clientWidth / 256))))
    limitZoom()
    startRef.current(created)
    const size = new ResizeObserver(() => {
      created.invalidateSize()
      limitZoom()
    })
    size.observe(element)
    setMap(created)
    return () => {
      size.disconnect()
      created.remove()
      setMap(null)
    }
  }, [elementRef, tileUrl])

  useEffect(() => {
    if (!map) return
    if (tileUrl) {
      const layer = L.tileLayer(tileUrl, {
        attribution: escapeHtml(attribution),
        maxZoom: MAX_TILE_ZOOM,
        noWrap: true,
      }).addTo(map)
      return () => void layer.remove()
    }
    const loading = new AbortController()
    let remove: (() => void) | undefined
    map.attributionControl.addAttribution(t('Natural Earth'))
    fetchWorldMap(loading.signal)
      .then((world) => {
        if (loading.signal.aborted) return
        remove = addWorldMap(map, world)
      })
      .catch(() => {
        if (!loading.signal.aborted) setFailed(true)
      })
    return () => {
      loading.abort()
      remove?.()
    }
  }, [attribution, map, tileUrl])

  return { map, failed }
}
