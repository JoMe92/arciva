import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Place, PhotoPlaces } from '../../../shared/api/hub'
import { PLACE_ZOOM, useMap } from './useMap'
import { t } from '../../../shared/i18n'

/** A map on which a click or a tap chooses a place. */
export default function PlacePicker({
  tiles,
  place,
  onPick,
}: {
  tiles: PhotoPlaces['tiles']
  place: Place | null
  onPick: (place: Place) => void
}) {
  const elementRef = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(elementRef, tiles, (created) => {
    if (place) created.setView([place.latitude, place.longitude], PLACE_ZOOM)
    else created.setView([20, 0], created.getMinZoom())
  })
  const tappedRef = useRef<Place | null>(null)
  const onPickRef = useRef(onPick)
  useEffect(() => {
    onPickRef.current = onPick
  })

  useEffect(() => {
    if (!map) return
    const pick = ({ latlng }: L.LeafletMouseEvent) => {
      const { lat, lng } = latlng.wrap()
      tappedRef.current = {
        latitude: Number(Math.max(-90, Math.min(90, lat)).toFixed(5)),
        longitude: Number(lng.toFixed(5)),
      }
      onPickRef.current(tappedRef.current)
    }
    map.on('click', pick)
    return () => void map.off('click', pick)
  }, [map])

  useEffect(() => {
    if (!map || !place) return
    const at: L.LatLngTuple = [place.latitude, place.longitude]
    const marker = L.marker(at, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: 'photo-map-pin', iconSize: [20, 20] }),
    }).addTo(map)
    // One that was typed can be anywhere. After a tap, the map must not move.
    if (place !== tappedRef.current) map.setView(at, Math.max(map.getZoom(), PLACE_ZOOM))
    return () => void marker.remove()
  }, [map, place])

  return (
    <div className="relative isolate h-64 overflow-hidden rounded-card border border-border">
      <div
        ref={elementRef}
        role="region"
        aria-label={t('Map to choose a place')}
        className="photo-map h-full w-full"
      />
      {failed ? (
        <p role="alert" className="absolute inset-x-3 top-3 z-(--layer-raised) text-center text-sm">
          {t('Could not load the map. You can still enter coordinates.')}
        </p>
      ) : null}
    </div>
  )
}
