import { useCallback, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import AssetTile from '../features/hub/components/AssetTile'
import PlacesMap, { type MapView } from '../features/hub/components/PlacesMap'
import { useDebouncedValue } from '../features/hub/hooks'
import { countLabel, groupAssetsByPair } from '../features/hub/utils'
import { fetchImageHubAssets, fetchPhotoPlaces, type MapArea } from '../shared/api/hub'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useKeptView } from '../shared/hooks/useKeptView'
import MapIcon from '../shared/icons/MapIcon'
import { useSourceFilter } from '../shared/hooks/useSourceFilter'
import SourceSelect from '../components/SourceSelect'
import { t } from '../shared/i18n'

/** The library shows the rest. */
const PHOTOS = 60

/** Where the photos were taken. Beside the map are those of the visible part. */
export default function PhotoMap() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const [last, readViewRef] = useKeptView<MapView | undefined>('map')
  const [visible, setVisible] = useState<{ area: MapArea; view: MapView }>()
  const onMove = useCallback((area: MapArea, view: MapView) => setVisible({ area, view }), [])
  useEffect(() => {
    readViewRef.current = () => visible?.view ?? last
  })
  const { can, source, choose } = useSourceFilter()
  const places = useQuery({
    // Without a filter, the dialog for places has the same answer.
    queryKey: source ? ['imagehub-places', source] : ['imagehub-places'],
    queryFn: () => fetchPhotoPlaces(source),
    placeholderData: keepPreviousData,
  })
  const area = useDebouncedValue(visible?.area, 250)
  const photos = useQuery({
    queryKey: ['imagehub-area', area, source],
    queryFn: () => fetchImageHubAssets({ mode: 'all', limit: PHOTOS, filters: { area, source } }),
    enabled: Boolean(area),
    placeholderData: keepPreviousData,
  })
  const tiles = useMemo(() => groupAssetsByPair(photos.data?.assets ?? []), [photos.data])
  const total = photos.data?.total ?? 0
  const error = places.error ?? photos.error

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title={t('Map')} />
      <main className="safe-x flex min-h-0 flex-1 flex-col lg:flex-row">
        {compact ? null : <h1 className="sr-only">{t('Map')}</h1>}
        {error && !places.data ? (
          <div className="m-auto text-center text-sm">
            <p role="alert">{t('Could not load the map. {message}', { message: error.message })}</p>
            <button
              type="button"
              onClick={() => places.refetch()}
              className="btn btn--secondary mt-2"
            >
              {t('Try again')}
            </button>
          </div>
        ) : !places.data ? (
          <Loading>{t('Loading the map…')}</Loading>
        ) : !places.data.places.length && !source ? (
          <div className="m-auto">
            <EmptyState
              icon={<MapIcon />}
              title={t('No photos with a place')}
              action={{ label: t('To the library'), onSelect: () => navigate('/library') }}
            >
              {t(
                'Photos appear here if the phone or the camera saved where they were taken, or if you choose “Change place” in the library.'
              )}
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1">
              <PlacesMap data={places.data} initialView={last} onMove={onMove} />
            </div>
            <section
              aria-label={t('Photos in this area')}
              className="flex h-[38%] flex-shrink-0 flex-col border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] lg:h-auto lg:w-80 lg:border-l lg:border-t-0"
            >
              <div className="flex flex-shrink-0 items-center gap-2 px-3 py-1.5 lg:px-4 lg:py-3">
                <h2 className="min-w-0 flex-1 text-sm font-semibold" aria-live="polite">
                  {photos.data ? t('{value} here', { value: countLabel(total) }) : t('Photos here')}
                </h2>
                {total && area ? (
                  <Link
                    to="/library"
                    state={{ area, source }}
                    className="btn btn--secondary btn--compact"
                  >
                    {t('Show in library')}
                  </Link>
                ) : null}
              </div>
              {can ? (
                <div className="flex-shrink-0 px-3 pb-2 lg:px-4">
                  <SourceSelect
                    label={t('Phone photos')}
                    value={source}
                    onChange={choose}
                    className="field w-full"
                  />
                </div>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 lg:px-4">
                {photos.error ? (
                  <p role="alert" className="text-sm">
                    {t('Could not load the photos. {message}', { message: photos.error.message })}
                  </p>
                ) : photos.data && !tiles.length ? (
                  <p className="text-sm text-[var(--text-muted,#6B645B)]">
                    {t('No photos in this part of the map. Move it, or zoom out.')}
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-2 lg:gap-2">
                    {tiles.map((tile) => (
                      <div key={tile.id} className="aspect-square">
                        <AssetTile
                          tile={tile}
                          viewMode="grid"
                          compact
                          // The library opens the photo, with everything that can be done.
                          onClick={() =>
                            navigate('/library', { state: { area, source, photo: tile.id } })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
