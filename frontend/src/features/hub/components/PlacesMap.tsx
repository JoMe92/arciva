import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { MapArea, PhotoPlaces } from '../../../shared/api/hub'
import { groupPlaces } from '../photoMap'
import { countLabel } from '../utils'
import { areaOf, PLACE_ZOOM, useMap } from './useMap'
import { t } from '../../../shared/i18n'
import { formatCount } from '../../../shared/format'

export type MapView = { latitude: number; longitude: number; zoom: number }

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
  const { places, tiles } = data
  const { map, failed } = useMap(elementRef, tiles, (created) => {
    if (initialView)
      created.setView([initialView.latitude, initialView.longitude], initialView.zoom)
    else if (places.length)
      created.fitBounds(
        places.map((place) => [place.latitude, place.longitude] as L.LatLngTuple),
        { padding: [40, 40], maxZoom: PLACE_ZOOM }
      )
    else created.setView([20, 0], created.getMinZoom())
  })
  const onMoveRef = useRef(onMove)
  useEffect(() => {
    onMoveRef.current = onMove
  })

  useEffect(() => {
    if (!map) return
    const moved = () => {
      const { lat, lng } = map.getCenter()
      onMoveRef.current(areaOf(map), { latitude: lat, longitude: lng, zoom: map.getZoom() })
    }
    map.on('moveend', moved)
    moved()
    return () => void map.off('moveend', moved)
  }, [map])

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
        marker
          .getElement()
          ?.setAttribute('aria-label', t('Zoom to {value}', { value: countLabel(count) }))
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
      <div
        ref={elementRef}
        role="region"
        aria-label={t('Map')}
        className="photo-map h-full w-full"
      />
      {failed ? (
        <p role="alert" className="absolute inset-x-3 top-3 z-(--layer-raised) text-center text-sm">
          {t('Could not load the map. The numbers still show where photos are.')}
        </p>
      ) : null}
    </div>
  )
}
