import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import './PlacesMap.css'
import worldMapUrl from '../../../assets/world-map.json?url'
import type { MapArea, PhotoPlaces } from '../../../shared/api/hub'
import { clampArea, groupPlaces, visibleTowns, type Town } from '../photoMap'
import { countLabel, formatCount } from '../utils'

export type MapView = { latitude: number; longitude: number; zoom: number }

type WorldMap = {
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
const PLACE_ZOOM = 9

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
    for (const [name, latitude, longitude] of towns)
      L.marker([latitude, longitude], {
        interactive: false,
        keyboard: false,
        // Under the photos.
        zIndexOffset: -1000,
        icon: L.divIcon({
          className: 'photo-map-town',
          iconSize: [0, 0],
          html: `<span>${escapeHtml(name)}</span>`,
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

const areaOf = (map: L.Map): MapArea => {
  const bounds = map.getBounds()
  return clampArea({
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  })
}

const boundsOf = ({ south, west, north, east }: MapArea): L.LatLngBoundsLiteral => [
  [south, west],
  [north, east],
]

/** The photos on a map. Photos close to each other share a marker with their number. */
export default function PlacesMap({
  data,
  initialView,
  onMove,
}: {
  data: PhotoPlaces
  initialView?: MapView
  onMove: (area: MapArea, view: MapView) => void
}) {
  const elementRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const onMoveRef = useRef(onMove)
  useEffect(() => {
    onMoveRef.current = onMove
  })
  const { places, tiles } = data
  const firstRef = useRef({ places, view: initialView })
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
    L.control.zoom({ position: 'bottomright' }).addTo(created)
    created.attributionControl.setPrefix(false)
    // The world is about as wide as the map, also on a large screen.
    const limitZoom = () =>
      created.setMinZoom(Math.max(0, Math.round(Math.log2(element.clientWidth / 256))))
    limitZoom()
    const { places, view } = firstRef.current
    if (view) created.setView([view.latitude, view.longitude], view.zoom)
    else if (places.length)
      created.fitBounds(
        places.map((place) => [place.latitude, place.longitude] as L.LatLngTuple),
        { padding: [40, 40], maxZoom: PLACE_ZOOM }
      )
    else created.setView([20, 0], created.getMinZoom())

    const moved = () => {
      const { lat, lng } = created.getCenter()
      onMoveRef.current(areaOf(created), {
        latitude: lat,
        longitude: lng,
        zoom: created.getZoom(),
      })
    }
    created.on('moveend', moved)
    moved()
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
  }, [tileUrl])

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
    map.attributionControl.addAttribution('Natural Earth')
    fetch(worldMapUrl, { signal: loading.signal })
      .then((answer) => {
        if (!answer.ok) throw new Error(String(answer.status))
        return answer.json() as Promise<WorldMap>
      })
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

  useEffect(() => {
    if (!map) return
    const markers = L.layerGroup().addTo(map)
    const show = () => {
      markers.clearLayers()
      const zoom = map.getZoom()
      const visible = map.getBounds().pad(0.2)
      const groups = groupPlaces(
        places.filter(({ latitude, longitude }) => visible.contains([latitude, longitude])),
        ({ latitude, longitude }) => map.project([latitude, longitude], zoom)
      )
      for (const { latitude, longitude, count, area } of groups) {
        const marker = L.marker([latitude, longitude], {
          icon: L.divIcon({
            className: 'photo-map-marker',
            iconSize: [44, 44],
            html: `<span>${formatCount(count)}</span>`,
          }),
        }).addTo(markers)
        marker.getElement()?.setAttribute('aria-label', `Zoom to ${countLabel(count)}`)
        marker.on('click', () => {
          const closer = Math.min(map.getMaxZoom(), Math.max(zoom + 2, PLACE_ZOOM))
          if (area.south === area.north && area.west === area.east)
            map.setView([latitude, longitude], closer)
          else map.fitBounds(boundsOf(area), { padding: [48, 48] })
        })
      }
    }
    show()
    map.on('moveend', show)
    return () => {
      map.off('moveend', show)
      markers.remove()
    }
  }, [map, places])

  return (
    <div className="relative isolate h-full w-full">
      <div ref={elementRef} role="region" aria-label="Map" className="photo-map h-full w-full" />
      {failed ? (
        <p role="alert" className="absolute inset-x-3 top-3 z-[1000] text-center text-sm">
          Could not load the map. The numbers still show where photos are.
        </p>
      ) : null}
    </div>
  )
}
